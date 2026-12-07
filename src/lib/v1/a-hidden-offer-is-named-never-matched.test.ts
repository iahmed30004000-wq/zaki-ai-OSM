import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «عرض مخفي» — A RESCUE BUNDLE THE BOT OFFERS BY NAME, AND NOTHING ELSE EVER PICKS (the owner, 2026-12-04).
 *
 * «2 + 1 مجاناً» per product (truffle: base 10 → 20; the others: base 15 → 30), for the replies bot to offer a customer
 * who is leaving over the price. What is held here:
 *
 *   · the OMS's own doors never see it — `liveOfferWhere` withholds it like the after-order offer, and every view a
 *     door renders is byte-for-byte what it was (no `hidden` key appears in it);
 *   · `POST /api/v1/orders` never picks it by quantity — a plain order for two stays two at the base price — and
 *     honours it when `items[].offer_id` names it: 2 + 1 at 20. A bad `offer_id` is a 422 naming the field;
 *   · `GET /api/v1/products` lists it with `id`, `hidden` and `free_quantity` on every offer, and keeps it out of the
 *     media buyer's `price_options`;
 *   · the landing door hides it by default and lists it on `?include_hidden=1`; its quote honours it when named;
 *   · the offers door and screen refuse «hidden» together with «after the order»;
 *   · the staff lines editor keeps an order's own hidden offer as live (no «العرض انتهى», the gift still rescales).
 *
 * `../offers` is NOT mocked: the real predicate runs over a mocked table that honours the WHERE (`fits` below), so a
 * hidden row reaching a door's query fails here.
 */

interface OfferRow {
  id: string;
  companyId: string;
  productId: string;
  name: string;
  quantity: number;
  freeQuantity: number;
  sellingPrice: number;
  discount: number;
  compareAtPrice: number | null;
  isDefault: boolean;
  deliveryIncluded: boolean;
  endsAt: Date | null;
  postOrderOffer: boolean;
  hidden: boolean;
  status: string;
  sortOrder: number;
}

const offerRow = (over: Partial<OfferRow> & Pick<OfferRow, 'id' | 'productId'>): OfferRow => ({
  companyId: 'c1',
  name: over.id,
  quantity: 1,
  freeQuantity: 0,
  sellingPrice: 10,
  discount: 0,
  compareAtPrice: null,
  isDefault: false,
  deliveryIncluded: false,
  endsAt: null,
  postOrderOffer: false,
  hidden: false,
  status: 'ACTIVE',
  sortOrder: 0,
  ...over,
});

/** The subset of Prisma's filter language the offer readers use: equality, null, `in`, `gt`, `not`, `OR`. */
function fits(where: Record<string, unknown> | undefined, row: Record<string, unknown>): boolean {
  if (!where) return true;
  for (const [key, want] of Object.entries(where)) {
    if (key === 'OR') {
      if (!(want as Record<string, unknown>[]).some((w) => fits(w, row))) return false;
      continue;
    }
    if (key === 'product' || key === 'AND') continue; // relation filters are not this table's to answer
    const have = row[key];
    if (want === null) {
      if (have !== null && have !== undefined) return false;
      continue;
    }
    if (typeof want === 'object' && !(want instanceof Date)) {
      const w = want as { in?: unknown[]; gt?: Date; not?: unknown };
      if (w.in !== undefined && !w.in.includes(have)) return false;
      if (w.gt !== undefined && !(have instanceof Date && have > w.gt)) return false;
      if ('not' in w && have === w.not) return false;
      continue;
    }
    if (have !== want) return false;
  }
  return true;
}

function pick(row: Record<string, unknown>, select?: Record<string, unknown>) {
  if (!select) return { ...row };
  return Object.fromEntries(Object.entries(select).filter(([, on]) => on === true).map(([k]) => [k, row[k]]));
}

