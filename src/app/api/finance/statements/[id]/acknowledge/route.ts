import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { announceStatementMoney } from '@/lib/statement-erp';
import { settleAnsweredNow } from '@/lib/settle-answered';
import { zodMessage } from '@/lib/zod-message';
import { shortfall } from '@/lib/settlement-difference';
import { appliedRowRefusal, closedStatementRefusal, isMatchingClosed } from '@/lib/settlement-gates';
import { BULK_LIMIT, WHY, decisionMatrix, decisionNoteBody, loadDecisionFacts } from '@/lib/settlement-decisions';
import { NOT_IN_ACK_TIER_AR, RULE_KINDS, RULE_NOTES_AR, statementRuleFor } from '@/lib/statement-rules';
import { ruleSays } from '@/lib/statement-rules-apply';

/**
 * POST /api/finance/statements/:id/acknowledge — «أقرّ» (item ج): ONE PRESS FOR THE SHORTFALLS IN THE OWNER'S MIDDLE TIER.
 *
 * «فوق ٢$ ولحد ٥$: تنبيه لأحمد، وبيستنى إقراره بكبسة وحدة. ممكن يقرّ على كذا سطر سوا.» Every chosen row must be, NOW, a shortfall
 * the courier's rule in this store puts in the «أقرّ» tier (`ruleSays`) — on a delivered line, of this open statement, unanswered —
 * and allowed «اعتُمد رقم الشركة» by the matrix for its order as it is now; one order is held by one row. All or none: one row
 * refused refuses the press and names it.
 *
 * The answer written is «اعتُمد رقم الشركة» with the qualifier `ACKNOWLEDGED`, the person's id and the fixed sentence as its
 * reason, so the close carries it out exactly as an explained answer — and its shortfall is the company's by the owner's rule
 * (nobody is charged or asked, `proposeShortfalls`). Like every answer door it moves no money and settles nothing. It needs
 * «اعتماد الكشف» (`settlement.approve`): this is the owner's acknowledgement, not a reviewer's answer.
 */
const schema = z.object({ matchIds: z.array(z.string().uuid()).min(1).max(BULK_LIMIT) });

class Refused extends Error {
  constructor(readonly status: number, readonly body: Record<string, unknown>) {
    super(String(body.code ?? 'refused'));
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId, country } = await requireContext();
    await requirePermission('settlement.approve');

    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    const ids = [...new Set(parsed.data.matchIds)];

