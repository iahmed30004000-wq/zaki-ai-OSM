import type { Prisma } from '@prisma/client';
import { db } from '../db';
import { EXPENSE_CATEGORIES, categoryLabel } from '../expense-grade';
import { labelFor, parseVariantOptions, valuesOf } from '../product-variants';
import { stockWatchFacts } from './counter-watch';
import { assertNoCustomer } from './pii-guard';

/**
 * WHAT THE ERP MAY KNOW OF THE ORDER SYSTEM'S SETUP — `GET /api/v1/erp/registry` (contracts/oms-erp.v1/schemas/registry.response.json).
 *
 * Countries, stores, warehouses, couriers, products with their variants, campaigns, the expense categories and the twin articles. Every read is
 * filtered by the company the KEY belongs to, and no query here selects a customer, an order or a price: the ERP gets the shelf, not what
 * is sold off it. `the-erp-door-holds-no-customer.test.ts` reads this file and fails if that ever changes.
 *
 * Where the contract says «null until S24»: `erp_item_id` and `erp_variant_id` are the ERP's own ids for a product and a variant, stored on
 * the order system's rows by step S24; until those columns exist every answer says null.
 */

export const REGISTRY_PRODUCTS_DEFAULT = 500;
export const REGISTRY_PRODUCTS_MAX = 1000;

/** What this module asks of the database — the real client satisfies it, and so does a book of plain rows in a test. */
export type RegistryReader = Pick<
  typeof db,
  'country' | 'store' | 'warehouse' | 'deliveryProvider' | 'product' | 'campaign' | 'productPair' | 'systemSetting'
>;

export interface RegistryOptions {
  /** Products come in pages ordered by id: the id the previous page ended with. Absent = the first page. Every page carries every other list, so each answer validates on its own. */
  productsAfter?: string | null;
  productsLimit?: number;
}

export interface RegistryAnswer {
  system: 'oms';
  version: '1';
  generated_at: string;
  data: Record<string, unknown>;
}

const toStore = (s: { id: string; name: string; countryId: string; isTest: boolean; status: string }, currency: string) => ({
  id: s.id,
  name: s.name,
  country_id: s.countryId,
  currency,
  is_test: s.isTest,
  status: s.status,
});

/** The `data` of a `store.changed` event — the same shape as one entry of the registry's `stores`. */
export async function storeFact(reader: Pick<RegistryReader, 'store'>, companyId: string, storeId: string) {
  const s = await reader.store.findFirst({
    where: { id: storeId, companyId },
    select: { id: true, name: true, countryId: true, isTest: true, status: true, country: { select: { currencyCode: true } } },
  });
  return s ? toStore(s, s.country.currencyCode) : null;
}

const productSelect = {
  id: true,
  storeId: true,
  sku: true,
  name: true,
  sourceType: true,
  variantOptions: true,
  variants: {
    where: { status: 'ACTIVE' },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    select: { id: true, label: true, optionValues: true },
  },
} satisfies Prisma.ProductSelect;

type ProductRow = Prisma.ProductGetPayload<{ select: typeof productSelect }>;

/** One product as the contract has it. A product without a store cannot be sold from anywhere and is not announced (null). */
export function toProduct(p: ProductRow) {
  if (!p.storeId) return null;
  const options = parseVariantOptions(p.variantOptions);
  return {
    id: p.id,
    store_id: p.storeId,
    sku: p.sku || null,
    name: p.name,
    erp_item_id: null as string | null,
    variants: p.variants.map((v) => {
      const labels = options.length ? labelFor(options, valuesOf(v)).split(' · ').filter(Boolean) : [];
      return { id: v.id, label: v.label, option_values: labels, erp_variant_id: null as string | null };
    }),
    source_type: p.sourceType === 'MANUFACTURED' || p.sourceType === 'PURCHASED' ? p.sourceType : null,
  };
}

/** The `data` of a `product.changed` event. Null when the product is gone or has no store. */
export async function productFact(reader: Pick<RegistryReader, 'product'>, companyId: string, productId: string) {
  const p = await reader.product.findFirst({ where: { id: productId, companyId }, select: productSelect });
  return p ? toProduct(p) : null;
}

