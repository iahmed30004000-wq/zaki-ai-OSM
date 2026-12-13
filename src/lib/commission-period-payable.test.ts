import { describe, expect, it } from 'vitest';
import { PROMOTABLE_BY_PAYOUT, PROMOTABLE_PERIOD_ENTRY, promoteSettledToPayable } from './commission';
import { owedTo } from './commission-payout';

/**
 * قيد الفترة صالح للدفع (ج٤.٥). A period entry — no order, written by a CLOSED span — and a supervisor's share of somebody's entry used to be refused for ever
 * by the payout door (`NOT_PAYABLE`): `PROMOTABLE_BY_PAYOUT` wants a settled ORDER, and these have none. They are calculated, shown, and could not be paid.
 *
 * The filter is put to rows through a small evaluator of Prisma's filter semantics (the subset these readers use, as the sibling tests do — plus `not: null` and
 * the `sourceEntry` join this arm needs). The question is never the shape of the filter but WHICH ENTRY IT LETS THROUGH.
 */

type Row = Record<string, unknown>;
const entries: Row[] = [];
const orders: Row[] = [];

function matches(row: unknown, where: unknown): boolean {
  if (row == null || typeof row !== 'object') return false;
  const r = row as Row;
  for (const [key, cond] of Object.entries((where ?? {}) as Row)) {
    if (key === 'OR') {
      if (!(cond as unknown[]).some((c) => matches(r, c))) return false;
      continue;
    }
    const value = r[key];
    if (cond === null) {
      if (value != null) return false;
      continue;
    }
    if (cond instanceof Date) {
      if (!(value instanceof Date) || value.getTime() !== cond.getTime()) return false;
      continue;
    }
    if (typeof cond === 'object') {
      const c = cond as Row;
      if ('none' in c) {
        const related = Array.isArray(value) ? (value as unknown[]) : [];
        if (related.some((x) => matches(x, c.none))) return false;
        continue;
      }
      if ('in' in c) {
        if (!(c.in as unknown[]).includes(value)) return false;
        continue;
      }
      if ('gt' in c) {
        if (!(Number(value) > Number(c.gt))) return false;
        continue;
      }
      if ('not' in c) {
        if (c.not === null ? value == null : value === c.not) return false;
        continue;
      }
      if ('is' in c) {
        if (c.is === null) {
          if (value != null) return false;
          continue;
        }
        if (!matches(value, c.is)) return false;
        continue;
      }
      if (!matches(value, c)) return false;
      continue;
    }
    if (value !== cond) return false;
  }
  return true;
}

/** The row as the database would join it: its order, its reversal, and the entry it is a share of. */
const view = (e: Row): Row => ({
  ...e,
  order: orders.find((o) => o.id === e.orderId) ?? null,
  reversedBy: entries.find((x) => x.reversalOfId === e.id) ?? null,
  sourceEntry: e.sourceEntryId ? (() => { const s = entries.find((x) => x.id === e.sourceEntryId); return s ? view(s) : null; })() : null,
});

const db = {
  commissionEntry: {
    findMany: async ({ where }: { where?: unknown }) => entries.map(view).filter((r) => matches(r, where)),
    updateMany: async ({ where, data }: { where?: unknown; data: Row }) => {
      let count = 0;
      for (const e of entries) if (matches(view(e), where)) { Object.assign(e, data); count++; }
      return { count };
    },
  },
};

const SPAN = new Date('2026-12-01T00:00:00Z');
let n = 0;
function add(over: Row): string {
  const id = String(over.id ?? `e${++n}`);
  entries.push({ companyId: 'c1', userId: 'sara', status: 'ACCRUED', payoutId: null, amount: 100, currencyCode: 'SYP', orderId: null, periodStart: null, sourceEntryId: null, reversalOfId: null, ...over, id });
  return id;
}
const period = (over: Row = {}) => add({ periodStart: SPAN, ...over });
const reverse = (id: string) => add({ id: `rev-${id}`, reversalOfId: id, status: 'REVERSED', amount: -100 });
const promotable = async (ids: string[]) => {
  const found = await db.commissionEntry.findMany({ where: { ...PROMOTABLE_PERIOD_ENTRY, id: { in: ids } } });
  return found.map((r) => r.id as string).sort();
};

import { beforeEach } from 'vitest';
beforeEach(() => { entries.length = 0; orders.length = 0; n = 0; });