const h = vi.hoisted(() => ({
  db: {
    product: { findMany: vi.fn(), findFirst: vi.fn() },
    offer: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    customer: { findMany: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    order: { create: vi.fn(), groupBy: vi.fn() },
    orderItem: { createMany: vi.fn(), findMany: vi.fn() },
    orderAddOn: { findMany: vi.fn() },
    orderActivity: { create: vi.fn() },
    productFixedCost: { findMany: vi.fn() },
    region: { findMany: vi.fn(), findFirst: vi.fn() },
    deliveryFee: { findMany: vi.fn() },
    shippingBatch: { findFirst: vi.fn() },
    settlementMatch: { count: vi.fn() },
    $transaction: vi.fn(),
  },
  activeBlock: vi.fn(),
  findOrCreateCustomer: vi.fn(),
  productCosts: vi.fn(),
  resolveRegionId: vi.fn(),
  priceIncludesDeliveryFor: vi.fn(),
  orderRefFields: vi.fn(),
  logAudit: vi.fn(),
  notify: vi.fn(),
  availableStock: vi.fn(),
  requireContext: vi.fn(),
}));

vi.mock('../db', () => ({ db: h.db }));
vi.mock('../blacklist', () => ({ activeBlock: (...a: unknown[]) => h.activeBlock(...a) }));
vi.mock('../customer-identity', () => ({ findOrCreateCustomer: (...a: unknown[]) => h.findOrCreateCustomer(...a) }));
vi.mock('../product-cost', () => ({ productCosts: (...a: unknown[]) => h.productCosts(...a) }));
vi.mock('../regions', async () => {
  const real = await vi.importActual<typeof import('../regions')>('../regions');
  return { ...real, resolveRegionId: (...a: unknown[]) => h.resolveRegionId(...a) };
});
vi.mock('../delivery-fees', async () => {
  const real = await vi.importActual<typeof import('../delivery-fees')>('../delivery-fees');
  return { ...real, priceIncludesDeliveryFor: (...a: unknown[]) => h.priceIncludesDeliveryFor(...a) };
});
vi.mock('../order-ref', () => ({ orderRefFields: (...a: unknown[]) => h.orderRefFields(...a) }));
vi.mock('../audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('../notify', () => ({ notify: (...a: unknown[]) => h.notify(...a), afterResponse: vi.fn() }));
vi.mock('../secrets', () => ({ encryptSecret: (v: string) => `sealed:${v}`, encryptionAvailable: () => true }));
vi.mock('../phone-rules', async () => {
  const real = await vi.importActual<typeof import('../phone-rules')>('../phone-rules');
  return { ...real, isValidPhoneFor: () => true };
});
vi.mock('../reservation', async () => {
  const real = await vi.importActual<typeof import('../reservation')>('../reservation');
  return { ...real, availableStock: (...a: unknown[]) => h.availableStock(...a) };
});
vi.mock('./system-token', async () => {
  const real = await vi.importActual<typeof import('./system-token')>('./system-token');
  return {
    ...real,
    requireSystemToken: async () => ({ tokenId: 'tok_1', companyId: 'c1', system: 'replies', scopes: ['products.read', 'orders.create'] }),
  };
});
vi.mock('../geo-context', () => ({ requireContext: () => h.requireContext() }));
vi.mock('../authorization', () => ({ requirePermission: async () => undefined }));
vi.mock('../landing-cache', () => ({ refreshLandingPages: async () => undefined }));

import {
  HIDDEN_AND_AFTER_ORDER_AR,
  activeOffersFor,
  activeOffersForProducts,
  liveOfferWhere,
  offerEndings,
  offerInputSchema,
  offerPatchSchema,
} from '../offers';
import { createSystemOrder, v1OrderSchema } from './order-intake';
import { V1Fault } from './door';
import type { SystemCaller } from './system-token';
import { GET as v1Products } from '@/app/api/v1/products/route';
import { GET as landingProducts } from '@/app/api/v1/landing/products/route';
import { GET as landingProduct } from '@/app/api/v1/landing/products/[id]/route';
import { GET as landingQuote } from '@/app/api/v1/landing/quote/route';
import { POST as createOffer } from '@/app/api/offers/route';
import { PATCH as editOffer } from '@/app/api/offers/[id]/route';
import { previewOrderEdit, readOrderEditFacts } from '../order-edit-facts';

const ROOT = process.cwd();
const CALLER: SystemCaller = { tokenId: 'tok_1', companyId: 'c1', system: 'replies', scopes: ['orders.create'] };
const SY = { id: 'sy', code: 'SY', currencyCode: 'USD', minorUnit: 2, orderPrefix: 'SY', timezone: 'Asia/Damascus' };
const STORE = { id: 's1', name: 'متجر', status: 'ACTIVE', countryId: SY.id, orderPrefix: 'SY1', theme: null, country: SY };

const product = (id: string, sku: string, name: string, basePrice: number) => ({
  id,
  sku,
  name,
  nameEn: null,
  description: null,
  image: null,
  basePrice,
  status: 'ACTIVE',
  storeId: STORE.id,
  variantOptions: null,
  store: STORE,
});
/** Truffle: base 10. The others: base 15. */
const TRUF = product('p_truf', 'TRUF', 'ترافل', 10);
const OTH = product('p_oth', 'OTH', 'عطر', 15);
const PRODUCTS = [TRUF, OTH];

const PAST = new Date('2020-01-01T00:00:00Z');
let OFFERS: OfferRow[];
const freshOffers = (): OfferRow[] => [
  // The rescue bundle: 2 + 1 at 2 × base.
  offerRow({ id: 'truf_hidden', productId: TRUF.id, name: '2 + 1 مجاناً', quantity: 2, freeQuantity: 1, sellingPrice: 20, hidden: true, sortOrder: 5 }),
  offerRow({ id: 'truf_three', productId: TRUF.id, name: 'ثلاث علب', quantity: 3, sellingPrice: 27, isDefault: true, sortOrder: 1 }),
  offerRow({ id: 'truf_after', productId: TRUF.id, name: 'بعد الطلب', quantity: 1, sellingPrice: 7, postOrderOffer: true }),
  offerRow({ id: 'truf_hidden_ended', productId: TRUF.id, quantity: 2, freeQuantity: 1, sellingPrice: 20, hidden: true, endsAt: PAST }),
  offerRow({ id: 'truf_hidden_stopped', productId: TRUF.id, quantity: 2, freeQuantity: 1, sellingPrice: 20, hidden: true, status: 'INACTIVE' }),
  offerRow({ id: 'foreign_hidden', companyId: 'c2', productId: TRUF.id, quantity: 2, freeQuantity: 1, sellingPrice: 1, hidden: true }),
  // Another product: a visible two AND a hidden two — the quantity match must take the visible one.
  offerRow({ id: 'oth_two', productId: OTH.id, name: 'حبتين', quantity: 2, sellingPrice: 28, sortOrder: 0 }),
  offerRow({ id: 'oth_hidden', productId: OTH.id, name: '2 + 1 مجاناً', quantity: 2, freeQuantity: 1, sellingPrice: 30, hidden: true, sortOrder: 1 }),
];

const offerFindMany = async (args: { where?: Record<string, unknown>; select?: Record<string, unknown>; take?: number } = {}) => {
  const found = OFFERS.filter((r) => fits(args.where, r as unknown as Record<string, unknown>)).sort(
    (a, b) => a.sortOrder - b.sortOrder || a.quantity - b.quantity
  );
  return (args.take !== undefined ? found.slice(0, args.take) : found).map((r) =>
    pick(r as unknown as Record<string, unknown>, args.select)
  );
};

const productMatches = (where: { companyId?: string; sku?: { in?: string[] }; id?: string | { in: string[] } } = {}) =>
  PRODUCTS.filter(
    (p) =>
      (where.companyId === undefined || where.companyId === 'c1') &&
      (where.sku?.in === undefined || where.sku.in.includes(p.sku)) &&
      (where.id === undefined || (typeof where.id === 'string' ? where.id === p.id : where.id.in.includes(p.id)))
  );

const orderBody = (items: unknown[]) =>
  v1OrderSchema.parse({
    external_ref: 'BOT-1',
    source: 'replies',
    channel: 'whatsapp',
    customer: { name: 'أبو أحمد', phone: '0936654998', city: 'حلب', address: 'الفرقان' },
    items,
  });

const created = () => h.db.order.create.mock.calls[0][0].data;
const createdItems = () => h.db.orderItem.createMany.mock.calls[0][0].data;

beforeEach(() => {
  vi.clearAllMocks();
  OFFERS = freshOffers();
  h.db.offer.findMany.mockImplementation(offerFindMany);
  h.db.offer.findFirst.mockImplementation(async (args: { where?: Record<string, unknown>; select?: Record<string, unknown> }) => {
    return (await offerFindMany({ ...args, take: 1 }))[0] ?? null;
  });
  h.db.product.findMany.mockImplementation(async ({ where }: { where?: Record<string, unknown> } = {}) => productMatches(where));
  h.db.product.findFirst.mockImplementation(async ({ where }: { where?: Record<string, unknown> } = {}) => productMatches(where)[0] ?? null);
  h.db.order.groupBy.mockResolvedValue([]);
  h.activeBlock.mockResolvedValue(null);
  h.findOrCreateCustomer.mockResolvedValue({ id: 'cust_1', city: 'حلب', firstOrderDate: null });
  h.productCosts.mockResolvedValue(new Map());
  h.db.productFixedCost.findMany.mockResolvedValue([]);
  h.resolveRegionId.mockResolvedValue('region_aleppo');
  h.priceIncludesDeliveryFor.mockResolvedValue(false);
  h.orderRefFields.mockResolvedValue({ orderNumber: 'SY1-0001', merchantRef: 'SY1-0001' });
  h.db.order.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
    Promise.resolve({ id: 'o1', confirmationStatus: 'NEW', currency: 'USD', ...data })
  );
  h.db.orderItem.createMany.mockResolvedValue({ count: 1 });
  h.db.customer.update.mockResolvedValue({});
  h.db.orderActivity.create.mockResolvedValue({});
  h.db.region.findMany.mockResolvedValue([]);
  h.db.deliveryFee.findMany.mockResolvedValue([]);
  h.availableStock.mockResolvedValue(50);
  h.db.offer.updateMany.mockResolvedValue({ count: 0 });
  h.db.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(h.db));
  h.requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1', country: SY });
});

