/**
 * THE LIST OF STATEMENTS CAN BE PAGED, FOUND BY ITS NUMBER AND NARROWED BY THE DAY IT CAME — AND ASKED NOTHING, IT IS WHAT IT WAS.
 *
 * Before: `GET /api/finance/statements` answered the newest hundred and no question. A store past a hundred statements could not
 * reach the older ones, and a clerk holding «SH-2026-0412» could not type it. Each test below failed against that route.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const state = { total: 0, rows: [] as Record<string, unknown>[] };
  const db = {
    company: { findUnique: vi.fn(async () => ({ settings: '{}' })) },
    courierStatement: {
      count: vi.fn(async (_a: unknown) => state.total),
      findMany: vi.fn(async (_a: unknown) => state.rows),
    },
    settlementMatch: { groupBy: vi.fn(async () => []) },
  };
  return { db, state, requireContext: vi.fn(), requirePermission: vi.fn(), receiptGap: vi.fn() };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: h.requireContext }));
vi.mock('@/lib/authorization', () => ({ requirePermission: h.requirePermission }));
vi.mock('@/lib/settlement', async (orig) => ({ ...(await orig<typeof import('@/lib/settlement')>()), receiptGap: h.receiptGap }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));

import { GET } from './route';

const ask = (query = '') => GET(new Request(`http://x/api/finance/statements${query}`));
const lastWhere = () => (h.db.courierStatement.findMany.mock.calls.at(-1)![0] as any);
const row = (id: string) => ({
  id, reference: `R-${id}`, fileName: `${id}.xlsx`, status: 'IMPORTED', approvedAt: null, matchingClosedAt: null,
  fileHash: 'h', currencyCode: 'JOD', totalAmount: 10, createdAt: new Date('2026-12-01T10:00:00Z'), periodFrom: null, periodTo: null,
  _count: { lines: 1, receipts: 0, matches: 0 }, receipts: [],
});

beforeEach(() => {
  vi.clearAllMocks();
  h.state.total = 0;
  h.state.rows = [];
  h.requireContext.mockResolvedValue({ companyId: 'c1', storeId: 's1', country: { minorUnit: 3 } });
  h.requirePermission.mockResolvedValue(undefined);
  h.receiptGap.mockResolvedValue({ claimed: 10, received: 0, gap: 10, needsExplanation: false, explained: false, unconvertible: 0 });
});

describe('asked nothing, it is the list it always was', () => {
  it('the newest hundred of the store, newest first — and the page is told beside them', async () => {
    h.state.total = 1;
    h.state.rows = [row('a')];
    const body = await (await ask()).json();
    const q = lastWhere();
    expect(q.where).toEqual({ companyId: 'c1', storeId: 's1' });
    expect(q.take).toBe(100);
    expect(q.skip).toBe(0);
    expect(q.orderBy[0]).toEqual({ createdAt: 'desc' });
    expect(body.statements.map((s: { id: string }) => s.id)).toEqual(['a']);
    expect(body.pagination).toEqual({ total: 1, page: 1, limit: 100, totalPages: 1 });
  });
});

describe('a screen that asks', () => {
  it('turns pages: 25 a page, page 2 skips the first 25, and the id ends the order', async () => {
    h.state.total = 60;
    const body = await (await ask('?page=2&limit=25')).json();
    const q = lastWhere();
    expect(q.skip).toBe(25);
    expect(q.take).toBe(25);
    expect(q.orderBy.at(-1)).toEqual({ id: 'desc' });
    expect(body.pagination).toEqual({ total: 60, page: 2, limit: 25, totalPages: 3 });
  });

  it('a page past the end is the last page, and says so; an empty list is one empty page', async () => {
    h.state.total = 60;
    expect((await (await ask('?page=9&limit=25')).json()).pagination.page).toBe(3);
    expect(lastWhere().skip).toBe(50);
    h.state.total = 0;
    expect((await (await ask('?page=4&limit=25')).json()).pagination).toEqual({ total: 0, page: 1, limit: 25, totalPages: 1 });
  });

  it('never more than a hundred a page', async () => {
    await ask('?limit=100000');
    expect(lastWhere().take).toBe(100);
  });

  it('finds a statement by its NUMBER or its file name, any case — the same question for the count and the rows', async () => {
    await ask('?q=sh-2026-0412');
    const or = [
      { reference: { contains: 'sh-2026-0412', mode: 'insensitive' } },
      { fileName: { contains: 'sh-2026-0412', mode: 'insensitive' } },
    ];
    expect(lastWhere().where).toEqual({ companyId: 'c1', storeId: 's1', AND: [{ OR: or }] });
    expect((h.db.courierStatement.count.mock.calls.at(-1)![0] as any).where).toEqual(lastWhere().where);
  });

  it('narrows by the day it was imported, both ends whole days; a status only from the four', async () => {
    await ask('?from=2026-12-01&to=2026-12-05&status=approved');
    const and = lastWhere().where.AND;
    expect(and).toContainEqual({ status: 'APPROVED' });
    const dates = and.find((c: any) => c.createdAt).createdAt;
    expect(dates.gte).toEqual(new Date(2026, 11, 1));
    expect(dates.lte).toEqual(new Date(2026, 11, 5, 23, 59, 59, 999));
    await ask('?status=DROP_TABLE&from=garbage');
    expect(lastWhere().where).toEqual({ companyId: 'c1', storeId: 's1' });
  });

  it('no choice can widen the scope: the company and the store stay on top', async () => {
    await ask('?q=x&status=MATCHED&companyId=other&storeId=other');
    expect(lastWhere().where).toMatchObject({ companyId: 'c1', storeId: 's1' });
  });
});