describe('a period entry', () => {
  it('is payable the moment it is written — it is written only after its span has closed (and matured)', async () => {
    const a = period();
    expect(await promotable([a])).toEqual([a]);
  });

  it('…and the payout door promotes it to PAYABLE, so the dialog, the screen and the payslip all agree it is owed', async () => {
    const a = period({ id: 'p1', amount: 50000 });
    const count = await promoteSettledToPayable(db as never, { companyId: 'c1', userId: 'sara', entryIds: [a] });
    expect(count).toBe(1);
    expect(entries.find((e) => e.id === 'p1')!.status).toBe('PAYABLE');
  });

  it('owedTo counts it, per currency, beside what an order earned', async () => {
    period({ id: 'p1', amount: 50000 });
    period({ id: 'p2', amount: 7, currencyCode: 'USD', periodStart: new Date('2026-12-02T00:00:00Z') });
    orders.push({ id: 'o1', settlementStatus: 'SETTLED', activities: [] });
    add({ id: 'ord', orderId: 'o1', amount: 300 });
    expect(await owedTo(db as never, { companyId: 'c1', userId: 'sara' })).toEqual([
      { currencyCode: 'SYP', amount: 50300, entries: ['p1', 'ord'] },
      { currencyCode: 'USD', amount: 7, entries: ['p2'] },
    ]);
  });

  it('NEGATIVE: one already reversed, already paid into a payout, not accrued, or somebody else\'s is never promoted', async () => {
    const rev = period({ id: 'rev1' }); reverse(rev);
    const paid = period({ id: 'paid1', payoutId: 'po1' });
    const payable = period({ id: 'pay1', status: 'PAYABLE' });
    expect(await promotable([rev, paid, payable])).toEqual([]);
    expect(await promoteSettledToPayable(db as never, { companyId: 'c1', userId: 'omar', entryIds: ['p-other'] })).toBe(0);
  });

  it('NEGATIVE: an entry with an order is NOT promoted by this arm — its money is still the order\'s settlement', async () => {
    orders.push({ id: 'o2', settlementStatus: 'PENDING', activities: [] });
    const perOrder = add({ orderId: 'o2', periodStart: null });
    expect(await promotable([perOrder])).toEqual([]);
    // and the old arm is exactly as it was
    expect(PROMOTABLE_BY_PAYOUT.order).toEqual({ settlementStatus: 'SETTLED', activities: { none: { action: 'LEGACY_CLOSED_NO_MONEY' } } });
  });
});

describe('only what is owed', () => {
  it('NEGATIVE: a zero or negative ACCRUED row is never promoted by this arm', async () => {
    const zero = period({ id: 'z', amount: 0 });
    const neg = period({ id: 'n', amount: -5 });
    expect(await promotable([zero, neg])).toEqual([]);
  });
});

