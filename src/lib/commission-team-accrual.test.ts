import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * نسبة المشرف (ج٤) ON THE REAL ACCRUAL. عبير supervises روضة and رشا at 20%. Each member entry she was under is shared ONCE, in its own currency, in HER name;
 * a member entry already reversed is not shared; a share whose source was reversed is reversed through the link — exactly that share.
 */
const { db } = vi.hoisted(() => ({
  db: {
    commissionRule: { findMany: vi.fn() },
    commissionSupervision: { findMany: vi.fn() },
    commissionEntry: { findMany: vi.fn(), createMany: vi.fn() },
    user: { findFirst: vi.fn() },
  },
}));
vi.mock('./db', () => ({ db }));

import { accrueForTeams } from './commission-team';

const teamRule = (over: Record<string, unknown> = {}) => ({
  id: 'team1', storeId: 's1', appliesToUserId: 'abeer', type: 'TEAM_PERCENT', value: 20, isActive: true,
  effectiveFrom: new Date('2026-12-01T00:00:00Z'), effectiveTo: null, ...over,
});
const entry = (id: string, userId: string, amount: number, currencyCode = 'SYP') => ({
  id, userId, amount, currencyCode, createdAt: new Date('2026-12-05T10:00:00Z'),
});
const now = new Date('2026-12-12T12:00:00Z');
const ask = () => accrueForTeams(db as never, { companyId: 'c1', storeId: 's1', timeZone: 'Asia/Damascus', now, minorUnit: 2, currencyCode: 'USD' });

beforeEach(() => {
  vi.resetAllMocks();
  db.commissionRule.findMany.mockResolvedValue([teamRule()]);
  db.user.findFirst.mockResolvedValue({ id: 'abeer', role: 'MANAGER', status: 'ACTIVE' });
  db.commissionSupervision.findMany.mockResolvedValue([
    { memberId: 'rawda', validFrom: new Date('2026-12-02T00:00:00Z'), validTo: null },
  ]);
  db.commissionEntry.createMany.mockImplementation(async ({ data }: { data: unknown[] }) => ({ count: data.length }));
});

/** The member-entries query is the first findMany; the stale-shares query is the second; the replacement entries (judged by their work's date) are the third, none here. */
function ledger(members: unknown[], stale: unknown[] = []) {
  db.commissionEntry.findMany.mockResolvedValueOnce(members).mockResolvedValueOnce(stale).mockResolvedValueOnce([]);
}

