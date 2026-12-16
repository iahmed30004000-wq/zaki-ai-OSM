import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * PRE-RELEASE BLOCKERS OF #736 (the supervisor's share).
 *
 *  (1) PAID TWICE. The share of a member entry was PAID (2,200 = 20% of 11,000). The member's entry is then corrected by a return: the original is reversed, a replacement
 *      for 10,500 is written, the replacement earns a new share of 2,100, and the OLD share gets a negative row. Nobody deducted that negative row: the supervisor was paid 2,200
 *      and then 2,100 — 4,300 for a figure of 2,100. Now the negative row is netted into her next payout: 2,100 − 2,200 < 0 → nothing is paid and the 100 she owes is carried.
 *  (2) THE WRONG SUPERVISOR. A replacement entry is written on the day of the return, so reading «who supervised her then» by its creation time gave the share to whoever
 *      supervises TODAY. It is read by the span the entry carries (the original's), as the entry it replaces was.
 */

// ── the ledger, in memory: the payout reads and writes it through the same small Prisma surface the real code uses ──
type Row = {
  id: string; userId: string; amount: number; currencyCode: string; status: string; payoutId: string | null;
  reversalOfId: string | null; sourceEntryId: string | null; replacesEntryId?: string | null; periodEnd?: Date | null; createdAt?: Date;
};
let ledger: Row[] = [];

const reversedBy = (r: Row) => ledger.find((x) => x.reversalOfId === r.id) ?? null;
const originalOf = (r: Row) => ledger.find((x) => x.id === r.reversalOfId) ?? null;

/** A tiny evaluator of exactly the filters the payout code writes — enough to be the database's answer, not a copy of the code's logic. */
function matches(r: Row, where: Record<string, any>): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'OR') return (cond as Record<string, any>[]).some((c) => matches(r, c));
    if (key === 'id') return cond.in ? cond.in.includes(r.id) : cond === r.id;
    if (key === 'reversedBy') return cond.is === null ? !reversedBy(r) : !!reversedBy(r);
    if (key === 'reversalOf') return cond.is ? !!originalOf(r) && matches(originalOf(r)!, cond.is) : true;
    if (key === 'amount') return cond.lt !== undefined ? r.amount < cond.lt : cond.gt !== undefined ? r.amount > cond.gt : true;
    if (key === 'sourceEntryId') return cond.not === null ? r.sourceEntryId !== null : r.sourceEntryId === cond;
    if (key === 'status' || key === 'payoutId' || key === 'userId' || key === 'currencyCode') return cond === (r as any)[key] || (cond?.in ? cond.in.includes((r as any)[key]) : false);
    if (key === 'companyId') return true;
    throw new Error(`the in-memory ledger does not know the filter «${key}» — extend it before relying on it`);
  });
}

const { db } = vi.hoisted(() => ({
  db: {
    wallet: { findFirst: vi.fn() },
    commissionEntry: { findMany: vi.fn(), updateMany: vi.fn() },
    commissionPayout: { create: vi.fn() },
    walletMovement: { create: vi.fn() },
    user: { findFirst: vi.fn() },
  },
}));
vi.mock('./db', () => ({ db }));

import { PayoutRefused, owedTo, payCommission } from './commission-payout';

const share = (id: string, amount: number, over: Partial<Row> = {}): Row => ({
  id, userId: 'abeer', amount, currencyCode: 'SYP', status: 'PAYABLE', payoutId: null, reversalOfId: null, sourceEntryId: `src-${id}`, ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  ledger = [];
  db.wallet.findFirst.mockResolvedValue({ id: 'w', currencyCode: 'SYP', name: 'الصندوق', country: { minorUnit: 0 } });
  db.commissionEntry.findMany.mockImplementation(async ({ where, select }: { where: Record<string, any>; select?: Record<string, unknown> }) =>
    ledger.filter((r) => matches(r, where)).map((r) => ({ ...r, ...(select?.reversedBy ? { reversedBy: reversedBy(r) } : {}) }))
  );
  db.commissionEntry.updateMany.mockImplementation(async ({ where, data }: { where: Record<string, any>; data: Partial<Row> }) => {
    const hit = ledger.filter((r) => matches(r, where));
    hit.forEach((r) => Object.assign(r, data));
    return { count: hit.length };
  });
  db.commissionPayout.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: `p${db.commissionPayout.create.mock.calls.length}`, ...data }));
  db.walletMovement.create.mockResolvedValue({});
  db.user.findFirst.mockResolvedValue({ name: 'عبير' });
});

const pay = (entryIds: string[]) => payCommission(db as never, { companyId: 'c1', userId: 'abeer', walletId: 'w', entryIds, exchangeRate: 1, createdById: 'owner' });

/** The story: share S (2,200) PAID; the member entry was corrected → S's negative row R; the replacement's share S2 (2,100) is payable. */
function paidThenCorrected(): void {
  ledger = [
    share('S', 2200, { status: 'PAID', payoutId: 'p0' }),
    share('R', -2200, { status: 'REVERSED', reversalOfId: 'S', sourceEntryId: null }),
    share('S2', 2100),
  ];
}