/* ═════════════════════════ the predicate and the views ═════════════════════════ */

describe('the OMS doors never see a hidden offer — `liveOfferWhere`', () => {
  it('the predicate withholds it by default and only a caller that asks by name gets it', () => {
    const now = new Date();
    expect(liveOfferWhere(now)).toEqual({
      status: 'ACTIVE',
      postOrderOffer: false,
      hidden: false,
      OR: [{ endsAt: null }, { endsAt: { gt: now } }],
    });
    expect(liveOfferWhere(now, { includeHidden: true })).toEqual({
      status: 'ACTIVE',
      postOrderOffer: false,
      OR: [{ endsAt: null }, { endsAt: { gt: now } }],
    });
  });

  it('`activeOffersFor` (landing page, storefront, product page, cart quote, createPublicOrder) returns no hidden offer', async () => {
    const views = await activeOffersFor(h.db as never, 'c1', TRUF.id, 2);
    expect(views.map((v) => v.id)).toEqual(['truf_three']);
    const many = await activeOffersForProducts(h.db as never, 'c1', [TRUF.id, OTH.id], 2);
    expect(many.get(OTH.id)!.map((v) => v.id)).toEqual(['oth_two']);
  });

  it('and the view an existing offer renders is byte-for-byte what it was — no `hidden` key appears', async () => {
    const [view] = await activeOffersFor(h.db as never, 'c1', TRUF.id, 2);
    expect(view).toEqual({
      id: 'truf_three',
      name: 'ثلاث علب',
      quantity: 3,
      freeQuantity: 0,
      price: 27,
      listPrice: null,
      compareAtPrice: null,
      isDefault: true,
      deliveryIncluded: false,
      endsAt: null,
    });
    expect(Object.keys(view)).not.toContain('hidden');
    // The query did not even select the column.
    const read = h.db.offer.findMany.mock.calls[0][0];
    expect(read.select).not.toHaveProperty('hidden');
    expect(read.where).toMatchObject({ hidden: false });
  });

  it('asked by name, the hidden ones come back live-only (not ended, not stopped, not another company’s), each saying `hidden`', async () => {
    const views = await activeOffersFor(h.db as never, 'c1', TRUF.id, 2, new Date(), { includeHidden: true });
    expect(views.map((v) => [v.id, v.hidden])).toEqual([
      ['truf_three', false],
      ['truf_hidden', true],
    ]);
  });

  it('the countdown clock does not count down to a hidden offer', async () => {
    await offerEndings(h.db as never, 'c1', { productId: TRUF.id });
    expect(h.db.offer.findMany.mock.calls[0][0].where).toMatchObject({ hidden: false, postOrderOffer: false });
  });
});