/** The `data` of a `courier.changed` event — one per country the courier works in (a courier with no store works in every country of the company). */
export async function courierFacts(
  reader: Pick<RegistryReader, 'deliveryProvider' | 'country'>,
  companyId: string,
  courierId: string
) {
  const c = await reader.deliveryProvider.findFirst({
    where: { id: courierId, companyId },
    select: { code: true, name: true, store: { select: { countryId: true } } },
  });
  if (!c) return [];
  if (c.store) return [{ code: c.code, name: c.name, country_id: c.store.countryId }];
  const countries = await reader.country.findMany({ where: { companyId }, orderBy: { id: 'asc' }, select: { id: true } });
  return countries.map((k) => ({ code: c.code, name: c.name, country_id: k.id }));
}

export async function readRegistry(
  companyId: string,
  opts: RegistryOptions = {},
  reader: RegistryReader = db,
  now: Date = new Date()
): Promise<RegistryAnswer> {
  const limit = Math.min(Math.max(Math.trunc(opts.productsLimit ?? REGISTRY_PRODUCTS_DEFAULT), 1), REGISTRY_PRODUCTS_MAX);
  const after = opts.productsAfter ?? null;

  const productRows = await reader.product.findMany({
    where: { companyId, storeId: { not: null }, ...(after ? { id: { gt: after } } : {}) },
    orderBy: { id: 'asc' },
    take: limit + 1,
    select: productSelect,
  });
  const more = productRows.length > limit;
  const page = more ? productRows.slice(0, limit) : productRows;
  const products = page.map(toProduct).filter((p): p is NonNullable<typeof p> => p !== null);

  const data: Record<string, unknown> = { products, next_products_after: more ? page[page.length - 1].id : null };

  {
    const [countries, stores, warehouses, couriers, campaigns, pairs] = await Promise.all([
      reader.country.findMany({
        where: { companyId },
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
        select: { id: true, code: true, name: true, currencyCode: true, minorUnit: true, timezone: true, isActive: true },
      }),
      reader.store.findMany({
        where: { companyId },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, countryId: true, isTest: true, status: true },
      }),
      reader.warehouse.findMany({
        where: { companyId },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: { id: true, countryId: true, name: true, isActive: true },
      }),
      reader.deliveryProvider.findMany({
        where: { companyId },
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
        // Never `apiCredentials`, `apiConfig`, the courier's webhook secret, `phone`, `email`, `address`, `notes`: the ERP reads the courier's name and where it works.
        select: { code: true, name: true, store: { select: { countryId: true } } },
      }),
      reader.campaign.findMany({
        where: { companyId },
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
        select: { id: true, code: true, externalId: true, storeId: true, productId: true, platform: true, adAccountId: true },
      }),
      reader.productPair.findMany({ where: { companyId }, orderBy: { id: 'asc' }, select: { productAId: true, productBId: true } }),
    ]);

    const currencyOf = new Map(countries.map((c) => [c.id, c.currencyCode]));
    data.countries = countries.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      currency: c.currencyCode,
      minor_unit: c.minorUnit,
      timezone: c.timezone,
      is_active: c.isActive,
    }));
    data.stores = stores.map((s) => toStore(s, currencyOf.get(s.countryId) ?? ''));
    data.warehouses = warehouses.map((w) => ({ id: w.id, country_id: w.countryId, name: w.name, is_active: w.isActive }));
    data.couriers = couriers.flatMap((c) =>
      c.store
        ? [{ code: c.code, name: c.name, country_id: c.store.countryId }]
        : countries.map((k) => ({ code: c.code, name: c.name, country_id: k.id }))
    );
    data.campaigns = campaigns.map((c) => ({
      id: c.id,
      code: c.code,
      external_id: c.externalId,
      store_id: c.storeId,
      product_id: c.productId,
      platform: c.platform,
      ad_account_id: c.adAccountId,
    }));
    data.expense_categories = EXPENSE_CATEGORIES.map((code) => ({ code, name: categoryLabel(code) }));
    data.stock_watch = await stockWatchFacts(reader, countries.map((c) => c.id));
    data.pairs = pairs.map((p) => ({ product_a_id: p.productAId, product_b_id: p.productBId }));
  }

  const answer: RegistryAnswer = { system: 'oms', version: '1', generated_at: now.toISOString(), data };
  assertNoCustomer(answer);
  return answer;
}
