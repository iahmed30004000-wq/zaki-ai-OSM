import { describe, expect, it, vi } from 'vitest';
import { pickupOpensBox } from './pickup-box';
import { hasDeliverBox, canBulkDeliver } from './bulk-deliver';
import { PartialDeliveryRefused, recordPartialDelivery } from '../partial-delivery';
import { newestSaidStatus } from './newest-said';

vi.mock('../db', () => ({ db: {} }));
vi.mock('../stock-consumption', () => ({ consumeOrderStock: vi.fn(async () => ({ taken: 0, short: 0, alreadyDone: false })) }));

/** «استلم» on a parcel at «بانتظار الاستلام» when the company says it ended — one rule, drawn and judged. */
describe('row box', () => {
  it.each(['DELIVERED', 'RETURNED'])('READY_FOR_PICKUP with the company saying %s has the box', (word) => {
    expect(hasDeliverBox('READY_FOR_PICKUP', word)).toBe(true);
    expect(pickupOpensBox('READY_FOR_PICKUP', word)).toBe(true);
  });
  it.each([undefined, null, 'FAILED_DELIVERY', 'PARTIALLY_DELIVERED', 'CANCELLED'])('READY_FOR_PICKUP with the company saying %s has NO box', (word) => {
    expect(hasDeliverBox('READY_FOR_PICKUP', word)).toBe(false);
  });
  it('the word opens nothing on other states, and the old box is unchanged', () => {
    expect(hasDeliverBox('PACKING', 'DELIVERED')).toBe(false);
    expect(hasDeliverBox('SHIPPED')).toBe(true);
    expect(hasDeliverBox('READY_FOR_PICKUP')).toBe(false);
  });
  it('the page press shares the rule — DELIVERED only; RETURNED and silence stay out', () => {
    expect(canBulkDeliver({ shippingStatus: 'READY_FOR_PICKUP', courierSaid: { status: 'DELIVERED' } })).toBe(true);
    expect(canBulkDeliver({ shippingStatus: 'READY_FOR_PICKUP', courierSaid: { status: 'RETURNED' } })).toBe(false);
    expect(canBulkDeliver({ shippingStatus: 'READY_FOR_PICKUP', courierSaid: null })).toBe(false);
  });
});

const tx = (status: string) => ({
  order: {
    findFirst: async () => ({
      id: 'o1', orderNumber: 'X', shippingStatus: status, deliveryFee: 0, customerId: 'cu', priceIncludesDelivery: false,
      deliveredAt: null, returnedAt: null, deliveryProviderId: null, settlementStatus: 'NOT_APPLICABLE',
      items: [{ id: 'i1', productId: 'p', productName: 'n', quantity: 1, freeQuantity: 0, unitPrice: 1, discountShare: 0, lineTotal: 1, deliveredQty: null }],
      addOns: [],
    }),
    update: async () => ({}),
  },
  orderItem: { update: async () => ({}) },
  customer: { update: async () => ({}) },
  deliveryAttempt: { findFirst: async () => null, create: async () => ({}) },
  orderActivity: { create: async () => ({}) },
  orderNote: { create: async () => ({}) },
});
const record = (status: string, courierWord?: string | null) =>
  recordPartialDelivery(tx(status) as never, { companyId: 'c1', orderId: 'o1', lines: [{ itemId: 'i1', deliveredQty: 1 }], minorUnit: 2, userId: 'u1', courierWord });

describe('single door', () => {
  it.each(['DELIVERED', 'RETURNED'])('accepts READY_FOR_PICKUP when the company said %s', async (w) => {
    await expect(record('READY_FOR_PICKUP', w)).resolves.toBeTruthy();
  });
  it('still refuses READY_FOR_PICKUP when the company is silent', async () => {
    await expect(record('READY_FOR_PICKUP')).rejects.toBeInstanceOf(PartialDeliveryRefused);
    await expect(record('READY_FOR_PICKUP', null)).rejects.toMatchObject({ code: 'NOT_AT_DOOR' });
  });
  it('the server reads the word by its code, from the newest line', async () => {
    const line = (newStatus: string, rawStatus: string) => ({ newStatus, createdAt: new Date(), metadata: JSON.stringify({ rawStatus, courierSaid: 'note' }) });
    const db = (l: unknown) => ({ orderActivity: { findFirst: async () => l } });
    expect(await newestSaidStatus(db(line('DELIVERED', 'DELIVERED_TO_RECIPIENT')) as never, 'c1', 'o1')).toBe('DELIVERED');
    expect(await newestSaidStatus(db(null) as never, 'c1', 'o1')).toBeNull();
  });
});

describe('page door (deliver-many)', async () => {
  const { judgeState } = await import('./deliver-many');
  const open = { deliveredAt: null, returnedAt: null };
  it('accepts READY_FOR_PICKUP once the company said DELIVERED', () => {
    expect(judgeState({ shippingStatus: 'READY_FOR_PICKUP', ...open }, 'DELIVERED')).toEqual({ ok: true });
  });
  it('still refuses it when the company is silent or said something else', () => {
    for (const said of [undefined, null, 'FAILED_DELIVERY'])
      expect(judgeState({ shippingStatus: 'READY_FOR_PICKUP', ...open }, said)).toMatchObject({ ok: false, code: 'NOT_AT_DOOR' });
  });
});