describe('the supervisor share', () => {
  it('20% of each member entry, in the entry\'s own currency, in the supervisor\'s name, linked to its source', async () => {
    ledger([entry('e1', 'rawda', 100000), entry('e2', 'rawda', 50)]);
    const r = await ask();
    expect(r.created).toBe(2);
    const [a, b] = db.commissionEntry.createMany.mock.calls[0][0].data;
    expect(db.commissionEntry.createMany.mock.calls[0][0].skipDuplicates).toBe(true);
    expect(a).toMatchObject({ userId: 'abeer', role: 'MANAGER', ruleId: 'team1', amount: 20000, currencyCode: 'SYP', status: 'ACCRUED', sourceEntryId: 'e1', orderId: null });
    expect(b).toMatchObject({ amount: 10, sourceEntryId: 'e2' });
    // Nothing is taken from the member: no write names her.
    expect(db.commissionEntry.createMany.mock.calls[0][0].data.every((d: { userId: string }) => d.userId === 'abeer')).toBe(true);
  });

  it('a foreign currency is shared in that currency and rounded by ITS decimals — never converted', async () => {
    ledger([entry('e1', 'rawda', 12.34, 'USD')]);
    await ask();
    expect(db.commissionEntry.createMany.mock.calls[0][0].data[0]).toMatchObject({ amount: 2.47, currencyCode: 'USD' });
  });

  it('asks only for entries NOT yet shared by this rule, never a share itself, never an already-reversed one, only of THIS store\'s rules, inside the supervision\'s and the rule\'s dates', async () => {
    ledger([]);
    await ask();
    const where = db.commissionEntry.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({
      companyId: 'c1', userId: 'rawda', sourceEntryId: null, reversedBy: { is: null },
      teamShares: { none: { userId: 'abeer', rule: { is: { type: 'TEAM_PERCENT' } } } },
      rule: { is: { storeId: 's1', metric: { notIn: ['RANK_PRIZE'] } } },
    });
    expect(where.amount.gte).toBeGreaterThan(0);
    // From the later of the two starts (the supervision's, 12-02), no end while both are open.
    expect(where.createdAt).toEqual({ gte: new Date('2026-12-02T00:00:00Z') });
  });

  it('a supervision that ended stops the window at its end — what her ex-member earned afterwards is not hers', async () => {
    db.commissionSupervision.findMany.mockResolvedValue([
      { memberId: 'rawda', validFrom: new Date('2026-12-02T00:00:00Z'), validTo: new Date('2026-12-08T00:00:00Z') },
    ]);
    ledger([]);
    await ask();
    expect(db.commissionEntry.findMany.mock.calls[0][0].where.createdAt).toEqual({ gte: new Date('2026-12-02T00:00:00Z'), lt: new Date('2026-12-08T00:00:00Z') });
  });

  it('a rule\'s last day ends at the start of the NEXT day in the store\'s calendar, not at 23:59:59 UTC', async () => {
    db.commissionRule.findMany.mockResolvedValue([teamRule({ isActive: false, effectiveTo: new Date('2026-12-10T23:59:59.000Z') })]);
    ledger([]);
    await ask();
    // 2026-12-10 is the last day: Damascus midnight of the 11th is 2026-12-10T21:00:00Z.
    expect(db.commissionEntry.findMany.mock.calls[0][0].where.createdAt.lt).toEqual(new Date('2026-12-10T21:00:00.000Z'));
  });

  it('the rule\'s own start bounds the window: nothing before the rule began is shared retroactively', async () => {
    db.commissionSupervision.findMany.mockResolvedValue([{ memberId: 'rawda', validFrom: new Date('2026-11-01T00:00:00Z'), validTo: null }]);
    ledger([]);
    await ask();
    expect(db.commissionEntry.findMany.mock.calls[0][0].where.createdAt).toEqual({ gte: new Date('2026-12-01T00:00:00Z') });
  });

  it('a share of nothing is not written (a 0.01 entry at 20% rounds to 0)', async () => {
    ledger([entry('e1', 'rawda', 0.01, 'USD')]);
    const r = await ask();
    expect(r.created).toBe(0);
    expect(db.commissionEntry.createMany).not.toHaveBeenCalled();
  });

  it('an entry too small to earn her the smallest unit is not even asked for — it would sit unshared and crowd out newer ones', async () => {
    ledger([]);
    await ask();
    // Half of the finest unit any currency has (a thousandth) at 20% needs a base of 0.0025 — below it the share rounds to nothing in every currency.
    expect(db.commissionEntry.findMany.mock.calls[0][0].where.amount.gte).toBeCloseTo(0.0025, 6);
  });

  it('a supervisor who is no longer active earns no new share', async () => {
    db.user.findFirst.mockResolvedValue({ id: 'abeer', role: 'MANAGER', status: 'DISABLED' });
    db.commissionEntry.findMany.mockResolvedValue([]);
    await ask();
    expect(db.commissionSupervision.findMany).not.toHaveBeenCalled();
  });

  it('no supervision, no share', async () => {
    db.commissionSupervision.findMany.mockResolvedValue([]);
    db.commissionEntry.findMany.mockResolvedValue([]);
    const r = await ask();
    expect(r.created).toBe(0);
  });
});

describe('a member entry that came back', () => {
  it('reverses exactly its share: a negative entry that points at the share', async () => {
    ledger([], [{ id: 'share1', companyId: 'c1', userId: 'abeer', role: 'MANAGER', ruleId: 'team1', amount: 20000, currencyCode: 'SYP' }]);
    const r = await ask();
    expect(r.reversed).toBe(1);
    expect(db.commissionEntry.createMany.mock.calls[0][0].data[0]).toMatchObject({
      userId: 'abeer', ruleId: 'team1', amount: -20000, currencyCode: 'SYP', status: 'REVERSED', reversalOfId: 'share1',
    });
  });

  it('looks for shares of THIS rule, positive, still standing and not yet reversed, whose source has a reversal', async () => {
    ledger([]);
    await ask();
    expect(db.commissionEntry.findMany.mock.calls[1][0].where).toMatchObject({
      ruleId: 'team1', amount: { gt: 0 }, reversedBy: { is: null }, sourceEntry: { is: { reversedBy: { isNot: null } } },
    });
  });

  it('is still done for a rule that has ended — a return arrives whenever it arrives', async () => {
    db.commissionRule.findMany.mockResolvedValue([teamRule({ isActive: false, effectiveTo: new Date('2026-12-10T23:59:59Z') })]);
    ledger([], [{ id: 'share1', companyId: 'c1', userId: 'abeer', role: 'MANAGER', ruleId: 'team1', amount: 5, currencyCode: 'SYP' }]);
    const r = await ask();
    expect(r.reversed).toBe(1);
    const or = db.commissionRule.findMany.mock.calls[0][0].where.OR;
    expect(or[0]).toEqual({ isActive: true });
    // A grace of 180 days after the end — not for ever.
    expect(or[1].effectiveTo.gte).toEqual(new Date(now.getTime() - 180 * 86_400_000));
  });
});
