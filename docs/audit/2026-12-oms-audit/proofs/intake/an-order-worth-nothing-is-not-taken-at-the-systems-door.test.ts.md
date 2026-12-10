# an-order-worth-nothing-is-not-taken-at-the-systems-door.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-092** — the systems door takes an order whose goods are worth nothing

```ts
/**
 * AUDIT PROOF (intake) — «AN ORDER WORTH NOTHING IS NOT AN ORDER» holds at the public door only.
 *
 * `createPublicOrder` refuses an order whose goods come to nothing (`money.subtotal <= 0` → «هذا المنتج غير متاح للطلب
 * حاليًا», src/lib/public-order.ts:506) and the storefront door sells only `basePrice > 0`. The systems door
 * (`createSystemOrder`, POST /api/v1/orders) prices a quantity that matches no offer at `basePrice × quantity` and has no
 * such refusal: an ACTIVE product whose base price was never set (the product door stores 0 when none is sent) becomes an
 * order for 0 — a parcel that ships and a courier who collects nothing.
 *
 * The harness is the one of src/lib/v1/a-bundle-above-its-base-is-still-honoured.test.ts. Fake values only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  db: {
    product: { findMany: vi.fn() },
    offer: { findMany: vi.fn() },
    customer: { findMany: vi.fn(), update: vi.fn() },
    order: { create: vi.fn(), groupBy: vi.fn() },
    orderItem: { createMany: vi.fn() },
    orderActivity: { create: vi.fn() },
    store: { findMany: vi.fn() },
    // The fixed cost an admin set for a product (`ProductFixedCost`): none here, re-armed in `beforeEach`.
    productFixedCost: { findMany: vi.fn() },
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
  encryptSecret: vi.fn(),
  encryptionAvailable: vi.fn(),
  isValidPhoneFor: vi.fn(),
}));


vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/blacklist', () => ({ activeBlock: (...a: unknown[]) => h.activeBlock(...a) }));
vi.mock('@/lib/customer-identity', () => ({ findOrCreateCustomer: (...a: unknown[]) => h.findOrCreateCustomer(...a) }));
vi.mock('@/lib/product-cost', () => ({ productCosts: (...a: unknown[]) => h.productCosts(...a) }));
vi.mock('@/lib/regions', () => ({ resolveRegionId: (...a: unknown[]) => h.resolveRegionId(...a) }));
vi.mock('@/lib/delivery-fees', () => ({ priceIncludesDeliveryFor: (...a: unknown[]) => h.priceIncludesDeliveryFor(...a) }));
vi.mock('@/lib/order-ref', () => ({ orderRefFields: (...a: unknown[]) => h.orderRefFields(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/notify', () => ({ notify: (...a: unknown[]) => h.notify(...a) }));
vi.mock('@/lib/secrets', () => ({ encryptSecret: (...a: unknown[]) => h.encryptSecret(...a), encryptionAvailable: () => h.encryptionAvailable() }));
vi.mock('@/lib/phone-rules', () => ({
  isValidPhoneFor: (...a: unknown[]) => h.isValidPhoneFor(...a),
  phoneErrorFor: () => 'رقم الهاتف غير صالح',
  canonicalPhone: (p: string) => p,
}));
// The duplicates function runs after the transaction and never throws; it is not what is under test.
vi.mock('@/lib/confirmation-center/rules-engine/duplicates/intake', () => ({ handleIntakeDuplicates: async () => undefined }));

import { createSystemOrder, v1OrderSchema } from '@/lib/v1/order-intake';
import type { SystemCaller } from '@/lib/v1/system-token';

const CALLER: SystemCaller = { tokenId: 'tok_1', companyId: 'c1', system: 'replies', scopes: ['orders.create'] };
const JO = { id: 'country_jo', code: 'JO', currencyCode: 'JOD', minorUnit: 3, orderPrefix: 'JO', timezone: 'Asia/Amman' };

const product = (basePrice: number) => ({ id: 'p1', sku: 'TEST01', name: 'منتج تجريبي', image: null, basePrice, storeId: 's1', store: { id: 's1', countryId: JO.id, country: JO } });

const order = (quantity: number) =>
  v1OrderSchema.parse({
    external_ref: 'EXT-1',
    source: 'replies',
    channel: 'whatsapp',
    customer: { name: 'زبون تجريبي', phone: '0790000001', city: 'عمّان', address: 'شارع تجريبي بناية 1' },
    items: [{ product_code: 'TEST01', quantity }],
    totals: null,
    notes: null,
    attribution: null,
  });

beforeEach(() => {
  vi.clearAllMocks();
  h.db.offer.findMany.mockResolvedValue([]);
  h.db.order.groupBy.mockResolvedValue([]);
  h.activeBlock.mockResolvedValue(null);
  h.isValidPhoneFor.mockReturnValue(true);
  h.findOrCreateCustomer.mockResolvedValue({ id: 'cust_1', city: 'عمّان', firstOrderDate: null });
  h.productCosts.mockResolvedValue(new Map([['p1', { average: 4 }]]));
  h.db.productFixedCost.findMany.mockResolvedValue([]);
  h.resolveRegionId.mockResolvedValue('region_amman');
  h.priceIncludesDeliveryFor.mockResolvedValue(false);
  h.orderRefFields.mockResolvedValue({ orderNumber: 'JO-2026-0201', merchantRef: 'JO-2026-0201' });
  h.encryptionAvailable.mockReturnValue(true);
  h.encryptSecret.mockImplementation((v: string) => `v1:sealed:${v}`);
  h.db.order.create.mockImplementation(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ id: 'o1', confirmationStatus: 'NEW', currency: 'JOD', ...data }));
  h.db.orderItem.createMany.mockResolvedValue({ count: 1 });
  h.db.customer.update.mockResolvedValue({});
  h.db.orderActivity.create.mockResolvedValue({});
  h.db.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) =>
    fn({ order: h.db.order, orderItem: h.db.orderItem, customer: h.db.customer, orderActivity: h.db.orderActivity })
  );
});

describe('the systems door and an order whose goods come to nothing', () => {
  it('CONTROL: a product at 10 is taken, for 20', async () => {
    h.db.product.findMany.mockResolvedValue([product(10)]);
    const r = await createSystemOrder(CALLER, order(2));
    expect(r.totals.total).toBe(20);
    expect(h.db.order.create).toHaveBeenCalledTimes(1);
  });

  it('an ACTIVE product whose base price is 0 and has no offer: refused, and no order is written', async () => {
    h.db.product.findMany.mockResolvedValue([product(0)]);
    const r = await createSystemOrder(CALLER, order(2)).then(
      (ok) => ({ taken: true as const, total: ok.totals.total }),
      () => ({ taken: false as const, total: null })
    );
    expect(r).toEqual({ taken: false, total: null });
    expect(h.db.order.create).not.toHaveBeenCalled();
  });
});
```
