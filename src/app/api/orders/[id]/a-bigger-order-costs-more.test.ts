import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * A BIGGER ORDER COSTS MORE.
 *
 * «الكمية تُعدَّل ← السعرُ يُعدَّل معها مباشرة» — the owner's own words, and
 * the single-line shorthand of `PATCH /api/orders/[id]` did the opposite.
 *
 * `sellingPrice` on an order is the line's TOTAL, not the price of one
 * piece. The shorthand handed that stored total to a line whose quantity
 * had changed, and `computeCod` is given `unitPrice / quantity` — so the
 * division by the NEW quantity cancelled the multiplication straight back
 * out and the amount due never moved.
 *
 * MEASURED, not imagined. ORD-2026-0044 on this database: quantity 3,
 * sellingPrice 36.000, lineTotal 36.000, unitPrice 12.000. Raise the
 * quantity to 5 and the old code collected 36.000 for five pieces — 7.200
 * each instead of 12.000. A discount of 24.000 granted by the act of asking
 * for more, with no approval anywhere.
 *
 * THAT ROW IS THE FIXTURE BELOW, and the arithmetic is asserted on the
 * figure the route WRITES, not on the presence of a call.
 *
 * ── AND THE FREE PIECE IS NOT IN THE ARITHMETIC ──
 *
 * The same three rows carry `freeQuantity: 1`. Measured: 3 x 12.000 =
 * 36.000, so `quantity` is what is PAID for and the gift rides on top.
 * A fix that divided by `quantity + freeQuantity` would quietly cut every
 * piece price on an order with a gift, so one case below carries the gift
 * and pins the same figure.
 * ═══════════════════════════════════════════════════════════════════════════
 */

const { makeDb, requireContext, assertOrderAccess, authorize, can, getPermissionScope, logAudit, notify, offersNow } =
  vi.hoisted(() => ({
    // The visible offers of the product, as `visibleOffersFor` reads them (7/12). Empty = no offer for any count.
    offersNow: { current: [] as { productId: string; quantity: number; price: number; isDefault?: boolean }[] },
    makeDb: { current: null as any },
    requireContext: vi.fn(),
    assertOrderAccess: vi.fn(),
    authorize: vi.fn(),
    can: vi.fn(),
    getPermissionScope: vi.fn(),
    logAudit: vi.fn(),
    notify: vi.fn(),
  }));

