import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { zodMessage } from '@/lib/zod-message';
import { roundMinor } from '@/lib/money';
import { resolveDeliveryFee } from '@/lib/delivery-fees';
import { newestSaidStatus } from '@/lib/parcel-tracking/newest-said';
import { SHIPPING_STATUS_AR } from '@/lib/shipping-workflow';
import { FORCE_AR, FORCE_AUDIT, FORCE_KINDS, ForceRefused, RECORDED, forceMatchingOutcome, rematchAfterForce } from '@/lib/matching-force';

/**
 * «رفض عند الاستلام» and «تسليم جزئي» from the matching card — the two presses that are never refused for the order's or the matching's
 * state (`lib/matching-force.ts`). Both keys of the card are needed, and every press is written: who and when, in the same transaction;
 * a press the door refuses (a missing reason, a number out of range) is written too, as `MATCHING_FORCE_REFUSED`.
 *
 *   GET   ?statementId=&orderId=   what the dialog draws: the lines, the order's state, the fee to start from (the company's own negative line,
 *                                  else the fee it kept on the line, else the courier's return fee in the fee table) — all editable.
 *   POST  { statementId, orderId, kind, reason, fee? | lines + receivedAmount }
 */

const both = async () => {
  const ctx = await requireContext();
  await requirePermission('settlement.review');
  await requirePermission('ops.deliver');
  return ctx;
};

const bodySchema = z
  .object({
    statementId: z.string().min(1).max(64),
    orderId: z.string().min(1).max(64),
    kind: z.enum(FORCE_KINDS),
    reason: z.string().trim().max(300),
    fee: z.number().finite().min(0).max(1e9).optional(),
    receivedAmount: z.number().finite().min(0).max(1e9).optional(),
    lines: z.array(z.object({ itemId: z.string().min(1), deliveredQty: z.number().int() })).max(200).optional(),
  })
  .strict();

