import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * ONE PRODUCT, ONE LINE — the replies bot's three «كمأة ×1» are three pieces, priced by the offer of three (the owner, 6/12).
 *
 * SY1-2026-1018: the customer wanted three; the bot sent the product three times, one piece each, and each line was priced alone —
 * 15 + 15 + 12 = 42 where the three-piece offer is 25. The lines of the same product that name no offer are folded into one
 * quantity before anything is priced; the offer is the one whose quantity IS the sum (`priceLines`). A line that NAMES an offer
 * (`offer_id` — the rescue bundle the customer agreed to) is never folded.
 *
 * The store's numbers: 12 for one, 25 for three, a catalogue price of 15 nobody has updated. None is in the code under test.
 * `../offers` is the real one, over a mocked table.
 * ═══════════════════════════════════════════════════════════════════════
 */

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

vi.mock('../db', () => ({ db: h.db }));
vi.mock('../blacklist', () => ({ activeBlock: (...a: unknown[]) => h.activeBlock(...a) }));
vi.mock('../customer-identity', () => ({
  findOrCreateCustomer: (...a: unknown[]) => h.findOrCreateCustomer(...a),
}));
vi.mock('../product-cost', () => ({ productCosts: (...a: unknown[]) => h.productCosts(...a) }));
vi.mock('../regions', () => ({ resolveRegionId: (...a: unknown[]) => h.resolveRegionId(...a) }));
vi.mock('../delivery-fees', () => ({
  priceIncludesDeliveryFor: (...a: unknown[]) => h.priceIncludesDeliveryFor(...a),
}));
vi.mock('../order-ref', () => ({ orderRefFields: (...a: unknown[]) => h.orderRefFields(...a) }));
vi.mock('../audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('../notify', () => ({ notify: (...a: unknown[]) => h.notify(...a) }));
vi.mock('../secrets', () => ({
  encryptSecret: (...a: unknown[]) => h.encryptSecret(...a),
  encryptionAvailable: () => h.encryptionAvailable(),
}));
vi.mock('../phone-rules', () => ({
  isValidPhoneFor: (...a: unknown[]) => h.isValidPhoneFor(...a),
  phoneErrorFor: () => 'رقم الهاتف غير صالح',
  canonicalPhone: (p: string) => p,
}));

import { createSystemOrder, foldSameProduct, v1OrderSchema } from './order-intake';
import type { SystemCaller } from './system-token';

const CALLER: SystemCaller = { tokenId: 'tok_1', companyId: 'c1', system: 'replies', scopes: ['orders.create'] };
const SY = { id: 'country_sy', code: 'SY', currencyCode: 'USD', minorUnit: 2, orderPrefix: 'SY', timezone: 'Asia/Damascus' };

/** 15 a piece, the stale catalogue price. */
const PRODUCT = {
  id: 'p1',
  sku: 'TRF01',
  name: 'كمأة',
  image: null,
  basePrice: 15,
  storeId: 's1',
  store: { id: 's1', countryId: SY.id, country: SY },
};
const offer = (id: string, quantity: number, sellingPrice: number, isDefault = false) => ({
  id, name: `${quantity}`, quantity, freeQuantity: 0, sellingPrice, discount: 0, compareAtPrice: null, isDefault, deliveryIncluded: false, endsAt: null,
});
const ONE = offer('off_one', 1, 12);
const THREE = offer('off_three', 3, 25, true);

const body = (items: Array<{ product_code: string; quantity: number; offer_id?: string }>) =>
  v1OrderSchema.parse({
    external_ref: 'ORD-1018',
    source: 'replies',
    channel: 'whatsapp',
    customer: { name: 'أبو أحمد', phone: '0936654998', city: 'حلب', address: 'الفرقان، جانب الجامع' },
    items,
    totals: null,
    notes: null,
    attribution: null,
  });

const created = () => h.db.order.create.mock.calls[0][0].data;
const rows = () => h.db.orderItem.createMany.mock.calls[0][0].data as Array<{ quantity: number; unitPrice: number; lineTotal: number }>;

beforeEach(() => {
  vi.clearAllMocks();
  h.db.product.findMany.mockResolvedValue([PRODUCT]);
  h.db.offer.findMany.mockImplementation(async ({ where }: { where: { productId?: string } }) =>
    where.productId === PRODUCT.id ? [ONE, THREE] : []
  );
  h.db.order.groupBy.mockResolvedValue([]);
  h.activeBlock.mockResolvedValue(null);
  h.isValidPhoneFor.mockReturnValue(true);
  h.findOrCreateCustomer.mockResolvedValue({ id: 'cust_1', city: 'حلب', firstOrderDate: null });
  h.productCosts.mockResolvedValue(new Map([['p1', { average: 4 }]]));
  h.db.productFixedCost.findMany.mockResolvedValue([]);
  h.resolveRegionId.mockResolvedValue('region_aleppo');
  h.priceIncludesDeliveryFor.mockResolvedValue(false);
  h.orderRefFields.mockResolvedValue({ orderNumber: 'SY-2026-1018', merchantRef: 'SY-2026-1018' });
  h.encryptionAvailable.mockReturnValue(true);
  h.encryptSecret.mockImplementation((v: string) => `v1:sealed:${v}`);
  h.db.order.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
    Promise.resolve({ id: 'o1', confirmationStatus: 'NEW', currency: 'USD', ...data })
  );
  h.db.orderItem.createMany.mockResolvedValue({ count: 1 });
  h.db.customer.update.mockResolvedValue({});
  h.db.orderActivity.create.mockResolvedValue({});
  h.db.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) =>
    fn({ order: h.db.order, orderItem: h.db.orderItem, customer: h.db.customer, orderActivity: h.db.orderActivity })
  );
});

