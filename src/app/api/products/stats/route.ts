import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { getPermissionScope } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { maySeeCost } from '@/lib/cost-visibility';
import { mayReadInsights } from '@/lib/insights-key';
import { productCosts, type ProductCost } from '@/lib/product-cost';
import { fixedCostsOf, withFixedCost } from '@/lib/product-fixed-cost';
import { summariseProducts } from '@/lib/product-stats';
import { productScopeWhere } from '@/lib/product-scope';
import { deliveredUnitsByProduct } from '@/lib/product-sold';
import { LIST_READ, readPageBuckets } from '@/lib/stock-buckets-page';

/**
 * GET /api/products/stats — the figures above the products list and the units in its «المبيعات» column.
 *
 * `lib/product-stats.ts` says what each figure is and why the column could not keep reading the batch counter. This is
 * the read that feeds it, and it is a SEPARATE door from `GET /api/products` for the reason `/grades` is: that list is
 * read by the product picker on every order form and by `useProducts` on several screens, and a join over every order
 * line hung off it would make every order form wait for a report. Names stay there, fast and open; the numbers live here.
 *
 * THE SAME CATALOGUE AS THE LIST, TO THE LETTER. The `where` below is the list's own — the store when one is selected,
 * the company when none is, and the CATEGORY / SPECIFIC grants as filters — so «١١٤ منتجاً» above the table and the rows
 * under it can never be two different catalogues. The gate is the list's gate: `products.view`.
 *
 * WHAT IS SENT, AND WHAT IS NOT. Units and counts go to everyone who may see the catalogue — the list already prints the
 * stock beside every name. The VALUE of the stock is what the goods cost, so it is sent only to a caller who may see cost
 * (`maySeeCost`), and is ABSENT for the rest: a zero is the claim «this stock cost nothing».
 *
 * THE UNITS ARE COUNTED IN THE DATABASE, not in JavaScript: two `groupBy`s over the order lines of delivered orders,
 * one row per product coming back whatever the shop has traded. The lines the door settled (`deliveredQty` set) count by
 * what the customer kept; the lines it did not count `quantity + freeQuantity`.
 *
 * WHERE THE PIECES ARE (`stock`, the owner's model of 13/12). The batches' units (`unitsOnHand`) include what the courier holds,
 * so the list said «284» for a hoodie whose shelf held 208. Per product, and in the cards, this door now also says how many are
 * IN THE BUILDING (بالمستودع) and how many are WITH THE COURIER (مشحون, «راجع» included) — read by `lib/stock-buckets-page.ts`
 * in one read-only snapshot, for the catalogue's products in the same round as the rest. They are left OUT (absent, never zero)
 * when that read fails, and everything else still answers. Their audience is the catalogue's own (`products.view`), exactly like the
 * units already beside every name — NOT `inventory.view`, the key of the product's own stock door. They travel with `unitsSold`;
 * the cards (`totals`) stay behind `insights.view`. Whether the courier's share should wait for the stock key too is the owner's
 * call (BACKLOG STK-26).
 */
export async function GET() {
  try {
    const { user, companyId, storeId } = await requireContext();

    const scope = getPermissionScope(user, 'products.view');
    if (!scope) {
      // In Arabic in BOTH fields: a new door adds no English refusal (`arabic-refusals.test.ts` only lets that number fall).
      return NextResponse.json(
        { error: 'لا تملك صلاحية عرض المنتجات.', errorAr: 'لا تملك صلاحية عرض المنتجات.' },
        { status: 403 }
      );
    }

    // The list's own rule, from the one function both read (RV86) — not a third copy of it.
    const where = productScopeWhere(scope, companyId, storeId);

    const products = await db.product.findMany({ where, select: { id: true, status: true, categoryId: true } });
    const ids = products.map((p) => p.id);
    const showCost = maySeeCost(user);

    // «Sold» has one home (lib/product-sold.ts): the list door and the product page say the same number.
    const [costs, unitsSold, fixedOf, buckets] = await Promise.all([
      ids.length === 0 ? Promise.resolve(new Map<string, ProductCost>()) : productCosts(db, companyId, ids),
      deliveredUnitsByProduct(db, { companyId, storeId, productIds: ids }),
      // Only read for those who may see a cost; a product with a fixed figure is worth what is on hand times it.
      showCost ? fixedCostsOf(db, companyId, ids) : Promise.resolve(new Map<string, number>()),
      // Where the pieces are: `null` (could not be read) leaves the key out and nothing else changes.
      readPageBuckets(db, { companyId, productIds: ids, options: LIST_READ }),
    ]);

    const answer = summariseProducts({
      products,
      onHand: new Map([...costs].map(([id, c]) => [id, c.onHand])),
      stockValue: showCost ? new Map([...costs].map(([id, c]) => [id, withFixedCost(c, fixedOf.get(id)).stockValue])) : null,
      unitsSold,
      buckets,
    });

    // THE CARDS ABOVE THE LIST (`totals`, `top`) ARE SMART CARDS (PR-10): ABSENT, not zero, without `insights.view`. The units
    // in each row's «المبيعات» and «المخزون» columns are the catalogue's own figures — they stay for everybody who may see the catalogue.
    return NextResponse.json(
      mayReadInsights(user) ? answer : { unitsSold: answer.unitsSold, ...(answer.stock ? { stock: answer.stock } : {}) }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
