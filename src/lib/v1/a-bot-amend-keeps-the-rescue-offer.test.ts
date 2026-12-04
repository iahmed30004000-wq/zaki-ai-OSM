import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * `POST /api/v1/orders/{id}/amend` — THE BOT'S AMEND KEEPS (OR GIVES) THE RESCUE OFFER ONLY BY NAMING IT (2026-12-04).
 *
 * The amend re-prices a change of lines through the order door's own `priceLines`, so it takes the same optional
 * `items[].offer_id` with the same rules: named, a live offer of the product (a hidden one included) is the line —
 * its quantity, its gift, its price; not named, the quantity match runs and never picks a hidden offer; a bad id is a
 * 422 `VALIDATION_FAILED` on `items.N.offer_id` and nothing is written.
 *
 * The harness is `the-companion-doors.test.ts`'s: the real guard over a stored key, the real idempotency ledger over an
 * in-memory table; the catalogue's `activeOffersFor` is a stand-in that honours `includeHidden`.
 */

const h = vi.hoisted(() => ({
  db: {
    order: { findFirst: vi.fn(), updateMany: vi.fn() },
    orderItem: { deleteMany: vi.fn(), createMany: vi.fn() },
    orderAddOn: { findMany: vi.fn() },
    orderActivity: { create: vi.fn() },
    orderContactAttempt: { findFirst: vi.fn(), create: vi.fn() },
    customer: { findFirst: vi.fn(), update: vi.fn() },
    product: { findMany: vi.fn() },
    region: { findMany: vi.fn() },
    user: { findFirst: vi.fn() },
    systemToken: { findUnique: vi.fn(), update: vi.fn() },
    idempotencyRecord: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
    $transaction: vi.fn(),
  },
  activeOffersFor: vi.fn(),
  unitCostsOf: vi.fn(),
  priceIncludesDeliveryFor: vi.fn(),
  notify: vi.fn(),
  logAudit: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/offers', async () => {
  const real = await vi.importActual<typeof import('../offers')>('../offers');
  return { ...real, activeOffersFor: (...a: unknown[]) => h.activeOffersFor(...a) };
});
vi.mock('@/lib/blacklist', () => ({ activeBlock: async () => null }));
vi.mock('@/lib/product-fixed-cost', () => ({ unitCostsOf: (...a: unknown[]) => h.unitCostsOf(...a) }));
vi.mock('@/lib/delivery-fees', async () => {
  const real = await vi.importActual<typeof import('../delivery-fees')>('../delivery-fees');
  return { ...real, priceIncludesDeliveryFor: (...a: unknown[]) => h.priceIncludesDeliveryFor(...a) };
});
vi.mock('@/lib/notify', () => ({ notify: (...a: unknown[]) => h.notify(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/apps/events', () => ({ emitAppEvent: vi.fn() }));
vi.mock('@/lib/conversions/emit', () => ({ queueConversions: vi.fn() }));

import { Prisma } from '@prisma/client';
import { POST as amend } from '@/app/api/v1/orders/[id]/amend/route';
import { REPLIES_SCOPES } from './system-token';
import { v1AmendSchema } from './order-amend';

const TAKEN = new Prisma.PrismaClientKnownRequestError('taken', { code: 'P2002', clientVersion: 'test' });

/** The catalogue as `activeOffersFor` returns it: honey at 15, a visible three and the hidden rescue 2 + 1 at 30. */
const VIEWS = [
  { productId: 'p1', id: 'vis3', name: 'ثلاث علب', quantity: 3, freeQuantity: 0, price: 42, listPrice: null, compareAtPrice: null, isDefault: true, deliveryIncluded: false, endsAt: null, hidden: false },
  { productId: 'p1', id: 'hid', name: '2 + 1 مجاناً', quantity: 2, freeQuantity: 1, price: 30, listPrice: null, compareAtPrice: null, isDefault: false, deliveryIncluded: false, endsAt: null, hidden: true },
];

/** An order the replies system created: two packs of honey for 30, no gift, no offer. */
const fixture = (over: Record<string, unknown> = {}) => ({
  id: 'o1',
  companyId: 'c1',
  orderNumber: 'JO1-0148',
  version: 3,
  source: 'replies',
  confirmationStatus: 'NEW',
  shippingStatus: 'NOT_READY',
  shippingBatchId: null,
  trackingNumber: null,
  labelPrintedAt: null,
  countryId: 'jo',
  storeId: 's1',
  regionId: 'amm',
  customerId: 'cu1',
  productId: 'p1',
  offerId: null,
  sellingPrice: 30,
  shippingCost: 0,
  discountAmount: 0,
  deliveryFee: null,
  totalAmount: 30,
  currency: 'JOD',
  deliveryAddress: null,
  customerNotes: null,
  moderatorId: null,
  assignedToId: null,
  currentOwnerId: null,
  nextFollowUpAt: null,
  followUpStatus: null,
  customer: { id: 'cu1', fullName: 'أحمد', phone: '790123456', rawPhone: '0790123456', address: 'شارع 5', city: 'عمّان' },
  store: { id: 's1', country: { id: 'jo', code: 'JO', currencyCode: 'JOD', minorUnit: 3 } },
  items: [{ id: 'l1', productName: 'عسل', quantity: 2, freeQuantity: 0, discountShare: 0, reservedQty: 0, deliveredQty: null, returnedQty: null }],
  ...over,
});

let stored: ReturnType<typeof fixture>;
let tokenSeq = 0;
let keySeq = 0;
const ledger = new Map<string, { requestHash: string; status: number; response: string }>();

const doAmend = (payload: unknown) =>
  amend(
    new Request('https://oms.test/api/v1/orders/o1/amend', {
      method: 'POST',
      body: JSON.stringify(payload),
      headers: { authorization: 'Bearer zk1_test', 'idempotency-key': `k${++keySeq}`, 'x-request-id': 'rep_1' },
    }),
    { params: Promise.resolve({ id: 'o1' }) }
  );

beforeEach(() => {
  vi.clearAllMocks();
  ledger.clear();
  stored = fixture();
  h.db.systemToken.findUnique.mockResolvedValue({
    id: `tok_${++tokenSeq}`,
    companyId: 'c1',
    system: 'replies',
    scopes: JSON.stringify(REPLIES_SCOPES),
    rateLimitPerMin: 60,
    expiresAt: null,
    revokedAt: null,
    lastUsedAt: new Date(),
  });
  h.db.systemToken.update.mockResolvedValue({});
  h.db.order.findFirst.mockImplementation(async ({ where }: { where: { id: string; companyId: string } }) =>
    where.id === stored.id && where.companyId === stored.companyId ? stored : null
  );
  h.db.order.updateMany.mockResolvedValue({ count: 1 });
  h.db.orderItem.deleteMany.mockResolvedValue({ count: 1 });
  h.db.orderItem.createMany.mockResolvedValue({ count: 1 });
  h.db.orderAddOn.findMany.mockResolvedValue([]);
  h.db.orderActivity.create.mockResolvedValue({});
  h.db.orderContactAttempt.findFirst.mockResolvedValue(null);
  h.db.customer.findFirst.mockResolvedValue(null);
  h.db.customer.update.mockResolvedValue({});
  h.db.region.findMany.mockResolvedValue([{ id: 'amm', name: 'عمّان' }]);
  h.db.user.findFirst.mockResolvedValue({ id: 'admin1', role: 'COMPANY_ADMIN' });
  h.db.product.findMany.mockResolvedValue([{ id: 'p1', sku: 'HON', name: 'عسل', image: null, basePrice: 15 }]);
  h.db.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(h.db));
  h.db.idempotencyRecord.create.mockImplementation(async ({ data }: { data: { companyId: string; key: string; requestHash: string; status: number; response: string } }) => {
    const k = `${data.companyId}|${data.key}`;
    if (ledger.has(k)) throw TAKEN;
    ledger.set(k, { requestHash: data.requestHash, status: data.status, response: data.response });
    return {};
  });
  h.db.idempotencyRecord.findUnique.mockImplementation(
    async ({ where }: { where: { companyId_key: { companyId: string; key: string } } }) =>
      ledger.get(`${where.companyId_key.companyId}|${where.companyId_key.key}`) ?? null
  );
  h.db.idempotencyRecord.update.mockImplementation(
    async ({ where, data }: { where: { companyId_key: { companyId: string; key: string } }; data: { status: number; response: string } }) => {
      Object.assign(ledger.get(`${where.companyId_key.companyId}|${where.companyId_key.key}`)!, data);
      return {};
    }
  );
  h.db.idempotencyRecord.deleteMany.mockResolvedValue({ count: 1 });
  h.activeOffersFor.mockImplementation(
    async (_db: unknown, _c: string, productId: string, _mu: number, _now?: Date, opts?: { includeHidden?: boolean }) =>
      VIEWS.filter((v) => v.productId === productId && (opts?.includeHidden === true || !v.hidden)).map((v) => {
        const view: Record<string, unknown> = { ...v };
        delete view.productId;
        if (opts?.includeHidden !== true) delete view.hidden;
        return view;
      })
  );
  h.unitCostsOf.mockResolvedValue(new Map());
  h.priceIncludesDeliveryFor.mockResolvedValue(false);
});

describe('amend with `items[].offer_id`', () => {
  it('the schema takes it, optional and nullable', () => {
    expect(v1AmendSchema.parse({ items: [{ product_code: 'HON', quantity: 2, offer_id: 'hid' }] }).items![0].offer_id).toBe('hid');
    expect(v1AmendSchema.safeParse({ items: [{ product_code: 'HON', quantity: 2, offer_id: null }] }).success).toBe(true);
    expect(v1AmendSchema.safeParse({ items: [{ product_code: 'HON', quantity: 2 }] }).success).toBe(true);
  });

  it('naming the rescue bundle turns «2 at 30» into «2 + 1 at 30»: the order carries the offer and the gift', async () => {
    const res = await doAmend({ items: [{ product_code: 'HON', quantity: 2, offer_id: 'hid' }], reason: 'الزبون بدو يمشي على السعر' });
    expect(res.status).toBe(200);
    expect((await res.json()).totals).toMatchObject({ subtotal: '30.000', total: '30.000' });
    expect(h.db.order.updateMany.mock.calls[0][0].data).toMatchObject({ offerId: 'hid', quantity: 2, freeQuantity: 1, totalAmount: 30 });
    expect(h.db.orderItem.createMany.mock.calls[0][0].data[0]).toMatchObject({ quantity: 2, freeQuantity: 1, lineTotal: 30 });
  });

  it('an order already on the rescue bundle keeps it when the amend names it — even with another quantity sent', async () => {
    stored = fixture({ offerId: 'hid', items: [{ ...fixture().items[0], freeQuantity: 1 }] });
    const res = await doAmend({ items: [{ product_code: 'HON', quantity: 1, offer_id: 'hid' }] });
    expect(res.status).toBe(200);
    // Same lines, same total: nothing to write, nothing lost.
    expect(h.db.order.updateMany).not.toHaveBeenCalled();
    expect(h.db.orderItem.deleteMany).not.toHaveBeenCalled();
  });

  it('not named, the quantity match never picks the hidden bundle: two stay two at the base price', async () => {
    stored = fixture({ items: [{ ...fixture().items[0], quantity: 1 }], sellingPrice: 15, totalAmount: 15 });
    const res = await doAmend({ items: [{ product_code: 'HON', quantity: 2 }] });
    expect(res.status).toBe(200);
    expect(h.db.order.updateMany.mock.calls[0][0].data).toMatchObject({ offerId: null, quantity: 2, freeQuantity: 0, totalAmount: 30 });
  });

  it('a bad offer_id is 422 VALIDATION_FAILED on `items.N.offer_id`, and nothing is written', async () => {
    const res = await doAmend({ items: [{ product_code: 'HON', quantity: 2, offer_id: 'nope' }] });
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatchObject({ code: 'VALIDATION_FAILED', details: { field: 'items.0.offer_id' } });
    expect(h.db.order.updateMany).not.toHaveBeenCalled();
    expect(h.db.orderItem.createMany).not.toHaveBeenCalled();
  });
});