/* ═════════════════════════ the replies door's order ═════════════════════════ */

describe('POST /api/v1/orders — a hidden offer is never matched by quantity', () => {
  it('a plain order for two truffles is two at the base price — no free piece, no offer', async () => {
    const r = await createSystemOrder(CALLER, orderBody([{ product_code: 'TRUF', quantity: 2 }]));
    expect(created().offerId).toBeNull();
    expect(created().freeQuantity).toBe(0);
    expect(createdItems()[0]).toMatchObject({ quantity: 2, freeQuantity: 0, unitPrice: 10 });
    expect(r.totals).toEqual({ subtotal: 20, discount: 0, deliveryFee: 0, total: 20 });
  });

  it('beside a visible two-piece bundle the match takes the visible one (28), never the hidden 2 + 1', async () => {
    const r = await createSystemOrder(CALLER, orderBody([{ product_code: 'OTH', quantity: 2 }]));
    expect(created().offerId).toBe('oth_two');
    expect(createdItems()[0]).toMatchObject({ quantity: 2, freeQuantity: 0 });
    expect(r.totals.total).toBe(28);
  });
});

describe('POST /api/v1/orders — `items[].offer_id` names the rescue bundle, and it is honoured', () => {
  it('truffle 2 + 1 مجاناً (stored 2 + 1): three pieces, no gift, 20 — base 10 × 2', async () => {
    const r = await createSystemOrder(CALLER, orderBody([{ product_code: 'TRUF', quantity: 2, offer_id: 'truf_hidden' }]));
    // 7/12: the gift is wording — an offer of «2 + 1» is three pieces, freeQuantity 0 (the stored offer row stays 2 + 1: folded at read)
    expect(created()).toMatchObject({ offerId: 'truf_hidden', quantity: 3, freeQuantity: 0, sellingPrice: 20, totalAmount: 20 });
    expect(createdItems()[0]).toMatchObject({ productId: TRUF.id, quantity: 3, freeQuantity: 0, lineTotal: 20 });
    expect(r.totals).toEqual({ subtotal: 20, discount: 0, deliveryFee: 0, total: 20 });
    expect(r.priceAdjusted).toBe(false);
  });

  it('the others: 2 + 1 at 30 — base 15 × 2', async () => {
    const r = await createSystemOrder(CALLER, orderBody([{ product_code: 'OTH', quantity: 2, offer_id: 'oth_hidden' }]));
    // 7/12: the gift is wording — an offer of «2 + 1» is three pieces, freeQuantity 0
    expect(created()).toMatchObject({ offerId: 'oth_hidden', quantity: 3, freeQuantity: 0 });
    expect(r.totals.total).toBe(30);
  });

  it('the offer’s quantity wins over the quantity sent', async () => {
    await createSystemOrder(CALLER, orderBody([{ product_code: 'TRUF', quantity: 1, offer_id: 'truf_hidden' }]));
    // 7/12: the gift is wording — an offer of «2 + 1» is three pieces, freeQuantity 0 (same 20 money, same 3 units)
    expect(createdItems()[0]).toMatchObject({ quantity: 3, freeQuantity: 0, lineTotal: 20 });
  });

  it('a visible offer may be named too, and is the same price the match gives', async () => {
    const r = await createSystemOrder(CALLER, orderBody([{ product_code: 'OTH', quantity: 2, offer_id: 'oth_two' }]));
    expect(created().offerId).toBe('oth_two');
    expect(r.totals.total).toBe(28);
  });

  it('`offer_id` is optional and nullable in the schema', () => {
    expect(v1OrderSchema.safeParse({ ...orderBody([{ product_code: 'TRUF', quantity: 2 }]) }).success).toBe(true);
    expect(orderBody([{ product_code: 'TRUF', quantity: 2, offer_id: null }]).items[0].offer_id).toBeNull();
  });

  it.each([
    ['unknown', 'nope'],
    ['the after-order offer', 'truf_after'],
    ['ended', 'truf_hidden_ended'],
    ['stopped', 'truf_hidden_stopped'],
    ['another company’s', 'foreign_hidden'],
    ['another product’s', 'oth_hidden'],
  ])('an %s offer_id is 422 VALIDATION_FAILED on `items.N.offer_id` — never a quiet fallback, nothing written', async (_what, id) => {
    const err = await createSystemOrder(
      CALLER,
      orderBody([
        { product_code: 'OTH', quantity: 2 },
        { product_code: 'TRUF', quantity: 2, offer_id: id },
      ])
    ).catch((e) => e);
    expect(err).toBeInstanceOf(V1Fault);
    expect(err).toMatchObject({ status: 422, code: 'VALIDATION_FAILED', details: { field: 'items.1.offer_id' } });
    expect(h.db.order.create).not.toHaveBeenCalled();
  });
});