describe('SY1-2026-1018 · three lines of one piece are three pieces, at the offer of three', () => {
  it('25 for one line of three — not 12 + 12 + 12, and not 15 + 15 + 12', async () => {
    const result = await createSystemOrder(
      CALLER,
      body([{ product_code: 'TRF01', quantity: 1 }, { product_code: 'TRF01', quantity: 1 }, { product_code: 'TRF01', quantity: 1 }])
    );
    expect(result.totals.subtotal).toBe(25);
    expect(result.totals.total).toBe(25);
    expect(created().offerId).toBe(THREE.id);
    expect(created().quantity).toBe(3);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({ quantity: 3 });
  });

  it('a quantity no offer has (two pieces) is priced as the door has always priced it — by its catalogue price; the gate at the yes is what stops it', async () => {
    const result = await createSystemOrder(CALLER, body([{ product_code: 'TRF01', quantity: 1 }, { product_code: 'TRF01', quantity: 1 }]));
    expect(result.totals.subtotal).toBe(30);
    expect(rows()).toHaveLength(1);
  });

  it('a line that NAMES an offer is never folded into the others', () => {
    const folded = foldSameProduct(
      [{ product_code: 'TRF01', quantity: 1 }, { product_code: 'TRF01', quantity: 1, offer_id: 'off_hidden' }, { product_code: 'TRF01', quantity: 1 }],
      999
    );
    expect(folded).toEqual([
      { code: 'TRF01', quantity: 2, offerId: null, at: 0 },
      { code: 'TRF01', quantity: 1, offerId: 'off_hidden', at: 1 },
    ]);
  });

  it('different products stay different lines, in the order the caller sent them; the folded quantity never passes the schema ceiling', () => {
    const folded = foldSameProduct(
      [{ product_code: 'A', quantity: 600 }, { product_code: 'B', quantity: 2 }, { product_code: 'A', quantity: 600 }],
      999
    );
    expect(folded).toEqual([
      { code: 'A', quantity: 999, offerId: null, at: 0 },
      { code: 'B', quantity: 2, offerId: null, at: 1 },
    ]);
  });
});

describe('an ordinary single piece, nothing to fold', () => {
  it('one piece is the offer of one piece — 12', async () => {
    const result = await createSystemOrder(CALLER, body([{ product_code: 'TRF01', quantity: 1 }]));
    expect(result.totals.subtotal).toBe(12);
    expect(created().offerId).toBe(ONE.id);
    expect(rows()).toHaveLength(1);
  });
});