describe('(1) the paid share is not paid again', () => {
  it('the second payout of the story pays NOTHING: 2,100 new − 2,200 already paid < 0, and the debt stays open (before: it paid 2,100 on top of 2,200 = 4,300)', async () => {
    paidThenCorrected();
    const owed = await owedTo(db as never, { companyId: 'c1', userId: 'abeer' });
    expect(owed).toEqual([{ currencyCode: 'SYP', amount: -100, entries: expect.arrayContaining(['S2', 'R']) }]);
    await expect(pay(['S2', 'R'])).rejects.toMatchObject({ reason: 'NOTHING_OWED' });
    // nothing moved, nothing attached
    expect(db.walletMovement.create).not.toHaveBeenCalled();
    expect(ledger.find((r) => r.id === 'S2')).toMatchObject({ status: 'PAYABLE', payoutId: null });
    expect(ledger.find((r) => r.id === 'R')!.payoutId).toBeNull();
  });

  it('leaving the deduction out of the list does not skip it — the payout nets every open deduction of the person', async () => {
    paidThenCorrected();
    await expect(pay(['S2'])).rejects.toMatchObject({ reason: 'NOTHING_OWED' });
  });

  it('when the new shares are more than the old one, the payout is the DIFFERENCE and the deduction is spent (attached to that payout)', async () => {
    paidThenCorrected();
    ledger.push(share('S3', 500)); // another member entry's share
    const r = await pay(['S2', 'S3', 'R']);
    expect(r.amount).toBe(400); // 2,100 + 500 − 2,200
    expect(db.walletMovement.create.mock.calls[0][0].data.amount).toBe(400);
    expect(ledger.find((x) => x.id === 'R')).toMatchObject({ status: 'REVERSED', payoutId: expect.any(String) });
    expect(ledger.find((x) => x.id === 'S2')).toMatchObject({ status: 'PAID' });
    // and it is spent: the next balance carries nothing from it
    expect(await owedTo(db as never, { companyId: 'c1', userId: 'abeer' })).toEqual([]);
  });

  it('a payout that loses the race for the deduction (another payout attached it first) is refused whole — nothing is paid', async () => {
    paidThenCorrected();
    ledger.push(share('S3', 500));
    const real = db.commissionEntry.updateMany.getMockImplementation()!;
    db.commissionEntry.updateMany.mockImplementation(async (a: { where: Record<string, any>; data: Partial<Row> }) =>
      a.data.status === 'PAID' ? real(a) : { count: 0 } // the deduction claim matches nothing
    );
    await expect(pay(['S2', 'S3', 'R'])).rejects.toMatchObject({ reason: 'NOT_PAYABLE' });
  });

  it('the refusal says why when the net is not above zero (the carried amount), not «the total is zero»', async () => {
    paidThenCorrected();
    await expect(pay(['S2'])).rejects.toThrow(/2200/);
  });

  it('a share that was NOT yet paid and is reversed is simply not owed: the original is not paid even though its label is still PAYABLE', async () => {
    ledger = [share('S', 2200), share('R', -2200, { status: 'REVERSED', reversalOfId: 'S', sourceEntryId: null }), share('S2', 2100)];
    expect(await owedTo(db as never, { companyId: 'c1', userId: 'abeer' })).toEqual([{ currencyCode: 'SYP', amount: 2100, entries: ['S2'] }]);
    await expect(pay(['S', 'S2'])).rejects.toBeInstanceOf(PayoutRefused);
    await expect(pay(['S', 'S2'])).rejects.toMatchObject({ reason: 'NOT_PAYABLE' });
    expect((await pay(['S2'])).amount).toBe(2100);
  });

  it('the negative row of a MEMBER\'s own paid entry is not taken back through here (only a share is netted)', async () => {
    ledger = [
      { ...share('E', 11000, { status: 'PAID', payoutId: 'p0', sourceEntryId: null }), userId: 'abeer' },
      share('RE', -11000, { status: 'REVERSED', reversalOfId: 'E', sourceEntryId: null }),
      share('E2', 10500, { sourceEntryId: null }),
    ];
    expect((await pay(['E2'])).amount).toBe(10500);
  });
});

