import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «ليش» IN NUMBERS ONLY. What this holds: the counts are right; nothing of an order, a customer or a person is read or answered; both keys are asked before any
 * read; a viewer confined to a store gets that store only; a window that cannot be read is refused.
 */
const { db, requirePermission, requireContext, geoReach } = vi.hoisted(() => ({
  db: { store: { findMany: vi.fn() }, orderClaimHistory: { findMany: vi.fn() } },
  requirePermission: vi.fn(),
  requireContext: vi.fn(),
  geoReach: vi.fn(),
}));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/authorization', () => ({ requirePermission }));
vi.mock('@/lib/geo-context', () => ({ requireContext, geoReach }));

import { NextRequest } from 'next/server';
import { GET } from './route';

const ask = (query = '') => GET(new NextRequest(`http://x/api/confirmation/pull-reasons${query}`));
const line = (storeId: string, metadata: unknown) => ({ metadata: typeof metadata === 'string' || metadata === null ? metadata : JSON.stringify(metadata), order: { storeId } });

let asked = 0;
beforeEach(() => {
  vi.resetAllMocks();
  // A new viewer each time: the reads are rate-limited by person.
  requireContext.mockResolvedValue({ user: { id: `viewer-${++asked}` }, companyId: 'c1', storeId: 's1' });
  requirePermission.mockResolvedValue({});
  geoReach.mockResolvedValue(null);
  db.store.findMany.mockResolvedValue([{ id: 's1', name: 'متجر أ' }, { id: 's2', name: 'متجر ب' }]);
  db.orderClaimHistory.findMany.mockResolvedValue([]);
});

describe('the counts', () => {
  it('counts each pull by its step, its lane and the forced hour, for all and per store', async () => {
    db.orderClaimHistory.findMany.mockResolvedValue([
      line('s1', { role: 'X', why: 'NEW' }),
      line('s1', { role: 'X', why: 'PRIORITY', lane: 'BACKLOG' }),
      line('s1', { role: 'X', why: 'PRIORITY', lane: 'NEW' }),
      line('s2', { role: 'X', why: 'RETRY_DUE', forced: true }),
    ]);
    const body = await (await ask('?from=2026-11-28T00:00:00Z&to=2026-11-29T00:00:00Z')).json();
    expect(body).toEqual({
      from: '2026-11-28T00:00:00.000Z',
      to: '2026-11-29T00:00:00.000Z',
      truncated: false,
      all: { total: 4, forced: 1, why: { NEW: 1, PRIORITY: 2, RETRY_DUE: 1 }, lane: { BACKLOG: 1, NEW: 1 } },
      stores: [
        { store: 'متجر أ', total: 3, forced: 0, why: { NEW: 1, PRIORITY: 2 }, lane: { BACKLOG: 1, NEW: 1 } },
        { store: 'متجر ب', total: 1, forced: 1, why: { RETRY_DUE: 1 }, lane: {} },
      ],
    });
  });

  it('a line with no step, or one that cannot be read, is «NONE»; a word that is not a step is counted and never repeated', async () => {
    db.orderClaimHistory.findMany.mockResolvedValue([
      line('s1', null),
      line('s1', 'not json'),
      line('s1', { role: 'X' }),
      line('s1', { why: 'زبون فلان 0790000000', lane: 'free text', forced: 'yes' }),
      line('s1', { why: 'toString' }),
    ]);
    const text = await (await ask()).text();
    expect(JSON.parse(text).all).toEqual({ total: 5, forced: 0, why: { NONE: 3, OTHER: 2 }, lane: {} });
    expect(text).not.toContain('فلان');
    expect(text).not.toContain('0790000000');
    expect(text).not.toContain('free text');
  });

  it('reads the pull lines only, and of each line its metadata and its order’s store — nothing else of an order or a person', async () => {
    await ask('?from=2026-11-28T00:00:00Z&to=2026-11-29T00:00:00Z');
    const query = db.orderClaimHistory.findMany.mock.calls[0][0];
    expect(query.select).toEqual({ metadata: true, order: { select: { storeId: true } } });
    expect(query.where).toEqual({
      companyId: 'c1', action: 'CLAIMED', reason: 'PULL_NEXT',
      createdAt: { gte: new Date('2026-11-28T00:00:00Z'), lt: new Date('2026-11-29T00:00:00Z') },
      order: { storeId: { in: ['s1', 's2'] } },
    });
  });
});

describe('who asks, and for which stores', () => {
  it.each(['confirmation.rules_view', 'team.monitor'])('without «%s» nothing is read', async (missing) => {
    requirePermission.mockImplementation(async (key: string) => {
      if (key === missing) throw new Error('Forbidden: missing permission');
      return {};
    });
    const res = await ask();
    expect(res.status).toBe(403);
    expect(db.store.findMany).not.toHaveBeenCalled();
    expect(db.orderClaimHistory.findMany).not.toHaveBeenCalled();
  });

  it('a viewer confined to a store is answered for that store only', async () => {
    geoReach.mockResolvedValue({ countryIds: ['jo'], storeIds: ['s2'] });
    db.store.findMany.mockResolvedValue([{ id: 's2', name: 'متجر ب' }]);
    await ask();
    expect(db.store.findMany.mock.calls[0][0].where).toEqual({ companyId: 'c1', countryId: { in: ['jo'] }, id: { in: ['s2'] } });
    expect(db.orderClaimHistory.findMany.mock.calls[0][0].where.order).toEqual({ storeId: { in: ['s2'] } });
  });
});

describe('the window', () => {
  it('left out, it is the 24 hours until now', async () => {
    const body = await (await ask()).json();
    expect(new Date(body.to).getTime() - new Date(body.from).getTime()).toBe(24 * 3_600_000);
  });

  it.each([
    '?from=2026-11-29T00:00:00Z&to=2026-11-28T00:00:00Z',
    '?from=2026-11-01T00:00:00Z&to=2026-11-29T00:00:00Z',
    '?from=2026-11-28',
    '?from=2026-11-28T00:00:00',
    '?to=yesterday',
    '?from=2026-13-45T00:00:00Z',
  ])('«%s» is refused, and nothing is read', async (query) => {
    const res = await ask(query);
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('INVALID_WINDOW');
    expect(db.orderClaimHistory.findMany).not.toHaveBeenCalled();
  });
});
