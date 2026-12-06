import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — THE SUPERVISOR'S BASKET DOOR (P6, the queue screen; Ahmed: «القائمة اللانهائية بدها تنشال»).
 *
 *  1. `GET /api/confirmation/queue/orders?basket=` answers ONE basket's ONE page: never more rows than the owner's `queuePageSize` («أرقام اللعبة», 25 by default) —
 *     whatever `limit`, `take` or `pageSize` a client sends. The size is not a parameter.
 *  2. A page past the end is answered with the last page; `pagination` says so. An unknown basket, or one that does not exist in the mode in force, is 400 — nothing is read.
 *  3. The search and the status filter narrow the basket (AND), they never widen it. An unknown status is 400.
 *  4. `confirmation.supervise` alone: the permission is asked, and a refusal answers before any read.
 *  5. The queue door (`/api/confirmation/queue`) no longer sends rows to anybody — see `the-queue-door-sends-no-rows.test.ts`.
 * Edge cases: an empty basket (page 1, zero pages → 1) · a page size changed by the owner takes effect at once · a customer's phone is searched but never sent.
 * Blockers: no money, no order creation, no migration, no write.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext, perm, game, baskets, returns } = vi.hoisted(() => ({
  db: { order: { count: vi.fn(), findMany: vi.fn() } },
  requireContext: vi.fn(),
  perm: vi.fn(),
  game: vi.fn(),
  baskets: vi.fn(),
  returns: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => perm(...a) }));
vi.mock('@/lib/game-numbers-store', () => ({ readGameNumbers: (...a: unknown[]) => game(...a) }));
vi.mock('@/lib/confirmation-rule-settings', async (orig) => ({
  ...(await orig<typeof import('@/lib/confirmation-rule-settings')>()),
  confirmationRuleOnce: () => async () => null,
}));
vi.mock('@/lib/confirmation-queue', async (orig) => ({
  ...(await orig<typeof import('@/lib/confirmation-queue')>()),
  readReturnsMode: (...a: unknown[]) => returns(...a),
}));
vi.mock('@/lib/queue-baskets', async (orig) => ({
  ...(await orig<typeof import('@/lib/queue-baskets')>()),
  basketFilter: (...a: unknown[]) => baskets(...a),
}));

import { GET } from './route';

const COUNTRY = { workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5, 6], timezone: 'Asia/Amman' };
const FILTER = { SENTINEL: true };
const get = (qs: string) => GET(new Request(`http://x/api/confirmation/queue/orders?${qs}`));
const order = (i: number) => ({
  id: `o${i}`, orderNumber: `ORD-${i}`, createdAt: new Date(2026, 10, 1), confirmationStatus: 'NEW', postponedUntil: null, postponeCount: 0,
  customer: { fullName: 'زبون', city: 'عمّان' }, claimedById: null, assignedToId: null, assignedAt: null, assignee: null, _count: { claimHistory: 0 },
});

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'sup' }, companyId: 'c1', storeId: 's1', country: COUNTRY });
  perm.mockResolvedValue({});
  game.mockResolvedValue({ queuePageSize: 25 });
  returns.mockResolvedValue(null);
  baskets.mockResolvedValue(FILTER);
  db.order.count.mockResolvedValue(507);
  db.order.findMany.mockImplementation(async ({ take }: { take: number }) => Array.from({ length: take }, (_, i) => order(i)));
});

describe('one page, the owner’s size', () => {
  it('reads 25 rows of 507 — and says there are 21 pages', async () => {
    const body = await (await get('basket=fresh')).json();
    expect(body.rows).toHaveLength(25);
    expect(body.pagination).toEqual({ total: 507, page: 1, limit: 25, totalPages: 21 });
    expect(db.order.findMany.mock.calls[0][0]).toMatchObject({ skip: 0, take: 25 });
  });

  it.each(['limit=500', 'take=500', 'pageSize=500', 'limit=100&pageSize=100&take=100'])('a client cannot ask for more (%s)', async (extra) => {
    const body = await (await get(`basket=fresh&${extra}`)).json();
    expect(body.rows).toHaveLength(25);
    expect(db.order.findMany.mock.calls[0][0].take).toBe(25);
  });

  it('the owner changes the number: the next read honours it', async () => {
    game.mockResolvedValue({ queuePageSize: 10 });
    const body = await (await get('basket=fresh&page=3')).json();
    expect(body.rows).toHaveLength(10);
    expect(body.pagination).toMatchObject({ page: 3, limit: 10, totalPages: 51 });
    expect(db.order.findMany.mock.calls[0][0]).toMatchObject({ skip: 20, take: 10 });
  });

  it('a page past the end is the last page', async () => {
    db.order.count.mockResolvedValue(30);
    const body = await (await get('basket=fresh&page=999')).json();
    expect(body.pagination).toMatchObject({ page: 2, totalPages: 2 });
    expect(db.order.findMany.mock.calls[0][0]).toMatchObject({ skip: 25, take: 25 });
  });

  it('an empty basket: page 1 of 1, no rows asked for beyond the first page', async () => {
    db.order.count.mockResolvedValue(0);
    db.order.findMany.mockResolvedValue([]);
    const body = await (await get('basket=fresh&page=4')).json();
    expect(body.rows).toEqual([]);
    expect(body.pagination).toEqual({ total: 0, page: 1, limit: 25, totalPages: 1 });
  });
});