/* ═════════════════════════ the replies door's catalogue ═════════════════════════ */

describe('GET /api/v1/products — every offer says `id`, `hidden` and `free_quantity`; hidden ones are listed', () => {
  const get = (q = '') => v1Products(new Request(`https://oms.test/api/v1/products${q}`, { headers: { authorization: 'Bearer x' } }));

  it('lists the hidden 2 + 1 with its id, beside the visible offers, existing fields unchanged', async () => {
    const res = await get();
    expect(res.status).toBe(200);
    const { items } = await res.json();
    const truf = items.find((i: { code: string }) => i.code === 'TRUF');
    expect(truf.offers).toEqual([
      { title: 'ثلاث علب', quantity: 3, price: '27.00', saving: null, remaining_qty: null, expires_at: null, id: 'truf_three', hidden: false, free_quantity: 0 },
      // 7/12: the gift is wording — an offer of «2 + 1» is three pieces, freeQuantity 0 (the stored row stays 2 + 1; the key stays on the wire)
      { title: '2 + 1 مجاناً', quantity: 3, price: '20.00', saving: null, remaining_qty: null, expires_at: null, id: 'truf_hidden', hidden: true, free_quantity: 0 },
    ]);
    const oth = items.find((i: { code: string }) => i.code === 'OTH');
    expect(oth.offers.map((o: { id: string; hidden: boolean; price: string }) => [o.id, o.hidden, o.price])).toEqual([
      ['oth_two', false, '28.00'],
      ['oth_hidden', true, '30.00'],
    ]);
  });

  it('and the media buyer’s `price_options` stays the bundles sold in the open', async () => {
    const { items } = await (await get('?fields=price_options')).json();
    const truf = items.find((i: { code: string }) => i.code === 'TRUF');
    expect(truf.price_options).toEqual([
      { title: null, quantity: 1, price: '10.00' },
      { title: 'ثلاث علب', quantity: 3, price: '27.00' },
    ]);
  });

  it('the contract the media buyer holds names the three fields as optional', () => {
    const schema = JSON.parse(readFileSync(join(ROOT, 'contracts/oms-mediabuyer.v1/products-page.schema.json'), 'utf8'));
    const offer = schema.properties.items.items.properties.offers.items;
    expect(offer.properties.id.type).toBe('string');
    expect(offer.properties.hidden.type).toBe('boolean');
    expect(offer.properties.free_quantity.type).toBe('integer');
    expect(offer.required).not.toContain('id');
    expect(offer.required).not.toContain('hidden');
    expect(offer.required).not.toContain('free_quantity');
  });
});

