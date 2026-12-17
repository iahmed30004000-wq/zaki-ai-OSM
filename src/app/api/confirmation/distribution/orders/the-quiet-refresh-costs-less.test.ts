import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-49 (A-030, review) — THE QUIET REFRESH OF «التوزيع» COSTS LESS, AND THE DOOR HAS A CEILING.
 *
 * The list asks again every minute. With `fresh=1` the door skips the four filter-option reads (products, the sources'
 * groupBy, governorates, couriers) and leaves `options` out — the screen keeps the ones it has; everything else is the
 * full read. And one person's reads are capped like the board's door (`distribution-board`): 60 a minute, then 429.
 * Harness of `the-distribution-list-is-the-supervisors.test.ts`.
 */

const { db, state, reads } = vi.hoisted(() => {
  const reads: string[] = [];
  const spy = <T,>(name: string, value: T) =>
    vi.fn(async (..._a: unknown[]) => {
      reads.push(name);
      return value;
    });
  const db = {
    order: { count: spy('order.count', 3), findMany: spy('order.findMany', [] as unknown[]), groupBy: spy('order.groupBy', [{ source: 'Landing Page' }]) },
    product: { findMany: spy('product.findMany', [{ id: 'p1', name: 'كريم' }]) },
    region: { findMany: spy('region.findMany', []) },
    deliveryProvider: { findMany: spy('deliveryProvider.findMany', []) },
    orderContactAttempt: { groupBy: spy('orderContactAttempt.groupBy', [{ orderId: 'o1', _count: { _all: 2 } }]) },
    attendanceMark: { findMany: spy('attendanceMark.findMany', []) },
    $queryRaw: spy('$queryRaw', [{ id: 'o1' }]),
  };
  return { db, reads, state: { keys: new Set<string>(), scope: 'ALL_COMPANY' as string | null } };
});

vi.mock('@/lib/db', () => ({ db }));
const { userId } = vi.hoisted(() => ({ userId: { current: 'u1' } }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({
    user: { id: userId.current, role: 'X', status: 'ACTIVE' },
    companyId: 'c1',
    storeId: 's1',
    countryId: 'k1',
    country: { timezone: 'Asia/Amman', workHoursStart: '09:00', workHoursEnd: '18:00', weekendDays: [5] },
  }),
}));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => {
    if (!state.keys.has(k)) throw new Error(`Forbidden: missing required permission ${k}`);
    return { id: 'u1' };
  },
  getPermissionScope: () => (state.scope ? { scope: state.scope } : null),
  can: (_u: unknown, k: string) => state.keys.has(k),
}));
vi.mock('@/lib/rbac', () => ({ applyQueueFilter: (_u: unknown, where: Record<string, unknown>) => ({ ...where, __envelope: true }) }));
vi.mock('@/lib/confirmation-center/store-settings', async (orig) => ({
  ...(await orig<typeof import('@/lib/confirmation-center/store-settings')>()),
  readStoreCenter: vi.fn(async () => ({ doc: null, unreadable: false })),
}));
vi.mock('@/lib/confirmation-rule-settings', async (orig) => ({
  ...(await orig<typeof import('@/lib/confirmation-rule-settings')>()),
  confirmationRuleOnce: () => async () => ({ steps: [1, 2, 3, 4] }),
}));
vi.mock('@/lib/confirmation-center/desk-context', () => ({ readDeskAgents: vi.fn(async () => []) }));

import { GET } from './route';

const ask = (qs = '') => GET(new Request(`http://x/api/confirmation/distribution/orders${qs}`));

beforeEach(() => {
  reads.length = 0;
  state.keys = new Set(['confirmation.supervise']);
  state.scope = 'ALL_COMPANY';
  db.order.findMany.mockResolvedValue([
    {
      id: 'o1', orderNumber: 'SY-1', confirmationStatus: 'NO_ANSWER', claimedById: 'a1', nextFollowUpAt: new Date('2026-11-30T15:00:00Z'), postponedUntil: null,
      winbackListAt: null, createdAt: new Date('2026-11-29T10:00:00Z'), product: { id: 'p1', name: 'كريم' }, offer: { name: 'قطعتين' },
      claimer: { id: 'a1', name: 'موظفة' }, issues: [], claimHistory: [{ id: 'h' }],
      customer: { phone: '0790000000', address: 'عنوان سري' },
    } as unknown,
  ] as never);
});

const OPTION_READS = ['product.findMany', 'order.groupBy', 'region.findMany', 'deliveryProvider.findMany'];

describe('the quiet refresh (fresh=1)', () => {
  it('skips the four option reads and leaves `options` out; the rows and the counters are read as ever', async () => {
    userId.current = 'fresh-1';
    const res = await ask('?fresh=1');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(reads.filter((r) => OPTION_READS.includes(r)), 'the quiet refresh still read the filter options').toEqual([]);
    expect('options' in body).toBe(false);
    expect(body.orders.map((o: { id: string }) => o.id)).toEqual(['o1']);
    expect(body.stageCounts).toBeTruthy();
  });

  it('a full read still carries the options', async () => {
    userId.current = 'fresh-2';
    const body = await (await ask()).json();
    for (const r of OPTION_READS) expect(reads).toContain(r);
    expect(body.options.products).toEqual([{ id: 'p1', name: 'كريم' }]);
  });
});

describe('one person’s ceiling', () => {
  it('the 61st read inside a minute is 429 RATE_LIMITED, read nothing; another person is not held by it', async () => {
    userId.current = 'busy';
    for (let i = 0; i < 60; i++) expect((await ask('?fresh=1')).status).toBe(200);
    reads.length = 0;
    const res = await ask('?fresh=1');
    expect(res.status).toBe(429);
    expect((await res.json()).code).toBe('RATE_LIMITED');
    expect(reads).toEqual([]);

    userId.current = 'someone-else';
    expect((await ask('?fresh=1')).status).toBe(200);
  });
});