describe('the basket, the search and the status', () => {
  it('the basket’s filter is what is counted and read', async () => {
    await get('basket=retry');
    expect(baskets.mock.calls[0][4]).toBe('retry');
    expect(db.order.count.mock.calls[0][0].where.AND[0]).toBe(FILTER);
    expect(db.order.findMany.mock.calls[0][0].where.AND[0]).toBe(FILTER);
  });

  it('an unknown basket is 400 and nothing is read', async () => {
    const res = await get('basket=everything');
    expect(res.status).toBe(400);
    expect(db.order.count).not.toHaveBeenCalled();
    expect((await get('')).status).toBe(400);
  });

  it('a basket that does not exist in this mode is 400 and nothing is read', async () => {
    baskets.mockResolvedValue(null);
    const res = await get('basket=returned');
    expect(res.status).toBe(400);
    expect(db.order.count).not.toHaveBeenCalled();
  });

  it('the search and the status narrow it with AND — the basket stays in the filter', async () => {
    await get('basket=fresh&q=%D9%85%D8%AD%D9%85%D8%AF&status=NO_ANSWER');
    const where = db.order.findMany.mock.calls[0][0].where;
    expect(where.AND[0]).toBe(FILTER);
    const text = JSON.stringify(where.AND[1]);
    expect(text).toContain('محمد');
    expect(text).toContain('NO_ANSWER');
  });

  it('an unknown status is 400', async () => {
    expect((await get('basket=fresh&status=DELIVERED')).status).toBe(400);
    expect(db.order.count).not.toHaveBeenCalled();
  });

  it('a customer’s phone can be searched and is never in the answer', async () => {
    const body = await (await get('basket=fresh&q=0790')).json();
    expect(JSON.stringify(db.order.findMany.mock.calls[0][0].where)).toContain('phone');
    expect(JSON.stringify(body)).not.toMatch(/phone/);
    expect(JSON.stringify(db.order.findMany.mock.calls[0][0].select)).not.toMatch(/phone|address|totalAmount|product/);
  });
});

describe('whom a row is held for (moved here from the queue door with the rows)', () => {
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
  it('says the name only while the hold stands, and never sends the ownership columns', async () => {
    db.order.findMany.mockResolvedValue([
      { ...order(1), assignedToId: 'sara', assignedAt: hoursAgo(2), assignee: { id: 'sara', name: 'سارة', status: 'ACTIVE' } },
      { ...order(2), assignedToId: 'sara', assignedAt: hoursAgo(30), assignee: { id: 'sara', name: 'سارة', status: 'ACTIVE' } },
      { ...order(3), assignedToId: 'noor', assignedAt: hoursAgo(2), assignee: { id: 'noor', name: 'نور', status: 'DISABLED' } },
      order(4),
    ]);
    const body = await (await get('basket=fresh')).json();
    expect(body.rows.map((o: { id: string; reservedFor: unknown }) => [o.id, o.reservedFor])).toEqual([
      ['o1', { id: 'sara', name: 'سارة' }],
      ['o2', null], // a day gone
      ['o3', null], // her account is off
      ['o4', null],
    ]);
    for (const key of ['assignedToId', 'claimedById', 'assignee', '_count']) expect(Object.keys(body.rows[0])).not.toContain(key);
  });
});

describe('who may', () => {
  it('asks the supervisor’s key, and a refusal answers before any read', async () => {
    await get('basket=fresh');
    expect(perm).toHaveBeenCalledWith('confirmation.supervise');
    perm.mockRejectedValue(Object.assign(new Error('forbidden'), { status: 403 }));
    db.order.count.mockClear();
    const res = await get('basket=fresh');
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(db.order.count).not.toHaveBeenCalled();
  });
});
