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
 *   VARIANT_MOVEMENT  `variant_stock_movements` (by variant) CASCADE through `product_variants` — the combinations' ledger
 *   TRANSFER          `stock_transfer_lines.productId`      CASCADE · `.toProductId` SET NULL — a transfer document's line, or its target
 *   EXIT              `stock_exit_lines.productId`          CASCADE — an exit document's line
 *   COUNT             `stock_count_lines.productId`         CASCADE — a stocktake document's line
 *   TELEGRAM_UPSELL   `telegram_upsell_products.productId`  RESTRICT — the database refuses (P2003, RV1910)
 *
 * What is NOT counted, on purpose — settings and pages that belong to the product and go with it, holding no book entry:
 * images (removed by the door after the row), offers (an order that used one holds the product as a head or a line, counted
 * above), the fixed cost, reviews, the variants themselves, twin links, recommendations, the verify page. Landing pages,
 * campaigns and abandoned carts keep their rows (SET NULL).
 *
 * Read inside the delete's own transaction, before the delete: a refusal touches nothing. Counts by `(companyId, productId)`
 * where that is the table's index; the product is the company's, so its rows are too.
 */

export type ProductTrace =
  | 'HEAD_ORDER'
  | 'ORDER_LINE'
  | 'ADD_ON'
  | 'BATCH'
  | 'MOVEMENT'
  | 'VARIANT_MOVEMENT'
  | 'TRANSFER'
  | 'EXIT'
  | 'COUNT'
  | 'TELEGRAM_UPSELL';

/** The words of each trace, in the order the sentence reads them. */
const TRACE_AR: Record<ProductTrace, string> = {
  HEAD_ORDER: 'طلبات هو منتجها الأساسي',
  ORDER_LINE: 'سطور في طلبات',
  ADD_ON: 'إضافات على طلبات',
  BATCH: 'دفعات مخزون',
  MOVEMENT: 'حركات في سجل المخزون',
  VARIANT_MOVEMENT: 'حركات في مخزون خياراته',
  TRANSFER: 'سطور في سندات نقل',
  EXIT: 'سطور في سندات إخراج',
  COUNT: 'سطور في سندات جرد',
  TELEGRAM_UPSELL: 'أسماء بيع إضافي في تيليجرام',
};

const INSTEAD_AR = 'غيّر حالته إلى «غير نشط» بدلاً من الحذف.';

/** The database refused a tie the count does not know (P2003): nothing was deleted, no picture was touched. */
export const PRODUCT_TIED_AR = `لا يمكن حذف هذا المنتج: ما زالت سجلات أخرى مرتبطة به، ولم يُحذف شيء ولم تُمسّ صوره. ${INSTEAD_AR}`;

/** «لا يمكن حذف هذا المنتج لأنه دخل الدفاتر: له دفعات مخزون، حركات في سجل المخزون. غيّر حالته…» */
export function productInTheBooksAr(traces: readonly ProductTrace[]): string {
  const words = (Object.keys(TRACE_AR) as ProductTrace[]).filter((t) => traces.includes(t)).map((t) => TRACE_AR[t]);
  return `لا يمكن حذف هذا المنتج لأنه دخل الدفاتر: له ${words.join('، ')}. ${INSTEAD_AR}`;
}

/** Every trace this product holds, in a fixed order; empty = it may be deleted. Call it inside the delete's transaction. */
export async function productTraces(tx: Prisma.TransactionClient, companyId: string, productId: string): Promise<ProductTrace[]> {
  const counts: [ProductTrace, number][] = [
    ['HEAD_ORDER', await tx.order.count({ where: { companyId, productId } })],
    ['ORDER_LINE', await tx.orderItem.count({ where: { companyId, productId } })],
    ['ADD_ON', await tx.orderAddOn.count({ where: { productId } })],
    ['BATCH', await tx.productionBatch.count({ where: { companyId, productId } })],
    ['MOVEMENT', await tx.inventoryMovement.count({ where: { companyId, productId } })],
    ['VARIANT_MOVEMENT', await tx.variantStockMovement.count({ where: { companyId, variant: { productId } } })],
    ['TRANSFER', await tx.stockTransferLine.count({ where: { OR: [{ productId }, { toProductId: productId }] } })],
    ['EXIT', await tx.stockExitLine.count({ where: { productId } })],
    ['COUNT', await tx.stockCountLine.count({ where: { productId } })],
    ['TELEGRAM_UPSELL', await tx.telegramUpsellProduct.count({ where: { productId } })],
  ];
  return counts.filter(([, n]) => n > 0).map(([t]) => t);
}
