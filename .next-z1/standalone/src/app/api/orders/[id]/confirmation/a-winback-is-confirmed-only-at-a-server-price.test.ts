import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE QUALITY GATE OF STAGE 6: «a winback confirmation with a price not equal to a server-computed offer price is rejected».
 *
 * Through the REAL confirmation door and the REAL guard. The database is a small fake that answers the door's questions; the offers and
 * the discounts are the only source of a price, and every figure is written by hand: one piece 15, three pieces 30; the store gives 5 off
 * the three, and the lost order's reason («السعر مرتفع») is offered with the discount. So the server's prices are 15 and 25.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { state, db, policy, requireContext, reserveOrderLines } = vi.hoisted(() => {
  const state = {
    order: {} as Record<string, any>,
    items: [] as Record<string, any>[],
    offers: [] as Record<string, any>[],
    productStatus: 'ACTIVE',
    writes: [] as Record<string, any>[],
  };
  const db: any = {
    order: {
      count: vi.fn(async () => 0),
      // the guard's read, inside the confirming transaction
      findFirst: vi.fn(async () => ({
        ...state.order,
        items: state.items,
        replaces: { estimatedCostOfGoods: 3, quantity: 1, freeQuantity: 0, items: [] },
      })),
      findUnique: vi.fn(async () => ({ ...state.order })),
      updateMany: vi.fn(async (q: any) => {
        state.writes.push(q.data);
        return { count: 1 };
      }),
    },
    product: { findMany: vi.fn(async () => (state.productStatus === 'ACTIVE' ? [{ id: 'p1' }] : [])) },
    offer: { findMany: vi.fn(async () => state.offers) },
    productFixedCost: { findMany: vi.fn(async () => []) },
    orderContactAttempt: { count: vi.fn(async () => 1), findMany: vi.fn(async () => []) },
    orderItem: { findMany: vi.fn(async () => []) },
    orderStatusLog: { create: vi.fn(async () => ({})) },
    orderActivity: { create: vi.fn(async () => ({})), findFirst: vi.fn(async () => null) },
    $executeRaw: vi.fn(async () => 1),
    $transaction: vi.fn(async (fn: any) => fn(db)),
  };
  const policy = { winbackPolicy: vi.fn() };
  const requireContext = vi.fn();
  const reserveOrderLines = vi.fn(async () => undefined);
  return { state, db, policy, requireContext, reserveOrderLines };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/winback-policy', () => policy);
vi.mock('@/lib/geo-context', () => ({ requireContext }));
vi.mock('@/lib/rbac', () => ({ ORDER_ACCESS_STATUS: {}, assertOrderAccess: vi.fn(async () => ({ allowed: true, order: { ...state.order } })) }));
vi.mock('@/lib/authorization', () => ({ can: () => true, authorize: () => ({ allowed: true }) }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn(async () => undefined) }));
vi.mock('@/lib/notify', () => ({ notify: vi.fn() }));
vi.mock('@/lib/reservation', () => ({ reserveOrderLines }));
vi.mock('@/lib/apps/events', () => ({ emitAppEvent: vi.fn(async () => undefined) }));
vi.mock('@/lib/conversions/emit', () => ({ queueConversions: vi.fn(async () => undefined) }));
vi.mock('@/lib/call-proof-switch', () => ({ callProofOn: vi.fn(async () => false) }));
vi.mock('@/lib/no-answer-cadence-switch', () => ({ cadenceSince: vi.fn(async () => null) }));
vi.mock('@/lib/desk-refusals', () => ({ logDeskRefusal: vi.fn(async () => undefined) }));

import { POST } from './route';

const RULES = { afterDays: 3, reasons: [{ code: 'PRICE_TOO_HIGH', pricing: 'DISCOUNT' }], discounts: [{ offerId: 'o3', kind: 'AMOUNT', value: 5 }] };
const offerRow = (id: string, quantity: number, sellingPrice: number) => ({
  id, productId: 'p1', name: id, quantity, freeQuantity: 0, sellingPrice, discount: 0, compareAtPrice: null, isDefault: false, deliveryIncluded: true, endsAt: null,
});

/** The order as «كرت الاسترجاع» leaves it after she picked the three at 25. */
function pickedThree() {
  state.order = {
    id: 'w1', companyId: 'c1', storeId: 's1', orderNumber: 'ORD-9', version: 4, confirmationStatus: 'NEW', shippingStatus: 'NOT_READY',
    claimedById: 'u1', claimedAt: new Date('2026-11-30T08:00:00Z'), lockedById: null, lockExpiresAt: null, regionId: 'r1', customerId: 'cu1',
    productId: 'p1', replacesOrderId: 'old1', shippingBatchId: null, nextFollowUpAt: null, followUpStatus: null, confirmedAt: null,
    winbackListUserId: 'u1', moderatorId: null, currency: 'USD', discountAmount: 0, totalAmount: 25, deliveryFee: null, shippingCost: 0,
    priceIncludesDelivery: true,
    winbackTerms: { v: 1, reason: 'PRICE_TOO_HIGH', returned: false, productId: 'p1', selected: { offerId: 'o3', price: 25, at: '2026-11-30T09:00:00Z', byId: 'u1' } },
  };
  state.items = [{ productId: 'p1', quantity: 3, freeQuantity: 0, lineTotal: 25 }];
}

const press = (body: Record<string, unknown> = { action: 'confirm', expectedVersion: 4 }) =>
  POST(new Request('http://x/api', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }), {
    params: Promise.resolve({ id: 'w1' }),
  });

