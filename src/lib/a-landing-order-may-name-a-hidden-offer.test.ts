import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A LANDING ORDER MAY NAME A HIDDEN OFFER — at the standalone landing door, and nowhere else (2026-12-04).
 *
 * Zaki Pages gets a per-page toggle «show hidden offer»: such a page reads the product with `?include_hidden=1` and may
 * send the hidden offer's id as the order's `offerId`. The engine (`createPublicOrder`) honours it only when the door
 * sets `allowNamedHiddenOffer` — `takeLandingOrder` does, no other door does — and NEVER picks it by itself:
 *
 *   · named, at the landing door → the order is the bundle: 2 + 1, 20 on a base of 10;
 *   · named, at any other door (storefront, own landing pages, cart) → refused exactly as an unknown id: 400 `offerId`;
 *   · not named → priced exactly as before: a product whose only live offer is hidden sells at its base price.
 *
 * The real `activeOffersFor` runs over a table that honours the WHERE, so a hidden row reaching the default read fails.
 */

const { db, tx, spies, table } = vi.hoisted(() => {
  type Json = Record<string, unknown>;
  const table: { rows: Json[] } = { rows: [] };
  const fits = (where: Json | undefined, row: Json): boolean => {
    if (!where) return true;
    return Object.entries(where).every(([k, w]) => {
      if (k === 'OR') return (w as Json[]).some((x) => fits(x, row));
      if (w === null) return row[k] === null || row[k] === undefined;
      if (typeof w === 'object' && !(w instanceof Date)) {
        const f = w as { in?: unknown[]; gt?: Date };
        if (f.in) return f.in.includes(row[k]);
        if (f.gt) return row[k] instanceof Date && (row[k] as Date) > f.gt;
        return true;
      }
      return row[k] === w;
    });
  };
  const tx = {
    order: { create: vi.fn(async ({ data }: { data: Json }) => ({ ...data, id: 'o-new', createdAt: new Date() })) },
    orderItem: { createMany: vi.fn(async (args: { data: Json[] }) => ({ count: args.data.length })) },
    customer: { update: vi.fn() },
    orderActivity: { create: vi.fn() },
    landingPage: { update: vi.fn() },
  };
  const db = {
    region: { findMany: vi.fn(async () => [{ id: 'r1', name: 'عمّان' }]) },
    offer: {
      findMany: vi.fn(async ({ where, select }: { where?: Json; select?: Json }) =>
        table.rows
          .filter((r) => fits(where, r))
          .map((r) => (select ? Object.fromEntries(Object.keys(select).filter((k) => select[k] === true).map((k) => [k, r[k]])) : r))
      ),
    },
    order: { findMany: vi.fn(async () => []), groupBy: vi.fn(async () => []) },
    orderActivity: { create: vi.fn() },
    orderChannel: { findFirst: vi.fn(async () => null) },
    store: { findFirst: vi.fn(async () => ({ priceIncludesDelivery: false })) },
    productionBatch: { findMany: vi.fn(async () => []) },
    productFixedCost: { findMany: async () => [] },
    landingPageRecommendation: { findMany: vi.fn(async () => []) },
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const spies = {
    findOrCreateCustomer: vi.fn(async () => ({ id: 'cust-1', firstOrderDate: null, fullName: 'زبون', city: 'عمّان' })),
  };
  return { db, tx, spies, table };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/apps/events', () => ({ emitAppEvent: vi.fn() }));
vi.mock('@/lib/conversions/emit', () => ({ queueConversions: vi.fn() }));
vi.mock('@/lib/customer-identity', () => ({ findOrCreateCustomer: (...a: unknown[]) => spies.findOrCreateCustomer(...(a as [])) }));
vi.mock('@/lib/order-ref', () => ({ orderRefFields: vi.fn(async () => ({ orderNumber: 'JO1-0001' })) }));
vi.mock('@/lib/blacklist', () => ({ isBlocked: vi.fn(async () => false), NEUTRAL_REFUSAL: 'x' }));
vi.mock('@/lib/notify', () => ({ notify: vi.fn(), afterResponse: (w: () => Promise<unknown>) => { void w(); } }));

import { createPublicOrder, type SellingSurface } from './public-order';

const offer = (over: Record<string, unknown>) => ({
  companyId: 'c1',
  productId: 'p1',
  freeQuantity: 0,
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

const HIDDEN = offer({ id: 'hid', name: '2 + 1 مجاناً', quantity: 2, freeQuantity: 1, sellingPrice: 20, hidden: true });
const VISIBLE = offer({ id: 'vis', name: 'ثلاث علب', quantity: 3, sellingPrice: 27, isDefault: true });

let scope = 0;
const surface = (allowNamedHiddenOffer?: boolean): SellingSurface => ({
  companyId: 'c1',
  store: { id: 'store-a', countryId: 'jo', country: { code: 'JO', currencyCode: 'USD', orderPrefix: 'ORD', minorUnit: 2 } },
  products: [{ id: 'p1', name: 'ترافل', image: null, basePrice: 10 }],
  landingPage: null,
  source: 'LANDING_PAGE',
  campaignId: null,
  dedupeScope: `hidden-${scope++}`,
  notice: { title: 'طلب', message: (n: string) => n },
  ...(allowNamedHiddenOffer === undefined ? {} : { allowNamedHiddenOffer }),
});

const body = (offerId: string) => ({
  full_name: 'زبون تجريبي',
  phone: '0790000000',
  address: 'شارع الاختبار، بناية ٣',
  city: 'عمّان',
  offerId,
});

const written = () => tx.order.create.mock.calls[0][0].data;

beforeEach(() => {
  vi.clearAllMocks();
  table.rows = [HIDDEN, VISIBLE];
});

describe('at the landing door (allowNamedHiddenOffer), a NAMED hidden offer is the order', () => {
  it('2 + 1 مجاناً at 20 on a base of 10 (stored 2 + 1): three pieces, no gift', async () => {
    const r = await createPublicOrder(surface(true), body('hid'));
    expect(r.ok, JSON.stringify(r)).toBe(true);
    // 7/12: the gift is wording — an offer of «2 + 1» is three pieces, freeQuantity 0 (the stored offer row stays 2 + 1: folded at read)
    expect(written()).toMatchObject({ offerId: 'hid', quantity: 3, freeQuantity: 0, sellingPrice: 20, totalAmount: 20 });
    expect(tx.orderItem.createMany.mock.calls[0][0].data[0]).toMatchObject({ quantity: 3, freeQuantity: 0, lineTotal: 20 });
  });

  it('a visible offer is taken exactly as before', async () => {
    const r = await createPublicOrder(surface(true), body('vis'));
    expect(r.ok).toBe(true);
    expect(written()).toMatchObject({ offerId: 'vis', quantity: 3, freeQuantity: 0, sellingPrice: 27 });
  });

  it('a stopped or ended hidden offer is refused as any unknown id', async () => {
    table.rows = [{ ...HIDDEN, status: 'INACTIVE' }, VISIBLE];
    const stopped = await createPublicOrder(surface(true), body('hid'));
    expect(!stopped.ok && stopped.body.fieldErrors).toHaveProperty('offerId');
    table.rows = [{ ...HIDDEN, endsAt: new Date('2020-01-01') }, VISIBLE];
    const ended = await createPublicOrder(surface(true), body('hid'));
    expect(!ended.ok && ended.body.fieldErrors).toHaveProperty('offerId');
    expect(tx.order.create).not.toHaveBeenCalled();
  });

  it('never implicit: with no offerId and only a hidden offer live, the product sells at its base price', async () => {
    table.rows = [HIDDEN];
    const r = await createPublicOrder(surface(true), body(''));
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(written()).toMatchObject({ offerId: null, quantity: 1, freeQuantity: 0, sellingPrice: 10 });
  });
});

describe('NEGATIVE: every other door never reaches a hidden offer', () => {
  it.each([[undefined], [false]])('allowNamedHiddenOffer %s ⇒ the hidden id is a 400 on `offerId`, and nothing is written', async (flag) => {
    const r = await createPublicOrder(surface(flag as boolean | undefined), body('hid'));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.status).toBe(400);
    expect(r.body.fieldErrors).toHaveProperty('offerId');
    expect(tx.order.create).not.toHaveBeenCalled();
  });

  it('and the read those doors make never even asked for the hidden rows', async () => {
    await createPublicOrder(surface(), body('vis'));
    for (const [args] of db.offer.findMany.mock.calls) {
      if (args?.where?.postOrderOffer === false) expect(args.where.hidden).toBe(false);
    }
  });
});