    const done = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "courier_statements" WHERE "id" = ${id} FOR UPDATE`;
      const statement = await tx.courierStatement.findFirst({
        where: { id, companyId, storeId },
        select: { reference: true, status: true, approvedAt: true, matchingClosedAt: true, deliveryProviderId: true },
      });
      if (!statement) throw new Refused(404, { error: 'الكشف غير موجود', code: 'NOT_FOUND' });
      if (isMatchingClosed(statement)) throw new Refused(409, { ...closedStatementRefusal() });

      const rule = await statementRuleFor(db, { companyId, providerId: statement.deliveryProviderId, storeId });
      const rows = await tx.settlementMatch.findMany({
        where: { id: { in: ids }, statementId: id, companyId },
        select: {
          id: true, result: true, orderId: true, expectedAmount: true, statementAmount: true, difference: true, resolution: true, appliedAt: true,
          statementLine: { select: { status: true } },
          order: { select: { orderNumber: true, shippingStatus: true } },
        },
      });
      if (rows.length !== ids.length) throw new Refused(404, { error: 'بعض الأسطر ليست من هذا الكشف', code: 'NOT_FOUND' });
      if (rows.some((r) => r.appliedAt)) throw new Refused(409, { ...appliedRowRefusal() });

      const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
      const facts = await loadDecisionFacts(tx, {
        companyId, storeId, minorUnit: country.minorUnit,
        rows: rows.map((r) => ({
          id: r.id, orderId: r.orderId, expectedAmount: num(r.expectedAmount), statementAmount: num(r.statementAmount),
          approvedAt: statement.matchingClosedAt, status: r.statementLine?.status ?? null,
        })),
      });
      const held = new Set<string>();
      const refused = ids.flatMap((rowId) => {
        const r = rows.find((x) => x.id === rowId)!;
        const said =
          r.result === 'MISMATCHED' && r.resolution === null && r.orderId && r.order
            ? ruleSays(rule, {
                matchId: r.id, orderId: r.orderId, shippingStatus: r.order.shippingStatus,
                expected: num(r.expectedAmount), stated: num(r.statementAmount), status: r.statementLine?.status ?? null,
              }, country.minorUnit)
            : null;
        if (said !== 'ACK') return [{ matchId: r.id, order: r.order?.orderNumber ?? null, why: NOT_IN_ACK_TIER_AR }];
        const verdict = decisionMatrix(facts.get(r.id)!).ACCEPTED_COURIER;
        if (!verdict.allowed) return [{ matchId: r.id, order: r.order?.orderNumber ?? null, why: verdict.why }];
        if (held.has(r.orderId!)) return [{ matchId: r.id, order: r.order?.orderNumber ?? null, why: WHY.heldElsewhere }];
        held.add(r.orderId!);
        return [];
      });
      if (refused.length > 0) {
        throw new Refused(409, {
          error: `لا يصحّ الإقرار على ${refused.length} سطراً — لم يُحفظ شيء. ${refused[0].order ?? ''}: ${refused[0].why}`,
          code: 'ACK_NOT_ALLOWED',
          refused,
        });
      }

      const at = new Date();
      for (const r of rows) {
        const written = await tx.settlementMatch.updateMany({
          where: { id: r.id, statementId: id, companyId, result: 'MISMATCHED', resolution: null, appliedAt: null, statement: { matchingClosedAt: null } },
          data: {
            resolution: 'ACCEPTED_COURIER', resolutionNote: RULE_NOTES_AR.ACKNOWLEDGED, resolvedById: user.id, resolvedAt: at,
            resolutionKind: RULE_KINDS.ACKNOWLEDGED,
          },
        });
        if (written.count !== 1) throw new Refused(409, { error: 'تغيّر سطر قبل لحظات — حدّث الصفحة وأعد المحاولة', code: 'CHANGED' });
        const gap = shortfall(
          { expectedAmount: num(r.expectedAmount), statementAmount: num(r.statementAmount), difference: num(r.difference) },
          country.minorUnit
        );
        await tx.orderNote.create({
          data: {
            companyId, orderId: r.orderId!, authorId: user.id, kind: 'internal',
            body: decisionNoteBody({ statement: statement.reference, resolution: 'ACCEPTED_COURIER', gap, note: RULE_NOTES_AR.ACKNOWLEDGED }),
          },
        });
      }
      return {
        count: rows.length, reference: statement.reference, orderIds: rows.map((r) => r.orderId!),
        orders: rows.map((r) => r.order?.orderNumber ?? r.orderId!),
      };
    }, { timeout: 30_000 }).catch((e: unknown) => {
      if (e instanceof Refused) return e;
      throw e;
    });

    if (done instanceof Refused) return NextResponse.json(done.body, { status: done.status });

    await logAudit({
      companyId,
      userId: user.id,
      action: 'SETTLEMENT_SHORTFALLS_ACKNOWLEDGED',
      entity: 'CourierStatement',
      entityId: id,
      newData: { rows: done.count, statement: done.reference, orders: done.orders },
    });
    // Item ج-2: on an approved statement the acknowledged lines settle their orders now (switch on only; never able to fail the answer).
    // («أقرّ» needs «اعتماد الكشف» itself, so its answerer may always carry it out.)
    const settledNow = await settleAnsweredNow({
      companyId, storeId, userId: user.id, minorUnit: country.minorUnit, statementId: id, matchIds: ids, trigger: 'acknowledge', mayApprove: true,
    });
    await announceStatementMoney({ companyId, countryId: country.id, statementId: id, orderIds: done.orderIds });

    const now = settledNow && settledNow.settled > 0 ? `، وتسوّى ${settledNow.settled} طلب هلّق` : '';
    return NextResponse.json({
      count: done.count,
      ...(now ? { settledNow: settledNow!.settled } : {}),
      message: `أقرّيت ${done.count} سطراً — اعتُمد رقم الشركة${now}`,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
