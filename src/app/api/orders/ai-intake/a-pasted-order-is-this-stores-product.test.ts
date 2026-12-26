import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * A PASTED ORDER IS THIS STORE'S PRODUCT, OR NONE (26/12/2026).
 *
 * JO2-2026-1211 was pasted in the Jordanian store as «قطرة طنين الأذن». The matcher read the whole company's catalogue,
 * found Syria's article of exactly that name (Jordan's is «… Clarden»), and the order was saved on it: «نقص مخزون» on a
 * Jordanian shelf that held 100 of Jordan's own. Each store is a separate business with its own goods and shelf, so:
 *
 *   · the preview matches against THIS store's products only;
 *   · the confirm step refuses a product of another store by name — before the offer is read and before any customer
 *     row is written.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext, requirePermission, activeBlock, findOrCreateCustomer, orderRefFields, productCost, resolveRegionId, parseOrderText, matchProduct, activeOffersFor } =
  vi.hoisted(() => ({
    db: {
      product: { findFirst: vi.fn(), findMany: vi.fn() },
      store: { findFirst: vi.fn(async () => ({ priceIncludesDelivery: false })) },
      user: { findFirst: vi.fn() },
      order: { create: vi.fn(), findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
      orderItem: { create: vi.fn() },
      customer: { update: vi.fn(), findFirst: vi.fn(async () => null), findMany: vi.fn(async () => []) },
      orderActivity: { create: vi.fn() },
      productFixedCost: { findMany: async () => [] },
      $transaction: vi.fn(),
    },
    requireContext: vi.fn(),
    requirePermission: vi.fn(),
    activeBlock: vi.fn(),
    findOrCreateCustomer: vi.fn(),
    orderRefFields: vi.fn(),
    productCost: vi.fn(),
    resolveRegionId: vi.fn(),
    parseOrderText: vi.fn(),
    matchProduct: vi.fn(),
    activeOffersFor: vi.fn(async (..._a: unknown[]) => [] as unknown[]),
  }));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({
  can: (_u: unknown, k: string) => k === 'orders.create',
  getPermissionScope: () => null,
  requirePermission: (...a: unknown[]) => requirePermission(...a),
}));
vi.mock('@/lib/blacklist', () => ({ activeBlock: (...a: unknown[]) => activeBlock(...a) }));
vi.mock('@/lib/customer-identity', () => ({ findOrCreateCustomer: (...a: unknown[]) => findOrCreateCustomer(...a) }));
vi.mock('@/lib/order-ref', () => ({ orderRefFields: (...a: unknown[]) => orderRefFields(...a) }));
vi.mock('@/lib/product-cost', () => ({
  productCost: (...a: unknown[]) => productCost(...a),
  productCosts: async (d: unknown, c: unknown, ids: string[]) =>
    new Map(await Promise.all(ids.map(async (id) => [id, await productCost(d, c, id)] as const))),
}));
vi.mock('@/lib/regions', () => ({ resolveRegionId: (...a: unknown[]) => resolveRegionId(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/notify', () => ({ notify: vi.fn() }));
vi.mock('@/lib/offers', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  activeOffersFor: (...a: unknown[]) => activeOffersFor(...a),
}));
vi.mock('@/lib/order-parser', () => ({
  parseOrderText: (...a: unknown[]) => parseOrderText(...a),
  matchProduct: (...a: unknown[]) => matchProduct(...a),
  normalizeArabic: (s: string) => s,
}));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: vi.fn() }));

import { POST } from './route';

const JORDAN_STORE = 'store-jo-0000001';
const SYRIA_PRODUCT = 'prod-sy-00000001';
const GOOD = { customerName: 'وسيم علي', phone: '0791234567', address: 'عمان الشميساني', governorate: 'عمان', productId: SYRIA_PRODUCT, quantity: 1, finalPrice: 10 };

const send = (body: Record<string, unknown>) =>
  POST(new Request('http://x/api/orders/ai-intake', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({
    user: { id: 'u1-0000000001', name: 'آية', role: 'MODERATOR' },
    companyId: 'c1', storeId: JORDAN_STORE, countryId: 'jo',
    country: { id: 'jo', code: 'JO', minorUnit: 3, currencyCode: 'JOD', orderPrefix: 'ORD' },
  });
  requirePermission.mockResolvedValue(undefined);
  activeBlock.mockResolvedValue(null);
  findOrCreateCustomer.mockResolvedValue({ id: 'cu1', city: 'عمان', firstOrderDate: null });
  db.$transaction.mockImplementation(async (fn: unknown) => (typeof fn === 'function' ? (fn as (tx: unknown) => unknown)(db) : fn));
  productCost.mockResolvedValue({ average: 1.5 });
  orderRefFields.mockResolvedValue({ orderNumber: 'JO2-2026-0001' });
  resolveRegionId.mockResolvedValue('r1');
  db.order.create.mockImplementation(async (args: { data: object }) => ({ id: 'o1', ...args.data }));
  db.orderItem.create.mockResolvedValue({});
  db.customer.update.mockResolvedValue({});
  db.orderActivity.create.mockResolvedValue({});
});

describe('the preview', () => {
  it('matches the pasted words against THIS store’s catalogue only', async () => {
    parseOrderText.mockReturnValue({ customerName: 'وسيم', phone: '0791234567', productQuery: 'قطرة طنين الأذن', quantity: 1, price: null });
    db.product.findMany.mockResolvedValue([]);
    matchProduct.mockReturnValue(null);
    await send({ text: 'وسيم 0791234567 قطرة طنين الأذن' });
    expect(db.product.findMany).toHaveBeenCalled();
    const where = db.product.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ companyId: 'c1', storeId: JORDAN_STORE });
  });
});

describe('the confirm step', () => {
  it('NEGATIVE: another store’s product is refused by name — no offer read, no customer, no order', async () => {
    db.product.findFirst.mockResolvedValue(null);
    const res = await send({ confirm: true, parsed: GOOD });
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe('PRODUCT_NOT_IN_STORE');
    expect(db.product.findFirst.mock.calls[0][0].where).toEqual({ id: SYRIA_PRODUCT, companyId: 'c1', storeId: JORDAN_STORE });
    expect(activeOffersFor, 'قُرئت عروض منتج متجر تاني').not.toHaveBeenCalled();
    expect(findOrCreateCustomer, 'كُتب زبون قبل الرفض').not.toHaveBeenCalled();
    expect(db.order.create).not.toHaveBeenCalled();
  });

  it('this store’s product is written as before', async () => {
    db.product.findFirst.mockResolvedValue({ id: 'prod-jo-00000001', name: 'قطرة طنين الأذن Clarden', image: null, basePrice: 10, batches: [] });
    const res = await send({ confirm: true, parsed: { ...GOOD, productId: 'prod-jo-00000001' } });
    expect(res.status).toBe(200);
    expect(db.order.create.mock.calls[0][0].data.productId).toBe('prod-jo-00000001');
  });
});
