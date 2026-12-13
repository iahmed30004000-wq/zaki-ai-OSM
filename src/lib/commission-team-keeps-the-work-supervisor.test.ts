import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * REVIEW OF #736 (13/12) — A RETURN MUST NOT MOVE THE SHARE TO A NEW SUPERVISOR.
 *
 * رشا worked under عبير until 12-08, then moved to a new supervisor. Her day entry of 12-05 was replaced on 12-11 (an order came back): the replacement is WRITTEN on 12-11, but
 * it is the same work — so its share belongs to عبير, the supervisor of the work period, and not to whoever supervises رشا on the day the return arrived.
 *
 * The ledger is a small in-memory one that honours the fields the accrual filters on (user, dates, replacement, id), so the question is who gets the share, not the shape of a filter.
 */
const { db, ledger, written } = vi.hoisted(() => ({
  db: {
    commissionRule: { findMany: vi.fn() },
    commissionSupervision: { findMany: vi.fn() },
    commissionEntry: { findMany: vi.fn(), createMany: vi.fn() },
    user: { findFirst: vi.fn() },
  },
  ledger: [] as Record<string, any>[],
  written: [] as Record<string, any>[],
}));
vi.mock('./db', () => ({ db }));

import { accrueForTeams } from './commission-team';

const at = (s: string) => new Date(`${s}T10:00:00Z`);
const now = new Date('2026-12-12T12:00:00Z');
const rule = (id: string, supervisor: string) => ({ id, storeId: 's1', appliesToUserId: supervisor, type: 'TEAM_PERCENT', value: 20, isActive: true, effectiveFrom: new Date('2026-12-01T00:00:00Z'), effectiveTo: null });

function matches(e: Record<string, any>, where: Record<string, any>): boolean {
  if (where.userId !== undefined && e.userId !== where.userId) return false;
  if (where.id?.in && !where.id.in.includes(e.id)) return false;
  if (where.createdAt?.gte && !(e.createdAt >= where.createdAt.gte)) return false;
  if (where.createdAt?.lt && !(e.createdAt < where.createdAt.lt)) return false;
  if (where.replacesEntryId?.not === null && e.replacesEntryId == null) return false;
  if (where.replacesEntryId === null && e.replacesEntryId != null) return false;
  if (where.sourceEntryId === null && e.sourceEntryId != null) return false;
  // the stale-shares read (shares whose source was reversed): nothing came back in this world
  if (where.sourceEntry) return false;
  return true;
}

beforeEach(() => {
  vi.resetAllMocks();
  ledger.length = 0;
  written.length = 0;
  db.commissionRule.findMany.mockResolvedValue([rule('team-abeer', 'abeer'), rule('team-new', 'newsup')]);
  db.user.findFirst.mockImplementation(async ({ where }: { where: { id: string } }) => ({ id: where.id, role: 'MANAGER', status: 'ACTIVE' }));
  db.commissionSupervision.findMany.mockImplementation(async ({ where }: { where: { supervisorId: string } }) =>
    where.supervisorId === 'abeer'
      ? [{ memberId: 'rasha', validFrom: new Date('2026-12-02T00:00:00Z'), validTo: new Date('2026-12-08T00:00:00Z') }]
      : [{ memberId: 'rasha', validFrom: new Date('2026-12-08T00:00:00Z'), validTo: null }]
  );
  db.commissionEntry.findMany.mockImplementation(async ({ where }: { where: Record<string, any> }) => ledger.filter((e) => matches(e, where)));
  db.commissionEntry.createMany.mockImplementation(async ({ data }: { data: Record<string, any>[] }) => { written.push(...data); return { count: data.length }; });
});

const run = () => accrueForTeams(db as never, { companyId: 'c1', storeId: 's1', timeZone: 'Asia/Damascus', now, minorUnit: 0, currencyCode: 'SYP' });

describe('the share of a replacement entry stays with the supervisor of the work period', () => {
  it('عبير (until 12-08) gets 20% of the 10,500 replacement written on 12-11 — the new supervisor gets nothing of it', async () => {
    // the work: the day entry of 12-05, already shared and reversed; its replacement was written on 12-11
    ledger.push({ id: 'e1', userId: 'rasha', amount: 11000, currencyCode: 'SYP', createdAt: at('2026-12-05'), replacesEntryId: null, sourceEntryId: null });
    ledger.push({ id: 'e2', userId: 'rasha', amount: 10500, currencyCode: 'SYP', createdAt: at('2026-12-11'), replacesEntryId: 'e1', sourceEntryId: null });
    await run();
    const shares = written.filter((w) => w.sourceEntryId === 'e2');
    expect(shares.map((s) => [s.userId, s.amount])).toEqual([['abeer', 2100]]);
  });

  it('an ordinary entry written after the move still goes to the NEW supervisor (nothing else changes)', async () => {
    ledger.push({ id: 'n1', userId: 'rasha', amount: 5000, currencyCode: 'SYP', createdAt: at('2026-12-10'), replacesEntryId: null, sourceEntryId: null });
    await run();
    expect(written.map((s) => [s.userId, s.amount, s.sourceEntryId])).toEqual([['newsup', 1000, 'n1']]);
  });

  it('a replacement of a replacement still follows the ORIGINAL work date (two returns of one day)', async () => {
    ledger.push({ id: 'e1', userId: 'rasha', amount: 11000, currencyCode: 'SYP', createdAt: at('2026-12-05'), replacesEntryId: null, sourceEntryId: null });
    ledger.push({ id: 'e2', userId: 'rasha', amount: 10500, currencyCode: 'SYP', createdAt: at('2026-12-09'), replacesEntryId: 'e1', sourceEntryId: null });
    ledger.push({ id: 'e3', userId: 'rasha', amount: 10000, currencyCode: 'SYP', createdAt: at('2026-12-11'), replacesEntryId: 'e2', sourceEntryId: null });
    await run();
    expect(written.filter((s) => s.sourceEntryId === 'e3').map((s) => s.userId)).toEqual(['abeer']);
  });
});
