import type { Prisma } from '@prisma/client';
import type { db } from './db';
import { shadowOrderOf } from './erp/shadow';
import { shadowShelf } from './erp/shadow-shelf';
import { NO_MONEY_SETTLEMENT } from './legacy-closeout';
import { openRequestWhere } from './match-integrity';
import { onHandTotal } from './receiving';
import type { DeliveredLine } from './partial-delivery';
import type { WarehouseRef } from './warehouse-intake';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * «الاستلام كان غلط» — A FULL RETURN THE WAREHOUSE ALREADY RECEIVED, WHEN THE COMPANY SAYS PART OF IT WAS DELIVERED (the owner, 13/12; matching fix 4 of four).
 *
 * The returns desk counted the whole parcel back, so the order reads RETURNED, a receipt holds «received = expected», and a `RET-` batch per product put every
 * unit back on the shelf. The courier's statement then says a part was delivered and paid. Until now there was no road: «تراجع عن المرتجع» refuses a counted
 * return, and the recorder refuses an order that is not on the road. This reopens the order to the road in ONE operation the matching card presses (it runs
 * inside `partialFromMatching`'s transaction, under the statement's lock), and the ordinary recorder then writes the partial delivery as it always does:
 *
 *   THE ORDER    RETURNED → SHIPPED (the state the recorder settles), `returnedAt`/`returnReason` cleared, the settlement state back to «awaiting collection» (the
 *                receipt had written NOT_APPLICABLE), the version bumped — all in ONE claim conditional on the version read here. A second press finds it not
 *                RETURNED any more and is refused.
 *   THE SHELF    the units the customer kept (the lines' kept pieces, and every add-on, which travels with what is kept) leave the `RET-` batches the receipt made,
 *                through a REVERSING movement per batch (`RETURN`, negative, the same batch and warehouse; remaining −n, sold +n — the arithmetic of every draw-down).
 *                Nothing is deleted. A batch that already lost those units (sold on) refuses the whole thing: nothing is written, the sentence names the product.
 *                The pieces that really came back STAY on the shelf: that is what the desk counted and they are sound.
 *   THE RECEIPT  corrected, not removed: expected = received = what really came back (the lines' units less what was kept). Audited with both figures.
 *
 * It writes no money: no amount, wallet, commission or event. The commission the receipt reversed stays reversed (a partial delivery earns none until the
 * statement's close). It refuses — before any write — a receipt with a damaged or missing unit (that count is a person's, at the desk), a piece-by-piece product,
 * a line with variants, a country whose counters run in SHADOW, money on the order, an open cancel/postpone request, and a split that is not a partial one.
 */

export class ReceiptCorrectionRefused extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export const RECEIPT_CORRECTION_ACTION = 'RETURN_RECEIPT_CORRECTED';

export const RECEIPT_CORRECTION_AR = {
  notFound: 'الطلب غير موجود.',
  notReturned: 'الطلب مش مسجَّل «مرتجع» — ما في استلام نصلّحه.',
  noReceipt: 'ما في استلام مرتجع على هالطلب — استخدم «تراجع عن المرتجع».',
  money: 'على الطلب مبلغ مسجَّل أو تسوية — ما بنفتحه من هون.',
  openRequest: 'عالطلب طلب إلغاء أو تأجيل مفتوح — أجبه أولاً.',
  delivered: 'الطلب عليه تاريخ تسليم مسجَّل — ما بنفتحه من هون.',
  neverOnShelf: 'الطرد ما انسحب من المخزون أصلاً (ما في دفعات استلام) — ما في شي نصلّحه بالمخزون؛ استخدم «تراجع عن المرتجع».',
  mismatch: 'قطع الاستلام المسجّلة بالمخزون مش مطابقة لعدد الإيصال — راجع المخزون قبل التصحيح.',
  fee: 'الاستلام محمَّل عليه أجرة مرتجع للشركة — الأجرة بتتعدّل من شاشة المرتجعات أولاً.',
  again: 'الاستلام انصحّح من قبل على هالطلب — ما بنصحّحه مرتين.',
  warehouse: 'الاستلام كان بمستودع ما إلك صلاحية عليه — ما بتقدر تصحّحه.',
  notClean: 'الاستلام فيه قطع تالفة أو ناقصة — هالعدّ لشاشة المرتجعات، ما بنصلّحه من المطابقة.',
  variants: 'الطلب فيه بند بألوان/قياسات (variants) — تصحيح استلامه لسا مش متاح من المطابقة.',
  pieces: 'منتج الطلب بيُفحص بالقطعة — تصحيح استلامه لسا مش متاح من المطابقة.',
  shadow: 'عدّادات هالدولة بوضع التجربة (SHADOW) — تصحيح الاستلام لسا مش متاح لها.',
  notPartial: 'التصحيح بيشتغل على تسليم جزئي: لازم يكون في قطعة مسلَّمة وقطعة راجعة بالأقل.',
  moved: (name: string) => `القطع اللي بدنا ننزّلها من مخزون «${name}» انباعت جزء منها بعد الاستلام — ما بنقدر نرجّعها من هون.`,
  short: (name: string) => `سجلّ الاستلام ما فيه كمية كافية من «${name}» لتصحيحه — راجع المخزون.`,
  changed: 'تغيّر الطلب قبل لحظات — حدّث الصفحة وأعد المحاولة.',
  note: (reason: string) => `تصحيح استلام المرتجع: ${reason}`,
} as const;

export interface ReceiptCorrectionInput {
  scope: { companyId: string; storeId: string };
  user: { id: string; role: string };
  orderId: string;
  /** What the customer really kept, as the delivery form sends it — a line not named was not kept. */
  lines: DeliveredLine[];
  /** Already checked for the five-character rule by the door. */
  reason: string;
  /** The returns desk's own rule for a warehouse (`reachesWarehouse`): the shelf of a warehouse the person cannot reach is not touched from here. */
  mayUse: (w: WarehouseRef) => Promise<boolean>;
}

export interface ReceiptCorrectionDone {
  /** The receipt's figures before and after. */
  receipt: { from: number; to: number };
  /** Units that left the `RET-` batches (the kept pieces and the add-ons). */
  takenOff: number;
  /** How many reversing movements were written. */
  movements: number;
}

const NO_MONEY = NO_MONEY_SETTLEMENT as readonly string[];

export async function reopenReceivedReturn(tx: Tx, input: ReceiptCorrectionInput): Promise<ReceiptCorrectionDone> {
  const { scope, user } = input;
  const order = await tx.order.findFirst({
    where: { id: input.orderId, companyId: scope.companyId, storeId: scope.storeId },
    select: {
      id: true, orderNumber: true, shippingStatus: true, settlementStatus: true, collectedAmount: true, version: true, deliveredAt: true, customerId: true,
      returnReceipt: { select: { id: true, expectedQty: true, receivedQty: true, damagedQty: true, missingQty: true, courierFeeCharged: true } },
      items: {
        select: {
          id: true, productId: true, productName: true, quantity: true, freeQuantity: true, variantSummary: true, deliveredQty: true, returnedQty: true,
          product: { select: { pieceCorrection: true } },
        },
      },
      addOns: { select: { productId: true, productName: true, quantity: true } },
    },
  });
  if (!order) throw new ReceiptCorrectionRefused(404, 'NOT_FOUND', RECEIPT_CORRECTION_AR.notFound);
  if (order.shippingStatus !== 'RETURNED') throw new ReceiptCorrectionRefused(409, 'NOT_RETURNED', RECEIPT_CORRECTION_AR.notReturned);
  const receipt = order.returnReceipt;
  if (!receipt) throw new ReceiptCorrectionRefused(409, 'NO_RECEIPT', RECEIPT_CORRECTION_AR.noReceipt);
  if (order.collectedAmount != null || !NO_MONEY.includes(order.settlementStatus)) {
    throw new ReceiptCorrectionRefused(409, 'MONEY_RECORDED', RECEIPT_CORRECTION_AR.money);
  }
  if (receipt.damagedQty !== 0 || receipt.missingQty !== 0 || receipt.receivedQty !== receipt.expectedQty) {
    throw new ReceiptCorrectionRefused(409, 'RECEIPT_NOT_CLEAN', RECEIPT_CORRECTION_AR.notClean);
  }
  if (order.deliveredAt) throw new ReceiptCorrectionRefused(409, 'ALREADY_DELIVERED', RECEIPT_CORRECTION_AR.delivered);
  if (receipt.courierFeeCharged) throw new ReceiptCorrectionRefused(409, 'FEE_CHARGED', RECEIPT_CORRECTION_AR.fee);
  if (order.items.some((i) => i.variantSummary)) throw new ReceiptCorrectionRefused(409, 'VARIANTS', RECEIPT_CORRECTION_AR.variants);
  if (order.items.some((i) => i.product?.pieceCorrection)) throw new ReceiptCorrectionRefused(409, 'PIECES', RECEIPT_CORRECTION_AR.pieces);
  if (await shadowOrderOf(tx, order.id)) throw new ReceiptCorrectionRefused(409, 'SHADOW', RECEIPT_CORRECTION_AR.shadow);
  const open = await tx.orderChangeRequest.count({ where: { companyId: scope.companyId, orderId: order.id, ...openRequestWhere() } });
  if (open > 0) throw new ReceiptCorrectionRefused(409, 'OPEN_REQUEST', RECEIPT_CORRECTION_AR.openRequest);

  // WHAT THE CUSTOMER KEPT, per product — the lines as sent, and every add-on (it is kept with anything that is).
  const kept = new Map<string, number>();
  const names = new Map<string, string>();
  const given = new Map(input.lines.map((l) => [l.itemId, l.deliveredQty]));
  let keptLines = 0;
  let shippedLines = 0;
  for (const i of order.items) {
    const shipped = i.quantity + i.freeQuantity;
    const k = given.get(i.id) ?? 0;
    if (!Number.isInteger(k) || k < 0 || k > shipped) throw new ReceiptCorrectionRefused(400, 'QUANTITY_OUT_OF_RANGE', `الكمية المسلَّمة من ${i.productName} يجب أن تكون بين صفر و${shipped}`);
    keptLines += k;
    shippedLines += shipped;
    names.set(i.productId, i.productName);
    if (k > 0) kept.set(i.productId, (kept.get(i.productId) ?? 0) + k);
  }
  if (keptLines <= 0 || keptLines >= shippedLines) throw new ReceiptCorrectionRefused(409, 'NOT_PARTIAL', RECEIPT_CORRECTION_AR.notPartial);
  for (const a of order.addOns ?? []) {
    names.set(a.productId, a.productName);
    if (a.quantity > 0) kept.set(a.productId, (kept.get(a.productId) ?? 0) + a.quantity);
  }
  const comesBack = shippedLines - keptLines;

  // THE ONE CLAIM: still RETURNED, this version, no money — or somebody was here first and the whole thing rolls back.
  const claimed = await tx.order.updateMany({
    where: {
      id: order.id, companyId: scope.companyId, storeId: scope.storeId, version: order.version,
      shippingStatus: 'RETURNED', collectedAmount: null, settlementStatus: order.settlementStatus,
    },
    data: {
      shippingStatus: 'SHIPPED',
      status: 'SHIPPED',
      returnedAt: null,
      returnReason: null,
      settlementStatus: 'PENDING_COLLECTION',
      version: { increment: 1 },
    },
  });
  if (claimed.count !== 1) throw new ReceiptCorrectionRefused(409, 'CHANGED', RECEIPT_CORRECTION_AR.changed);
  // A return the DOOR recorded (nothing taken) wrote the lines' quantities and counted the customer as one who refused — exactly what `undoReturn` takes back,
  // and for the same reason: the recorder below writes them again from what was really kept.
  const doorWrote = order.items.filter((i) => i.deliveredQty !== null || i.returnedQty !== null).map((i) => i.id);
  if (doorWrote.length > 0) {
    await tx.orderItem.updateMany({ where: { orderId: order.id, id: { in: doorWrote } }, data: { deliveredQty: null, returnedQty: null } });
    await tx.customer.update({ where: { id: order.customerId }, data: { cancelledOrders: { decrement: 1 } } });
    await tx.customer.updateMany({ where: { id: order.customerId, cancelledOrders: { lt: 0 } }, data: { cancelledOrders: 0 } });
  }
  // The counters of a SHADOW country were refused above; for every other country this is one guarded read.
  await shadowShelf(tx as Prisma.TransactionClient, order.id);

  // THE SHELF: the kept units leave the batches the receipt made, by a reversing movement each. Oldest receipt line first.
  const received = await tx.inventoryMovement.findMany({
    // `productId` first: the ledger has no index on `referenceId`, and the order's own products narrow it by the (company, product) index.
    where: { companyId: scope.companyId, productId: { in: [...kept.keys()] }, referenceId: order.id, type: 'RETURN', quantity: { gt: 0 }, batchId: { not: null } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, productId: true, batchId: true, quantity: true, storeId: true, warehouseId: true },
  });
  if (received.length === 0) throw new ReceiptCorrectionRefused(409, 'NEVER_ON_SHELF', RECEIPT_CORRECTION_AR.neverOnShelf);
  if (received.reduce((n, m) => n + m.quantity, 0) !== receipt.receivedQty) throw new ReceiptCorrectionRefused(409, 'RECEIPT_STOCK_MISMATCH', RECEIPT_CORRECTION_AR.mismatch);
  // A correction already made leaves a negative RETURN line: never twice on one order.
  const undone = await tx.inventoryMovement.count({ where: { companyId: scope.companyId, productId: { in: [...kept.keys()] }, referenceId: order.id, type: 'RETURN', quantity: { lt: 0 } } });
  if (undone > 0) throw new ReceiptCorrectionRefused(409, 'ALREADY_CORRECTED', RECEIPT_CORRECTION_AR.again);
  // The returns desk's own rule for the warehouses the receipt landed in.
  const warehouseIds = [...new Set(received.map((m) => m.warehouseId).filter((x): x is string => !!x))];
  if (warehouseIds.length > 0) {
    const places = await tx.warehouse.findMany({ where: { id: { in: warehouseIds }, companyId: scope.companyId }, select: { id: true, companyId: true, countryId: true } });
    for (const place of places) {
      if (!(await input.mayUse(place))) throw new ReceiptCorrectionRefused(403, 'WAREHOUSE_FORBIDDEN', RECEIPT_CORRECTION_AR.warehouse);
    }
  }
  let takenOff = 0;
  let movements = 0;
  // Products and batches are taken in a fixed order (by id), so two presses — or the returns desk — cannot lock the same batches crosswise.
  const byProduct = new Map<string, typeof received>();
  for (const m of received) byProduct.set(m.productId, [...(byProduct.get(m.productId) ?? []), m]);
  for (const [productId, need] of [...kept].sort(([a], [b]) => a.localeCompare(b))) {
    const name = names.get(productId) ?? '';
    let left = need;
    for (const mv of (byProduct.get(productId) ?? []).sort((a, b) => String(a.batchId).localeCompare(String(b.batchId)))) {
      if (left <= 0) break;
      const take = Math.min(left, mv.quantity);
      const drawn = await tx.productionBatch.updateMany({
        where: { id: mv.batchId!, companyId: scope.companyId, quantityRemaining: { gte: take } },
        data: { quantityRemaining: { decrement: take }, quantitySold: { increment: take } },
      });
      if (drawn.count !== 1) throw new ReceiptCorrectionRefused(409, 'STOCK_MOVED_ON', RECEIPT_CORRECTION_AR.moved(name));
      await tx.inventoryMovement.create({
        data: {
          companyId: scope.companyId,
          storeId: mv.storeId,
          ...(mv.warehouseId ? { warehouseId: mv.warehouseId } : {}),
          productId,
          batchId: mv.batchId,
          type: 'RETURN',
          quantity: -take,
          balanceAfter: await onHandTotal(tx, scope.companyId, productId),
          referenceId: order.id,
          reason: `تصحيح استلام مرتجع ${order.orderNumber} — سُلِّم جزئياً: ${input.reason}`,
          createdById: user.id,
        },
      });
      left -= take;
      takenOff += take;
      movements += 1;
    }
    if (left > 0) throw new ReceiptCorrectionRefused(409, 'STOCK_SHORT', RECEIPT_CORRECTION_AR.short(name));
  }

  // THE RECEIPT: what really came back, not a removed row.
  const fixed = await tx.returnReceipt.updateMany({
    where: { id: receipt.id, orderId: order.id, receivedQty: receipt.receivedQty, damagedQty: 0, missingQty: 0 },
    data: { expectedQty: comesBack, receivedQty: comesBack, stockRestored: comesBack > 0 },
  });
  if (fixed.count !== 1) throw new ReceiptCorrectionRefused(409, 'CHANGED', RECEIPT_CORRECTION_AR.changed);

  const note = RECEIPT_CORRECTION_AR.note(input.reason);
  await tx.orderStatusLog.create({
    data: {
      companyId: scope.companyId, orderId: order.id, statusType: 'SHIPPING', previousValue: 'RETURNED', newValue: 'SHIPPED',
      changedById: user.id, changedByRole: user.role, note,
    },
  });
  await tx.orderActivity.create({
    data: {
      companyId: scope.companyId,
      orderId: order.id,
      userId: user.id,
      action: RECEIPT_CORRECTION_ACTION,
      previousStatus: 'RETURNED',
      newStatus: 'SHIPPED',
      metadata: JSON.stringify({ reason: input.reason, receipt: { from: receipt.receivedQty, to: comesBack }, takenOff, movements, kept: Object.fromEntries(kept) }),
    },
  });
  await tx.orderNote.create({
    data: {
      companyId: scope.companyId, orderId: order.id, authorId: user.id, kind: 'internal',
      body: `${note} — الاستلام صار ${comesBack} بدل ${receipt.receivedQty}، ونزّلنا ${takenOff} من المخزون (المسلَّم)`,
    },
  });
  return { receipt: { from: receipt.receivedQty, to: comesBack }, takenOff, movements };
}
