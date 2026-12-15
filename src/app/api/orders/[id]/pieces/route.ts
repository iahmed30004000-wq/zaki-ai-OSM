import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { readStaffVariantsView } from '@/lib/piece-correction/picker';
import { requireContext } from '@/lib/geo-context';
import { ORDER_ACCESS_STATUS, assertOrderAccess, assertOrderReadable } from '@/lib/rbac';
import { ORDER_WORK_DOOR } from '@/lib/order-work-door';
import { authorize, can } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { orderSeal } from '@/lib/order-seal';
import { logAudit } from '@/lib/audit';
import { assignAll } from '@/lib/piece-correction/pieces';
import { logCorrections, readLinePieces } from '@/lib/piece-correction/rows';
import {
  activeVariants,
  checkUnits,
  freeOfVariants,
  parseVariantOptions,
  readVariantsView,
  unitsOfGroups,
  variantSummary,
  writeLineVariants,
} from '@/lib/product-variants';

/**
 * /api/orders/[id]/pieces — THE SIZE AND COLOUR OF EVERY PIECE, set by the team (product variants, the owner 2026-11-18).
 *
 *   GET → { lines: [{ id, productName, quantity, freeQuantity, units, variants }] } — the lines of products with variants.
 *   PUT { itemId, units: [variantId…] } → records one combination per piece of that line (paid pieces first, then gifts).
 *
 * The door for an order that came without a choice per piece (an older page, an abandoned cart, a lines edit that
 * changed the units), and for a customer who changes a size on the call. It writes the pieces only: THE MONEY IS NOT
 * TOUCHED. If the new pieces carry a different price difference, the screen says so and the price is changed where a
 * price is always changed — the lines edit. A sealed parcel (printed, handed over, shipped) is not changed here.
 *
 * Stock: a combination must still have the pieces free (what other orders hold excluded); this order's own hold is
 * left out of the count, so changing «L» for «L» never refuses itself.
 */
const body = z.object({
  itemId: z.string().trim().min(1).max(64),
  units: z.array(z.string().trim().min(1).max(64)).min(1).max(200),
});

