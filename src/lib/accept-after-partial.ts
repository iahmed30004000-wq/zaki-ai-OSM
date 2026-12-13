import type { Prisma } from '@prisma/client';
import type { db } from './db';
import { explanationOf, EXPLANATION_SENTENCE } from './decision-words';
import { decisionData, decisionKind, decisionMatrix, decisionNoteBody, loadDecisionFacts } from './settlement-decisions';
import { isDifference, shortfall } from './settlement-difference';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * «سجّل القطع واعتمد رقم الشركة» — THE COMPANY SAYS «PARTIAL» AND OUR ORDER DOES NOT (the owner, 13/12; matching fix 3 of four).
 *
 * `decisionMatrix` refuses «اعتُمد رقم الشركة» on a parcel still on the road whose line the company calls «partial» (`WHY.partialFirst`),
 * because accepting it at the close would promote the order to a FULL delivery and take the whole quantity off the shelf. The honest road
 * was two presses on two screens: «تسليم جزئي» (the pieces), then the answer. This is the SECOND half, run by the same press right after
 * the first, inside the same transaction (`deliver` with `viaStatement.acceptCourierFigure`):
 *
 *   1. the pieces are recorded by the ordinary recorder and the statement's matching runs again (`partialFromMatching`, before this);
 *   2. THE ROW IS READ AGAIN — the matching rebuilds an unanswered row, so it is a new row with a new id and the figure OUR order now
 *      expects from those pieces (`doorMoney`, never typed). The matrix is asked of it exactly as the resolve door asks it;
 *   3. the answer is written with the same building blocks as the resolve door and the bulk door (`decisionData`, `decisionKind`,
 *      `decisionNoteBody`) — a reason is required, and the order is noted.
 *
 * The money is UNCHANGED and it is the company's: the close writes the line's figure as what was collected (`collectedAmount`) as it
 * is, never a computed one. Stock is unchanged too: the delivered units are the delivery's (the whole parcel left the shelf, as in
 * every partial delivery) and the units that came back re-enter the shelf when the returns desk counts them.
 *
 *   · the pieces made the two figures agree → the row is MATCHED now: nothing to answer (`MATCHED_BY_ITSELF`);
 *   · the matrix still refuses (a cancel is open, another statement holds the order…) → `AcceptRefused` and the caller's transaction
 *     takes the pieces back with it: the person is never left with half of the two.
 */

export class AcceptRefused extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export type AcceptedAfterPartial =
  | {
      kind: 'ACCEPTED';
      matchId: string;
      companyFigure: number | null;
      ourFigure: number | null;
      /** What the audit row of the answer carries — the same words the resolve door's row carries. */
      audit: { explanation: string; statement: string; gap: number | null; orderNumber: string | null };
    }
  | { kind: 'MATCHED_BY_ITSELF'; companyFigure: number | null; ourFigure: number | null };

export async function acceptCourierAfterPartial(
  tx: Tx,
  p: { companyId: string; storeId: string; userId: string; statementId: string; orderId: string; note: string; minorUnit: number }
): Promise<AcceptedAfterPartial> {
  const note = explanationOf(p.note);
  if (!note) throw new AcceptRefused(400, 'EXPLANATION_REQUIRED', EXPLANATION_SENTENCE);

  const rows = await tx.settlementMatch.findMany({
    where: { companyId: p.companyId, statementId: p.statementId, orderId: p.orderId, statement: { storeId: p.storeId } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true, result: true, resolution: true, appliedAt: true, expectedAmount: true, statementAmount: true, difference: true,
      statementLine: { select: { status: true } },
      statement: { select: { reference: true, matchingClosedAt: true } },
      order: { select: { orderNumber: true } },
    },
  });
  const row = rows.find((r) => r.resolution == null) ?? rows[0];
  if (!row) throw new AcceptRefused(409, 'NO_LINE', 'ما لقينا سطر الطلب بهالكشف بعد تسجيل القطع — حدّث الصفحة.');

  const company = row.statementAmount === null ? null : Number(row.statementAmount);
  const ours = row.expectedAmount === null ? null : Number(row.expectedAmount);
  const same = { companyFigure: company, ourFigure: ours };

  // The pieces made the two figures agree: a clean row has no answer to give. A row that is neither (a parcel one side lacks) is no success.
  if (row.result === 'MATCHED') return { kind: 'MATCHED_BY_ITSELF', ...same };
  if (!isDifference(row)) throw new AcceptRefused(409, 'NOT_A_DIFFERENCE', 'سطر الطلب بالكشف مش فرق بالمبلغ — حدّث الصفحة.');
  if (row.resolution) throw new AcceptRefused(409, 'ALREADY_ANSWERED', 'السطر انبتّ فيه مسبقاً.');
  if (row.appliedAt) throw new AcceptRefused(409, 'APPLIED', 'السطر تسوّى مع الاعتماد — ما بياخد بتّ.');

  const facts = await loadDecisionFacts(tx, {
    companyId: p.companyId,
    storeId: p.storeId,
    minorUnit: p.minorUnit,
    rows: [{
      id: row.id,
      orderId: p.orderId,
      expectedAmount: ours,
      statementAmount: company,
      approvedAt: row.statement.matchingClosedAt,
      status: row.statementLine?.status ?? null,
    }],
  });
  const verdict = decisionMatrix(facts.get(row.id)!).ACCEPTED_COURIER;
  if (!verdict.allowed) throw new AcceptRefused(409, 'DECISION_NOT_ALLOWED', verdict.why ?? 'مش مسموح');

  const gap = shortfall(
    { expectedAmount: ours, statementAmount: company, difference: row.difference === null ? null : Number(row.difference) },
    p.minorUnit
  );
  const data = { ...decisionData({ resolution: 'ACCEPTED_COURIER', note, userId: p.userId }), ...decisionKind(false) };
  const written = await tx.settlementMatch.updateMany({
    where: { id: row.id, statementId: p.statementId, companyId: p.companyId, orderId: p.orderId, result: row.result, statement: { storeId: p.storeId, matchingClosedAt: null }, appliedAt: null, resolution: null },
    data,
  });
  if (written.count !== 1) throw new AcceptRefused(409, 'CHANGED', 'تغيّر السطر قبل لحظات — حدّث الصفحة وأعد المحاولة');

  await tx.orderNote.create({
    data: {
      companyId: p.companyId,
      orderId: p.orderId,
      authorId: p.userId,
      kind: 'internal',
      body: decisionNoteBody({ statement: row.statement.reference, resolution: 'ACCEPTED_COURIER', gap, note, exchange: false }),
    },
  });
  return {
    kind: 'ACCEPTED',
    matchId: row.id,
    ...same,
    audit: { explanation: note, statement: row.statement.reference, gap, orderNumber: row.order?.orderNumber ?? null },
  };
}
