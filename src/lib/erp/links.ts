import { z } from 'zod';
import { db } from '@/lib/db';
import { V1_CODE, V1Fault } from '@/lib/v1/door';
import { idsOf, type WriteAnswer } from './write-door';

/**
 * The two link doors of `oms-erp.v1` (step S25, 02 §10.2): `PUT /api/v1/erp/warehouse-links` and `PUT /api/v1/erp/product-links`.
 *
 * WAREHOUSE LINKS — which warehouses a store draws from, and in which order (02 §3.4 reads them at confirmation, from S26). The call REPLACES the store's list:
 * the warehouses named are set (priority, active), every warehouse of the store the call does not name is kept as a row but made inactive — nothing is deleted.
 * A store links only to warehouses of its own country; active links of one store have distinct priorities (two «first» warehouses is not an order).
 *
 * PRODUCT LINKS — which ERP item each product, and which ERP variant each variant, is. Only the ids named are written; a product's variants that the call does
 * not name are left as they are. The ERP is master of the link, so a link may be moved to another item; a move of an already-set link is audited (before and after),
 * because the counters are keyed by the item id and a moved link leaves the old key's counter behind (S26/S27 decide what that means for a country already on the counter).
 *
 * Both refuse (422, nothing written) an id that is not the company's, naming the ids the ERP itself sent.
 */

const id = z.string().min(1).max(100);
const refuse = (reason: string, details: Record<string, unknown>) => new V1Fault(422, V1_CODE.VALIDATION_FAILED, reason, details);

export const warehouseLinksBody = z.object({
  store_id: id,
  links: z.array(z.object({ warehouse_id: id, priority: z.number().int().min(1).max(1000), is_active: z.boolean() })).max(100),
});
export type WarehouseLinksBody = z.infer<typeof warehouseLinksBody>;

export async function replaceWarehouseLinks(companyId: string, body: WarehouseLinksBody): Promise<WriteAnswer> {
  const store = await db.store.findFirst({ where: { id: body.store_id, companyId }, select: { id: true, countryId: true } });
  if (!store) throw new V1Fault(404, V1_CODE.NOT_FOUND, 'No such store');

  const ids = body.links.map((l) => l.warehouse_id);
  if (new Set(ids).size !== ids.length) throw refuse('A warehouse is named twice', { warehouse_ids: idsOf(ids.filter((w, i) => ids.indexOf(w) !== i)) });
  const active = body.links.filter((l) => l.is_active).map((l) => l.priority);
  if (new Set(active).size !== active.length) throw refuse('Two active warehouses of one store have the same priority', { priorities: idsOf(active.filter((p, i) => active.indexOf(p) !== i).map(String)) });

  const warehouses = ids.length > 0 ? await db.warehouse.findMany({ where: { companyId, id: { in: ids } }, select: { id: true, countryId: true } }) : [];
  const unknown = ids.filter((w) => !warehouses.some((x) => x.id === w));
  if (unknown.length > 0) throw refuse('A warehouse is not known to the order system', { warehouse_ids: idsOf(unknown) });
  const foreign = warehouses.filter((w) => w.countryId !== store.countryId).map((w) => w.id);
  if (foreign.length > 0) throw refuse('A store draws only from warehouses of its own country', { warehouse_ids: idsOf(foreign) });

  await db.$transaction(async (tx) => {
    for (const l of [...body.links].sort((a, b) => (a.warehouse_id < b.warehouse_id ? -1 : a.warehouse_id > b.warehouse_id ? 1 : 0))) {
      await tx.storeWarehouseLink.upsert({
        where: { storeId_warehouseId: { storeId: store.id, warehouseId: l.warehouse_id } },
        create: { companyId, storeId: store.id, warehouseId: l.warehouse_id, priority: l.priority, isActive: l.is_active },
        update: { priority: l.priority, isActive: l.is_active },
      });
    }
    await tx.storeWarehouseLink.updateMany({ where: { companyId, storeId: store.id, warehouseId: { notIn: ids }, isActive: true }, data: { isActive: false } });
  }, { timeout: 30_000, maxWait: 10_000 });
  return { status: 200, body: { ok: true } };
}

