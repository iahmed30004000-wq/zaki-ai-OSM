# a-refused-landing-order-leaves-the-cart-order-in-the-queue.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-086** — Zaki Pages order door: the cart's automatic order is ended «الزبون طلب بنفسه» BEFORE the customer's own order is taken — a refusal after the form leaves no order

```ts
/**
 * AUDIT PROOF (intake) — the customer's own order must only replace the cart's automatic order when it is TAKEN.
 *
 * `takeLandingOrder` (src/lib/v1/landing-door.ts) ends the unconfirmed automatic order of the customer's cart
 * («الزبون طلب بنفسه») BEFORE `createPublicOrder` runs, guarded by `passesTheForm` — the schema only. The engine can
 * still refuse the order after the schema (an offer that is no longer on sale, a field the shop made «إلزامي», …).
 * The rule the code states itself: «a typo the visitor is about to fix does not cost the queue its order».
 *
 * The harness below is the one of src/lib/a-cart-with-a-name-becomes-an-order.test.ts (lines 1-272), unchanged but
 * for the import paths. Fake values only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';

type Row = Record<string, any>;

const h = vi.hoisted(() => {
  const state = {
    settings: null as string | null,
    carts: [] as Row[],
    cartActivities: [] as Row[],
    products: [] as Row[],
    customers: [] as Row[],
    orders: [] as Row[],
    orderActivities: [] as Row[],
    offers: [] as Row[],
    slots: new Set<string>(),
    seq: 0,
  };
  const spies = {
    logAudit: vi.fn(),
    notify: vi.fn(),
    emitAppEvent: vi.fn(),
    queueConversions: vi.fn(),
    isBlocked: vi.fn(async () => false),
    flagRecentTwins: vi.fn(async () => []),
    endOrder: vi.fn(),
  };
  return { state, spies };
});
const s = h.state;

vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.spies.logAudit(...a) }));
vi.mock('@/lib/notify', () => ({ notify: (...a: unknown[]) => h.spies.notify(...a), afterResponse: (w: () => Promise<unknown>) => void w() }));
vi.mock('@/lib/apps/events', () => ({ emitAppEvent: (...a: unknown[]) => h.spies.emitAppEvent(...a) }));
vi.mock('@/lib/conversions/emit', () => ({ queueConversions: (...a: unknown[]) => h.spies.queueConversions(...a) }));
vi.mock('@/lib/blacklist', () => ({ isBlocked: (...a: unknown[]) => h.spies.isBlocked(...(a as [])), NEUTRAL_REFUSAL: 'تعذر إرسال الطلب' }));
vi.mock('@/lib/recent-twin-order', () => ({ flagRecentTwins: (...a: unknown[]) => h.spies.flagRecentTwins(...(a as [])) }));
vi.mock('@/lib/order-cancel', () => ({ endOrder: (...a: unknown[]) => h.spies.endOrder(...a) }));
vi.mock('@/lib/campaigns-server', () => ({ resolveCampaign: async () => null }));
vi.mock('@/lib/product-fixed-cost', () => ({ unitCostsOf: async () => new Map() }));
vi.mock('@/lib/delivery-fees', async (orig) => ({ ...(await orig<object>()), priceIncludesDeliveryFor: async () => false }));
vi.mock('@/lib/order-ref', () => ({ orderRefFields: async () => ({ orderNumber: `ORD-${++h.state.seq}` }) }));
vi.mock('@/lib/rate-limit', () => ({
  rateLimit: (key: string) => {
    if (h.state.slots.has(key)) return { allowed: false, retryAfterSec: 300 };
    h.state.slots.add(key);
    return { allowed: true, retryAfterSec: 0 };
  },
  releaseRateLimit: (key: string) => h.state.slots.delete(key),
}));
vi.mock('@/lib/offers', async (orig) => ({
  ...(await orig<object>()),
  activeOffersFor: async (_db: unknown, _c: string, productId: string) => h.state.offers.filter((o) => o.productId === productId),
  postOrderOfferFor: async () => null,
}));
vi.mock('@/lib/customer-identity', () => ({
  findOrCreateCustomer: async (_db: unknown, seed: Row) => {
    let c = h.state.customers.find((x) => x.companyId === seed.companyId && x.storeId === seed.storeId && x.phone === seed.phone);
    if (!c) {
      c = { id: `cust${++h.state.seq}`, companyId: seed.companyId, storeId: seed.storeId, phone: seed.phone, fullName: seed.fullName, city: seed.city, firstOrderDate: null };
      h.state.customers.push(c);
    }
    return c;
  },
}));

vi.mock('@/lib/db', () => {
  const dup = () => new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' });
  const cartBy = (where: Row) =>
    where.companyId_externalId
      ? s.carts.find((c) => c.companyId === where.companyId_externalId.companyId && c.externalId === where.companyId_externalId.externalId)
      : s.carts.find((c) => c.id === where.id && (!where.companyId || c.companyId === where.companyId));
  const pick = (row: Row | undefined, select?: Row) => {
    if (!row) return null;
    if (!select) return { ...row };
    return Object.fromEntries(Object.keys(select).map((k) => [k, row[k]]));
  };
  const cartView = (c: Row) => ({ ...c, region: c.regionId ? { name: c.regionId === 'amm' ? 'عمّان' : 'إربد' } : null });
  const writeCart = (row: Row, data: Row) => {
    for (const [k, v] of Object.entries(data)) {
      if (k === 'activities') s.cartActivities.push({ id: `ca${++s.seq}`, cartId: row.id, createdAt: new Date(), ...(v as Row).create });
      else row[k] = v;
    }
    row.updatedAt = new Date();
  };
  const inList = (v: unknown, cond: unknown) => (cond && typeof cond === 'object' && 'in' in (cond as Row) ? (cond as Row).in.includes(v) : cond === undefined || v === cond);
  const cartMatches = (c: Row, w: Row) =>
    (!w.id || c.id === w.id) &&
    (!w.companyId || c.companyId === w.companyId) &&
    (!('autoOrderAt' in w) || (w.autoOrderAt === null ? c.autoOrderAt == null : +c.autoOrderAt === +w.autoOrderAt)) &&
    (!('orderId' in w) || (w.orderId === null ? c.orderId == null : c.orderId === w.orderId)) &&
    inList(c.status, w.status) &&
    (!w.productId || c.productId != null) &&
    (!w.customerName || c.customerName != null) &&
    (!w.lastSeenAt || c.lastSeenAt >= w.lastSeenAt.gte);
  const productOf = (o: Row) => [o.productId, ...o.items.map((i: Row) => i.productId)];
  const orderMatches = (o: Row, w: Row) =>
    o.companyId === w.companyId &&
    (!w.orderNumber || o.orderNumber === w.orderNumber) &&
    (!w.id || o.id === w.id) &&
    (!w.storeId || o.storeId === w.storeId) &&
    (!w.customerId || w.customerId.in.includes(o.customerId)) &&
    (!w.source || o.source === w.source) &&
    (!w.confirmationStatus || w.confirmationStatus.in.includes(o.confirmationStatus)) &&
    (!w.createdAt || o.createdAt >= w.createdAt.gte) &&
    (!w.abandonedCarts || s.carts.some((c) => c.orderId === o.id)) &&
    (!w.OR || w.OR.some((x: Row) => (x.productId ? o.productId === x.productId : productOf(o).includes(x.items.some.productId)))) &&
    (!w.activities ||
      s.orderActivities.some(
        (a) => a.orderId === o.id && a.action === w.activities.some.action && a.metadata === w.activities.some.metadata
      ));
  const orderView = (o: Row) => ({ ...o, abandonedCarts: s.carts.filter((c) => c.orderId === o.id).map((c) => ({ id: c.id })) });

  const tx = {
    order: {
      create: async ({ data }: Row) => {
        const row = { id: `ord${++s.seq}`, createdAt: new Date(), items: [], ...data };
        s.orders.push(row);
        return row;
      },
    },
    orderItem: {
      createMany: async ({ data }: Row) => {
        for (const line of data) s.orders.find((o) => o.id === line.orderId)!.items.push(line);
        return { count: data.length };
      },
    },
    customer: { update: async () => ({}) },
    orderActivity: {
      create: async ({ data }: Row) => {
        s.orderActivities.push({ id: `oa${++s.seq}`, ...data });
        return data;
      },
    },
    landingPage: { update: async () => ({}) },
  };

  const db = {
    $transaction: async (fn: (t: unknown) => unknown) => fn(tx),
    company: { findUnique: async () => ({ settings: s.settings }) },
    country: { findFirst: async ({ where }: Row) => (where.code === 'JO' ? { id: 'jo' } : null) },
    region: { findMany: async () => [{ id: 'amm', name: 'عمّان' }, { id: 'irb', name: 'إربد' }] },
    product: {
      findFirst: async ({ where }: Row) => {
        const p = s.products.find((x) => x.id === where.id && x.companyId === where.companyId);
        return p ? { ...p } : null;
      },
    },
    user: { findFirst: async () => ({ id: 'admin', role: 'COMPANY_ADMIN' }) },
    orderChannel: { findFirst: async () => ({ id: 'ch-lp' }) },
    landingPageRecommendation: { findMany: async () => [] },
    deliveryFee: { findMany: async () => [] },
    customer: {
      findMany: async ({ where }: Row) =>
        s.customers.filter((c) => c.companyId === where.companyId && (!where.storeId || c.storeId === where.storeId) && where.phone.in.includes(c.phone)),
    },
    order: {
      findMany: async ({ where }: Row) => s.orders.filter((o) => orderMatches(o, where)).map(orderView),
      findFirst: async ({ where }: Row) => {
        const o = s.orders.find((x) => orderMatches(x, where));
        return o ? orderView(o) : null;
      },
      updateMany: async ({ where, data }: Row) => {
        const hit = s.orders.filter((o) => o.companyId === where.companyId && o.orderNumber === where.orderNumber);
        for (const o of hit) Object.assign(o, data);
        return { count: hit.length };
      },
    },
    orderActivity: tx.orderActivity,
    abandonedCart: {
      findUnique: async ({ where, select }: Row) => pick(cartBy(where), select),
      findFirst: async ({ where }: Row) => {
        const c = cartBy(where);
        return c ? cartView(c) : null;
      },
      create: async ({ data, select }: Row) => {
        if (s.carts.some((c) => c.companyId === data.companyId && c.externalId === data.externalId)) throw dup();
        const row: Row = { id: `cart${++s.seq}`, attempts: 0, orderId: null, autoOrderAt: null, createdAt: new Date() };
        writeCart(row, data);
        s.carts.push(row);
        return pick(row, select);
      },
      update: async ({ where, data, select }: Row) => {
        const row = cartBy(where);
        if (!row) throw new Error('no row');
        writeCart(row, data);
        return pick(row, select);
      },
      updateMany: async ({ where, data }: Row) => {
        const hit = s.carts.filter((c) => cartMatches(c, where));
        for (const c of hit) writeCart(c, data);
        return { count: hit.length };
      },
      groupBy: async ({ where }: Row) => [...new Set(s.carts.filter((c) => cartMatches(c, where)).map((c) => c.companyId))].map((companyId) => ({ companyId })),
      findMany: async ({ where, take }: Row) => s.carts.filter((c) => cartMatches(c, where)).slice(0, take),
    },
    abandonedCartActivity: {
      create: async ({ data }: Row) => {
        s.cartActivities.push({ id: `ca${++s.seq}`, createdAt: new Date(), ...data });
        return data;
      },
      findMany: async ({ where }: Row) =>
        s.cartActivities.filter((a) => where.cartId.in.includes(a.cartId) && a.userId != null && a.action === where.action),
    },
    // One cart per customer per product (21/11) is held by `a-cart-whose-customer-ordered-closes-itself.test.ts`.
    abandonedCartAlias: { findUnique: async () => null, create: async () => ({}) },
  };
  return { db, default: db };
});

import { upsertLandingCart, landingCartSchema } from '@/lib/v1/landing-carts';
import { takeLandingOrder } from '@/lib/v1/landing-door';
import { CART_ORDER_SOURCE } from '@/lib/abandoned-cart-rules';
const STORE = {
  id: 'store-jo',
  name: 'متجر',
  status: 'ACTIVE',
  countryId: 'jo',
  theme: null,
  country: { code: 'JO', currencyCode: 'JOD', orderPrefix: 'ORD', minorUnit: 3 },
};

const cart = (over: Record<string, unknown> = {}) =>
  landingCartSchema.parse({
    externalId: 'lead-1',
    landingPageId: 'lp1',
    landingPageName: 'رمانة',
    productId: 'p1',
    customerName: 'محمد',
    phone: '962790000923',
    city: 'عمّان',
    country: 'JO',
    ...over,
  });

const autoOrders = () => s.orders.filter((o) => o.source === CART_ORDER_SOURCE);
const cartRow = (externalId = 'lead-1') => s.carts.find((c) => c.externalId === externalId)!;
const cartLines = (action: string) => s.cartActivities.filter((a) => a.action === action);

beforeEach(() => {
  vi.clearAllMocks();
  h.spies.isBlocked.mockResolvedValue(false);
  h.spies.flagRecentTwins.mockResolvedValue([]);
  h.spies.endOrder.mockImplementation(async (input: Row) => {
    const o = s.orders.find((x) => x.id === input.orderId)!;
    Object.assign(o, { confirmationStatus: input.endAs, status: input.endAs, rejectionReason: input.reason, rejectionNote: input.rejectionNote });
    return { ok: true, orderNumber: o.orderNumber, attested: false, tookOff: false, courierCancelled: false, afterCommit: async () => undefined };
  });
  Object.assign(s, { settings: null, carts: [], cartActivities: [], customers: [], orders: [], orderActivities: [], seq: 0 });
  s.slots.clear();
  s.products = [{ id: 'p1', companyId: 'c1', sku: 'P1', name: 'دبس رمان', description: null, image: null, basePrice: 10, status: 'ACTIVE', storeId: STORE.id, store: STORE }];
  s.offers = [
    { id: 'o-one', productId: 'p1', name: 'عبوة', quantity: 1, freeQuantity: 0, price: 10, listPrice: 10, isDefault: false, deliveryIncluded: false },
    { id: 'o-two', productId: 'p1', name: 'عبوتين', quantity: 2, freeQuantity: 0, price: 18, listPrice: 18, isDefault: true, deliveryIncluded: false },
  ];
});

describe('the customer orders by himself on the page, and the door REFUSES his order after the form', () => {
  const landing = (over: Record<string, unknown> = {}) =>
    takeLandingOrder('c1', {
      productId: 'p1',
      offerId: 'o-one',
      landingPageId: 'lp1',
      full_name: 'محمد',
      phone: '0790000923',
      alt_phone: null,
      address: 'شارع الجامعة، بناية ٣',
      city: 'عمّان',
      notes: null,
      campaign: null,
      deviceClass: 'mobile',
      ...over,
    } as never);

  it('CONTROL: the same body with a live offer is taken, and only then is the automatic order ended', async () => {
    await upsertLandingCart('c1', cart());
    const r = await landing();
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(h.spies.endOrder).toHaveBeenCalledTimes(1);
  });

  it('an offer that is no longer on sale: the order is refused, so the automatic order stays NEW in the queue', async () => {
    await upsertLandingCart('c1', cart());
    expect(autoOrders()).toHaveLength(1);

    // the page still holds an offer id the owner stopped a minute ago
    const r = await landing({ offerId: 'o-gone' });
    expect(r.ok).toBe(false);
    expect(s.orders.filter((o) => o.source === 'Landing Page')).toHaveLength(0);

    // nothing was taken from the customer, so nothing may be taken from the queue
    expect(h.spies.endOrder).not.toHaveBeenCalled();
    expect(autoOrders()[0].confirmationStatus).toBe('NEW');
  });

  it('a field the shop made «إلزامي» left blank: the order is refused, so the automatic order stays NEW in the queue', async () => {
    // the shop's «الدفع» asks for a second number
    s.products[0].store = { ...STORE, theme: JSON.stringify({ checkout: { required: ['altPhone'] } }) };
    await upsertLandingCart('c1', cart());
    expect(autoOrders()).toHaveLength(1);

    const r = await landing({ alt_phone: null });
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.body.fieldErrors).toMatchObject({ alt_phone: 'اكتب رقم هاتف بديل' });
    expect(s.orders.filter((o) => o.source === 'Landing Page')).toHaveLength(0);

    expect(h.spies.endOrder).not.toHaveBeenCalled();
    expect(autoOrders()[0].confirmationStatus).toBe('NEW');
  });
});
```