async function refused(code: string) {
  const res = await press();
  expect(res.status).toBe(409);
  expect((await res.json()).code).toBe(code);
  expect(state.writes, 'an order was written').toEqual([]);
  expect(reserveOrderLines).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  state.writes = [];
  state.productStatus = 'ACTIVE';
  state.offers = [offerRow('o1', 1, 15), offerRow('o3', 3, 30)];
  pickedThree();
  policy.winbackPolicy.mockResolvedValue(RULES);
  requireContext.mockResolvedValue({ user: { id: 'u1', name: 'ألف', role: 'AGENT' }, companyId: 'c1', storeId: 's1', country: { minorUnit: 2, currencyCode: 'USD' } });
});

describe('a win-back is confirmed only on the offer she picked, at the server’s price', () => {
  it('the pick at the server’s price is confirmed', async () => {
    const res = await press();
    expect(res.status).toBe(200);
    expect(state.writes[0]).toMatchObject({ confirmationStatus: 'CONFIRMED' });
    // …and the confirmation writes no money of its own.
    expect(state.writes[0]).not.toHaveProperty('totalAmount');
    expect(reserveOrderLines).toHaveBeenCalledTimes(1);
  });

  it('NEGATIVE: nothing picked yet', async () => {
    state.order.winbackTerms.selected = null;
    await refused('WINBACK_OFFER_REQUIRED');
  });

  it('NEGATIVE: a total typed on the order sheet', async () => {
    state.order.totalAmount = 20;
    state.items = [{ productId: 'p1', quantity: 3, freeQuantity: 0, lineTotal: 20 }];
    await refused('WINBACK_PRICE_MISMATCH');
  });

  it('NEGATIVE: a price that is no offer’s, even when the pick is rewritten to agree with it', async () => {
    state.order.winbackTerms.selected = { offerId: 'o3', price: 20, at: '', byId: 'u1' };
    state.order.totalAmount = 20;
    state.items = [{ productId: 'p1', quantity: 3, freeQuantity: 0, lineTotal: 20 }];
    await refused('WINBACK_PRICE_MISMATCH');
  });

  it('NEGATIVE: a discount added on top of the offer', async () => {
    state.order.discountAmount = 3;
    state.order.totalAmount = 22;
    state.items = [{ productId: 'p1', quantity: 3, freeQuantity: 0, lineTotal: 22 }];
    await refused('WINBACK_PRICE_MISMATCH');
  });

  it('NEGATIVE: the store lowered its discount after she picked — the old price is not the server’s any more', async () => {
    policy.winbackPolicy.mockResolvedValue({ ...RULES, discounts: [{ offerId: 'o3', kind: 'AMOUNT', value: 2 }] });
    await refused('WINBACK_PRICE_MISMATCH');
  });

  it('NEGATIVE: the offer was stopped', async () => {
    state.offers = [offerRow('o1', 1, 15)];
    await refused('WINBACK_PRICE_MISMATCH');
  });

  it('NEGATIVE: the product was stopped — a stopped product sells nothing back', async () => {
    state.productStatus = 'INACTIVE';
    await refused('WINBACK_PRICE_MISMATCH');
  });

  it('NEGATIVE: stored terms this build cannot read are refused, never skipped', async () => {
    state.order.winbackTerms = { v: 9 };
    await refused('WINBACK_TERMS_UNREADABLE');
  });

  it('while the rules are not acting (the one-click OFF) the door is what it was: no offer is read', async () => {
    policy.winbackPolicy.mockResolvedValue(null);
    state.order.totalAmount = 19;
    expect((await press()).status).toBe(200);
    expect(db.offer.findMany).not.toHaveBeenCalled();
  });

  it('an ordinary order is never asked about', async () => {
    state.order.winbackTerms = null;
    expect((await press()).status).toBe(200);
    expect(policy.winbackPolicy).not.toHaveBeenCalled();
    expect(db.order.findFirst).not.toHaveBeenCalled();
  });
});

describe('«لا يرد» on a win-back has one door: the attempt that ends it', () => {
  it('NEGATIVE: not a status move to «لا يرد»', async () => {
    const res = await press({ action: 'contact_result', result: 'NO_ANSWER', expectedVersion: 4 });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('WINBACK_NO_ANSWER_IS_FINAL');
    expect(state.writes).toEqual([]);
  });

  it('NEGATIVE: not an appointment whose reason is «لا يرد»', async () => {
    const res = await press({ action: 'schedule_follow_up', nextFollowUpAt: new Date(Date.now() + 86_400_000).toISOString(), followUpReason: 'NO_ANSWER', expectedVersion: 4 });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('WINBACK_NO_ANSWER_IS_FINAL');
    expect(state.writes).toEqual([]);
  });

  it('an appointment the customer asked for waits as «مؤجل»', async () => {
    const res = await press({ action: 'schedule_follow_up', nextFollowUpAt: new Date(Date.now() + 86_400_000).toISOString(), followUpReason: 'CUSTOMER_REQUESTED_CALLBACK', expectedVersion: 4 });
    expect(res.status).toBe(200);
    expect(state.writes[0]).toMatchObject({ confirmationStatus: 'POSTPONED' });
  });

  it('NEGATIVE: the system’s no-answer reason is no hand’s to type', async () => {
    const res = await press({ action: 'reject', rejectionReason: 'WINBACK_NO_ANSWER', expectedVersion: 4 });
    expect(res.status).toBe(400);
    expect(state.writes).toEqual([]);
  });
});
