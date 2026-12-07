import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * A CONFIRMED ORDER CANNOT LOSE A COLOUR (the owner, 2026-12-07).
 *
 * DEFINITION OF DONE for this file:
 *   · an approved lines edit (the only way a confirmed order's lines change) that leaves a piece of a product WITH variants
 *     unchosen — a line of 3 with 3 pieces chosen, grown to 5 — ⇒ 409 `VARIANT_REQUIRED`, the Arabic sentence naming the
 *     missing pieces in both keys, and NOTHING written (the lines, the order, the request all as they were);
 *   · a line that gets SMALLER keeps the first pieces it had, so the order stays complete and the edit is saved;
 *   · NEGATIVE: a product without variants edits exactly as before;
 *   · NEGATIVE: an order not yet confirmed is not blocked by the PATCH — its «yes» is where the guard stands.
 *
 * The route is the REAL `PATCH /api/orders/[id]`, over the same kind of fake as `an-approved-lines-edit-is-written-whole.test.ts`,
 * plus the pieces table (`OrderItemVariant`) and the products' variant definition.
 * ═══════════════════════════════════════════════════════════════════════
 */

type Row = Record<string, any>;

const { fake, requireContext, logAudit, notify, activeOffersFor, adapterFor, can, authorize } = vi.hoisted(() => {
  const fake = {
    order: {} as Row,
    lines: [] as Row[],
    products: [] as Row[],
    /** `OrderItemVariant` rows: one per combination of a line. */
    pieces: [] as Row[],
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
        // the pieces go with their line (`OrderItemVariant.orderItem` cascades)
        const gone = new Set(fake.lines.filter((l) => !kept.includes(l)).map((l) => l.id));
        fake.pieces = fake.pieces.filter((p) => !gone.has(p.orderItemId));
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
    // 2026-12-07: the pieces table (flat reads of the variant guard; the carry of a lines edit writes it).
    orderItemVariant: {
      findMany: ({ where }) =>
        fake.pieces
          .filter((p) => (typeof where.orderItemId === 'string' ? p.orderItemId === where.orderItemId : (where.orderItemId.in as string[]).includes(p.orderItemId)))
          .filter((p) => where.variantId === undefined || p.variantId !== null)
          .map((p) => ({ ...p })),
      deleteMany: ({ where }) => {
        const kept = fake.pieces.filter((p) => p.orderItemId !== where.orderItemId);
        const count = fake.pieces.length - kept.length;
        fake.pieces = kept;
        return { count };
      },
      createMany: ({ data }) => {
        for (const row of data as Row[]) fake.pieces.push({ ...row });
        return { count: (data as Row[]).length };
      },
      // What OTHER open orders hold of each combination (`heldOfVariants`): nobody else holds any here.
      groupBy: () => [],
    },
    productVariant: {
      // The shelf of the combinations: plenty of every one, so a reservation never refuses for lack of a colour.
      findMany: ({ where }) => (where.id.in as string[]).map((id) => ({ id, optionValues: '[]', label: id, sku: null, priceDelta: 0, onHand: 100, status: 'ACTIVE', sortOrder: 0 })),
    },
    orderContactAttempt: { count: () => 1 },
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
    orderStatusLog: { create: ({ data }) => data },
    deliveryProvider: { findFirst: () => fake.provider },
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
          pieces: fake.pieces.map((p) => ({ ...p })),
          activities: [...fake.activities],
          notes: [...fake.notes],
          request: { ...fake.request },
        };
        try {
          return await fn(fake.tx);
        } catch (e) {
          fake.order = before.order;
          fake.lines = before.lines;
          fake.pieces = before.pieces;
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
// What is on sale is the test's to say: nothing, unless a test says otherwise.
vi.mock('@/lib/offers', async (original) => ({
  ...(await original<typeof import('@/lib/offers')>()),
  activeOffersFor: (...a: unknown[]) => activeOffersFor(...a),
}));
vi.mock('@/lib/couriers', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  adapterFor: (...a: unknown[]) => adapterFor(...a),
}));

import { PATCH } from './route';
import { previewOrderEdit } from '@/lib/order-edit-facts';
import { reserveOrderLines } from '@/lib/reservation';
import { repoFile, stripComments } from '@/lib/guard-source';

const COMPANY = 'company-0001';
const STORE = 'store-0001';
const ORDER_ID = '11111111-2222-4333-8444-555555555555';
const REQUEST_ID = 'aaaaaaaa-1111-4222-8333-444444444444';
const CREAM = 'prod-cream-0001';
const SOAP = 'prod-soap-00002';
const DROPS = 'prod-drops-0003';
const P_A = 'prod-alpha-00001';
const P_B = 'prod-bravo-00002';
const P_C = 'prod-charlie-003';

const JOD = { id: 'country-jo', code: 'JO', currencyCode: 'JOD', minorUnit: 3, allowNegativeStock: false };

const patch = (body: unknown) =>
  PATCH(
    new Request(`http://localhost/api/orders/${ORDER_ID}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: ORDER_ID }) }
  );

const apply = (extra: Row = {}) => patch({ expectedVersion: 3, changeRequestId: REQUEST_ID, ...extra });

const line = (over: Row): Row => ({
  companyId: COMPANY, orderId: ORDER_ID, discountShare: 0, reservedQty: 0, deliveredQty: null, returnedQty: null,
  addedById: 'agent-1', addedStage: 'INTAKE', createdAt: new Date(0), freeQuantity: 0, ...over,
});

// Made-up options: the door reads whatever the product defines (a colour here; a size would be asked the same way).
const COLOUR = JSON.stringify([{ id: 'o-colour', name: 'اللون', values: [{ id: 'v-a', label: 'لون أ' }, { id: 'v-b', label: 'لون ب' }] }]);

/** The pieces of one line, as the table holds them AND as the line's own relation reads them (`piecesOfOrder`). */
const piecesOf = (orderItemId: string, groups: { variantId: string; label: string; quantity: number }[]) => {
  const rows = groups.map((g) => ({ orderItemId, orderId: ORDER_ID, companyId: COMPANY, productId: CREAM, freeQuantity: 0, priceDelta: 0, createdAt: new Date(0), ...g }));
  fake.pieces.push(...rows);
  const owner = fake.lines.find((l) => l.id === orderItemId)!;
  owner.variantSummary = groups.map((g) => `${g.label} ×${g.quantity}`).join('، ');
  owner.variants = rows.map(({ variantId, label, quantity, freeQuantity, priceDelta }) => ({ variantId, label, quantity, freeQuantity, priceDelta }));
};

/** A CONFIRMED order of one line: 3 pieces of a product that has a colour, all three chosen (2 + 1), 36 + 2.500 to deliver. */
const seedWithColours = (over: { order?: Row } = {}) => {
  fake.order = {
    id: ORDER_ID, orderNumber: 'SY-1', companyId: COMPANY, storeId: STORE, countryId: JOD.id, customerId: 'cu1',
    productId: CREAM, productNameSnapshot: 'كريم', quantity: 3, freeQuantity: 0, sellingPrice: 36, discountAmount: 0,
    shippingCost: 2.5, deliveryFee: null, totalAmount: 38.5, priceIncludesDelivery: false, estimatedCostOfGoods: 0,
    version: 3, status: 'CONFIRMED', confirmationStatus: 'CONFIRMED', shippingStatus: 'READY_FOR_PICKUP',
    settlementStatus: 'PENDING_COLLECTION', shippedAt: null, labelPrintedAt: null, trackingNumber: null,
    courierSendStartedAt: null, shippingBatchId: null, deliveryProviderId: null, moderatorId: null, claimedById: null,
    lockedById: null, lockExpiresAt: null, offerId: null, regionId: null, customerNotes: null,
    ...over.order,
  };
  fake.lines = [line({ id: 'line-cream-01', productId: CREAM, productName: 'كريم', quantity: 3, unitPrice: 12, lineTotal: 36, reservedQty: 3 })];
  fake.pieces = [];
  piecesOf('line-cream-01', [{ variantId: 'v-a', label: 'لون أ', quantity: 2 }, { variantId: 'v-b', label: 'لون ب', quantity: 1 }]);
  fake.addOns = [];
  fake.products = [{ id: CREAM, companyId: COMPANY, name: 'كريم', basePrice: 12, status: 'ACTIVE', variantOptions: COLOUR }];
  fake.shelf = { [CREAM]: 50 };
  fake.elsewhere = {};
  fake.costs = { [CREAM]: 2.5 };
  fake.figures = {};
  fake.batch = null;
  fake.offerRow = null;
  fake.claims = 0;
  fake.activities = [];
  fake.notes = [];
  fake.customerWrites = [];
  fake.writes = [];
  fake.hooks = {};
};

const approve = (changes: Row, over: Row = {}) => {
  fake.request = {
    id: REQUEST_ID, orderId: ORDER_ID, status: 'APPROVED', appliedAt: null, reason: 'الزبون بدو يغيّر العدد', decisionNote: 'موافق',
    requestedById: 'agent-1', changes, ...over,
  };
};

const lines = (edits: Row[], more: Row = {}) => ({ v: 2, edits, ...more });
/** The line grown from 3 for 36 to 5 for 60: two pieces more, which nobody has chosen a colour for. */
const grow = { lineId: 'line-cream-01', quantity: { from: 3, to: 5 }, lineTotal: { from: 36, to: 60 } };
/** …and shrunk to 2 for 24. */
const shrink = { lineId: 'line-cream-01', quantity: { from: 3, to: 2 }, lineTotal: { from: 36, to: 24 } };

const chosenPieces = () => fake.pieces.reduce((n, p) => n + p.quantity + p.freeQuantity, 0);

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({
    user: { id: 'owner', name: 'المالك', role: 'COMPANY_ADMIN' }, companyId: COMPANY, storeId: STORE, countryId: JOD.id, country: JOD,
  });
  can.mockImplementation(() => true);
  authorize.mockReturnValue({ allowed: false, reason: 'OUT_OF_SCOPE' });
  logAudit.mockResolvedValue(undefined);
  notify.mockResolvedValue(undefined);
  activeOffersFor.mockResolvedValue([]);
  adapterFor.mockReturnValue({ automated: false, code: 'MANUAL', name: 'يدوي' });
  seedWithColours();
  approve({ lines: lines([grow]) });
});

describe('a confirmed order cannot lose a colour', () => {
  it('3 pieces chosen, the line grown to 5: 409 VARIANT_REQUIRED naming pieces 4 and 5 — and nothing is written', async () => {
    const before = { order: { ...fake.order }, lines: fake.lines.map((l) => ({ ...l })), pieces: fake.pieces.map((p) => ({ ...p })) };
    const res = await apply();
    expect(res.status, await res.clone().text()).toBe(409);
    const body = (await res.json()) as Row;
    expect(body.code).toBe('VARIANT_REQUIRED');
    expect(body.errorAr).toBe('حددي اللون للقطع 4، 5');
    expect(body.error).toBe(body.errorAr);
    // the whole write rolled back: lines, pieces, the order's own columns, and the request still waiting to be applied
    expect(fake.lines).toEqual(before.lines);
    expect(fake.pieces).toEqual(before.pieces);
    expect(fake.order).toEqual(before.order);
    expect(chosenPieces()).toBe(3);
    expect(fake.request.appliedAt).toBeNull();
    expect(fake.activities.filter((a) => a.action === 'ORDER_UPDATED')).toEqual([]);
  });

  it('the line grown but still one piece short of complete says «piece 5» only', async () => {
    // a 4th piece chosen on the line by a door that wrote it already (3 + 1 = 4 of the 5)
    piecesOf('line-cream-01', [{ variantId: 'v-a', label: 'لون أ', quantity: 2 }, { variantId: 'v-b', label: 'لون ب', quantity: 2 }]);
    fake.lines[0].quantity = 4;
    fake.lines[0].lineTotal = 48;
    Object.assign(fake.order, { quantity: 4, sellingPrice: 48, totalAmount: 50.5 });
    approve({ lines: lines([{ lineId: 'line-cream-01', quantity: { from: 4, to: 5 }, lineTotal: { from: 48, to: 60 } }]) });
    const res = await apply();
    expect(res.status, await res.clone().text()).toBe(409);
    expect(((await res.json()) as Row).errorAr).toBe('حددي اللون للقطعة 5');
  });

  it('a line that got SMALLER keeps the first pieces it had: the order stays complete and the edit is saved', async () => {
    approve({ lines: lines([shrink]) });
    const res = await apply();
    expect(res.status, await res.clone().text()).toBe(200);
    expect(fake.lines).toHaveLength(1);
    expect(fake.lines[0]).toMatchObject({ quantity: 2, lineTotal: 24 });
    // the first two pieces (both of «لون أ») went with the line
    expect(fake.pieces.map((p) => [p.variantId, p.quantity])).toEqual([['v-a', 2]]);
    expect(fake.request.appliedAt).toBeInstanceOf(Date);
  });

  it('NEGATIVE: a product WITHOUT variants edits exactly as before — and never reads the pieces table', async () => {
    fake.products[0].variantOptions = null;
    fake.pieces = [];
    fake.lines[0].variantSummary = null;
    fake.lines[0].variants = [];
    const res = await apply();
    expect(res.status, await res.clone().text()).toBe(200);
    expect(fake.lines[0]).toMatchObject({ quantity: 5, lineTotal: 60 });
    expect(fake.order.version).toBe(4);
  });

  it('NEGATIVE: an order not yet confirmed is not blocked by the PATCH — a lines edit with pieces unchosen is saved', async () => {
    seedWithColours({ order: { status: 'CONTACTING', confirmationStatus: 'IN_PROGRESS', shippingStatus: 'NOT_READY', claimedById: null } });
    authorize.mockReturnValue({ allowed: true });
    fake.lines[0].reservedQty = 0; // before the yes nothing is held on the shelf
    const res = await patch({
      expectedVersion: 3,
      reason: 'تعديل العدد بعد مراجعة الطلب مع الزبون',
      items: [{ productId: CREAM, quantity: 5, unitPrice: '60', priceChecked: true }],
    });
    expect(res.status, await res.clone().text()).toBe(200);
    expect(fake.lines.reduce((n, l) => n + l.quantity, 0)).toBe(5);
    // its «yes» is where the colours are asked for — the PATCH did not
    expect(((await res.json()) as Row).code).toBeUndefined();
  });
});