/* ═════════════════════════ the landing door (Zaki Pages) ═════════════════════════ */

describe('the landing door — hidden by default, listed on `?include_hidden=1`, honoured when named', () => {
  const OLD_KEYS = ['id', 'name', 'quantity', 'freeQuantity', 'price', 'listPrice', 'compareAtPrice', 'isDefault', 'deliveryIncluded', 'endsAt', 'sortOrder'];
  const list = (q = '') => landingProducts(new Request(`https://oms.test/api/v1/landing/products${q}`, { headers: { authorization: 'Bearer x' } }));
  const one = (q = '') =>
    landingProduct(new Request(`https://oms.test/api/v1/landing/products/p_truf${q}`, { headers: { authorization: 'Bearer x' } }), {
      params: Promise.resolve({ id: TRUF.id }),
    });

  it('by default: no hidden offer, and the offers carry exactly the keys they always did', async () => {
    const { products } = await (await list()).json();
    const truf = products.find((p: { id: string }) => p.id === TRUF.id);
    expect(truf.offers.map((o: { id: string }) => o.id)).toEqual(['truf_three']);
    expect(Object.keys(truf.offers[0])).toEqual(OLD_KEYS);
    const single = await (await one()).json();
    expect(single.offers.map((o: { id: string }) => o.id)).toEqual(['truf_three']);
    expect(Object.keys(single.offers[0])).toEqual(OLD_KEYS);
  });

  it.each(['?include_hidden=1', '?include_hidden=true'])('with %s: the hidden offer too, each offer saying `hidden`', async (q) => {
    const { products } = await (await list(q)).json();
    const truf = products.find((p: { id: string }) => p.id === TRUF.id);
    expect(truf.offers.map((o: { id: string; hidden: boolean; freeQuantity: number }) => [o.id, o.hidden, o.freeQuantity])).toEqual([
      ['truf_three', false, 0],
      // 7/12: the gift is wording — an offer of «2 + 1» is three pieces, freeQuantity 0
      ['truf_hidden', true, 0],
    ]);
    const single = await (await one(q)).json();
    expect(single.offers.map((o: { id: string; hidden: boolean }) => [o.id, o.hidden])).toEqual([
      ['truf_three', false],
      ['truf_hidden', true],
    ]);
  });

  it('`?include_hidden=0` is the default read', async () => {
    const { products } = await (await list('?include_hidden=0')).json();
    expect(products.find((p: { id: string }) => p.id === TRUF.id).offers.map((o: { id: string }) => o.id)).toEqual(['truf_three']);
  });

  const quote = (offerId: string) =>
    landingQuote(
      new Request(`https://oms.test/api/v1/landing/quote?productId=${TRUF.id}&offerId=${offerId}&city=`, { headers: { authorization: 'Bearer x' } })
    );

  it('the quote honours a hidden offer the page NAMES: 2 + 1 at 20', async () => {
    const res = await quote('truf_hidden');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ subtotal: 20, discount: 0, cod: 20, deliveryIncluded: false });
  });

  it('and never picks one by itself: no offerId is still «choose an offer», a stopped hidden one is refused', async () => {
    expect((await quote('')).status).toBe(400);
    expect((await quote('truf_hidden_stopped')).status).toBe(400);
    expect((await quote('truf_after')).status).toBe(400);
  });

  it('the landing ORDER asks the engine to honour a named hidden offer (and the cart order does not)', () => {
    const src = readFileSync(join(ROOT, 'src/lib/v1/landing-door.ts'), 'utf8');
    expect(src.match(/allowNamedHiddenOffer: true/g)).toHaveLength(1);
    const take = src.slice(src.indexOf('export async function takeLandingOrder'), src.indexOf('export async function takeCartOrder'));
    expect(take).toContain('allowNamedHiddenOffer: true');
    const engine = readFileSync(join(ROOT, 'src/lib/public-order.ts'), 'utf8');
    expect(engine).toContain("surface.allowNamedHiddenOffer === true ? { allowNamedHidden: true } : {}");
  });
});

