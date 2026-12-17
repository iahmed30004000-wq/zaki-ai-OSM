import type { Prisma } from '@prisma/client';

/**
 * «حذف المنتج» — WHAT KEEPS A PRODUCT IN THE BOOKS (F-22, A-055; D-17 option «أ», the safest, while the owner has not answered).
 *
 * A product that entered the books is switched to «غير نشط», never deleted. These are the rows that say it entered them —
 * each either refuses the delete in the database (RESTRICT) or would be silently taken WITH the product (CASCADE / SET NULL),
 * and each is history, not a setting:
 *
 *   HEAD_ORDER        `orders.productId`                    CASCADE — whole orders would go with the product
 *   ORDER_LINE        `order_items.productId`               RESTRICT — the database refuses (P2003)
 *   ADD_ON            `order_add_ons.productId`             CASCADE — a paid add-on line would leave its order
 *   BATCH             `production_batches.productId`        CASCADE — the pieces themselves (and their costs)
 *   MOVEMENT          `inventory_movements.productId`       CASCADE — the stock ledger
 *   VARIANT_STOCK     `product_variants.onHand` ≠ 0         CASCADE — pieces counted on its colours/sizes (a place count,
 *                                                                     `product_variant_stock.onHand`, sums into it)
 *   VARIANT_MOVEMENT  `variant_stock_movements` (by variant) CASCADE through `product_variants` — the combinations' ledger
 *   TRANSFER          `stock_transfer_lines.productId`      CASCADE · `.toProductId` SET NULL — a transfer document's line, or its target
 *   EXIT              `stock_exit_lines.productId`          CASCADE — an exit document's line
 *   COUNT             `stock_count_lines.productId`         CASCADE — a stocktake document's line
 *   TELEGRAM_UPSELL   `telegram_upsell_products.productId`  RESTRICT — the database refuses (P2003, RV1910)
 *
 * What is NOT counted, on purpose, is pinned against the schema with its reason in
 * `src/app/api/products/the-product-traces-follow-the-schema.test.ts`: a new relation to Product or ProductVariant fails
 * there until it is put in one list or the other.
 *
 * THE RACE. Before any count, the product row and its combinations are locked `FOR UPDATE`. A writer that adds a row
 * pointing at them (a batch, an order line, a ledger line, a colour-ledger line — which takes KEY SHARE on the VARIANT, not
 * on the product) waits for this transaction, and after the delete the database refuses it. So nothing can slip in between
 * the count and the delete. A writer already in flight holds KEY SHARE, so the lock waits for it to commit, and each count
 * — a fresh snapshot per statement under READ COMMITTED — then sees its row.
 *
 * Each count stops at the first row (`take: 1`) — a yes/no per trace, all of them asked, so the sentence names every trace.
 * Counts are by `(companyId, productId)`, the tables' index where they have one; the product is the company's, so are its rows.
 */

export type ProductTrace =
  | 'HEAD_ORDER'
  | 'ORDER_LINE'
  | 'ADD_ON'
  | 'BATCH'
  | 'MOVEMENT'
  | 'VARIANT_STOCK'
  | 'VARIANT_MOVEMENT'
  | 'TRANSFER'
  | 'EXIT'
  | 'COUNT'
  | 'TELEGRAM_UPSELL';

/** The words of each book trace, in the order the sentence reads them. The Telegram name has a sentence of its own. */
const TRACE_AR: Record<Exclude<ProductTrace, 'TELEGRAM_UPSELL'>, string> = {
  HEAD_ORDER: 'طلبات هو منتجها الأساسي',
  ORDER_LINE: 'سطور في طلبات',
  ADD_ON: 'إضافات على طلبات',
  BATCH: 'دفعات مخزون',
  MOVEMENT: 'حركات في سجل المخزون',
  VARIANT_STOCK: 'قطع بالألوان/المقاسات',
  VARIANT_MOVEMENT: 'حركات في مخزون خياراته',
  TRANSFER: 'سطور في سندات نقل',
  EXIT: 'سطور في سندات إخراج',
  COUNT: 'سطور في سندات جرد',
};

const INSTEAD_AR = 'غيّر حالته إلى «غير نشط» بدلاً من الحذف.';
const TELEGRAM_AR = 'مربوط باسم بيع إضافي بتيليجرام — شيله من هناك أو خلّيه «غير نشط».';

/** The database refused a tie the count does not know (P2003): nothing was deleted, no picture was touched. */
export const PRODUCT_TIED_AR = `لا يمكن حذف هذا المنتج: ما زالت سجلات أخرى مرتبطة به، ولم يُحذف شيء ولم تُمسّ صوره. ${INSTEAD_AR}`;

/**
 * «لا يمكن حذف هذا المنتج لأنه دخل الدفاتر: له دفعات مخزون، حركات في سجل المخزون. غيّر حالته…»; a product held only by a
 * Telegram upsell name gets that name's own sentence (removing the name there is a way out; a book trace has none).
 */
export function productInTheBooksAr(traces: readonly ProductTrace[]): string {
  const words = (Object.keys(TRACE_AR) as (keyof typeof TRACE_AR)[]).filter((t) => traces.includes(t)).map((t) => TRACE_AR[t]);
  const telegram = traces.includes('TELEGRAM_UPSELL');
  if (words.length === 0) return `لا يمكن حذف هذا المنتج: ${TELEGRAM_AR}`;
  const also = telegram ? ' وهو كمان مربوط باسم بيع إضافي بتيليجرام.' : '';
  return `لا يمكن حذف هذا المنتج لأنه دخل الدفاتر: له ${words.join('، ')}.${also} ${INSTEAD_AR}`;
}

/**
 * Every trace this product holds, in a fixed order; empty = it may be deleted. Call it inside the delete's transaction:
 * its FIRST statements lock the product and its combinations (see «THE RACE» above), then it asks each trace once.
 */
export async function productTraces(tx: Prisma.TransactionClient, companyId: string, productId: string): Promise<ProductTrace[]> {
  await tx.$queryRaw`SELECT id FROM products WHERE id = ${productId} AND "companyId" = ${companyId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM product_variants WHERE "productId" = ${productId} AND "companyId" = ${companyId} FOR UPDATE`;

  const one = { take: 1 } as const;
  const asked: [ProductTrace, number][] = [
    ['HEAD_ORDER', await tx.order.count({ where: { companyId, productId }, ...one })],
    ['ORDER_LINE', await tx.orderItem.count({ where: { companyId, productId }, ...one })],
    ['ADD_ON', await tx.orderAddOn.count({ where: { companyId, productId }, ...one })],
    ['BATCH', await tx.productionBatch.count({ where: { companyId, productId }, ...one })],
    ['MOVEMENT', await tx.inventoryMovement.count({ where: { companyId, productId }, ...one })],
    ['VARIANT_STOCK', await tx.productVariant.count({ where: { companyId, productId, onHand: { not: 0 } }, ...one })],
    ['VARIANT_MOVEMENT', await tx.variantStockMovement.count({ where: { companyId, variant: { companyId, productId } }, ...one })],
    ['TRANSFER', await tx.stockTransferLine.count({ where: { OR: [{ productId }, { toProductId: productId }] }, ...one })],
    ['EXIT', await tx.stockExitLine.count({ where: { productId }, ...one })],
    ['COUNT', await tx.stockCountLine.count({ where: { productId }, ...one })],
    ['TELEGRAM_UPSELL', await tx.telegramUpsellProduct.count({ where: { productId }, ...one })],
  ];
  return asked.filter(([, n]) => n > 0).map(([t]) => t);
}
