import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * قائمة «التوزيع» للمشرفة والمالك فقط — D4-list.
 *
 * Negative first: a confirmation agent (no `confirmation.supervise`) gets 403 and the database is not asked ONE question —
 * no row, no count, no option list of anybody. A person without `orders.view` gets 403 too. Then the happy path: the filters of
 * `/api/orders` are the ones applied, the chip and the smart filter narrow, the discontinued product never reaches the options, and no
 * row carries a phone or an address.
 * ═══════════════════════════════════════════════════════════════════════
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
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({
    user: { id: 'u1', role: 'X', status: 'ACTIVE' },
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

describe('D4-list · who may read', () => {
  it('a confirmation agent (no confirmation.supervise) gets 403 and nothing is read', async () => {
    state.keys = new Set(['confirmation.pull', 'confirmation.work', 'orders.view']);
    const res = await ask();
    expect(res.status).toBe(403);
    expect(reads).toEqual([]);
  });

  it('a person with supervise but no orders.view scope gets 403 and nothing is read', async () => {
    state.scope = null;
    const res = await ask();
    expect(res.status).toBe(403);
    expect(reads).toEqual([]);
  });

  it('an unknown chip or smart filter is a 400, not a silent «all»', async () => {
    expect((await ask('?bucket=NOPE')).status).toBe(400);
    expect((await ask('?smart=NOPE')).status).toBe(400);
    expect(reads).toEqual([]);
  });
});

describe('D4-list · what is read', () => {
  it('returns rows, eight chip counts, six smart counts and options — and no phone or address', async () => {
    const res = await ask('?bucket=NO_ANSWER&smart=LAST_ATTEMPT&agentId=a1');
    expect(res.status).toBe(200);
    const text = JSON.stringify(await res.json());
    expect(text).not.toContain('0790000000');
    expect(text).not.toContain('عنوان سري');
    const body = JSON.parse(text);
    expect(Object.keys(body.counts)).toHaveLength(8);
    expect(Object.keys(body.smartCounts)).toHaveLength(6);
    expect(body.orders[0]).toMatchObject({ bucket: 'NO_ANSWER', attempts: 2, attemptsMax: 5, lastAttempt: false, manual: true, holder: { name: 'موظفة' } });
    expect(body.options.products).toEqual([{ id: 'p1', name: 'كريم' }]);
  });

  it('the holder filter and the envelope reach the query (agentId = holderId; orders.view wraps it)', async () => {
    await ask('?agentId=a1');
    const where = JSON.stringify(db.order.findMany.mock.calls[0][0]);
    expect(where).toContain('"claimedById":"a1"');
    expect(where).toContain('__envelope');
  });

  it('the product options never include a discontinued product', async () => {
    await ask();
    expect(db.product.findMany.mock.calls[0][0]).toMatchObject({ where: { status: { not: 'INACTIVE' } } });
  });

  it('reads nothing but reads (no write method is ever called)', async () => {
    await ask();
    expect(reads.every((r) => !/(create|update|delete|upsert)/i.test(r))).toBe(true);
  });
});
