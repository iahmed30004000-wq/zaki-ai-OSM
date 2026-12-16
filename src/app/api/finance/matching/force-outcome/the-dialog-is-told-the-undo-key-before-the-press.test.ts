import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «رفض عند الاستلام» / «تسليم جزئي» on a delivery already RECORDED is an undo of it: the POST refuses it without `ops.undo_delivery`
 * (`UNDO_FORBIDDEN`). Now that the pair is on every card («مطابق» is nearly all recorded deliveries), the GET the dialog draws from says it
 * first — the same sentence the door would answer — so nobody types a reason for a press that cannot pass. The door still decides.
 */
const S = vi.hoisted(() => ({ held: new Set<string>(), status: 'DELIVERED' }));

vi.mock('@/lib/db', () => ({
  db: {
    order: {
      findFirst: async () => ({
        id: 'o1', orderNumber: 'ORD-1', merchantRef: 'REF-1', trackingNumber: null, shippingStatus: S.status, collectedAmount: null,
        deliveryProviderId: null, regionId: null, totalAmount: 20, deliveryFee: 2,
        items: [{ id: 'i1', productName: 'قطعة', quantity: 1, freeQuantity: 0, deliveredQty: 1 }],
      }),
    },
    courierStatement: { findFirst: async () => ({ id: 'st1', matchingClosedAt: null }) },
    statementLine: { findFirst: async () => null },
  },
}));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'u1', role: 'MANAGER' }, companyId: 'c1', storeId: 's1', country: { minorUnit: 2, currencyCode: 'USD' } }),
}));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => { if (!S.held.has(k)) throw new Error(`Forbidden: ${k}`); },
  can: (_u: unknown, k: string) => S.held.has(k),
}));

import { GET } from './route';
import { FORCE_AR } from '@/lib/matching-force';

const ask = async () => (await GET(new Request('http://x/api/finance/matching/force-outcome?statementId=st1&orderId=o1'))).json();

beforeEach(() => {
  S.held = new Set(['settlement.review', 'ops.deliver']);
  S.status = 'DELIVERED';
});

describe('the preview tells the dialog about the undo key', () => {
  it('a recorded delivery without the undo key: the door’s own sentence comes with the preview', async () => {
    for (const status of ['DELIVERED', 'PARTIALLY_DELIVERED']) {
      S.status = status;
      expect((await ask()).undoKeyMissing, status).toBe(FORCE_AR.undoKey);
    }
  });

  it('with the undo key, or on an order not recorded delivered, nothing is said', async () => {
    S.held.add('ops.undo_delivery');
    expect((await ask()).undoKeyMissing).toBeNull();
    S.held.delete('ops.undo_delivery');
    for (const status of ['SHIPPED', 'OUT_FOR_DELIVERY', 'RETURN_REQUESTED', 'RETURNED']) {
      S.status = status;
      expect((await ask()).undoKeyMissing, status).toBeNull();
    }
  });
});
