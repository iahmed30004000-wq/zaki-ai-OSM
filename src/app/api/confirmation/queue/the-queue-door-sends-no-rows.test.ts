import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — THE QUEUE DOOR SAYS NUMBERS, NEVER ROWS (P6, the queue screen).
 *
 *  1. `GET /api/confirmation/queue` reads NO order rows for anybody — a supervisor included (it used to read the first 200 of the pool on every 30-second poll and the screen drew
 *     all of them). `orders` is null; `supervise` says whether this is a supervisor's read, so the screen draws the baskets.
 *  2. Every number the card needs is still there (the count, the plan's parts WITH their basket keys, the postponed, the issues) — the cards open baskets by those keys.
 *  3. The plan OFF keeps its three old parts and no `waitingPlan`; the plan's parts carry `key` in the pull's order.
 * Blockers: no money, no order creation, no migration, no write.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext, can, queue, cp } = vi.hoisted(() => ({
  db: { order: { findMany: vi.fn() } },
  requireContext: vi.fn(),
  can: vi.fn(),
  queue: { waitingBreakdown: vi.fn(), waitingByPlan: vi.fn(), ownedCounts: vi.fn(), postponedNotDueCount: vi.fn(), reservedForColleaguesCount: vi.fn(), openIssuesCount: vi.fn() },
  cp: { value: { enabled: false, enabledAt: null } as { enabled: boolean; enabledAt: Date | null } },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ can: (...a: unknown[]) => can(...a), requirePermission: vi.fn(async () => ({})) }));
vi.mock('@/lib/call-proof-switch', () => ({ callProofSwitch: async () => cp.value, callProofOn: async () => cp.value.enabled }));
vi.mock('@/lib/no-answer-rounds-switch', () => ({ roundsSwitch: async () => ({ enabled: false, enabledAt: null }) }));
vi.mock('@/lib/no-answer-returns-switch', () => ({ returnsSwitch: async () => ({ enabled: false, enabledAt: null }) }));
vi.mock('@/lib/confirmation-queue', async (orig) => ({
  ...(await orig<typeof import('@/lib/confirmation-queue')>()),
  waitingBreakdown: (...a: unknown[]) => queue.waitingBreakdown(...a),
  waitingByPlan: (...a: unknown[]) => queue.waitingByPlan(...a),
  ownedCounts: (...a: unknown[]) => queue.ownedCounts(...a),
  postponedNotDueCount: (...a: unknown[]) => queue.postponedNotDueCount(...a),
  reservedForColleaguesCount: (...a: unknown[]) => queue.reservedForColleaguesCount(...a),
  openIssuesCount: (...a: unknown[]) => queue.openIssuesCount(...a),
}));

import { GET } from './route';

const COUNTRY = { workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5, 6], timezone: 'Asia/Amman' };
const as = (keys: string[]) => {
  requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1', country: COUNTRY });
  can.mockImplementation((_u: unknown, k: string) => keys.includes(k));
};

beforeEach(() => {
  vi.clearAllMocks();
  cp.value = { enabled: false, enabledAt: null };
  queue.waitingBreakdown.mockResolvedValue({ fresh: 5, returned: 417, due: 3 });
  queue.waitingByPlan.mockResolvedValue({ fresh: 5, promise: 4, retry: 100, rest: 316 });
  queue.ownedCounts.mockResolvedValue({ total: 0, withoutAttempt: 0, untouched: null });
  queue.postponedNotDueCount.mockResolvedValue(67);
  queue.reservedForColleaguesCount.mockResolvedValue(0);
  queue.openIssuesCount.mockResolvedValue(9);
  db.order.findMany.mockResolvedValue([{ id: 'x' }]);
});

describe('numbers, never rows', () => {
  it('a supervisor: no order is read, `orders` is null, `supervise` is true', async () => {
    as(['confirmation.supervise', 'confirmation.issues']);
    const body = await (await GET()).json();
    expect(db.order.findMany).not.toHaveBeenCalled();
    expect(body.orders).toBeNull();
    expect(body.supervise).toBe(true);
    expect(body.openIssues).toBe(9);
    expect(body.waitingOnADate).toBe(67);
  });

  it('an agent: the same — no rows, and `supervise` is false', async () => {
    as(['confirmation.pull']);
    const body = await (await GET()).json();
    expect(db.order.findMany).not.toHaveBeenCalled();
    expect(body.orders).toBeNull();
    expect(body.supervise).toBe(false);
  });

  it('the plan on: the four parts carry their basket keys, in the pull’s order', async () => {
    as(['confirmation.supervise']);
    cp.value = { enabled: true, enabledAt: new Date('2026-11-10T08:00:00Z') };
    const body = await (await GET()).json();
    expect(body.waitingPlan.parts.map((p: { key: string }) => p.key)).toEqual(['fresh', 'promise', 'retry', 'rest']);
    expect(body.waitingPlan.parts.map((p: { value: number }) => p.value)).toEqual([5, 4, 100, 316]);
  });

  it('the plan off: the three old parts, no `waitingPlan`', async () => {
    as(['confirmation.supervise']);
    const body = await (await GET()).json();
    expect(body.waitingPlan).toBeUndefined();
    expect([body.waitingNew, body.waitingReturned, body.waitingDue]).toEqual([5, 417, 3]);
  });
});
