import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — F-48 / A-028: A PRESS ON ONE ORDER READS THAT ORDER, NOT THE WHOLE DESK
 *
 * `GET /api/confirmation/mine?only=<id>` reads ONE held order in full (customer, lines, addresses…) and every other held order narrowly
 * (dates and the attempt count — what the verdicts ask). It answers:
 *  1. the one card, in whichever list the verdict puts it;
 *  2. `partial`: the ids of each tab, in the order the FULL answer would list them — decided here, over every held order;
 *  3. `due`: the whole desk's banner, the very one the full answer carries;
 *  4. nothing about the heavy read of the other orders: no full select with customer/items is asked for them.
 * Without `only` (or with one that is not an id) the answer is the full desk, as before — pinned by the other tests of this folder.
 *
 * Same world as «the desk says what is owed» (Amman, Monday 14:00). Blockers: no money, no permission, no order creation, no migration.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, sw } = vi.hoisted(() => ({
  db: {
    order: { findMany: vi.fn(), count: vi.fn(async () => 0) },
    // 2026-12-07: the yes is shut when a piece has no variant chosen (variantRefusalsOf) — flat reads, nothing for products without variants.
    // The orders of this file carry no lines, so the lines read answers none (and no product is read).
    orderItem: { findMany: async () => [] },
    orderContactAttempt: { groupBy: vi.fn(), findMany: vi.fn() },
  },
  sw: { value: { enabled: false, enabledAt: null } as { enabled: boolean; enabledAt: Date | null } },
}));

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
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined, can: (_u: unknown, k: string) => k === 'orders.decide_without_call' /* call logging 2026-12-08: not about the call gate — see the-desk-shows-the-call-gate */ }));
vi.mock('@/lib/insights-key', () => ({ mayReadInsights: () => false }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: async () => undefined }));
vi.mock('@/lib/response-clock', () => ({ firstActionTimes: async () => new Map() }));
vi.mock('@/lib/no-answer-rounds-switch', () => ({ roundsSwitch: async () => sw.value }));

import { GET } from './route';
import { zonedTimeToInstant } from '@/lib/business-calendar';
import { workFirstGate } from '@/lib/work-first';
import { OPEN_CONFIRMATION, CLAIM_CAPS } from '@/lib/confirmation-queue';
import { deskAttemptReads } from './desk-attempt-reads';

const t = (day: number, h: number, m = 0) => zonedTimeToInstant('Asia/Amman', 2026, 11, day, h, m);
const NOW = t(2, 14);
const JO = { workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5, 6], timezone: 'Asia/Amman' };

type Attempt = { orderId: string; createdAt: Date; result: string; employeeId: string; attemptNumber: number };
/** «اتصل» a minute before, then «لا يرد» — one real call. */
const call = (orderId: string, at: Date, who = 'u1'): Attempt[] => [
  { orderId, createdAt: new Date(at.getTime() - 60_000), result: 'OPENED', employeeId: who, attemptNumber: 1 },
  { orderId, createdAt: at, result: 'NO_ANSWER', employeeId: who, attemptNumber: 2 },
];
const answered = (orderId: string, at: Date): Attempt => ({ orderId, createdAt: at, result: 'ANSWERED', employeeId: 'u1', attemptNumber: 9 });

const row = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  orderNumber: `ORD-${id}`,
  confirmationStatus: 'IN_PROGRESS',
  claimedAt: t(1, 9),
  postponedUntil: null,
  nextFollowUpAt: null,
  customer: { id: `c-${id}`, totalOrders: 1 },
  _count: { contactAttempts: 0, notes: 0 },
  ...over,
});

/**
 * Monday 14:00. What is on her desk:
 *   fresh     — pulled 15 minutes ago, nobody has rung it                       → owed, NEW
 *   returned  — a colleague rang it on Sunday; she pulled it 30 minutes ago      → owed, ROUND  (the case of the 479)
 *   promise   — the customer asked for Monday 12:00; the day came, nothing since → owed, PROMISE
 *   waiting   — she rang it an hour ago (13:00)                                  → «بانتظار», ready at 16:00
 *   ahead     — rung on Sunday, the customer asked for Monday 17:00              → «بانتظار», ready at 17:00
 *   decision  — rung, then the customer ANSWERED on Sunday; nothing decided      → no call owed; its count puts it in «بانتظار»
 *   leaving   — her run began on Sunday 09:30: twelve working hours ended 13:30  → the next release pass takes it; not owed
 */
const world = () => {
  const rows = [
    row('waiting', { claimedAt: t(2, 9, 30) }),
    row('fresh', { claimedAt: t(2, 13, 45) }),
    row('decision', { claimedAt: t(1, 9) }),
    row('returned', { claimedAt: t(2, 13, 30) }),
    row('ahead', { claimedAt: t(1, 13), nextFollowUpAt: t(2, 17) }),
    row('promise', { claimedAt: t(1, 9), postponedUntil: t(2, 12), nextFollowUpAt: t(2, 12) }),
    row('leaving', { claimedAt: t(1, 9) }),
  ];
  const attempts: Attempt[] = [
    ...call('waiting', t(2, 13)),
    ...call('decision', t(1, 9, 30)), answered('decision', t(1, 10)),
    ...call('returned', t(1, 14), 'huda'),
    ...call('ahead', t(1, 14)),
    answered('promise', t(1, 10)),
    ...call('leaving', t(1, 9, 30)),
  ];
  return { rows, attempts };
};