export async function GET(req: Request) {
  try {
    const { user, companyId, storeId, country } = await both();
    const url = new URL(req.url);
    const statementId = url.searchParams.get('statementId') ?? '';
    const orderId = url.searchParams.get('orderId') ?? '';
    if (!statementId || !orderId) return NextResponse.json({ error: 'الكشف والطلب مطلوبين.' }, { status: 400 });

    const order = await db.order.findFirst({
      where: { id: orderId, companyId, storeId },
      select: {
        id: true, orderNumber: true, merchantRef: true, trackingNumber: true, shippingStatus: true, collectedAmount: true,
        deliveryProviderId: true, regionId: true, totalAmount: true, deliveryFee: true,
        items: { select: { id: true, productName: true, quantity: true, freeQuantity: true, deliveredQty: true } },
      },
    });
    if (!order) return NextResponse.json({ error: 'الطلب غير موجود.' }, { status: 404 });
    const statement = await db.courierStatement.findFirst({
      where: { id: statementId, companyId, storeId },
      select: { id: true, matchingClosedAt: true },
    });
    if (!statement) return NextResponse.json({ error: 'الكشف غير موجود.' }, { status: 404 });

    const refs = [order.merchantRef, order.trackingNumber].filter((x): x is string => !!x);
    const line = refs.length
      ? await db.statementLine.findFirst({
          where: { statementId, OR: [{ merchantRef: { in: refs } }, { barcode: { in: refs } }] },
          select: { amount: true, fee: true },
        })
      : null;

    // The fee to start from — never a number of ours: the company's own figure first, then the courier's fee table.
    let defaultFee = 0;
    let feeFrom: 'STATEMENT_LINE' | 'STATEMENT_FEE' | 'FEE_TABLE' | 'NONE' = 'NONE';
    const stated = line ? Number(line.amount) : NaN;
    if (Number.isFinite(stated) && stated < 0) {
      defaultFee = roundMinor(-stated, country.minorUnit);
      feeFrom = 'STATEMENT_LINE';
    } else if (line?.fee != null && Number(line.fee) > 0) {
      defaultFee = roundMinor(Number(line.fee), country.minorUnit);
      feeFrom = 'STATEMENT_FEE';
    } else if (order.deliveryProviderId) {
      const table = await resolveDeliveryFee(db, { deliveryProviderId: order.deliveryProviderId, regionId: order.regionId, minorUnit: country.minorUnit });
      if (table.returnFee > 0) {
        defaultFee = table.returnFee;
        feeFrom = 'FEE_TABLE';
      }
    }

    return NextResponse.json({
      order: { id: order.id, orderNumber: order.orderNumber, merchantRef: order.merchantRef, shippingStatus: order.shippingStatus },
      lines: order.items.map((i) => ({ id: i.id, productName: i.productName, shipped: i.quantity + i.freeQuantity, delivered: i.deliveredQty })),
      defaultFee,
      feeFrom,
      maxFee: roundMinor(Number(order.totalAmount ?? 0) + Number(order.deliveryFee ?? 0), country.minorUnit),
      moneyRecorded: order.collectedAmount != null && Number(order.collectedAmount) > 0,
      matchingClosed: statement.matchingClosedAt != null,
      // A recorded delivery needs the undo key too (the POST refuses `UNDO_FORBIDDEN` without it): said BEFORE she types a reason.
      undoKeyMissing: RECORDED.includes(order.shippingStatus) && !can(user, 'ops.undo_delivery') ? FORCE_AR.undoKey : null,
    });
  } catch (e) {
    return apiErrorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const { user, companyId, storeId, country } = await both();
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    const p = parsed.data;

    try {
      const done = await db.$transaction(
        async (tx) =>
          forceMatchingOutcome(tx, {
            scope: { companyId, storeId },
            user: { id: user.id },
            statementId: p.statementId,
            orderId: p.orderId,
            kind: p.kind,
            reason: p.reason,
            minorUnit: country.minorUnit,
            fee: p.fee,
            lines: p.lines,
            receivedAmount: p.receivedAmount,
            courierWord: await newestSaidStatus(tx, companyId, p.orderId),
            mayUndo: can(user, 'ops.undo_delivery'),
            shippingWord: (st) => (SHIPPING_STATUS_AR as Record<string, string>)[st] ?? st,
          }),
        { timeout: 30_000, maxWait: 10_000 }
      );
      // The card reads the new figure by itself: this statement's matching runs again in its own short transaction (an open matching only).
      let rematched = false;
      if (done.needsRematch) {
        try {
          rematched = await db.$transaction(
            async (tx) => rematchAfterForce(tx, { companyId, storeId, statementId: p.statementId, minorUnit: country.minorUnit }),
            { timeout: 30_000, maxWait: 10_000 }
          );
        } catch (e) {
          console.error('matching re-run after a forced outcome failed:', e instanceof Error ? e.name : 'error');
        }
      }
      return NextResponse.json({
        ...done,
        rematched,
        message:
          done.kind === 'REFUSE'
            ? 'انسجّل الطلب مرتجع (رفض عند الاستلام) — لازم يوصل لشاشة المرتجعات.'
            : 'انسجّل الطلب تسليم جزئي — القطع الباقية لازم تنستلم بشاشة المرتجعات.',
      });
    } catch (e) {
      if (e instanceof ForceRefused) {
        // The press that was refused is on the record too (the transaction took its own rows back, so this is written outside it) —
        // except a press on an id that is nobody's: there is no order or statement of ours to write it against.
        if (e.code !== 'ORDER_NOT_FOUND' && e.code !== 'STATEMENT_NOT_FOUND') await logAudit({
          companyId, userId: user.id, action: FORCE_AUDIT.REFUSED_PRESS, entity: 'Order', entityId: p.orderId,
          newData: { statementId: p.statementId, kind: p.kind, code: e.code, reason: p.reason },
        });
        return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
      }
      throw e;
    }
  } catch (e) {
    return apiErrorResponse(e);
  }
}