/* ═════════════════════════ the offers door and screen ═════════════════════════ */

describe('the offers door: «hidden» and «after the order» are never both', () => {
  const base = { name: '2 + 1 مجاناً', quantity: 2, freeQuantity: 0, sellingPrice: 20 };

  it('the create schema refuses both, says why, and accepts either alone (hidden defaults to false)', () => {
    const both = offerInputSchema.safeParse({ ...base, hidden: true, postOrderOffer: true });
    expect(both.success).toBe(false);
    expect(both.error!.issues.find((i) => i.path[0] === 'hidden')?.message).toBe(HIDDEN_AND_AFTER_ORDER_AR);
    expect(offerInputSchema.parse({ ...base, freeQuantity: 1, hidden: true }).hidden).toBe(true);
    expect(offerInputSchema.parse(base).hidden).toBe(false);
  });

  it('an edit is measured against the stored row, both ways', () => {
    const storedHidden = { sellingPrice: 20, discount: 0, postOrderOffer: false, freeQuantity: 0, hidden: true };
    expect(offerPatchSchema(storedHidden).safeParse({ postOrderOffer: true }).success).toBe(false);
    const storedAfter = { sellingPrice: 7, discount: 0, postOrderOffer: true, freeQuantity: 0, hidden: false };
    expect(offerPatchSchema(storedAfter).safeParse({ hidden: true }).success).toBe(false);
    // Moving both at once the right way is allowed.
    expect(offerPatchSchema(storedAfter).safeParse({ hidden: true, postOrderOffer: false }).success).toBe(true);
    // And an edit that does not mention the flag does not invent it.
    expect(offerPatchSchema(storedHidden).parse({ sortOrder: 1 })).toEqual({ sortOrder: 1 });
  });

  it('POST /api/offers writes the flag, and refuses both with a 400 and no row', async () => {
    h.db.offer.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'new', ...data }));
    h.db.product.findFirst.mockResolvedValue(TRUF);
    const post = (body: unknown) => createOffer(new Request('https://oms.test/api/offers', { method: 'POST', body: JSON.stringify(body) }));

    const ok = await post({ ...base, freeQuantity: 1, productId: 'p_truf_0000', hidden: true });
    expect(ok.status).toBe(200);
    // 7/12: the gift is wording — an offer of «2 + 1» is three pieces, freeQuantity 0 (the body's free field is folded)
    expect(h.db.offer.create.mock.calls[0][0].data).toMatchObject({ hidden: true, postOrderOffer: false, quantity: 3, freeQuantity: 0, sellingPrice: 20 });

    h.db.offer.create.mockClear();
    const refused = await post({ ...base, productId: 'p_truf_0000', hidden: true, postOrderOffer: true });
    expect(refused.status).toBe(400);
    expect((await refused.json()).error).toContain('العرض المخفي');
    expect(h.db.offer.create).not.toHaveBeenCalled();
  });

  it('PATCH /api/offers/:id refuses ticking «after the order» on a stored hidden offer', async () => {
    h.db.offer.findFirst.mockResolvedValueOnce({ ...OFFERS[0], product: { basePrice: 10 } });
    const res = await editOffer(new Request('https://oms.test/api/offers/truf_hidden', { method: 'PATCH', body: JSON.stringify({ postOrderOffer: true }) }), {
      params: Promise.resolve({ id: 'truf_hidden' }),
    });
    expect(res.status).toBe(400);
    expect(h.db.offer.update).not.toHaveBeenCalled();
  });

  it('the screen has the box, the badge, and keeps the two boxes exclusive', () => {
    const src = readFileSync(join(ROOT, 'src/components/products/ProductOffers.tsx'), 'utf8');
    expect(src).toContain('label="عرض مخفي — للبوت (وصفحات الهبوط إذا فعّلتها)"');
    expect(src).toMatch(/\{o\.hidden && \([\s\S]{0,300}مخفي/);
    expect(src).toContain('hidden: draft.hidden,');
    expect(src).toContain('hidden: on, ...(on && draft.postOrderOffer ? { postOrderOffer: false } : {})');
    expect(src).toContain('postOrderOffer: on, ...(on && draft.hidden ? { hidden: false } : {})');
  });
});

