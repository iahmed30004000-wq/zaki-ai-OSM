import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/types/auth';

/**
 * STAGE 6 — HER PICK. The browser sends an offer's id and the version; the SERVER writes the price. Hand figures: one piece 15, three
 * pieces 30, 5 off the three; the cancelled order cost 3 for its one piece, so a piece costs 3.
 */
const { state, db, policy } = vi.hoisted(() => {
  const state = { order: {} as Record<string, any>, updates: [] as any[], lines: [] as any[], deleted: 0, win: 1 };
  const db: any = {
    order: {
      findFirst: vi.fn(async () => ({ ...state.order })),
      updateMany: vi.fn(async (q: any) => {
        state.updates.push(q);
        return { count: state.win };
      }),
    },
    orderItem: {
      deleteMany: vi.fn(async () => {
        state.deleted += 1;
      }),
      create: vi.fn(async (q: any) => {
        state.lines.push(q.data);
      }),
    },
    orderActivity: { create: vi.fn(async () => ({})) },
    product: { findMany: vi.fn(async () => [{ id: 'p1' }]) },
    offer: {
      findMany: vi.fn(async () =>
        [
          ['o1', 1, 15],
          ['o3', 3, 30],
        ].map(([id, quantity, sellingPrice]) => ({
          id, productId: 'p1', name: id, quantity, freeQuantity: 0, sellingPrice, discount: 0, compareAtPrice: null, isDefault: false, deliveryIncluded: true, endsAt: null,
        }))
      ),
    },
    productFixedCost: { findMany: vi.fn(async () => []) },
    $transaction: vi.fn(async (fn: any) => fn(db)),
  };
  return { state, db, policy: { winbackPolicy: vi.fn() } };
});

vi.mock('./db', () => ({ db }));
vi.mock('./winback-policy', () => policy);
vi.mock('./audit', () => ({ logAudit: vi.fn(async () => undefined) }));
vi.mock('./authorization', async (orig) => ({
  ...(await orig<typeof import('./authorization')>()),
  can: (user: any, key: string) => (user.keys as string[]).includes(key),
}));

import { selectWinbackOffer, type CardCtx } from './winback-card';

const ctx = (id = 'u1', keys: string[] = ['confirmation.work']): CardCtx => ({
  user: { id, name: 'ألف', keys } as unknown as SessionUser,
  companyId: 'c1', storeId: 's1', country: { code: 'JO', minorUnit: 2, currencyCode: 'USD' },
});

beforeEach(() => {
  vi.clearAllMocks();
  state.updates = [];
  state.lines = [];
  state.deleted = 0;
  state.win = 1;
  state.order = {
    id: 'w1', storeId: 's1', orderNumber: 'ORD-9', currency: 'USD', version: 2, confirmationStatus: 'NEW', shippingStatus: 'NOT_READY', shippingBatchId: null,
    claimedById: 'u1', lockedById: null, lockExpiresAt: null, quantity: 1, freeQuantity: 0, discountAmount: 0, totalAmount: 15, deliveryFee: null,
    shippingCost: 0, priceIncludesDelivery: true, productNameSnapshot: 'منتج ألف',
    items: [{ productId: 'p1', productName: 'منتج ألف', quantity: 1, freeQuantity: 0, lineTotal: 15 }],
    replaces: { estimatedCostOfGoods: 3, quantity: 1, freeQuantity: 0, items: [] },
    winbackTerms: { v: 1, productId: 'p1', reason: 'PRICE_TOO_HIGH', returned: false, selected: null },
  };
  policy.winbackPolicy.mockResolvedValue({ afterDays: 3, reasons: [{ code: 'PRICE_TOO_HIGH', pricing: 'DISCOUNT' }], discounts: [{ offerId: 'o3', kind: 'AMOUNT', value: 5 }] });
});