describe('(2) the share of a replacement goes to who supervised her THEN', () => {
  const now = new Date('2026-12-13T12:00:00Z');
  const teamRule = (supervisor: string) => ({ id: `team-${supervisor}`, storeId: 's1', appliesToUserId: supervisor, type: 'TEAM_PERCENT', value: 20, isActive: true, effectiveFrom: new Date('2026-12-01T00:00:00Z'), effectiveTo: null });
  /** The member entries the database would give: the supervision window is read from the `where` the code wrote. */
  const memberEntries: { id: string; replacesEntryId: string | null; createdAt: Date; periodEnd: Date }[] = [
    // an ordinary entry of the day Dec 9, written just after the span closed (Dec 10, 00:30)
    { id: 'E', replacesEntryId: null, createdAt: new Date('2026-12-10T00:30:00Z'), periodEnd: new Date('2026-12-10T00:00:00Z') },
    // its replacement, written by the return on Dec 13 — the SAME span
    { id: 'E2', replacesEntryId: 'E', createdAt: new Date('2026-12-13T09:00:00Z'), periodEnd: new Date('2026-12-10T00:00:00Z') },
  ];
  async function sharedBy(supervisor: string, window: { validFrom: string; validTo: string | null }) {
    const { accrueForTeams } = await import('./commission-team');
    const written: { sourceEntryId: string }[] = [];
    const tx = {
      commissionRule: { findMany: vi.fn().mockResolvedValue([teamRule(supervisor)]) },
      user: { findFirst: vi.fn().mockResolvedValue({ id: supervisor, role: 'MANAGER', status: 'ACTIVE' }) },
      commissionSupervision: { findMany: vi.fn().mockResolvedValue([{ memberId: 'rawda', validFrom: new Date(window.validFrom), validTo: window.validTo ? new Date(window.validTo) : null }]) },
      commissionEntry: {
        findMany: vi.fn().mockImplementation(async ({ where }: { where: Record<string, any> }) => {
          if (!where.OR) return []; // the stale-shares read
          const within = (d: Date, r: { gte?: Date; lt?: Date }) => (!r.gte || d >= r.gte) && (!r.lt || d < r.lt);
          return memberEntries
            .filter((e) => where.OR.some((b: Record<string, any>) => (b.replacesEntryId === null ? e.replacesEntryId === null && within(e.createdAt, b.createdAt) : b.orderId ? false /* an ORDER replacement's arm (A-081): these are period entries */ : e.replacesEntryId !== null && within(e.periodEnd, b.periodEnd))))
            .map((e) => ({ id: e.id, userId: 'rawda', amount: 10000, currencyCode: 'SYP', createdAt: e.createdAt }));
        }),
        createMany: vi.fn().mockImplementation(async ({ data }: { data: { sourceEntryId: string }[] }) => { written.push(...data); return { count: data.length }; }),
      },
    };
    await accrueForTeams(tx as never, { companyId: 'c1', storeId: 's1', timeZone: 'Asia/Damascus', now, minorUnit: 0, currencyCode: 'SYP' });
    return written.map((w) => w.sourceEntryId);
  }

  it('the supervisor of Dec 9 (until Dec 11) takes the replacement\'s share, the one of today does not (before: the new one took it)', async () => {
    expect(await sharedBy('old-boss', { validFrom: '2026-12-02T00:00:00Z', validTo: '2026-12-11T00:00:00Z' })).toContain('E2');
    expect(await sharedBy('new-boss', { validFrom: '2026-12-11T00:00:00Z', validTo: null })).not.toContain('E2');
  });

  it('an ordinary entry is still read by the day it was written', async () => {
    expect(await sharedBy('old-boss', { validFrom: '2026-12-02T00:00:00Z', validTo: '2026-12-11T00:00:00Z' })).toContain('E');
    expect(await sharedBy('new-boss', { validFrom: '2026-12-11T00:00:00Z', validTo: null })).not.toContain('E');
  });
});

describe('(2b) the edge of a supervision, for the original and for its replacement alike', () => {
  const src = readFileSync('src/lib/commission-team.ts', 'utf8');
  it('both arms use the same bounds (gte from, lt until) — an entry exactly at the end belongs to the NEXT supervisor, as its replacement does', () => {
    const arm1 = /replacesEntryId: null, createdAt: \{ gte: from, \.\.\.\(until \? \{ lt: until \} : \{\}\) \}/;
    const arm2 = /replacesEntryId: \{ not: null \}, periodEnd: \{ gte: from, \.\.\.\(until \? \{ lt: until \} : \{\}\) \}/;
    expect(src).toMatch(arm1);
    expect(src).toMatch(arm2);
  });
  it('a replacement always carries its span\'s end (the correction writes it) — one with none would never be shared, so the writer must keep writing it', () => {
    const w = readFileSync('src/lib/commission-period-correction.ts', 'utf8');
    expect(w).toMatch(/replacesEntryId: entry\.id/);
    expect(w).toMatch(/periodEnd: entry\.periodEnd,\n\s+counted: now\.count/);
  });
});

describe('(6) the deploy notes correct the migration comment — the published file stays as it is', () => {
  const deploy = readFileSync('docs/ops/DEPLOY.md', 'utf8');
  it('says the lock failure is RECORDED AS FAILED and halts startup (P3009), tells to deploy at a quiet time, and runs the rollback in ONE transaction', () => {
    expect(deploy).toContain('20261212140000_commission_entry_replaces');
    expect(deploy).toContain('P3009');
    expect(deploy).toMatch(/بوقت قليل الحركة/);
    expect(deploy).toContain('migrate resolve --rolled-back');
    expect(deploy).toMatch(/--single-transaction[^\n]*rollback\.sql/);
  });
  it('the published migration file is not edited (its checksum is Prisma\'s) — the old sentence is still in it, and the notes are where it is corrected', () => {
    const sql = readFileSync('prisma/migrations/20261212140000_commission_entry_replaces/migration.sql', 'utf8');
    expect(sql).toContain('تفشل الهجرة بلا أذى وتُعاد');
  });
});
