import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — «طلباتي» hands the card the store's «لازم قبل التأكيد» (card v2, Part 5)
 *
 *  1. A store whose owner SAVED a list: every held card carries `required` (the list) and the order's own `deliveryArea`.
 *  2. A store that wrote nothing: the card carries neither key — the desk is byte-identical to before.
 *  3. A broken settings document answers as «wrote nothing» (the door still enforces whatever it enforced).
 *
 * Blockers: no money, no order creation, no migration here (the column is the Part 5 migration), no customer data in the test.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, state } = vi.hoisted(() => {
  const state = { settings: '{}' as string };
  const db = {
    order: { findMany: vi.fn(), count: vi.fn(async () => 0) },
    orderItem: { findMany: vi.fn(async () => []) },
    product: { findMany: vi.fn(async () => []) },
    orderItemVariant: { findMany: vi.fn(async () => []) },
    orderContactAttempt: { groupBy: vi.fn(async () => []), findMany: vi.fn(async () => []) },
    company: { findUnique: vi.fn(async () => ({ settings: state.settings })) },
  };
  return { db, state };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({
    user: { id: 'u1', name: 'Sara', role: 'CONFIRMATION_AGENT', companyId: 'c1', permissions: [] },
    companyId: 'c1',
    storeId: 's1',
    countryId: 'co1',
    country: { id: 'co1', code: 'JO', timezone: 'Asia/Amman', workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5, 6] },
  }),
}));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined, can: () => false }));
vi.mock('@/lib/insights-key', () => ({ mayReadInsights: () => false }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: async () => undefined }));
vi.mock('@/lib/response-clock', () => ({ firstActionTimes: async () => new Map() }));
vi.mock('@/lib/no-answer-rounds-switch', () => ({ roundsSwitch: async () => ({ enabled: false, enabledAt: null }) }));

import { GET } from './route';

const held = {
  id: 'o1',
  orderNumber: 'ORD-1',
  confirmationStatus: 'IN_PROGRESS',
  claimedAt: new Date(),
  postponedUntil: null,
  nextFollowUpAt: null,
  deliveryArea: 'المزة',
  customer: { id: 'c-1', totalOrders: 1 },
  _count: { contactAttempts: 0, notes: 0 },
};

const desk = async () => (await GET(new Request('http://localhost/api/confirmation/mine'))).json();
const cardOf = (data: { work: Array<Record<string, unknown>>; noAnswer: Array<Record<string, unknown>> }) =>
  [...data.work, ...data.noAnswer].find((c) => c.id === 'o1') as Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  db.order.findMany.mockReset();
  db.order.findMany.mockResolvedValueOnce([held]).mockResolvedValue([]);
  state.settings = '{}';
});

describe('the desk and the store’s «لازم قبل التأكيد»', () => {
  it('a store that saved a list: the card carries the list and the area', async () => {
    state.settings = JSON.stringify({ requiredBeforeConfirm: { s1: ['CALL', 'AREA'] } });
    const card = cardOf(await desk());
    expect(card.required).toEqual(['CALL', 'AREA']);
    expect(card.deliveryArea).toBe('المزة');
  });

  it('a store that wrote nothing: neither key — the card as it was', async () => {
    const card = cardOf(await desk());
    expect(card).not.toHaveProperty('required');
    expect(card).not.toHaveProperty('deliveryArea');
  });

  it('another store’s list does not reach this desk', async () => {
    state.settings = JSON.stringify({ requiredBeforeConfirm: { s2: ['CALL'] } });
    const card = cardOf(await desk());
    expect(card).not.toHaveProperty('required');
  });

  it('a broken settings document is «wrote nothing»', async () => {
    state.settings = '{not json';
    const card = cardOf(await desk());
    expect(card).not.toHaveProperty('required');
  });
});