describe('her pick is written at the server’s price', () => {
  it('the three at 25: the order, its one line and the cost of its own three pieces', async () => {
    expect(await selectWinbackOffer(ctx(), 'w1', { offerId: 'o3', expectedVersion: 2 })).toEqual({ ok: true, version: 3, total: 25, offerId: 'o3' });
    const { where, data } = state.updates[0];
    expect(where).toMatchObject({ id: 'w1', companyId: 'c1', version: 2, shippingStatus: 'NOT_READY', shippingBatchId: null });
    expect(data).toMatchObject({ offerId: 'o3', quantity: 3, freeQuantity: 0, sellingPrice: 25, discountAmount: 0, totalAmount: 25, priceIncludesDelivery: true, estimatedCostOfGoods: 9 });
    expect(data.winbackTerms.selected).toMatchObject({ offerId: 'o3', price: 25, byId: 'u1' });
    expect(state.lines).toHaveLength(1);
    expect(state.lines[0]).toMatchObject({ productId: 'p1', quantity: 3, lineTotal: 25 });
  });

  it('an order that already says the offer keeps its lines: only the pick is recorded', async () => {
    await selectWinbackOffer(ctx(), 'w1', { offerId: 'o1', expectedVersion: 2 });
    expect(state.deleted).toBe(0);
    expect(state.updates[0].data).not.toHaveProperty('totalAmount');
    expect(state.updates[0].data.winbackTerms.selected).toMatchObject({ offerId: 'o1', price: 15 });
  });

  it.each([
    ['a price', { offerId: 'o3', expectedVersion: 2, price: 1 }],
    ['a discount', { offerId: 'o3', expectedVersion: 2, discount: 10 }],
    ['a quantity', { offerId: 'o3', expectedVersion: 2, quantity: 5 }],
    ['no version', { offerId: 'o3' }],
    ['nothing', null],
  ])('NEGATIVE: a request that carries %s is refused whole', async (_name, body) => {
    expect(await selectWinbackOffer(ctx(), 'w1', body)).toMatchObject({ ok: false, status: 400, code: 'INVALID_BODY' });
    expect(state.updates).toEqual([]);
  });

  it('NEGATIVE: an offer that is not allowed for this order', async () => {
    expect(await selectWinbackOffer(ctx(), 'w1', { offerId: 'other', expectedVersion: 2 })).toMatchObject({ ok: false, code: 'WINBACK_OFFER_NOT_ALLOWED' });
    expect(state.updates).toEqual([]);
  });

  it('NEGATIVE: another agent’s order is not hers to read or write', async () => {
    expect(await selectWinbackOffer(ctx('u2'), 'w1', { offerId: 'o3', expectedVersion: 2 })).toMatchObject({ ok: false, status: 403, code: 'NOT_YOURS' });
    expect(policy.winbackPolicy).not.toHaveBeenCalled();
    expect(db.offer.findMany).not.toHaveBeenCalled();
  });

  it('a manager (assign and the win-back box) may pick on it; the box alone may not', async () => {
    expect((await selectWinbackOffer(ctx('boss', ['orders.assign', 'confirmation.winback']), 'w1', { offerId: 'o3', expectedVersion: 2 })).ok).toBe(true);
    expect(await selectWinbackOffer(ctx('boss', ['confirmation.winback']), 'w1', { offerId: 'o3', expectedVersion: 2 })).toMatchObject({ ok: false, status: 403 });
  });

  it('NEGATIVE: confirmed, shipped, locked by somebody else, rules off, or moved on meanwhile — nothing is written to the lines', async () => {
    const press = () => selectWinbackOffer(ctx(), 'w1', { offerId: 'o3', expectedVersion: 2 });
    state.order.confirmationStatus = 'CONFIRMED';
    expect(await press()).toMatchObject({ code: 'NOT_PENDING' });
    state.order.confirmationStatus = 'NEW';
    state.order.lockedById = 'u9';
    state.order.lockExpiresAt = new Date(Date.now() + 60_000);
    expect(await press()).toMatchObject({ status: 423 });
    state.order.lockedById = null;
    policy.winbackPolicy.mockResolvedValueOnce(null);
    expect(await press()).toMatchObject({ code: 'WINBACK_RULES_OFF' });
    state.win = 0;
    expect(await press()).toMatchObject({ code: 'VERSION_CONFLICT' });
    expect(state.deleted).toBe(0);
    expect(state.lines).toEqual([]);
  });
});
