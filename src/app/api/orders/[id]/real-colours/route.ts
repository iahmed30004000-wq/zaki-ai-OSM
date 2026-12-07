import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can } from '@/lib/authorization';
import { ORDER_ACCESS_STATUS, assertOrderAccess, assertOrderReadable } from '@/lib/rbac';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { parcelLeftTheShelf } from '@/lib/stock-consumption';
import { recordedPieces } from '@/lib/piece-correction/pieces';
import { changePieces, loadPieceLine, pieceModeFor } from '@/lib/piece-correction/changes';
import { realColoursOpen } from '@/lib/piece-correction/real-colours';

/**
 * /api/orders/[id]/real-colours — «الألوان الحقيقية» (the owner, 7/12): correct the colours of an order's pieces WITHOUT a return.
 *
 *   GET  → { open, lines: [{ id, productName, units, recorded, combinations }] } — `open: false` hides the button.
 *   POST { itemId, units: [variantId…] } → piece i becomes units[i] (one combination per piece, paid pieces first).
 *
 * WHO — `orders.real_colours` (the owner by default; grantable). WHEN — only an order CONFIRMED on a day before the store's
 * cut-off (`Store.realColoursBefore`, empty = never), for a product whose switch is ON; the order has left (shipped or
 * delivered): an order still at the desk is changed by the ordinary door or a request. Same ledger logic as a correction at
 * the returns desk (`changePieces`): a delivered parcel's counts move (RECOLOUR), a parcel still on the books follows its rows.
 * NO FREE-PIECE CHECK (the owner's decision: the parcel has left); onHand never goes below zero, a negative FREE count comes
 * back as a warning. MONEY, QUANTITY AND PRICE ARE NOT TOUCHED. Every piece changed is an audit row.
 */
const body = z.object({
  itemId: z.string().trim().min(1).max(64),
  units: z.array(z.string().trim().min(1).max(64)).min(1).max(200),
});

const LEFT_STATUSES = ['PENDING'];

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId } = await requireContext();
    if (!can(user, 'orders.real_colours')) return NextResponse.json({ open: false, lines: [] });
    const access = await assertOrderReadable(id, user, { companyId, storeId }, 'orders.view');
    if (!access.allowed) return NextResponse.json({ error: 'الطلب غير موجود أو ليس بين يديك' }, { status: ORDER_ACCESS_STATUS[access.reason] });
    const order = await db.order.findFirst({
      where: { id, companyId },
      select: {
        id: true, confirmationStatus: true, confirmedAt: true, shippingStatus: true,
        store: { select: { realColoursBefore: true, country: { select: { timezone: true } } } },
        items: { select: { id: true, productId: true, productName: true, quantity: true, freeQuantity: true, product: { select: { pieceCorrection: true } } } },
      },
    });
    const open = !!order && order.confirmationStatus === 'CONFIRMED' && !LEFT_STATUSES.includes(order.shippingStatus) &&
      realColoursOpen({ cutoff: order.store?.realColoursBefore, confirmedAt: order.confirmedAt, timeZone: order.store?.country?.timezone ?? 'UTC' });
    if (!order || !open) return NextResponse.json({ open: false, lines: [] });
    const lines = [];
    for (const i of order.items) {
      const rows = await pieceModeFor(db, companyId, i);
      if (!rows) continue;
      const pieces = await db.orderItemVariant.findMany({
        where: { orderItemId: i.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { variantId: true, label: true, quantity: true, freeQuantity: true, priceDelta: true },
      });
      lines.push({
        id: i.id, productName: i.productName, units: i.quantity + i.freeQuantity,
        recorded: recordedPieces(pieces, { paid: i.quantity, gift: i.freeQuantity }).map((p) => ({ variantId: p.variantId, label: p.label })),
        combinations: rows.map((r) => ({ id: r.id, label: r.label })),
      });
    }
    return NextResponse.json({ open: lines.length > 0, lines });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId } = await requireContext();
    if (!can(user, 'orders.real_colours')) {
      return NextResponse.json({ error: 'تصحيح الألوان الحقيقية ليس من صلاحيّاتك.', code: 'REAL_COLOURS_FORBIDDEN' }, { status: 403 });
    }
    const access = await assertOrderAccess(id, user, { companyId, storeId }, 'orders.view');
    if (!access.allowed) return NextResponse.json({ error: 'الطلب غير موجود أو ليس بين يديك' }, { status: ORDER_ACCESS_STATUS[access.reason] });
    const parsed = body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'بيانات غير صالحة' }, { status: 400 });

    const loaded = await loadPieceLine(db, { companyId, orderId: id, itemId: parsed.data.itemId });
    if (!loaded) return NextResponse.json({ error: 'السطر غير موجود' }, { status: 404 });
    const { order, item } = loaded;
    const gone = (code: string, error: string, status = 409) => NextResponse.json({ error, errorAr: error, code }, { status });
    if (order.confirmationStatus !== 'CONFIRMED') return gone('NOT_CONFIRMED', 'الطلب غير مؤكّد.');
    if (!realColoursOpen({ cutoff: order.store?.realColoursBefore, confirmedAt: order.confirmedAt, timeZone: order.store?.country?.timezone ?? 'UTC' })) {
      return gone('REAL_COLOURS_CLOSED', 'هذا الطلب خارج تاريخ «الألوان الحقيقية».');
    }
    if (LEFT_STATUSES.includes(order.shippingStatus)) return gone('NOT_SHIPPED', 'الطلب لسه ما خرج — عدّله من الطلب أو بطلب تعديل.');
    const rows = await pieceModeFor(db, companyId, item);
    if (!rows) return gone('NOT_PIECE_MODE', 'هذا المنتج ما عليه تصحيح بالقطعة.');
    const units = item.quantity + item.freeQuantity;
    if (parsed.data.units.length !== units) return gone('PIECES_MISMATCH', `لازم تحدد لون كل القطع (${units}).`, 400);
    const ids = new Set(rows.map((r) => r.id));
    if (parsed.data.units.some((u) => !ids.has(u))) return gone('PIECE_NOT_AVAILABLE', 'أحد الألوان المختارة غير متاح لهذا المنتج.', 400);

    const result = await db.$transaction(async (tx) => {
      const consumed = await parcelLeftTheShelf(tx, { orderId: order.id, companyId });
      const done = await changePieces(tx, {
        who: { companyId, storeId: order.storeId, userId: user.id, orderId: order.id },
        orderNumber: order.orderNumber, item, assigned: parsed.data.units, rows, source: 'REAL_COLOURS', consumed,
      });
      if (done.changes.length > 0) {
        await tx.orderActivity.create({
          data: { companyId, orderId: order.id, userId: user.id, action: 'ORDER_PIECES_REAL_COLOURS', metadata: JSON.stringify({ pieces: done.changes.length, consumed }) },
        });
      }
      return done;
    });
    if (result.changes.length > 0) {
      await logAudit({
        companyId, userId: user.id, action: 'ORDER_PIECES_REAL_COLOURS', entity: 'Order', entityId: order.id,
        newData: { changed: result.changes.map((c) => ({ pieceNo: c.pieceNo, from: c.fromLabel, to: c.toLabel })) },
      });
    }
    return NextResponse.json({ ok: true, changed: result.changes.length, freeNegative: result.freeNegative });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