export const productLinksBody = z
  .object({
    links: z
      .array(
        z.object({
          product_id: id,
          erp_item_id: id,
          variants: z.array(z.object({ variant_id: id, erp_variant_id: id })).max(200),
        })
      )
      .max(500),
  })
  // 500 products × 200 variants would be 100 000 rows in one call; a first full push is sent in several calls of this size.
  .refine((b) => b.links.reduce((n, l) => n + l.variants.length, 0) <= MAX_VARIANTS_PER_CALL, { message: 'too many variants in one call' });
export type ProductLinksBody = z.infer<typeof productLinksBody>;

export const MAX_VARIANTS_PER_CALL = 3000;

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export async function setProductLinks(companyId: string, body: ProductLinksBody): Promise<WriteAnswer> {
  const productIds = body.links.map((l) => l.product_id);
  if (new Set(productIds).size !== productIds.length) throw refuse('A product is named twice', { product_ids: idsOf(productIds.filter((p, i) => productIds.indexOf(p) !== i)) });
  const variantIds = body.links.flatMap((l) => l.variants.map((v) => v.variant_id));
  if (new Set(variantIds).size !== variantIds.length) throw refuse('A variant is named twice', { variant_ids: idsOf(variantIds.filter((v, i) => variantIds.indexOf(v) !== i)) });

  const products = new Map((await db.product.findMany({ where: { companyId, id: { in: productIds } }, select: { id: true, erpItemId: true } })).map((p) => [p.id, p]));
  const unknownProducts = productIds.filter((p) => !products.has(p));
  if (unknownProducts.length > 0) throw refuse('A product is not known to the order system', { product_ids: idsOf(unknownProducts) });
  const variants = new Map(
    (variantIds.length > 0 ? await db.productVariant.findMany({ where: { companyId, id: { in: variantIds } }, select: { id: true, productId: true, erpVariantId: true } }) : []).map((v) => [v.id, v])
  );
  const wrong = body.links.flatMap((l) => l.variants.filter((v) => variants.get(v.variant_id)?.productId !== l.product_id).map((v) => v.variant_id));
  if (wrong.length > 0) throw refuse('A variant is not one of its product’s variants', { variant_ids: idsOf(wrong) });

  // Only what changes is written, sorted by id (the order every other writer of these rows locks them in), in two set statements — not one per row.
  const productChanges: { id: string; to: string; was: string | null }[] = [];
  const variantChanges: { id: string; to: string; was: string | null }[] = [];
  for (const l of body.links) {
    const p = products.get(l.product_id)!;
    if (p.erpItemId !== l.erp_item_id) productChanges.push({ id: p.id, to: l.erp_item_id, was: p.erpItemId });
    for (const v of l.variants) {
      const was = variants.get(v.variant_id)!;
      if (was.erpVariantId !== v.erp_variant_id) variantChanges.push({ id: v.variant_id, to: v.erp_variant_id, was: was.erpVariantId });
    }
  }
  productChanges.sort((a, b) => byId(a.id, b.id));
  variantChanges.sort((a, b) => byId(a.id, b.id));

  await db.$transaction(
    async (tx) => {
      if (productChanges.length > 0) {
        await tx.$executeRaw`UPDATE "products" AS t SET "erp_item_id" = v."to" FROM unnest(${productChanges.map((c) => c.id)}::text[], ${productChanges.map((c) => c.to)}::text[]) AS v("id", "to") WHERE t."id" = v."id" AND t."companyId" = ${companyId}`;
      }
      if (variantChanges.length > 0) {
        await tx.$executeRaw`UPDATE "product_variants" AS t SET "erp_variant_id" = v."to" FROM unnest(${variantChanges.map((c) => c.id)}::text[], ${variantChanges.map((c) => c.to)}::text[]) AS v("id", "to") WHERE t."id" = v."id" AND t."companyId" = ${companyId}`;
      }
      // The history of a move (not of a first link) is written in the same transaction as the move.
      const moved = [
        ...productChanges.filter((c) => c.was).map((c) => ({ entity: 'Product', ...c })),
        ...variantChanges.filter((c) => c.was).map((c) => ({ entity: 'ProductVariant', ...c })),
      ];
      if (moved.length > 0) {
        await tx.auditLog.createMany({
          data: moved.map((m) => ({
            companyId, userId: null, action: 'ERP_LINK_MOVED', entity: m.entity, entityId: m.id,
            previousData: JSON.stringify({ erpId: m.was }), newData: JSON.stringify({ erpId: m.to, via: 'erp' }),
          })),
        });
      }
    },
    { timeout: 30_000, maxWait: 10_000 }
  );
  return { status: 200, body: { ok: true } };
}