/* ═════════════════════════ the staff lines editor ═════════════════════════ */

describe('the lines editor keeps an order’s own hidden offer — live, priced and gifted by it', () => {
  const ORDER = {
    id: 'o9',
    countryId: SY.id,
    customerId: 'cust_1',
    confirmationStatus: 'NEW',
    shippingStatus: 'NOT_READY',
    settlementStatus: 'NOT_APPLICABLE',
    priceIncludesDelivery: false,
    totalAmount: 20,
    shippingCost: 0,
    deliveryFee: null,
    discountAmount: 0,
    offerId: 'truf_hidden',
    version: 1,
  };
  const args = (draft: Record<string, unknown> = {}) => ({
    order: ORDER,
    companyId: 'c1',
    country: { code: 'SY', minorUnit: 2, allowNegativeStock: true },
    draft,
  });

  beforeEach(() => {
    h.db.orderItem.findMany.mockResolvedValue([
      {
        id: 'l1',
        createdAt: new Date('2026-12-04T10:00:00Z'),
        productId: TRUF.id,
        productName: TRUF.name,
        quantity: 2,
        freeQuantity: 1,
        unitPrice: 10,
        discountShare: 0,
        lineTotal: 20,
        reservedQty: 0,
        deliveredQty: null,
        returnedQty: null,
      },
    ]);
    h.db.orderAddOn.findMany.mockResolvedValue([]);
    h.db.shippingBatch.findFirst.mockResolvedValue(null);
    h.db.settlementMatch.count.mockResolvedValue(0);
  });

  it('the order’s offer reads as live (not «ended»), and the hidden bundle is not offered as anybody else’s', async () => {
    const facts = await readOrderEditFacts(args());
    // 7/12: the gift is wording — an offer of «2 + 1» is three pieces, freeQuantity 0 (the order's own line stays 2 + 1)
    expect(facts.orderOffer).toMatchObject({ id: 'truf_hidden', quantity: 3, freeQuantity: 0, price: 20, live: true });
    expect(facts.offers.map((o) => o.id)).not.toContain('truf_hidden');
  });

  it('doubling the line keeps it on the offer: a line of 3 (a new order of the «2 + 1» offer) goes to 6 at 40, no «العرض انتهى»', async () => {
    // 7/12: the gift is wording — an offer of «2 + 1» is three pieces, freeQuantity 0: the line a new order writes is 3 + 0
    h.db.orderItem.findMany.mockResolvedValue([
      {
        id: 'l1', createdAt: new Date('2026-12-04T10:00:00Z'), productId: TRUF.id, productName: TRUF.name,
        quantity: 3, freeQuantity: 0, unitPrice: 20 / 3, discountShare: 0, lineTotal: 20, reservedQty: 0, deliveredQty: null, returnedQty: null,
      },
    ]);
    const preview = await previewOrderEdit(args({ lines: [{ lineId: 'l1', quantity: 6 }] }));
    expect(preview.problems.map((p) => p.code)).not.toContain('OFFER_ENDED');
    expect(preview.lines[0]).toMatchObject({
      quantity: { from: 3, to: 6 },
      freeQuantity: { from: 0, to: 0 },
      lineTotal: { from: 20, to: 40 },
      offerId: 'truf_hidden',
    });
    // the same units as the old 4 + 2: six leave the shelf, for the same 40.
    expect(preview.stock[0]).toMatchObject({ before: 3, after: 6 });
  });

  it('an order on a hidden offer that has since STOPPED reads as ended, like any stopped offer', async () => {
    OFFERS[0].status = 'INACTIVE';
    const facts = await readOrderEditFacts(args());
    expect(facts.orderOffer).toMatchObject({ id: 'truf_hidden', live: false });
  });
});