/** The free pieces of every active combination of a product, by combination id. */
async function freeCountsOf(companyId: string, product: { id: string; storeId: string | null }) {
  const rows = await activeVariants(db, companyId, product.id);
  const free = await freeOfVariants(db, { companyId, productId: product.id, rows, storeId: product.storeId });
  return Object.fromEntries(rows.map((r) => [r.id, free.get(r.id) ?? 0]));
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId } = await requireContext();
    // The order window's own read rule — open to the order she holds (order-work-door.ts), as the timeline is.
    const access = await assertOrderReadable(id, user, { companyId, storeId }, ORDER_WORK_DOOR);
    if (!access.allowed) return NextResponse.json({ error: 'الطلب غير موجود أو ليس بين يديك' }, { status: ORDER_ACCESS_STATUS[access.reason] });

    const items = await db.orderItem.findMany({
      where: { orderId: id, companyId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        productName: true,
        quantity: true,
        freeQuantity: true,
        variantSummary: true,
        product: { select: { id: true, storeId: true, variantOptions: true, pieceCorrection: true } },
        variants: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { variantId: true, label: true, quantity: true, freeQuantity: true } },
      },
    });
    const lines = [];
    for (const i of items) {
      if (parseVariantOptions(i.product.variantOptions).length === 0) continue;
      lines.push({
        id: i.id,
        productName: i.productName,
        quantity: i.quantity,
        freeQuantity: i.freeQuantity,
        variantSummary: i.variantSummary,
        units: unitsOfGroups(i.variants),
        // 8/12 — a product with «تصحيح الألوان والمرتجع بالقطعة» ON: no 0-free combination in the picker (except what the line already
        // carries), each with its free count. OFF = the view this door has always sent.
        // card v2 (Part 5): the free pieces of EVERY combination, for the card's «نفد» and the count beside each value — the shelf of this store's warehouse minus what other orders hold.
        // Additive: a screen that does not read it sees the door it always saw.
        free: await freeCountsOf(companyId, i.product),
        variants: i.product.pieceCorrection
          ? await readStaffVariantsView(db, companyId, i.product, i.variants.map((v) => v.variantId).filter((x): x is string => !!x))
          : await readVariantsView(db, companyId, i.product, false),
      });
    }
    return NextResponse.json({ lines });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId } = await requireContext();
    const access = await assertOrderAccess(id, user, { companyId, storeId }, 'orders.view');
    if (!access.allowed) return NextResponse.json({ error: 'الطلب غير موجود أو ليس بين يديك' }, { status: ORDER_ACCESS_STATUS[access.reason] });
    if (!authorize(user, 'orders.edit', access.order).allowed) {
      return NextResponse.json({ error: 'تعديل الطلب ليس من صلاحيّاتك.', code: 'EDIT_FORBIDDEN' }, { status: 403 });
    }

    const parsed = body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'بيانات غير صالحة' }, { status: 400 });
    const { itemId, units } = parsed.data;

    const order = await db.order.findFirst({
      where: { id, companyId },
      select: {
        id: true, storeId: true, confirmationStatus: true, shippingStatus: true, shippedAt: true, labelPrintedAt: true,
        shippingBatch: { select: { status: true, batchNumber: true } },
      },
    });
    if (!order) return NextResponse.json({ error: 'الطلب غير موجود' }, { status: 404 });
    if (order.confirmationStatus === 'CANCELLED' || order.confirmationStatus === 'REJECTED') {
      return NextResponse.json({ error: 'الطلب ملغى أو مرفوض.', code: 'ORDER_ENDED' }, { status: 409 });
    }
    const seal = orderSeal({ shippingBatch: order.shippingBatch, shippingStatus: order.shippingStatus, shippedAt: order.shippedAt, labelPrintedAt: order.labelPrintedAt });
    if (seal.sealed) return NextResponse.json({ error: 'الطرد طُبع أو خرج — القطع ما بتتغيّر من هون.', code: 'ORDER_SEALED' }, { status: 409 });

    const item = await db.orderItem.findFirst({
      where: { id: itemId, orderId: id, companyId },
      select: { id: true, productId: true, quantity: true, freeQuantity: true, variantSummary: true, product: { select: { id: true, variantOptions: true, pieceCorrection: true } } },
    });
    if (!item) return NextResponse.json({ error: 'السطر غير موجود' }, { status: 404 });
    const options = parseVariantOptions(item.product.variantOptions);
    if (options.length === 0) return NextResponse.json({ error: 'هذا المنتج بلا مقاسات أو ألوان.', code: 'NO_VARIANTS' }, { status: 400 });

    /*
     * 7/12 («تصحيح الألوان والمرتجع بالقطعة»): for a product whose switch is ON, a colour is not changed directly once the order is
     * confirmed. She files a request (`/piece-requests`); the owner (`orders.piece_decide`) decides it — or changes the piece here
     * himself, and that change is audited piece by piece. Before the yes, and for every product with the switch OFF, this door is
     * the one it always was.
     */
    const afterTheYes = item.product.pieceCorrection === true && order.confirmationStatus === 'CONFIRMED';
    if (afterTheYes && !can(user, 'orders.piece_decide')) {
      return NextResponse.json(
        { error: 'الطلب مؤكّد — تعديل لون القطعة بيصير بطلب يوافق عليه المالك.', errorAr: 'الطلب مؤكّد — تعديل لون القطعة بيصير بطلب يوافق عليه المالك.', code: 'PIECE_CHANGE_NEEDS_REQUEST' },
        { status: 409 }
      );
    }
    const rows = await activeVariants(db, companyId, item.productId);
    const free = await freeOfVariants(db, { companyId, productId: item.productId, rows, exceptOrderId: id, storeId: order.storeId });
    const checked = checkUnits({ options, rows, free, units, paid: item.quantity, gift: item.freeQuantity });
    if (!checked.ok) return NextResponse.json({ error: Object.values(checked.fieldErrors)[0], fieldErrors: checked.fieldErrors }, { status: 400 });

    const before = item.variantSummary;
    await db.$transaction(async (tx) => {
      // 7/12: the owner's direct change after the yes is audited per piece (who, when, from → to) — read BEFORE the rows are rewritten.
      const recorded = afterTheYes ? await readLinePieces(tx, item) : null;
      await writeLineVariants(tx, { companyId, orderId: id, orderItemId: item.id, productId: item.productId, groups: checked.groups });
      if (recorded) {
        const labelOf = (vid: string) => rows.find((r) => r.id === vid)?.label ?? vid;
        const { changes } = assignAll(recorded, unitsOfGroups(checked.groups).map((u) => u.variantId), labelOf);
        await logCorrections(tx, { companyId, orderId: id, orderItemId: item.id, productId: item.productId, changes, source: 'DIRECT', userId: user.id });
      }
      await tx.orderActivity.create({
        data: {
          companyId, orderId: id, userId: user.id, action: 'ORDER_PIECES_SET',
          metadata: JSON.stringify({ from: before, to: variantSummary(checked.groups), variantDelta: checked.delta }),
        },
      });
    });
    await logAudit({
      companyId, userId: user.id, action: 'ORDER_PIECES_SET', entity: 'Order', entityId: id,
      previousData: { pieces: before }, newData: { pieces: variantSummary(checked.groups) },
    });
    return NextResponse.json({ ok: true, variantSummary: variantSummary(checked.groups), variantDelta: checked.delta });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
