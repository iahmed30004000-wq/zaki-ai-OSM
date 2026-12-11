import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { V1_CODE, V1Fault } from '@/lib/v1/door';
import { writeFixedCost } from '@/lib/product-fixed-cost';
import { idsOf, type WriteAnswer } from './write-door';

/**
 * `PUT /api/v1/erp/reference-costs` — the ERP sets the one cost figure of each product (step S25, 02 §5.7 and §10.2).
 *
 * It writes through THE writer that the products screen already uses (`product-fixed-cost.ts › writeFixedCost`), so the figure, the audit row (before and after) and the
 * orders that read it (`unitCostsOf`) are the ones that exist today; the audit row says `via: erp`. It rewrites no order.
 *
 * All or none: a product that is not the company's, a product with no store, a currency that is not the store's own (no conversion happens here — the ERP converts at
 * its day's rate and sends the store's currency), or an amount that is not a plain non-negative decimal refuses the whole call (422), naming the ERP's own product ids.
 * The amount travels as text and is rounded to the four decimals the figure is kept in. The same figure again writes nothing.
 */

const MAX_COST = 10_000_000;

export const referenceCostsBody = z.object({
  items: z
    .array(
      z.object({
        product_id: z.string().min(1).max(100),
        amount: z.string().regex(/^\d{1,9}(\.\d{1,12})?$/),
        currency: z.string().regex(/^[A-Z]{3,5}$/),
      })
    )
    .max(1000),
});
export type ReferenceCostsBody = z.infer<typeof referenceCostsBody>;

const refuse = (reason: string, details: Record<string, unknown>) => new V1Fault(422, V1_CODE.VALIDATION_FAILED, reason, details);

export async function setReferenceCosts(companyId: string, body: ReferenceCostsBody): Promise<WriteAnswer> {
  const ids = body.items.map((i) => i.product_id);
  if (new Set(ids).size !== ids.length) throw refuse('A product is named twice', { product_ids: idsOf(ids.filter((p, i) => ids.indexOf(p) !== i)) });

  const products = await db.product.findMany({
    where: { companyId, id: { in: ids } },
    select: { id: true, storeId: true, store: { select: { country: { select: { currencyCode: true } } } } },
  });
  const unknown = ids.filter((p) => !products.some((x) => x.id === p));
  if (unknown.length > 0) throw refuse('A product is not known to the order system', { product_ids: idsOf(unknown) });

  const figures = body.items.map((item) => {
    const p = products.find((x) => x.id === item.product_id)!;
    const amount = new Prisma.Decimal(item.amount).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
    return { item, p, amount, currency: p.store?.country.currencyCode ?? null };
  });
  const noStore = figures.filter((f) => f.currency === null).map((f) => f.item.product_id);
  if (noStore.length > 0) throw refuse('A product has no store, so no currency to price it in', { product_ids: idsOf(noStore) });
  const wrongCurrency = figures.filter((f) => f.currency !== f.item.currency).map((f) => f.item.product_id);
  if (wrongCurrency.length > 0) throw refuse('A cost is not in its store’s currency', { product_ids: idsOf(wrongCurrency) });
  const tooBig = figures.filter((f) => f.amount.greaterThan(MAX_COST)).map((f) => f.item.product_id);
  if (tooBig.length > 0) throw refuse('A cost is out of range', { product_ids: idsOf(tooBig) });

  await db.$transaction(
    async (tx) => {
      // `before` is read here, inside the transaction, so the audit row never carries a figure somebody else has just changed.
      const now = new Map((await tx.productFixedCost.findMany({ where: { companyId, productId: { in: ids } }, select: { productId: true, amount: true } })).map((r) => [r.productId, r.amount]));
      for (const f of [...figures].sort((a, b) => (a.p.id < b.p.id ? -1 : a.p.id > b.p.id ? 1 : 0))) {
        await writeFixedCost(tx, {
          companyId,
          productId: f.p.id,
          auditInTx: true,
          before: now.get(f.p.id) ?? null,
          after: f.amount.toNumber(),
          setById: null,
          via: 'erp',
        });
      }
    },
    { timeout: 30_000, maxWait: 10_000 }
  );
  return { status: 200, body: { ok: true } };
}
