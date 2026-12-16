import type { db as Db } from './db';

/**
 * «المنتج» — THE PRODUCTS A SHIPPING DESK MAY FILTER BY (the owner, 16/12: «فلتر المنتج» on «متابعة الشحن» and «المرتجعات»).
 *
 * The store's own catalogue, as a name and a code to choose by — nothing more. `/api/products` is not used: it asks
 * `products.view` (which a follow-up agent or a returns clerk need not hold) and it sends prices and offers, which a desk
 * that only narrows a list must not receive. Each desk's door asks its OWN key (`ops.track`, `ops.returns`) and calls this.
 *
 * Scoped to the company AND the store at the top of the question: another store's product is never offered, and an id
 * from it typed into the address finds nothing either, because every list ANDs its filter onto the same scope. Every
 * product of the store is offered, a stopped one included — the parcels on the road were sold before it stopped.
 * Read only: no money, no stock, no customer.
 */

/** Far above any store's catalogue (measured: 114); the picker searches the list in the browser. */
export const PRODUCT_CHOICES_CAP = 2000;

export interface ProductChoice {
  id: string;
  name: string;
  sku: string | null;
}

type Client = Pick<typeof Db, 'product'>;

export async function storeProductChoices(db: Client, scope: { companyId: string; storeId: string }): Promise<ProductChoice[]> {
  return db.product.findMany({
    where: { companyId: scope.companyId, storeId: scope.storeId },
    select: { id: true, name: true, sku: true },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    take: PRODUCT_CHOICES_CAP,
  });
}
