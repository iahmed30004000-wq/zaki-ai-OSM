import { db } from './db';
import { logAudit } from './audit';
import { announceDeskMoves, deskAnnounceMode, type DeskMove } from './apps/desk-announce';
import { perLineSettlementOn } from './per-line-settlement-switch';
import { settleCleanRefusal } from './settlement-gates';
import { isManualHash } from './manual-statement-rules';
import { approvedBeforeTheSplit, closeRowsSelect, earlyAnswer, settleCleanLines, tellShortfalls } from './statement-close';

/** How long the doors' settle may wait for the statement's lock, and how much of its transaction it may spend: it is best-effort. */
const ANSWER_LOCK_WAIT = '2s';
const ANSWER_BUDGET_MS = 3_000;

/**
 * ITEM ج-2 — «سطر انجاوب عليه بيتسوّى طلبه فوراً، بدون ما يستنى باقي سطور الكشف».
 *
 * Called by a door that has just COMMITTED an answer «اعتُمد رقم الشركة» (one line, a bulk answer, or the owner's «أقرّ»). When the
 * statement's money is already in (approved), its matching is still open and the owner's switch «تسوية السطور النظيفة عند الاعتماد»
 * is on, the orders of THOSE lines are settled now, by the early step itself (`settleCleanLines` with `only`), in a transaction of their
 * own. Before the approval nothing happens here: the approval's early step takes the answered lines with the clean ones.
 *
 * ── IT MOVES NO MONEY ──
 *
 * It calls nothing but the close's own body (`settleStatement` through the early step), which never writes a wallet movement: the money
 * came in once, at the approval. A «فرق تحصيل» it proposes is a PROPOSED row, told to its employee after the commit, as the close does.
 *
 * ── IT CAN NEVER FAIL THE ANSWER ──
 *
 * The answer is committed before this runs. Anything that goes wrong here — the switch read, the lock, a slice — is swallowed (its name
 * only is logged, never a value): the order simply waits for «سوّي الطلبات النظيفة هلّق» or the close, as it did before this item.
 */
export async function settleAnsweredNow(p: {
  companyId: string;
  storeId: string;
  userId: string;
  minorUnit: number;
  statementId: string;
  matchIds: string[];
  /** Which door answered — written on the audit row. */
  trigger: 'resolve' | 'bulk' | 'acknowledge' | 'partial';
  /**
   * Does the person who answered hold «اعتماد الكشف» (`settlement.approve`)? Settling makes commission payable, takes the stock and may
   * charge a «فرق تحصيل» — the close's work, the approver's key. An answer by a reviewer alone waits for the press or the close, as before.
   * (Asked inside the guard below: a question that cannot be answered says no, and never fails the answer.)
   */
  mayApprove: boolean | (() => boolean);
}): Promise<{ settled: number; heldBack: number } | null> {
  if (p.matchIds.length === 0) return null;
  const { companyId, storeId, statementId: id } = p;
  try {
    if (!(typeof p.mayApprove === 'function' ? p.mayApprove() : p.mayApprove)) return null;
    if (!(await perLineSettlementOn(db, companyId))) return null;
    const before = await db.courierStatement.findFirst({
      where: { id, companyId, storeId },
      select: { status: true, approvedAt: true, matchingClosedAt: true },
    });
    // Not approved yet (the approval takes it), or closed already: nothing to do here.
    if (!before || settleCleanRefusal(before)) return null;

    const announceMode = await deskAnnounceMode(db, companyId);
    const deskDelivered: DeskMove[] = [];
    const done = await db.$transaction(
      async (tx) => {
        const startedAt = Date.now();
        deskDelivered.length = 0;
        // The same lock as the press and the close: whichever comes second reads what the first wrote. Waited for a moment only — the
        // answer is committed already, and a statement another press holds is settled by that press or the next.
        await tx.$queryRaw`SELECT set_config('lock_timeout', ${ANSWER_LOCK_WAIT}, true)`;
        await tx.$queryRaw`SELECT "id" FROM "courier_statements" WHERE "id" = ${id} FOR UPDATE`;
        const now = await tx.courierStatement.findFirst({
          where: { id, companyId, storeId },
          select: {
            id: true, reference: true, status: true, approvedAt: true, matchingClosedAt: true, currencyCode: true, createdAt: true,
            periodTo: true, fileHash: true,
          },
        });
        if (!now || settleCleanRefusal(now)) return null;
        if (await approvedBeforeTheSplit(tx, { companyId, statementId: id })) return null;
        // Only the rows of the answered orders (every row that names them — the step asks whether any of them is still a question).
        const answeredRows = await tx.settlementMatch.findMany({
          where: { id: { in: p.matchIds }, statementId: id, companyId },
          select: { orderId: true },
        });
        const orderIds = [...new Set(answeredRows.map((r) => r.orderId).filter((o): o is string => !!o))];
        if (orderIds.length === 0) return null;
        const rows = await tx.settlementMatch.findMany({
          where: { statementId: id, companyId, orderId: { in: orderIds } },
          select: closeRowsSelect(id),
        });
        const early = await settleCleanLines(tx, {
          companyId, storeId, userId: p.userId, minorUnit: p.minorUnit, at: new Date(), startedAt,
          statement: { id, reference: now.reference, currencyCode: now.currencyCode, createdAt: now.createdAt, periodTo: now.periodTo },
          matches: rows,
          only: new Set(p.matchIds),
          budgetMs: ANSWER_BUDGET_MS,
          rowFiguresOnly: isManualHash(now.fileHash),
          ...(announceMode !== 'OFF' ? { delivered: deskDelivered } : {}),
        });
        return { early, reference: now.reference };
      },
      { timeout: 30_000 }
    );
    if (!done || !done.early.ran) return null;

    await logAudit({
      companyId, userId: p.userId, action: 'STATEMENT_ANSWERED_LINES_SETTLED',
      entity: 'CourierStatement', entityId: id,
      newData: {
        reference: done.reference, trigger: p.trigger, ...earlyAnswer(done.early),
        // What was settled, by order number (at most the doors' own limit), and the «فرق تحصيل» it proposed.
        settledOrders: done.early.rows.filter((r) => r.outcome === 'SETTLED').map((r) => r.orderNumber).filter((o, i, all) => all.indexOf(o) === i),
        shortfalls: (done.early.shortfalls ?? []).map((c) => ({ penaltyId: c.penaltyId, employeeId: c.userId, amount: c.amount, currency: c.currencyCode })),
      },
    });
    await announceDeskMoves(companyId, announceMode, deskDelivered);
    tellShortfalls({ companyId, storeId, actorId: p.userId, reference: done.reference, charges: done.early.shortfalls ?? [] });
    return { settled: done.early.settled, heldBack: done.early.heldBack };
  } catch (e) {
    console.error('[answered-settles-now] the answer is kept; its order waits for the press or the close:', e instanceof Error ? e.name : 'Error');
    return null;
  }
}