const get = async (qs = '') => (await GET(new Request(`http://localhost/api/confirmation/mine${qs}`))).json();
const ids = (list: { id: string }[]) => list.map((o) => o.id);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  const { rows, attempts } = world();
  db.order.findMany.mockReset();
  db.order.findMany.mockImplementation(async (a: { where?: Record<string, unknown> }) => {
    const w = a.where ?? {};
    if (w.confirmationStatus === 'CANCELLED' || w.confirmationStatus === 'CONFIRMED') return [];
    return w.id ? rows.filter((r) => r.id === w.id) : rows;
  });
  db.orderContactAttempt.findMany.mockResolvedValue(attempts);
  // the attempt counts the narrow read asks for, grouped: one row per order that has lines
  db.orderContactAttempt.groupBy.mockImplementation(async (a: { where: { orderId: { in: string[] } } }) =>
    a.where.orderId.in.filter((id) => attempts.some((x) => x.orderId === id)).map((id) => ({ orderId: id, _count: { _all: attempts.filter((x) => x.orderId === id).length } })));
  sw.value = { enabled: true, enabledAt: t(1, 8) };
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a press on one order', () => {
  it('answers with that card alone, and says where EVERY held order sits — the very layout of the full answer', async () => {
    const full = await get();
    const one = await get('?only=fresh');
    expect(ids(one.work)).toEqual(['fresh']);
    expect(one.noAnswer).toEqual([]);
    expect(one.partial).toMatchObject({ id: 'fresh', work: ids(full.work), noAnswer: ids(full.noAnswer) });
    // …and whether a call is owed on each, the very flag the full answer's cards carry
    const dueOf = Object.fromEntries([...full.work, ...full.noAnswer].map((o: { id: string; dueNow: boolean }) => [o.id, o.dueNow]));
    expect(one.partial.due).toEqual(dueOf);
    // a full answer never carries a layout
    expect('partial' in full).toBe(false);
  });

  it('the card of a «بانتظار» order comes in the other list, and the layout still lists them all', async () => {
    const full = await get();
    const one = await get('?only=waiting');
    expect(one.work).toEqual([]);
    expect(ids(one.noAnswer)).toEqual(['waiting']);
    expect(one.partial.work).toEqual(ids(full.work));
    expect(one.partial.noAnswer).toEqual(ids(full.noAnswer));
    // the card is the full desk's card, key for key
    expect(one.noAnswer[0]).toEqual(full.noAnswer.find((o: { id: string }) => o.id === 'waiting'));
  });

  it('the banner is the whole desk\'s: the same count, the same oldest, the same sentence', async () => {
    const full = await get();
    const one = await get('?only=fresh');
    expect(one.due).toEqual(full.due);
    expect(one.due.count).toBe(3);
  });

  it('reads one order in full and the rest narrowly — no relation of the other orders is asked for', async () => {
    await get('?only=fresh');
    const held = db.order.findMany.mock.calls.map((c) => c[0]).filter((a: { where: Record<string, unknown> }) => a.where.OR);
    expect(held).toHaveLength(2);
    const [heavy, light] = [held.find((a: { where: Record<string, unknown> }) => a.where.id), held.find((a: { where: Record<string, unknown> }) => !a.where.id)];
    expect(heavy.where.id).toBe('fresh');
    expect(heavy.take).toBe(1);
    expect(heavy.select.customer).toBeTruthy();
    expect(light.take).toBe(CLAIM_CAPS.total);
    expect(Object.keys(light.select).sort()).toEqual(['claimedAt', 'id', 'nextFollowUpAt', 'orderNumber', 'postponedUntil']);
    // the attempt counts: one grouped, indexed read for the held ids (not a relation `_count` per row)
    expect(db.orderContactAttempt.groupBy).toHaveBeenCalledTimes(1);
    expect(db.orderContactAttempt.groupBy.mock.calls[0][0].where.orderId.in).toHaveLength(7);
    expect(light.select.customer).toBeUndefined();
    expect(light.select.items).toBeUndefined();
  });

  it('an order that left her desk: no card, and a layout without it', async () => {
    const one = await get('?only=gone-order');
    expect(one.work).toEqual([]);
    expect(one.noAnswer).toEqual([]);
    expect(one.partial.work).not.toContain('gone-order');
    expect(one.partial.noAnswer).not.toContain('gone-order');
    expect(one.partial.id).toBe('gone-order');
  });

  it('a value that is not an id is ignored — the answer is the full desk', async () => {
    const data = await get('?only=%20%27%3B--');
    expect('partial' in data).toBe(false);
    expect(ids(data.work).length + ids(data.noAnswer).length).toBe(7);
  });

  it('an order that left her hands between the two reads has a card but no verdict: it is not on the desk, and nothing throws', async () => {
    const { rows } = world();
    db.order.findMany.mockReset();
    db.order.findMany.mockImplementation(async (a: { where?: Record<string, unknown> }) => {
      const w = a.where ?? {};
      if (w.confirmationStatus === 'CANCELLED' || w.confirmationStatus === 'CONFIRMED') return [];
      // the heavy read still finds it; the narrow list no longer holds it
      return w.id ? rows.filter((r) => r.id === w.id) : rows.filter((r) => r.id !== 'fresh');
    });
    const res = await GET(new Request('http://localhost/api/confirmation/mine?only=fresh'));
    expect(res.status).toBe(200);
    const one = await res.json();
    expect(one.work).toEqual([]);
    expect(one.partial.work).not.toContain('fresh');
  });
});
