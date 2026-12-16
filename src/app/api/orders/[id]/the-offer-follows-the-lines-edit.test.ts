import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «تعديل السطور بيربط الطلب بالعرض الجديد» — THE OFFER FOLLOWS THE LINES, ONLY WHEN THE COMPANY SAYS SO (F-10 · A-007 · D-03).
 *
 * The finding: an edit of the lines saved counts and prices only. The order kept the offer it was taken on, its «السعر شامل
 * التوصيل», its gift total and its cost estimate — so a fee was added on top of an offer that includes delivery, or not added to
 * one that does not. The owner has not ruled (D-03), so the re-bind is an OPTION, `Company.settings.offerFollowsLines`, OFF.
 *
 *  · OFF (the default, and on any failure to read it): the stored order is exactly what the door wrote before — offer, promise,
 *    gift total, cost, total — and the card's preview is the figure written.
 *  · ON: the order follows the offer its new lines are sold on, «شامل التوصيل» is re-derived when that offer moved (an offer's
 *    yes, else the store's policy), the total is `computeCod`'s with that promise, and the direct save writes the gift total and
 *    the cost estimate the way an approved request does. An approved request ends in the same state as the direct edit.
 *
 * The route is the REAL `PATCH /api/orders/[id]` — the database is the fake of `an-approved-lines-edit-is-written-whole.test.ts`
 * (copied, plus the company row, the store's policy and the live offers). Figures are JOD, three places, worked beside each case.
 * ═══════════════════════════════════════════════════════════════════════
 */

type Row = Record<string, any>;


const { fake, requireContext, logAudit, notify, activeOffersFor, activeOffersForProducts, adapterFor, can, authorize } = vi.hoisted(() => {
  const fake = {
    order: {} as Row,
    lines: [] as Row[],
    products: [] as Row[],
    addOns: [] as Row[],
    /** Units physically on the shelf, per product. */
    shelf: {} as Record<string, number>,
    /** Units other orders hold, per product. */
    elsewhere: {} as Record<string, number>,
    /** What one unit of a product cost, per product. */
    costs: {} as Record<string, number>,
    /** The FIXED COST an admin set for a product (`ProductFixedCost`) — none, unless a test says so. */
    figures: {} as Record<string, number>,
    request: {} as Row,
    batch: null as Row | null,
    offerRow: null as Row | null,
    provider: { id: 'co1', name: 'أرامكس', code: 'ARAMEX', adapterCode: 'x', apiEnabled: true, apiConfig: null, apiCredentials: null } as Row,
    claims: 0,
    /** The company's settings document (`Company.settings`) — where the switch lives. */
    settings: {} as Row,
    /** The company row cannot be read at all. */
    settingsFail: false,
    /** The store's «السعر شامل التوصيل» policy. */
    storePolicy: false,
    /** The live offers, per product, as `activeOffersForProducts` answers. */
    live: {} as Record<string, Row[]>,
    activities: [] as Row[],
    notes: [] as Row[],
    customerWrites: [] as Row[],
    /** `model.method` of every write, in order. */
    writes: [] as string[],
    hooks: {} as Record<string, () => void>,
    db: null as any,
    tx: null as any,
  };

  const matches = (row: Row, where: Row): boolean =>
    Object.entries(where).every(([key, want]) => {
      if (key === 'AND') return (want as Row[]).every((w) => matches(row, w));
      if (key === 'OR') return (want as Row[]).some((w) => matches(row, w));
      if (want !== null && typeof want === 'object' && !(want instanceof Date)) {
        const value = row[key];
        if ('in' in want && !(want.in as unknown[]).includes(value)) return false;
        if ('gt' in want && !(typeof value === 'number' && value > want.gt)) return false;
        if ('not' in want && value === want.not) return false;
        return true;
      }
      return row[key] === want;
    });

  const pick = (row: Row, select?: Row): Row =>
    !select ? { ...row } : Object.fromEntries(Object.keys(select).map((k) => [k, row[k]]));

  const WRITE = new Set(['create', 'createMany', 'update', 'updateMany', 'delete', 'deleteMany', 'upsert']);
  let newLine = 0;

  const models: Record<string, Record<string, (args: Row) => unknown>> = {
    order: {
      findUnique: () => ({ ...fake.order }),
      updateMany: ({ where, data }) => {
        if (where.id !== fake.order.id) return { count: 0 };
        if (where.version !== undefined && where.version !== fake.order.version) return { count: 0 };
        if (where.trackingNumber !== undefined && where.trackingNumber !== fake.order.trackingNumber) return { count: 0 };
        const { version, ...columns } = data;
        Object.assign(fake.order, columns);
        if (version?.increment) fake.order.version += version.increment;
        return { count: 1 };
      },
    },
    orderItem: {
      findMany: ({ where, select }) => fake.lines.filter((l) => matches(l, where)).map((l) => pick(l, select)),
      findFirst: ({ where, select }) => {
        const hit = fake.lines.find((l) => matches(l, where));
        return hit ? pick(hit, select) : null;
      },
      deleteMany: ({ where }) => {
        const kept = fake.lines.filter((l) => !matches(l, where));
        const count = fake.lines.length - kept.length;
        fake.lines = kept;
        return { count };
      },
      createMany: ({ data }) => {
        fake.hooks.beforeCreateMany?.();
        for (const row of data as Row[]) {
          newLine += 1;
          fake.lines.push({ id: `line-new-${newLine}`, createdAt: new Date(1), reservedQty: 0, deliveredQty: null, returnedQty: null, ...row });
        }
        return { count: (data as Row[]).length };
      },
      update: ({ where, data }) => {
        const hit = fake.lines.find((l) => l.id === where.id);
        if (!hit) throw new Error('fake db: orderItem.update on a line that is not there');
        Object.assign(hit, data);
        return { ...hit };
      },
      // `reservedElsewhere`: what OTHER orders hold of one product.
      aggregate: ({ where }) => ({ _sum: { reservedQty: fake.elsewhere[where.productId] ?? 0 } }),
    },
    orderAddOn: {
      findMany: ({ where }) => fake.addOns.filter((a) => matches(a, where)).map((a) => ({ ...a })),
      aggregate: () => ({ _sum: { reservedQty: 0 } }),
    },
    product: {
      findMany: ({ where, select }) => {
        if (!select?.basePrice) fake.hooks.onLateProductRead?.();
        return fake.products.filter((p) => matches(p, where)).map((p) => pick(p, select));
      },
    },
    productionBatch: {
      aggregate: ({ where }) => ({ _sum: { quantityRemaining: fake.shelf[where.productId] ?? 0 } }),
      findMany: ({ where }) =>
        (where.productId.in as string[])
          .filter((id) => (fake.shelf[id] ?? 0) > 0)
          .map((id) => ({ productId: id, quantityRemaining: fake.shelf[id], costPerUnit: fake.costs[id] ?? 0 })),
    },
    // The fixed figures, answered the way the table does: this company's, for the products asked, and only the ones that have a row.
    productFixedCost: {
      findMany: ({ where }) =>
        Object.entries(fake.figures)
          // 'company-0001' is `COMPANY` below — hoisted code cannot see the constant, so the figure's company is spelled out here.
          .filter(([productId]) => where.companyId === 'company-0001' && (where.productId.in as string[]).includes(productId))
          .map(([productId, amount]) => ({ productId, amount })),
    },
    offer: { findFirst: () => fake.offerRow },
    shippingBatch: { findFirst: () => fake.batch },
    settlementMatch: { count: () => fake.claims },
    orderChangeRequest: {
      findFirst: ({ where }) => (where.id === fake.request.id ? { ...fake.request } : null),
      updateMany: ({ where, data }) => {
        // only what the filter asks: a write without `appliedAt: null` would stamp over the winner's name
        if (where.id !== fake.request.id || (where.appliedAt === null && fake.request.appliedAt)) return { count: 0 };
        Object.assign(fake.request, data);
        return { count: 1 };
      },
    },
    orderActivity: {
      create: ({ data }) => {
        fake.activities.push(data);
        return { id: `activity-${fake.activities.length}`, ...data };
      },
    },
    orderNote: {
      create: ({ data }) => {
        fake.notes.push(data);
        return data;
      },
    },
    orderIssue: { findMany: () => [] },
    orderStatusLog: { create: ({ data }) => data },
    deliveryProvider: { findFirst: () => fake.provider },
    company: {
      findUnique: () => {
        if (fake.settingsFail) throw new Error('db down');
        return { settings: JSON.stringify(fake.settings) };
      },
    },
    store: { findFirst: () => ({ priceIncludesDelivery: fake.storePolicy }) },
    customer: {
      update: ({ data }) => {
        fake.customerWrites.push(data);
        return data;
      },
      /*
       * The customer as the request found her (30/10): a request whose every value is already on the order is not stamped
       * «applied», so the route reads her row to tell a new name from the same one. The name the requests below start from.
       */
      findUnique: () => ({ fullName: 'أحمد', address: null, city: null, phone: '0790000001', rawPhone: '0790000001', altPhone: null }),
    },
  };

  const client = (withTransaction: boolean) => {
    const held: Row = {};
    for (const [name, methods] of Object.entries(models)) {
      held[name] = Object.fromEntries(
        Object.entries(methods).map(([method, answer]) => [
          method,
          async (args: Row = {}) => {
            if (WRITE.has(method)) fake.writes.push(`${name}.${method}`);
            return answer(args);
          },
        ])
      );
    }
    held.$executeRaw = async () => 0; // the advisory locks of `reserveOrderLines`
    if (withTransaction) {
      held.$transaction = async (fn: (t: unknown) => Promise<unknown>) => {
        fake.hooks.atTxStart?.();
        const before = {
          order: { ...fake.order },
          lines: fake.lines.map((l) => ({ ...l })),
          activities: [...fake.activities],
          notes: [...fake.notes],
          request: { ...fake.request },
        };
        try {
          return await fn(fake.tx);
        } catch (e) {
          fake.order = before.order;
          fake.lines = before.lines;
          fake.activities = before.activities;
          fake.notes = before.notes;
          fake.request = before.request;
          throw e;
        }
      };
    }
    return new Proxy(held, {
      get: (target, key) => {
        if (typeof key === 'symbol' || key === 'then') return undefined;
        if (key in target) return target[key];
        throw new Error(`fake db: «${key}» is not modelled`);
      },
    });
  };

  fake.db = client(true);
  fake.tx = client(false);

  return {
    fake,
    requireContext: vi.fn(),
    logAudit: vi.fn(),
    notify: vi.fn(),
    activeOffersFor: vi.fn<(...a: unknown[]) => Promise<Row[]>>(),
    activeOffersForProducts: vi.fn<(...a: unknown[]) => Promise<Map<string, Row[]>>>(),
    adapterFor: vi.fn(),
    can: vi.fn(),
    authorize: vi.fn(),
  };
});

vi.mock('@/lib/db', () => ({ db: fake.db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/notify', () => ({ notify: (...a: unknown[]) => notify(...a) }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: vi.fn() }));
vi.mock('@/lib/auth', () => ({ requireAuth: vi.fn() }));
vi.mock('@/lib/authorization', () => ({
  authorize: (...a: unknown[]) => authorize(...a),
  can: (...a: unknown[]) => can(...a),
  getPermissionScope: () => ({ scope: 'ALL_COMPANY' }),
}));
vi.mock('@/lib/rbac', () => ({
  assertOrderAccess: async () => ({ allowed: true, order: { ...fake.order } }),
  orderVisibilityWhere: () => ({}),
}));
// What is on sale is the test's to say (`fake.live`), through both readers.
vi.mock('@/lib/offers', async (original) => ({
  ...(await original<typeof import('@/lib/offers')>()),
  activeOffersFor: (...a: unknown[]) => activeOffersFor(...a),
  activeOffersForProducts: (...a: unknown[]) => activeOffersForProducts(...a),
}));
vi.mock('@/lib/couriers', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  adapterFor: (...a: unknown[]) => adapterFor(...a),
}));

import { PATCH } from './route';
import { forgetOfferFollowsLines } from '@/lib/offer-follows-lines-switch';
import { previewOrderDiscount } from '@/lib/order-discount-preview';
import { previewOrderEdit, type EditableOrderRow } from '@/lib/order-edit-facts';
import { storedLinesFrom } from '@/lib/change-request-raise-lines';
import { previewStoredRequest } from '@/lib/change-request-review-facts';

const COMPANY = 'company-0001';
const STORE = 'store-0001';
const ORDER_ID = '11111111-2222-4333-8444-555555555555';
const REQUEST_ID = 'aaaaaaaa-1111-4222-8333-444444444444';
const CREAM = 'prod-cream-0001';
const SOAP = 'prod-soap-00002';

const JOD = { id: 'country-jo', code: 'JO', currencyCode: 'JOD', minorUnit: 3, allowNegativeStock: false };

/** «قطعة واحدة»: one piece at 7 — the fee is on top. */
const ONE = {
  id: 'offer-one', name: 'قطعة واحدة', quantity: 1, freeQuantity: 0, price: 7, listPrice: null, compareAtPrice: null,
  isDefault: true, deliveryIncluded: false, endsAt: null, hidden: false,
};
/** «تلات قطع بـ14 شامل التوصيل»: three pieces at 14, delivery included. */
const THREE = {
  id: 'offer-three', name: 'تلات قطع', quantity: 3, freeQuantity: 0, price: 14, listPrice: null, compareAtPrice: null,
  isDefault: false, deliveryIncluded: true, endsAt: null, hidden: false,
};

const patch = (body: unknown) =>
  PATCH(
    new Request(`http://localhost/api/orders/${ORDER_ID}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: ORDER_ID }) }
  );

const REASON = 'الزبون غيّر الكمية على التلفون';
/** The card's save: the box is the line's TOTAL, as the card sends it. */
const save = (items: Row[], more: Row = {}) => patch({ expectedVersion: 3, reason: REASON, items, ...more });
const apply = () => patch({ expectedVersion: 3, changeRequestId: REQUEST_ID });

const line = (over: Row): Row => ({
  companyId: COMPANY, orderId: ORDER_ID, discountShare: 0, reservedQty: 0, deliveredQty: null, returnedQty: null,
  addedById: 'agent-1', addedStage: 'INTAKE', createdAt: new Date(0), freeQuantity: 0, ...over,
});

const OPEN = { status: 'CONTACTING', confirmationStatus: 'IN_PROGRESS', shippingStatus: 'NOT_READY', settlementStatus: 'NOT_APPLICABLE' };
const CONFIRMED = { status: 'CONFIRMED', confirmationStatus: 'CONFIRMED', shippingStatus: 'READY_FOR_PICKUP', settlementStatus: 'PENDING_COLLECTION' };

const baseOrder = (over: Row): Row => ({
  id: ORDER_ID, orderNumber: 'JO-1', companyId: COMPANY, storeId: STORE, countryId: JOD.id, customerId: 'cu1',
  productId: SOAP, productNameSnapshot: 'صابون', discountAmount: 0, shippingCost: 2.5, deliveryFee: null,
  version: 3, shippedAt: null, labelPrintedAt: null, trackingNumber: null, courierSendStartedAt: null, shippingBatchId: null,
  deliveryProviderId: null, moderatorId: null, claimedById: null, lockedById: null, lockExpiresAt: null, regionId: null,
  customerNotes: null, ...OPEN, ...over,
});

const reset = () => {
  fake.addOns = [];
  fake.products = [
    { id: SOAP, companyId: COMPANY, name: 'صابون', basePrice: 7, status: 'ACTIVE' },
    { id: CREAM, companyId: COMPANY, name: 'كريم', basePrice: 12, status: 'ACTIVE' },
  ];
  fake.shelf = { [SOAP]: 50, [CREAM]: 50 };
  fake.elsewhere = {};
  fake.costs = { [SOAP]: 3, [CREAM]: 2.5 };
  fake.figures = {};
  fake.batch = null;
  fake.offerRow = null;
  fake.claims = 0;
  fake.activities = [];
  fake.notes = [];
  fake.customerWrites = [];
  fake.writes = [];
  fake.hooks = {};
  fake.settings = {};
  fake.settingsFail = false;
  fake.storePolicy = false;
  fake.live = { [SOAP]: [ONE, THREE] };
};

/** Order A — taken on «قطعة واحدة»: 1 piece at 7, the fee 2.500 on top → 9.500 collected; it cost 3. */
const seedA = (over: Row = {}) => {
  reset();
  fake.order = baseOrder({
    quantity: 1, freeQuantity: 0, sellingPrice: 7, totalAmount: 9.5, priceIncludesDelivery: false, estimatedCostOfGoods: 3,
    offerId: ONE.id, ...over,
  });
  fake.lines = [line({ id: 'line-soap-01', productId: SOAP, productName: 'صابون', quantity: 1, unitPrice: 7, lineTotal: 7 })];
};

/** Order B — taken on «تلات قطع» with the product's gift of 1: 3 (+1) at 14, delivery included → 14 collected; it cost 4 × 3 = 12. */
const seedB = (over: Row = {}) => {
  reset();
  fake.order = baseOrder({
    quantity: 4, freeQuantity: 1, sellingPrice: 14, totalAmount: 14, priceIncludesDelivery: true, estimatedCostOfGoods: 12,
    offerId: THREE.id, ...over,
  });
  fake.lines = [line({ id: 'line-soap-01', productId: SOAP, productName: 'صابون', quantity: 3, freeQuantity: 1, unitPrice: 4.667, lineTotal: 14 })];
};

const switchOn = () => {
  fake.settings = { offerFollowsLines: { enabled: true, enabledAt: '2026-12-16T00:00:00.000Z' } };
  forgetOfferFollowsLines();
};

/** What the finding is about: the order's offer, its promise, its gift total, its cost and what is collected. */
const stored = () => ({
  offerId: fake.order.offerId,
  priceIncludesDelivery: fake.order.priceIncludesDelivery,
  freeQuantity: fake.order.freeQuantity,
  estimatedCostOfGoods: fake.order.estimatedCostOfGoods,
  sellingPrice: fake.order.sellingPrice,
  totalAmount: fake.order.totalAmount,
});
const linesOf = () => fake.lines.map((l) => ({ productId: l.productId, quantity: l.quantity, freeQuantity: l.freeQuantity, lineTotal: l.lineTotal }));
const ok = async (res: Response) => expect(res.status, await res.clone().text()).toBe(200);

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({
    user: { id: 'owner', name: 'المالك', role: 'COMPANY_ADMIN' }, companyId: COMPANY, storeId: STORE, countryId: JOD.id, country: JOD,
  });
  can.mockImplementation((_u: unknown, key: string) => key !== 'ops.edit_in_batch');
  authorize.mockReturnValue({ allowed: true });
  logAudit.mockResolvedValue(undefined);
  notify.mockResolvedValue(undefined);
  activeOffersFor.mockImplementation(async (...a: unknown[]) => fake.live[a[2] as string] ?? []);
  activeOffersForProducts.mockImplementation(
    async (...a: unknown[]) => new Map((a[2] as string[]).map((id) => [id, fake.live[id] ?? []]))
  );
  adapterFor.mockReturnValue({ automated: false, code: 'MANUAL', name: 'يدوي' });
  forgetOfferFollowsLines();
  seedA();
});

/* ─────────────────────────── Ⅰ · OFF: today's door, figure for figure ─────────────────────────── */

describe('Ⅰ · OFF — the stored order is what the door wrote before', () => {
  it('A: «قطعة واحدة» edited to 3 pieces at 14 keeps the offer, the fee on top, the gift total and the cost — 16.500', async () => {
    await ok(await save([{ productId: SOAP, quantity: 3, unitPrice: 14, priceChecked: true }]));
    // 14 + 2.500 — the order still says «قطعة واحدة», so the fee is charged on top of a bundle that promises delivery
    expect(stored()).toEqual({
      offerId: ONE.id, priceIncludesDelivery: false, freeQuantity: 0, estimatedCostOfGoods: 3, sellingPrice: 14, totalAmount: 16.5,
    });
  });

  it('B: «تلات قطع» edited to 1 piece at 7 keeps the bundle and its promise — 7, no fee', async () => {
    seedB();
    await ok(await save([{ productId: SOAP, quantity: 1, unitPrice: 7, priceChecked: true }]));
    expect(stored()).toEqual({
      offerId: THREE.id, priceIncludesDelivery: true, freeQuantity: 1, estimatedCostOfGoods: 12, sellingPrice: 7, totalAmount: 7,
    });
    expect(linesOf()).toEqual([{ productId: SOAP, quantity: 1, freeQuantity: 1, lineTotal: 7 }]);
  });

  it('absent, switched off, unreadable or malformed — the same order, byte for byte, and no offer or policy is read for it', async () => {
    const runs: Row[] = [];
    for (const setting of ['absent', 'off', 'fails', 'malformed'] as const) {
      seedA();
      forgetOfferFollowsLines();
      if (setting === 'off') fake.settings = { offerFollowsLines: { enabled: false, enabledAt: null } };
      if (setting === 'fails') fake.settingsFail = true;
      if (setting === 'malformed') fake.settings = { offerFollowsLines: { enabled: 'yes', enabledAt: 'not a date' } };
      activeOffersForProducts.mockClear();
      await ok(await save([{ productId: SOAP, quantity: 3, unitPrice: 14, priceChecked: true }]));
      expect(activeOffersForProducts.mock.calls.filter((c) => (c[5] as Row | undefined)?.includeHidden === true)).toEqual([]);
      runs.push({ order: { ...fake.order }, lines: fake.lines.map((l) => ({ ...l, createdAt: undefined, id: undefined })) });
    }
    for (const run of runs.slice(1)) expect(run).toEqual(runs[0]);
  });

  it('the card’s preview of the goods is the figure the door stores', async () => {
    const draft = [{ quantity: 3, price: '14' }];
    await ok(await save([{ productId: SOAP, quantity: 3, unitPrice: 14, priceChecked: true }], { discountAmount: 1.25 }));
    const preview = previewOrderDiscount({ lines: draft, discount: '1.250', minorUnit: JOD.minorUnit });
    expect(preview.kind).toBe('ok');
    if (preview.kind !== 'ok') return;
    expect(preview.after).toBe(fake.order.sellingPrice - fake.order.discountAmount);
    // and what is collected is that figure and the fee the order's own promise says (`computeCod` — not added here)
    expect(fake.order.totalAmount).toBe(15.25);
  });
});

/* ─────────────────────────── Ⅱ · ON: the two cases of the finding ─────────────────────────── */

describe('Ⅱ · ON — the order follows the offer its new lines are sold on', () => {
  beforeEach(switchOn);

  it('A: «قطعة واحدة» → 3 pieces at 14 is «تلات قطع»: delivery included, 14 collected, the cost 3 × 3 = 9', async () => {
    await ok(await save([{ productId: SOAP, quantity: 3, unitPrice: 14, priceChecked: true }]));
    expect(stored()).toEqual({
      offerId: THREE.id, priceIncludesDelivery: true, freeQuantity: 0, estimatedCostOfGoods: 9, sellingPrice: 14, totalAmount: 14,
    });
    const said = JSON.parse(fake.activities.find((a) => a.action === 'ORDER_UPDATED')!.metadata);
    expect(said.offerFollowsLines).toEqual({ offerFrom: ONE.id, offerTo: THREE.id, deliveryIncludedFrom: false, deliveryIncludedTo: true });
  });

  it('B: «تلات قطع» → 1 piece at 7 is «قطعة واحدة»: the fee is back on top — 9.500; the gift of 1 stays; the cost 2 × 3 = 6', async () => {
    seedB();
    switchOn();
    await ok(await save([{ productId: SOAP, quantity: 1, unitPrice: 7, priceChecked: true }]));
    expect(stored()).toEqual({
      offerId: ONE.id, priceIncludesDelivery: false, freeQuantity: 1, estimatedCostOfGoods: 6, sellingPrice: 7, totalAmount: 9.5,
    });
    expect(linesOf()).toEqual([{ productId: SOAP, quantity: 1, freeQuantity: 1, lineTotal: 7 }]);
  });

  it('a direct lines save rewrites freeQuantity and the cost', async () => {
    // كريم 2 (+1) for 24 and صابون 1 for 7, no offer on the cream: 3 + 1 = 4 units… cost 2 × 2.5 + 1 × 2.5 + 3 = 10.5
    seedA({ quantity: 4, freeQuantity: 1, sellingPrice: 31, totalAmount: 33.5, estimatedCostOfGoods: 10.5, productId: CREAM });
    fake.lines = [
      line({ id: 'line-cream-01', productId: CREAM, productName: 'كريم', quantity: 2, freeQuantity: 1, unitPrice: 12, lineTotal: 24 }),
      line({ id: 'line-soap-02', productId: SOAP, productName: 'صابون', quantity: 1, unitPrice: 7, lineTotal: 7, createdAt: new Date(1) }),
    ];
    switchOn();
    // the cream goes: its 2 + 1 gift leave the order at the order's own average (10.500 ÷ 4 = 2.625 a unit, `costAfterEdit`):
    // 10.500 − 3 × 2.625 = 2.625. OFF, the same save leaves 1 and 10.500 standing on an order with no gift and one soap.
    await ok(await save([{ productId: SOAP, quantity: 1, unitPrice: 7, priceChecked: true }]));
    expect(fake.order.freeQuantity).toBe(0);
    expect(fake.order.estimatedCostOfGoods).toBe(2.625);
    expect(fake.order.totalAmount).toBe(9.5);
  });

  it('offerId is cleared when the count leaves the offer — and the store’s policy says the promise', async () => {
    seedB();
    switchOn();
    // 2 pieces at a typed 15: no bundle of either offer → no offer; the store's policy (not included) → 15 + 2.500
    await ok(await save([{ productId: SOAP, quantity: 2, unitPrice: 15, priceChecked: true }]));
    expect(stored()).toMatchObject({ offerId: null, priceIncludesDelivery: false, totalAmount: 17.5 });
  });

  it('lines that match no offer, in a store whose policy includes delivery: no offer, delivery included — 15', async () => {
    seedB();
    switchOn();
    fake.storePolicy = true;
    await ok(await save([{ productId: SOAP, quantity: 2, unitPrice: 15, priceChecked: true }]));
    expect(stored()).toMatchObject({ offerId: null, priceIncludesDelivery: true, totalAmount: 15 });
  });

  it('JOD to the third place: «تلات قطع» at 13.875 with a fee of 2.125 — 13.875, and back to «قطعة واحدة» 7 + 2.125 = 9.125', async () => {
    seedA({ shippingCost: 2.125, totalAmount: 9.125 });
    fake.live = { [SOAP]: [ONE, { ...THREE, price: 13.875 }] };
    switchOn();
    await ok(await save([{ productId: SOAP, quantity: 3, unitPrice: 13.875, priceChecked: true }]));
    expect(stored()).toMatchObject({ offerId: THREE.id, priceIncludesDelivery: true, totalAmount: 13.875 });
    fake.order.version = 3;
    await ok(await save([{ productId: SOAP, quantity: 1, unitPrice: 7, priceChecked: true }]));
    expect(stored()).toMatchObject({ offerId: ONE.id, priceIncludesDelivery: false, totalAmount: 9.125 });
  });

  it('a save that moves no goods binds nothing again — the promise a person ticked stays', async () => {
    seedA({ priceIncludesDelivery: true, totalAmount: 7 });
    switchOn();
    await ok(await save([{ productId: SOAP, quantity: 1, unitPrice: 7, priceChecked: true }]));
    expect(stored()).toMatchObject({ offerId: ONE.id, priceIncludesDelivery: true, totalAmount: 7 });
  });

  it('the offers cannot be read: nothing is saved, and the screen is told why', async () => {
    activeOffersForProducts.mockRejectedValue(new Error('db down'));
    const before = { ...fake.order };
    const res = await save([{ productId: SOAP, quantity: 3, unitPrice: 14, priceChecked: true }]);
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe('OFFERS_UNREAD');
    expect(fake.order).toEqual(before);
  });
});

/* ─────────────────────────── Ⅲ · ON: an approved request ends where the direct edit ends ─────────────────────────── */

describe('Ⅲ · ON — the change-request path ends where the direct edit ends, at the total its decider saw', () => {
  /** Raise the request the way the door does: the server's own preview of the draft, written down whole (`storedLinesFrom`). */
  const raise = async (draft: Row[]) => {
    const preview = await previewOrderEdit({
      order: fake.order as unknown as EditableOrderRow,
      companyId: COMPANY,
      country: { code: JOD.code, minorUnit: JOD.minorUnit, allowNegativeStock: false },
      draft: { lines: draft as never },
    });
    const lines = storedLinesFrom(preview, new Set(draft.map((d) => d.lineId as string)));
    if (!lines) throw new Error('nothing to raise');
    fake.request = {
      id: REQUEST_ID, orderId: ORDER_ID, status: 'APPROVED', appliedAt: null, reason: 'الزبون بدو تلاتة', decisionNote: 'موافق',
      requestedById: 'agent-1', changes: { lines },
    };
    return { preview, lines };
  };
  /** What the decider is shown for the stored request (`/api/control/change-requests/[id]/preview`). */
  const decider = async () => {
    const seen = await previewStoredRequest({
      requestId: REQUEST_ID,
      changes: fake.request.changes,
      order: fake.order as unknown as EditableOrderRow,
      companyId: COMPANY,
      country: { code: JOD.code, minorUnit: JOD.minorUnit, allowNegativeStock: false },
    });
    if (!seen.ok) throw new Error(`no preview: ${seen.reason}`);
    return seen.preview;
  };
  const confirmedA = () => {
    seedA({ ...CONFIRMED });
    fake.lines[0].reservedQty = 1;
  };

  it('A on a confirmed order, 1 → 3 at 14, raised with its snapshot: the raising, the decider and the write all say 14', async () => {
    // the direct edit, on the order before it was confirmed
    seedA();
    switchOn();
    await ok(await save([{ productId: SOAP, quantity: 3, unitPrice: 14, priceChecked: true }]));
    const direct = { order: stored(), lines: linesOf() };

    // the same edit, raised on the confirmed order with the server's snapshot, then approved
    confirmedA();
    switchOn();
    const { preview } = await raise([{ lineId: 'line-soap-01', quantity: 3, lineTotal: 14 }]);
    // what the person raising it was shown: «تلات قطع», delivery included — 14, not 16.500
    expect(preview.after.cod).toBe(14);
    expect(preview.offerFollowsLines).toEqual({ offerFrom: ONE.id, offerTo: THREE.id, deliveryIncludedFrom: false, deliveryIncludedTo: true });
    const seen = await decider();
    expect(seen.after?.cod).toBe(14);
    expect(seen.blocked).toBe(false);

    await ok(await apply());
    expect(fake.order.totalAmount).toBe(seen.after?.cod);
    expect({ order: stored(), lines: linesOf() }).toEqual(direct);
    expect(direct.order).toMatchObject({ offerId: THREE.id, priceIncludesDelivery: true, totalAmount: 14, estimatedCostOfGoods: 9 });
  });

  it('OFF, the same request is raised, seen and written at 16.500 — as today', async () => {
    confirmedA();
    const { preview } = await raise([{ lineId: 'line-soap-01', quantity: 3, lineTotal: 14 }]);
    expect(preview.after.cod).toBe(16.5);
    expect(preview.offerFollowsLines).toBeUndefined();
    expect((await decider()).after?.cod).toBe(16.5);
    await ok(await apply());
    expect(stored()).toMatchObject({ offerId: ONE.id, priceIncludesDelivery: false, totalAmount: 16.5 });
  });

  it('the switch turned on between the raising and the approval: TOTAL_CHANGED, and nothing is written', async () => {
    confirmedA();
    await raise([{ lineId: 'line-soap-01', quantity: 3, lineTotal: 14 }]); // raised OFF: the decider saw 16.500
    switchOn();
    expect((await decider()).problems.map((p) => p.code)).toContain('TOTAL_CHANGED');
    const before = { order: { ...fake.order }, lines: fake.lines.map((l) => ({ ...l })) };
    const res = await apply();
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('TOTAL_CHANGED');
    expect(fake.order).toEqual(before.order);
    expect(fake.lines).toEqual(before.lines);
    expect(fake.request.appliedAt).toBeNull();
    expect(fake.writes.filter((w) => !w.startsWith('orderItem.update'))).toEqual([]);
  });
});

describe('Ⅲd · ON — a SHORTHAND request (no lines, no snapshot) is written as it was approved, as with the switch OFF', () => {
  /** What every screen raises today: `{ quantity, sellingPrice }` — the decider is shown no re-bound total for it. */
  const raiseShorthand = () => {
    fake.request = {
      id: REQUEST_ID, orderId: ORDER_ID, status: 'APPROVED', appliedAt: null, reason: 'الزبون بدو تلاتة', decisionNote: 'موافق',
      requestedById: 'agent-1', changes: { quantity: { from: 1, to: 3 }, sellingPrice: { from: 7, to: 14 } },
    };
  };
  const confirmedA = () => {
    seedA({ ...CONFIRMED });
    fake.lines[0].reservedQty = 1;
  };
  /** The same request, switch OFF: what main writes. */
  const offWrites = async () => {
    confirmedA();
    raiseShorthand();
    await ok(await apply());
    return { order: stored(), lines: linesOf() };
  };

  it('A, 1 → 3 at 14, raised and approved with the switch ON: the same order as OFF — offer-one, fee on top, 16.500', async () => {
    const off = await offWrites();
    expect(off.order).toMatchObject({ offerId: ONE.id, priceIncludesDelivery: false, totalAmount: 16.5 });

    confirmedA();
    switchOn();
    raiseShorthand();
    const seen = await previewStoredRequest({
      requestId: REQUEST_ID,
      changes: fake.request.changes,
      order: fake.order as unknown as EditableOrderRow,
      companyId: COMPANY,
      country: { code: JOD.code, minorUnit: JOD.minorUnit, allowNegativeStock: false },
    });
    expect(seen.ok).toBe(false); // the decider is shown no lines preview: «يُكتب على الطلب بالقيم المعتمدة كما هي»
    await ok(await apply());
    expect({ order: stored(), lines: linesOf() }).toEqual(off);
  });

  it('the switch turned on between raising a shorthand request and approving it: written as today', async () => {
    const off = await offWrites();
    confirmedA();
    raiseShorthand(); // raised OFF
    switchOn(); // turned on before the approval is applied
    await ok(await apply());
    expect({ order: stored(), lines: linesOf() }).toEqual(off);
    expect(stored()).toMatchObject({ offerId: ONE.id, priceIncludesDelivery: false, totalAmount: 16.5 });
  });
});

describe('Ⅲb · ON — an order on an offer that has ended keeps it while the line it was sold on is unchanged', () => {
  /** «عرض قديم»: 1 piece at 6, delivery included — ended, so no live offer names its figure any more. */
  const ENDED = { id: 'offer-ended', productId: SOAP, deliveryIncluded: true };

  it('another line is edited: the order stays on its ended offer, with its promise', async () => {
    // صابون 1 at 6 on the ended offer (included) + كريم 1 at 12, no offer: 18 collected, no fee
    seedA({ offerId: ENDED.id, priceIncludesDelivery: true, sellingPrice: 18, totalAmount: 18, quantity: 2, estimatedCostOfGoods: 5.5 });
    fake.lines = [
      line({ id: 'line-soap-01', productId: SOAP, productName: 'صابون', quantity: 1, unitPrice: 6, lineTotal: 6 }),
      line({ id: 'line-cream-02', productId: CREAM, productName: 'كريم', quantity: 1, unitPrice: 12, lineTotal: 12, createdAt: new Date(1) }),
    ];
    fake.offerRow = ENDED;
    switchOn();
    await ok(await save([
      { productId: SOAP, quantity: 1, unitPrice: 6, priceChecked: true },
      { productId: CREAM, quantity: 2, unitPrice: 24, priceChecked: true },
    ]));
    expect(stored()).toMatchObject({ offerId: ENDED.id, priceIncludesDelivery: true, totalAmount: 30 });
  });

  it('the line it was sold on is edited onto a live offer: only then the order moves', async () => {
    seedA({ offerId: ENDED.id, priceIncludesDelivery: true, totalAmount: 6, sellingPrice: 6 });
    fake.lines = [line({ id: 'line-soap-01', productId: SOAP, productName: 'صابون', quantity: 1, unitPrice: 6, lineTotal: 6 })];
    fake.offerRow = ENDED;
    switchOn();
    await ok(await save([{ productId: SOAP, quantity: 1, unitPrice: 7, priceChecked: true }]));
    // «قطعة واحدة» says no, the store says no: 7 + 2.500
    expect(stored()).toMatchObject({ offerId: ONE.id, priceIncludesDelivery: false, totalAmount: 9.5 });
  });
});

describe('Ⅲc · ON — the lines are checked again inside the write', () => {
  it('a line’s gift changes between the plan and the write: VERSION_CONFLICT, and nothing is written', async () => {
    seedB();
    switchOn();
    const before = { order: { ...fake.order }, lines: fake.lines.map((l) => ({ ...l })) };
    fake.hooks.atTxStart = () => {
      fake.lines[0].freeQuantity = 2;
    };
    const res = await save([{ productId: SOAP, quantity: 1, unitPrice: 7, priceChecked: true }]);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('VERSION_CONFLICT');
    expect(fake.order).toEqual(before.order);
    expect(fake.lines.map((l) => ({ ...l, freeQuantity: 1 }))).toEqual(before.lines);
  });
});

/* ─────────────────────────── Ⅳ · an order already on a trolley stays shut ─────────────────────────── */

describe('Ⅳ · ON — an order already batched stays shut', () => {
  it('a direct save of a confirmed order on a trolley is refused (CHANGE_REQUEST_REQUIRED), and nothing is written', async () => {
    seedA({ ...CONFIRMED, shippingBatchId: 'b1' });
    fake.lines[0].reservedQty = 1;
    fake.batch = { status: 'READY', batchNumber: 'B-7' };
    switchOn();
    const before = { ...fake.order };
    const res = await save([{ productId: SOAP, quantity: 3, unitPrice: 14, priceChecked: true }]);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('CHANGE_REQUEST_REQUIRED');
    expect(fake.order).toEqual(before);
    expect(fake.writes.filter((w) => !w.startsWith('orderItem.update'))).toEqual([]);
  });

  it('an approved request on an order on an open trolley is refused (ON_OPEN_TROLLEY), and nothing is written', async () => {
    seedA({ ...CONFIRMED, shippingBatchId: 'b1' });
    fake.batch = { status: 'READY', batchNumber: 'B-7' };
    fake.request = {
      id: REQUEST_ID, orderId: ORDER_ID, status: 'APPROVED', appliedAt: null, reason: 'x', decisionNote: 'موافق',
      requestedById: 'agent-1', changes: { quantity: { from: 1, to: 3 }, sellingPrice: { from: 7, to: 14 } },
    };
    switchOn();
    const before = { ...fake.order };
    const res = await apply();
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('ON_OPEN_TROLLEY');
    expect(fake.order).toEqual(before);
    expect(fake.writes.filter((w) => !w.startsWith('orderItem.update'))).toEqual([]);
  });
});