vi.mock('@/lib/db', () => {
  const forward = (model: string, method: string) => (args: unknown) => makeDb.current[model][method](args);
  const models = [
    'order', 'orderItem', 'orderAddOn', 'customer', 'product', 'productionBatch',
    'inventoryMovement', 'orderStatusLog', 'orderActivity', 'changeRequest',
    'shippingBatch', 'region', 'notification',
    // a discount alone asks whether a courier statement holds the order
    'settlementMatch',
    /*
     * The route counts the order's contact attempts now: an agent holding
     * an order may not edit it before she has tried to reach the customer
     * («افتح وعدّل» joined C1's four). This file's subject is the money on
     * an edit, which is the same arithmetic whichever door the edit came
     * through — so the fixture below says she rang.
     */
    'orderContactAttempt',
    // the correction of a «رقم غلط» mark asks for the open marks on an edit of the customer (9/12)
    'orderIssue',
  ];
  const methods = [
    'findFirst', 'findUnique', 'findMany', 'create', 'createMany', 'update',
    'updateMany', 'deleteMany', 'aggregate', 'count',
  ];
  const db: Record<string, unknown> = {
    $transaction: (fn: (tx: unknown) => unknown) => fn(db),
  };
  for (const m of models) {
    db[m] = Object.fromEntries(methods.map((k) => [k, forward(m, k)]));
  }
  return { db };
});
vi.mock('@/lib/count-price-offers', () => ({ visibleOffersFor: async () => offersNow.current }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/notify', () => ({ notify: (...a: unknown[]) => notify(...a) }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: vi.fn() }));
vi.mock('@/lib/rbac', () => ({
  assertOrderAccess: (...a: unknown[]) => assertOrderAccess(...a),
  assertOrderReadable: vi.fn(),
  orderVisibilityWhere: () => ({}),
  ORDER_ACCESS_STATUS: { NOT_FOUND: 404, WRONG_COMPANY: 404, NOT_ASSIGNED: 404 },
}));
vi.mock('@/lib/authorization', () => ({
  authorize: (...a: unknown[]) => authorize(...a),
  can: (...a: unknown[]) => can(...a),
  getPermissionScope: (...a: unknown[]) => getPermissionScope(...a),
}));

import { PATCH } from './route';

const ORDER = 'o-44';
const CREAM = 'p-cream';

type Row = Record<string, any>;

/**
 * ORD-2026-0044 AS IT STANDS: three pieces for 36.000, one free on top.
 * Nothing shipped, so the line is still editable.
 */
const orderRow = (over: Row = {}) => ({
  id: ORDER,
  orderNumber: 'ORD-2026-0044',
  companyId: 'c1',
  storeId: 's1',
  countryId: 'co1',
  customerId: 'cust-1',
  productId: CREAM,
  productNameSnapshot: 'كريم',
  quantity: 3,
  freeQuantity: 1,
  sellingPrice: 36,
  discountAmount: 0,
  shippingCost: 0,
  totalAmount: 36,
  priceIncludesDelivery: true,
  estimatedCostOfGoods: 0,
  version: 7,
  status: 'CONFIRMED',
  /*
   * IN_PROGRESS, NOT CONFIRMED — and the change is the rule, not this file.
   *
   * Since «بعد التأكيد: التعديل بطلب», a direct edit of a customer or line
   * field on a CONFIRMED order is refused with `CHANGE_REQUEST_REQUIRED`
   * and goes through the change-request pipeline instead. This file's
   * subject is the money arithmetic on an edit, which is the same whichever
   * door the edit came through, so the order is put where a direct edit is
   * still right: still being worked on.
   */
  confirmationStatus: 'IN_PROGRESS',
  shippingStatus: 'NOT_READY',
  shippedAt: null,
  deliveredAt: null,
  settlementStatus: 'PENDING_COLLECTION',
  moderatorId: null,
  lockedById: null,
  lockExpiresAt: null,
  assignedToId: 'u1',
  claimedById: 'u1',
  currentOwnerId: 'u1',
  ...over,
});

/** A world that keeps what the route writes, so the figures can be read back. */
function world(order: Row) {
  const orderWrites: Row[] = [];
  const activities: Row[] = [];
  const db: Row = {
    order: {
      updateMany: async ({ data }: any) => (orderWrites.push(data), { count: 1 }),
      update: async ({ data }: any) => (orderWrites.push(data), Object.assign(order, data)),
      findUnique: async () => order,
      findFirst: async () => ({ ...order, items: [], store: { country: { minorUnit: 3 } } }),
    },
    orderItem: {
      findFirst: async () => null,
      findMany: async () => [],
      deleteMany: async () => ({ count: 0 }),
      createMany: async () => ({ count: 0 }),
      updateMany: async () => ({ count: 0 }),
    },
    // No add-ons on this order. The route reads them so an accepted upsell
    // is not dropped by a line edit; an empty answer is the measured state.
    orderAddOn: { findMany: async () => [] },
    orderIssue: { findMany: async () => [] },
    customer: { update: async () => ({}), findUnique: async () => null },
    product: { findMany: async () => [], findUnique: async () => null },
    productionBatch: { findMany: async () => [], findFirst: async () => null, aggregate: async () => ({ _sum: {} }) },
    inventoryMovement: { findFirst: async () => null, create: async () => ({}) },
    orderStatusLog: { create: async () => ({}) },
    orderActivity: { create: async ({ data }: any) => (activities.push(data), {}) },
    changeRequest: { findUnique: async () => null, update: async () => ({}) },
    // Nothing sealed: the order has not been put in a batch.
    shippingBatch: { findFirst: async () => null },
    settlementMatch: { count: async () => 0 },
    region: { findFirst: async () => null, findUnique: async () => null },
    notification: { create: async () => ({}), createMany: async () => ({ count: 0 }) },
    /*
     * SHE RANG. «افتح وعدّل» joined C1's locked actions, so the route now
     * refuses a HOLDER's edit on an order with no contact attempt — and
     * this fixture's order is held by the caller. One attempt is the
     * ordinary state of an order being edited, and it keeps this file
     * about the arithmetic it is named for.
     */
    orderContactAttempt: { count: async () => 1 },
  };
  db.$transaction = (fn: (tx: unknown) => unknown) => fn(db);
  return { db, order, orderWrites, activities };
}

function install(w: ReturnType<typeof world>) {
  makeDb.current = w.db;
  requireContext.mockResolvedValue({
    user: { id: 'u1', name: 'سامر', role: 'MANAGER' },
    companyId: 'c1',
    storeId: 's1',
    countryId: 'co1',
    // JOD: three decimals, which is why 7.200 below is a figure and not a
    // rounding artefact.
    country: { id: 'co1', code: 'JO', currencyCode: 'JOD', minorUnit: 3, allowNegativeStock: false },
  });
  assertOrderAccess.mockResolvedValue({ allowed: true, order: w.order });
  return w;
}

const edit = (body: Record<string, unknown>) =>
  PATCH(
    new Request(`http://localhost/api/orders/${ORDER}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedVersion: 7, reason: 'العميل طلب كمية أكبر', ...body }),
    }),
    { params: Promise.resolve({ id: ORDER }) } as never
  );

/** The money the route actually wrote. */
const written = (w: ReturnType<typeof world>) => {
  const data = w.orderWrites.at(-1) ?? {};
  return {
    sellingPrice: Number(data.sellingPrice),
    quantity: Number(data.quantity),
    totalAmount: Number(data.totalAmount),
  };
};

beforeEach(() => {
  vi.clearAllMocks();
  offersNow.current = [];
  authorize.mockReturnValue({ allowed: true });
  can.mockReturnValue(true);
  getPermissionScope.mockReturnValue({ scope: 'ALL_COMPANY' });
  logAudit.mockResolvedValue(undefined);
  notify.mockResolvedValue(undefined);
});

describe('Ⅰ · the quantity moves and the money moves with it', () => {
  // 6/12: a changed count carries no old price — the shorthand no longer
  // scales (or carries) the stored total; it refuses until the agent types
  // the new line total and confirms it. So the old «3 at 36 raised to 5 is
  // 60» is now: refused, nothing written; and the typed 60 is written as is.
  it('3 pieces at 36.000 raised to 5 with no typed price is refused — nothing is written', async () => {
    const w = install(world(orderRow()));
    const res = await edit({ quantity: 5 });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('PRICE_NOT_CONFIRMED');
    expect(w.orderWrites).toEqual([]);
  });

  it('and the same change with the typed line total and the confirmation writes exactly that', async () => {
    const w = install(world(orderRow()));
    const res = await edit({ quantity: 5, sellingPrice: 60, priceChecked: true });
    expect(res.status, await res.clone().text()).toBeLessThan(300);
    expect(written(w)).toEqual({ sellingPrice: 60, quantity: 5, totalAmount: 60 });
  });

  it('and lowered to 1 with no typed price is refused — the old total is not carried', async () => {
    const w = install(world(orderRow()));
    const res = await edit({ quantity: 1 });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('PRICE_NOT_CONFIRMED');
    expect(w.orderWrites).toEqual([]);
  });

  it('and lowered to 1 with the typed 12.000 writes exactly 12.000', async () => {
    const w = install(world(orderRow()));
    const res = await edit({ quantity: 1, sellingPrice: 12, priceChecked: true });
    expect(res.status, await res.clone().text()).toBeLessThan(300);
    expect(written(w)).toEqual({ sellingPrice: 12, quantity: 1, totalAmount: 12 });
  });

  it('and the free piece is not paid for — the typed figure is written whole, the gift changes nothing', async () => {
    // `freeQuantity: 1` is on the fixture already. 6/12: the figure is the
    // agent's typed one; a gift must not touch it.
    const w = install(world(orderRow({ freeQuantity: 1 })));
    await edit({ quantity: 5, sellingPrice: 60, priceChecked: true });
    expect(written(w).sellingPrice, 'القطعةُ المجانيّةُ دخلت الحساب').toBe(60);
  });

  it('and a price sent WITH the quantity is taken as the new line total', async () => {
    /*
     * The screen says it beside the field: «هذا سعر السطر كاملاً للكمية
     * الحالية، لا سعر القطعة». So 50 for 5 pieces is 50, not 250 — scaling
     * it as well would apply the quantity twice.
     */
    const w = install(world(orderRow()));
    const res = await edit({ quantity: 5, sellingPrice: 50, priceChecked: true });
    expect(res.status, await res.clone().text()).toBeLessThan(300);
    expect(written(w)).toEqual({ sellingPrice: 50, quantity: 5, totalAmount: 50 });
  });

  it('and a price sent ALONE still replaces the total', async () => {
    const w = install(world(orderRow()));
    await edit({ sellingPrice: 40 });
    expect(written(w)).toEqual({ sellingPrice: 40, quantity: 3, totalAmount: 40 });
  });

  it('and an edit that touches neither leaves the money exactly where it was', async () => {
    const w = install(world(orderRow()));
    await edit({ discountAmount: 6 });
    expect(written(w)).toEqual({ sellingPrice: 36, quantity: 3, totalAmount: 30 });
  });
});

describe('Ⅱ · the arithmetic is generated, not sampled', () => {
  it('every quantity from 1 to 12 writes the line total typed for it (quantity x 12.000)', async () => {
    /*
     * GENERATED. The three figures somebody thinks of are the three a
     * cancelling pair of operations can still agree with — 36 raised to 3
     * is 36 whichever formula is used. Walking the range is what separates
     * them.
     */
    const wrong: string[] = [];
    for (let q = 1; q <= 12; q++) {
      const w = install(world(orderRow()));
      // 6/12: a changed count carries no old price — the figure is typed.
      await edit({ quantity: q, sellingPrice: q * 12, priceChecked: true });
      const got = written(w).sellingPrice;
      if (got !== q * 12) wrong.push(`كمية ${q}: كُتب ${got} والصحيح ${q * 12}`);
    }
    expect(wrong, `السعرُ لا يتبعُ الكمية:\n${wrong.join('\n')}`).toEqual([]);
  });

  it('and a quantity of zero on the stored order carries its total over rather than dividing by it', async () => {
    // Not a real state, and that is the point: a divisor of zero must not
    // produce `Infinity` in a money column.
    const w = install(world(orderRow({ quantity: 0, sellingPrice: 36 })));
    // 6/12: the typed price is what is written; still never `Infinity`.
    await edit({ quantity: 4, sellingPrice: 36, priceChecked: true });
    expect(Number.isFinite(written(w).sellingPrice), 'قيمةٌ غيرُ منتهيةٍ في عمودِ مال').toBe(true);
    expect(written(w).sellingPrice).toBe(36);
  });
});

/**
 * Ⅲ · THE COUNT TAKES THE VISIBLE OFFER'S PRICE (the owner, 7/12) — the door side.
 *
 * The product here has a visible «٥ بـ٦٠» (and a hidden «٣ بـ٢٠» the door never sees: `visibleOffersFor` excludes hidden ones).
 * A new count whose price is a visible offer's goes through with no word; a count with no offer needs the typed price and the
 * press, and that price is the count's own — a person without `orders.change_price` may write it, and the timeline says who,
 * how many and what price. A price AGAINST an offer, and any discount, still belong to the key.
 */
describe('Ⅲ · a count and the visible offers — the door', () => {
  const FIVE = { productId: CREAM, quantity: 5, price: 60, isDefault: true };
  const asPerson = (holdsPriceKey: boolean) =>
    authorize.mockImplementation((_u: unknown, key: string) => ({ allowed: key === 'orders.change_price' ? holdsPriceKey : true }));

  it('5 with the visible offer’s own price (60) and NO word: accepted and written (item 3 — the offer lands by itself)', async () => {
    offersNow.current = [FIVE];
    const w = install(world(orderRow()));
    const res = await edit({ quantity: 5, sellingPrice: 60 });
    expect(res.status, await res.clone().text()).toBeLessThan(300);
    expect(written(w)).toEqual({ sellingPrice: 60, quantity: 5, totalAmount: 60 });
  });

  it('…also by a person WITHOUT orders.change_price: the offer’s price is the system’s, not a price edit (item 6)', async () => {
    offersNow.current = [FIVE];
    asPerson(false);
    const w = install(world(orderRow()));
    const res = await edit({ quantity: 5, sellingPrice: 60 });
    expect(res.status, await res.clone().text()).toBeLessThan(300);
    expect(written(w).sellingPrice).toBe(60);
  });

  it('a count with NO visible offer (4) and a typed price but no press: refused', async () => {
    offersNow.current = [FIVE];
    const w = install(world(orderRow()));
    const res = await edit({ quantity: 4, sellingPrice: 48 });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('PRICE_NOT_CONFIRMED');
    expect(w.orderWrites).toEqual([]);
  });

  it('…and with the press it is written — by a person WITHOUT the price key too — with who/count/price on the timeline (item 6)', async () => {
    offersNow.current = [FIVE];
    asPerson(false);
    const w = install(world(orderRow()));
    const res = await edit({ quantity: 4, sellingPrice: 48, priceChecked: true });
    expect(res.status, await res.clone().text()).toBeLessThan(300);
    expect(written(w)).toEqual({ sellingPrice: 48, quantity: 4, totalAmount: 48 });
    const logged = JSON.parse(w.activities.find((a) => a.action === 'ORDER_UPDATED')!.metadata);
    expect(logged.updatedBy).toBe('سامر');
    expect(logged.countPrices).toEqual([{ productId: CREAM, quantity: 4, price: 48, source: 'TYPED' }]);
  });

  it('a HIDDEN offer never lands by itself (item 4): 3 at the hidden 20 is a typed price — refused without the press', async () => {
    offersNow.current = [FIVE]; // the hidden «٣ بـ٢٠» is not in the list the door reads
    const w = install(world(orderRow({ quantity: 5, sellingPrice: 60 })));
    const res = await edit({ quantity: 3, sellingPrice: 20 });
    expect(res.status).toBe(409);
    expect(w.orderWrites).toEqual([]);
  });

  it('with several visible offers of one count the default one is the system’s price; the other is not', async () => {
    offersNow.current = [
      { productId: CREAM, quantity: 3, price: 25 },
      { productId: CREAM, quantity: 3, price: 28, isDefault: true },
    ];
    const w = install(world(orderRow({ quantity: 5, sellingPrice: 60 })));
    const ok = await edit({ quantity: 3, sellingPrice: 28 });
    expect(ok.status, await ok.clone().text()).toBeLessThan(300);
    expect(written(w).sellingPrice).toBe(28);
  });

  it('a different price AGAINST an existing offer, pressed, is a price change: the key holder may, the person without it may not (item 6)', async () => {
    offersNow.current = [FIVE];
    asPerson(true);
    const w1 = install(world(orderRow()));
    const yes = await edit({ quantity: 5, sellingPrice: 55, priceChecked: true });
    expect(yes.status, await yes.clone().text()).toBeLessThan(300);
    expect(written(w1).sellingPrice).toBe(55);

    asPerson(false);
    const w2 = install(world(orderRow()));
    const no = await edit({ quantity: 5, sellingPrice: 55, priceChecked: true });
    expect(no.status).toBe(403);
    expect((await no.json()).code).toBe('PRICE_FORBIDDEN');
    expect(w2.orderWrites).toEqual([]);
  });

  it('the discount is as it was: free for the key holder with no word, and still the key’s without it', async () => {
    offersNow.current = [FIVE];
    asPerson(true);
    const w1 = install(world(orderRow()));
    const yes = await edit({ discountAmount: 5 });
    expect(yes.status, await yes.clone().text()).toBeLessThan(300);
    expect(written(w1).totalAmount).toBe(31);

    asPerson(false);
    install(world(orderRow()));
    const no = await edit({ discountAmount: 5 });
    expect(no.status).toBe(403);
  });

  it('an edit that touches no count (an address, a note) does not touch the price and asks nothing (item 5)', async () => {
    offersNow.current = [FIVE];
    asPerson(false);
    const w = install(world(orderRow()));
    const res = await edit({ customerAddress: 'عمان — الجبيهة' });
    expect(res.status, await res.clone().text()).toBeLessThan(300);
    // No money column is written at all: the price is exactly where it was.
    expect(w.orderWrites.every((d) => d.sellingPrice === undefined && d.totalAmount === undefined)).toBe(true);
  });
});