describe('a supervisor\'s share', () => {
  // 13/12 (review of #736): a share used to be payable while its source was still unpaid — the supervisor was paid, the return then replaced the member's entry and
  // a NEW share was written, so she was paid twice. A share is payable only once its source has been PAID (a paid entry is never corrected by a return).
  it('follows its source: payable once the member\'s period entry has been PAID — never before', async () => {
    const unpaid = period({ userId: 'rawda' });
    const paid = period({ userId: 'rawda', status: 'PAID', payoutId: 'po1', periodStart: new Date('2026-12-02T00:00:00Z') });
    const early = add({ userId: 'abeer', sourceEntryId: unpaid });
    const share = add({ userId: 'abeer', sourceEntryId: paid });
    expect(await promotable([early, share])).toEqual([share]);
  });

  it('NEGATIVE: not payable while the source is on a SETTLED order that nobody has paid yet (settled is not paid)', async () => {
    orders.push({ id: 'o3', settlementStatus: 'SETTLED', activities: [] });
    const src = add({ userId: 'rawda', orderId: 'o3' });
    const share = add({ userId: 'abeer', sourceEntryId: src });
    expect(await promotable([share])).toEqual([]);
  });

  it('NEGATIVE: not payable while the source is only PAYABLE (a return can still reverse it); payable when the source is PAID', async () => {
    const s1 = add({ userId: 'rawda', orderId: 'o9', status: 'PAYABLE' });
    const s2 = add({ userId: 'rawda', orderId: 'o9', status: 'PAID', payoutId: 'po9' });
    const a = add({ userId: 'abeer', sourceEntryId: s1 });
    const b = add({ userId: 'abeer', sourceEntryId: s2 });
    expect(await promotable([a, b])).toEqual([b]);
  });

  it('NEGATIVE: not payable while the source\'s order is not settled', async () => {
    orders.push({ id: 'o4', settlementStatus: 'PENDING', activities: [] });
    const src = add({ userId: 'rawda', orderId: 'o4' });
    const share = add({ userId: 'abeer', sourceEntryId: src });
    expect(await promotable([share])).toEqual([]);
  });

  it('NEGATIVE: not payable once the source has been reversed — the job reverses the share next, and nothing may pay it in between (even if the source was PAID)', async () => {
    const live = period({ userId: 'rawda', status: 'PAID', payoutId: 'po1' });
    const back = period({ userId: 'rawda', id: 'back' });
    const paidBack = add({ userId: 'rawda', orderId: 'o9', status: 'PAID', payoutId: 'po9', id: 'paidBack' });
    reverse(back); reverse(paidBack);
    const ok = add({ userId: 'abeer', sourceEntryId: live });
    const reversedSource = add({ userId: 'abeer', sourceEntryId: back });
    const reversedPaid = add({ userId: 'abeer', sourceEntryId: paidBack });
    expect(await promotable([ok, reversedSource, reversedPaid])).toEqual([ok]);
  });

  it('NEGATIVE: not payable when the order was closed as «collected before the system» (the mark), however settled it looks', async () => {
    orders.push({ id: 'o5', settlementStatus: 'SETTLED', activities: [{ action: 'LEGACY_CLOSED_NO_MONEY' }] });
    const src = add({ userId: 'rawda', orderId: 'o5' });
    const share = add({ userId: 'abeer', sourceEntryId: src });
    expect(await promotable([share])).toEqual([]);
  });

  it('the door promotes a payable share and a share is never paid twice (it is attached to its payout)', async () => {
    const src = period({ userId: 'rawda', status: 'PAID', payoutId: 'po1' });
    const share = add({ id: 'sh1', userId: 'abeer', sourceEntryId: src });
    expect(await promoteSettledToPayable(db as never, { companyId: 'c1', userId: 'abeer', entryIds: [share] })).toBe(1);
    expect(await promoteSettledToPayable(db as never, { companyId: 'c1', userId: 'abeer', entryIds: [share] })).toBe(0);
  });
});

describe('the supervisor is never paid twice for one piece of work (review of #736, 13/12)', () => {
  // The review's numbers: روضة's day entry 11,000 → her supervisor's 20% = 2,200. One order comes back: 11,000 is reversed and 10,500 takes its place → her share 2,100.
  const supervisorOwed = async () => (await owedTo(db as never, { companyId: 'c1', userId: 'abeer' })).map((o) => o.amount);

  it('while the member\'s entry is unpaid the supervisor is owed NOTHING — so 2,200 cannot be paid and then 2,100 on top (before: 2,200 was payable at once)', async () => {
    const e1 = period({ id: 'e1', userId: 'rawda', amount: 11000 });
    add({ id: 's1', userId: 'abeer', amount: 2200, sourceEntryId: e1 });
    expect(await supervisorOwed()).toEqual([]);
    expect(await promoteSettledToPayable(db as never, { companyId: 'c1', userId: 'abeer', entryIds: ['s1'] })).toBe(0);
    expect(entries.find((e) => e.id === 's1')!.status).toBe('ACCRUED');
  });

  it('the order comes back: the member\'s 11,000 is replaced by 10,500, the share 2,200 by 2,100 — and she is owed exactly 2,100, once the member is paid', async () => {
    const e1 = period({ id: 'e1', userId: 'rawda', amount: 11000 });
    add({ id: 's1', userId: 'abeer', amount: 2200, sourceEntryId: e1 });
    // the return: E1 reversed, E2 written in its place, the hourly job reverses S1 and writes S2 = 20% of 10,500
    add({ id: 'rev-e1', reversalOfId: e1, status: 'REVERSED', amount: -11000, userId: 'rawda' });
    const e2 = period({ id: 'e2', userId: 'rawda', amount: 10500, replacesEntryId: e1 });
    add({ id: 'rev-s1', reversalOfId: 's1', status: 'REVERSED', amount: -2200, userId: 'abeer' });
    add({ id: 's2', userId: 'abeer', amount: 2100, sourceEntryId: e2 });
    expect(await supervisorOwed()).toEqual([]);
    // the member is paid her 10,500 …
    Object.assign(entries.find((e) => e.id === e2)!, { status: 'PAID', payoutId: 'po1' });
    // … and only now is the supervisor owed her 2,100 — the total she can ever be paid for this work
    expect(await supervisorOwed()).toEqual([2100]);
  });
});
