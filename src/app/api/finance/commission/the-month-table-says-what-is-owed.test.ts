import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-25 — «عمولات الشهر» SAYS WHAT IS OWED (A-070 · A-071 · A-072).
 *
 *   · `owed` is the payout door's own answer (`owedTo`), per person and currency, EVERY month — so «صرف» follows what is owed,
 *     not the calendar;
 *   · what is owed from another month is a row of its own (`otherMonths`), never added into the month's figures;
 *   · two currencies are never one figure, whatever the viewer's country currency is (D-18 by its default: the company's
 *     table, a line per currency);
 *   · the figures are the whole month, the list alone is cut — and says so.
 *
 * The fake honours what Prisma honours for these reads: `where` (scalar equality, `in`, OR, a nested relation, `is`, `none`),
 * `orderBy createdAt desc`, `take` — the same fake as the audit's proof (`commission-ledger-screen.test.ts`).
 */

const { db, state, ctx } = vi.hoisted(() => {
  const state = { entries: [] as Record<string, unknown>[], orders: [] as Record<string, unknown>[] };
  const ctx = { currencyCode: 'JOD' };

  function matches(row: unknown, where: unknown): boolean {
    if (row == null || typeof row !== 'object') return false;
    const r = row as Record<string, unknown>;
    for (const [key, cond] of Object.entries((where ?? {}) as Record<string, unknown>)) {
      if (key === 'OR') {
        if (!(cond as unknown[]).some((c) => matches(r, c))) return false;
        continue;
      }
      if (key === 'AND') {
        if (!(cond as unknown[]).every((c) => matches(r, c))) return false;
        continue;
      }
      const value = r[key];
      if (cond === null) {
        if (value != null) return false;
        continue;
      }
      if (typeof cond === 'object') {
        const c = cond as Record<string, unknown>;
        if ('none' in c) {
          const related = Array.isArray(value) ? (value as unknown[]) : [];
          if (related.some((x) => matches(x, c.none))) return false;
          continue;
        }
        if ('in' in c) {
          if (!(c.in as unknown[]).includes(value)) return false;
          continue;
        }
        if ('not' in c) {
          if (c.not === null ? value == null : value === c.not) return false;
          continue;
        }
        if ('gt' in c || 'lt' in c) {
          if ('gt' in c && !(Number(value) > Number(c.gt))) return false;
          if ('lt' in c && !(Number(value) < Number(c.lt))) return false;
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

  // The row as the database joins it — its order, its reversal, what it reverses, and (one level down) the entry a share is a share of.
  const view = (e: Record<string, unknown>, depth = 0): Record<string, unknown> => {
    const source = state.entries.find((x) => x.id === e.sourceEntryId) ?? null;
    return {
      ...e,
      order: state.orders.find((o) => o.id === e.orderId) ?? null,
      reversedBy: state.entries.find((x) => x.reversalOfId === e.id) ?? null,
      reversalOf: state.entries.find((x) => x.id === e.reversalOfId) ?? null,
      sourceEntry: source && depth === 0 ? view(source, 1) : source,
    };
  };

  const db = {
    commissionEntry: {
      findMany: vi.fn(async ({ where, take }: { where?: unknown; take?: number }) => {
        const rows = state.entries
          .map((e) => view(e))
          .filter((r) => matches(r, where))
          .sort((a, b) => +(b as { createdAt: Date }).createdAt - +(a as { createdAt: Date }).createdAt);
        return typeof take === 'number' ? rows.slice(0, take) : rows;
      }),
    },
    order: { findMany: vi.fn(async () => []) },
    user: {
      findMany: vi.fn(async () => [
        { id: 'sara', name: 'موظفة تجريبية', role: 'CONFIRMATION_AGENT' },
        { id: 'omar', name: 'موظف تجريبي', role: 'MODERATOR' },
      ]),
    },
  };
  return { db, state, ctx };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({
    user: { id: 'boss' },
    companyId: 'c1',
    storeId: 's1',
    country: { currencyCode: ctx.currencyCode, minorUnit: ctx.currencyCode === 'JOD' ? 3 : 2 },
  }),
}));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined }));
vi.mock('@/lib/audit', () => ({ logAudit: async () => undefined }));

import { GET } from './route';
import { owedTo } from '@/lib/commission-payout';

const PERIOD = '2026-12';
let clock = 0;

/**
 * A payable entry (or ACCRUED on a SETTLED order — the door pays both), in its own currency and month. `orderless` writes no order
 * (a span's or a share's entry); `extra` sets any other column as the ledger would hold it.
 */
function entry(
  id: string,
  over: { userId?: string; amount: number; currencyCode: string; periodMonth?: string; status?: string; orderless?: boolean; extra?: Record<string, unknown> }
) {
  if (!over.orderless) state.orders.push({ id: `o-${id}`, companyId: 'c1', settlementStatus: 'SETTLED', activities: [] });
  state.entries.push({
    id, companyId: 'c1', userId: over.userId ?? 'sara', orderId: over.orderless ? null : `o-${id}`, role: 'CONFIRMATION_AGENT',
    amount: over.amount, currencyCode: over.currencyCode, status: over.status ?? 'PAYABLE', periodMonth: over.periodMonth ?? PERIOD,
    payoutId: null, reversalOfId: null, sourceEntryId: null, periodStart: null, createdAt: new Date(Date.UTC(2026, 11, 5, 0, 0, clock++)),
    ...over.extra,
  });
}

type Row = { userId: string; currencyCode: string; otherMonths?: boolean; accrued: number; payable: number; paid: number; reversed: number };
type Body = { totals: Row[]; owed: { userId: string; currencyCode: string; amount: number }[]; entries: unknown[]; entriesTotal: number; entriesCut: boolean };

async function read(period = PERIOD): Promise<Body> {
  const res = await GET(new Request(`http://localhost/api/finance/commission?period=${period}`));
  expect(res.status).toBe(200);
  return (await res.json()) as Body;
}

beforeEach(() => {
  state.entries.length = 0;
  state.orders.length = 0;
  ctx.currencyCode = 'JOD';
  clock = 0;
});

/** The four plain rows every A-070 case starts from: a month back, this month in two currencies, and somebody owed only from October. */
function theMonths() {
  entry('nov-jod', { amount: 1, currencyCode: 'JOD', periodMonth: '2026-11' });
  entry('dec-jod', { amount: 10, currencyCode: 'JOD' });
  entry('dec-usd', { amount: 10, currencyCode: 'USD', status: 'ACCRUED' });
  entry('oct-usd', { userId: 'omar', amount: 2.5, currencyCode: 'USD', periodMonth: '2026-10' });
}

describe('`owed` is the payout door’s answer, every arm of it (A-070)', () => {
  beforeEach(() => {
    theMonths();
    // A PAYABLE original that was reversed: the door pays neither it nor its negative row.
    entry('rev-orig', { amount: 4, currencyCode: 'JOD' });
    entry('rev-neg', { amount: -4, currencyCode: 'JOD', status: 'REVERSED', extra: { reversalOfId: 'rev-orig' } });
    // DEDUCTION_OF_PAID_SHARE: a supervisor's share already PAID, then reversed — the negative row is netted into her next payout.
    entry('paid-share', { amount: 3, currencyCode: 'JOD', status: 'PAID', orderless: true, extra: { sourceEntryId: 'dec-jod', payoutId: 'p0' } });
    entry('deduction', { amount: -3, currencyCode: 'JOD', status: 'REVERSED', orderless: true, extra: { reversalOfId: 'paid-share', sourceEntryId: 'dec-jod' } });
    // Already attached to a payout: never owed again.
    entry('claimed', { amount: 7, currencyCode: 'JOD', extra: { payoutId: 'p1' } });
    // An entry with no order and no closed span: no arm holds it.
    entry('orderless', { amount: 6, currencyCode: 'JOD', status: 'ACCRUED', orderless: true });
    // PROMOTABLE_PERIOD_ENTRY, both ways: a closed span's entry, and a share whose source is payable.
    entry('span', { userId: 'omar', amount: 5, currencyCode: 'USD', status: 'ACCRUED', orderless: true, extra: { periodStart: new Date('2026-12-01T00:00:00Z') } });
    entry('share', { amount: 2, currencyCode: 'JOD', status: 'ACCRUED', orderless: true, extra: { sourceEntryId: 'dec-jod' } });
  });

  it('person by person and currency by currency, it is what `owedTo` would pay', async () => {
    const body = await read();
    for (const userId of ['sara', 'omar']) {
      const door = (await owedTo(db as never, { companyId: 'c1', userId })).map(({ currencyCode, amount }) => ({ currencyCode, amount }));
      const screen = body.owed.filter((o) => o.userId === userId).map(({ currencyCode, amount }) => ({ currencyCode, amount }));
      const order = (a: { currencyCode: string }, b: { currencyCode: string }) => a.currencyCode.localeCompare(b.currencyCode);
      expect(screen.sort(order), userId).toEqual(door.sort(order));
    }
    // Not two readers agreeing about nothing: 1 (November) + 10 (December) − 3 (the deduction) + 2 (the share); 10 USD; omar 2.5 + 5.
    expect(body.owed.map((o) => [o.userId, o.currencyCode, o.amount]).sort()).toEqual([
      ['omar', 'USD', 7.5],
      ['sara', 'JOD', 10],
      ['sara', 'USD', 10],
    ]);
  });
});

describe('«صرف» follows what is owed, not the calendar (A-070)', () => {
  beforeEach(theMonths);

  it('what is owed from other months is a row of its own, right under the person — never added to the month’s figures', async () => {
    const { totals } = await read();
    const sara = totals.filter((t) => t.userId === 'sara');
    expect(sara).toEqual([
      { userId: 'sara', name: 'موظفة تجريبية', currencyCode: 'JOD', accrued: 0, payable: 10, paid: 0, reversed: 0 },
      { userId: 'sara', name: 'موظفة تجريبية', currencyCode: 'USD', accrued: 0, payable: 10, paid: 0, reversed: 0 },
      { userId: 'sara', name: 'موظفة تجريبية', currencyCode: 'JOD', otherMonths: true, accrued: 0, payable: 1, paid: 0, reversed: 0 },
    ]);
    // Omar earned nothing in December, and is still on the screen that pays him.
    expect(totals.filter((t) => t.userId === 'omar')).toEqual([
      { userId: 'omar', name: 'موظف تجريبي', currencyCode: 'USD', otherMonths: true, accrued: 0, payable: 2.5, paid: 0, reversed: 0 },
    ]);
  });

  it('an earlier month is read by its own key, and December’s owed money is then the «other months» row', async () => {
    const { totals } = await read('2026-11');
    expect(totals.filter((t) => t.userId === 'sara' && !t.otherMonths)).toEqual([
      { userId: 'sara', name: 'موظفة تجريبية', currencyCode: 'JOD', accrued: 0, payable: 1, paid: 0, reversed: 0 },
    ]);
    expect(totals.filter((t) => t.userId === 'sara' && t.otherMonths).map((t) => [t.currencyCode, t.payable])).toEqual([
      ['JOD', 10],
      ['USD', 10],
    ]);
  });
});

describe('a figure is one currency (A-072, D-18 by its default)', () => {
  it('10.000 JOD and 10.00 USD are two rows for a viewer in either country — never one «20», never the viewer’s currency', async () => {
    entry('jod', { amount: 10, currencyCode: 'JOD' });
    entry('usd', { amount: 10, currencyCode: 'USD' });
    for (const viewer of ['JOD', 'USD']) {
      ctx.currencyCode = viewer;
      const { totals, owed } = await read();
      expect(totals.map((t) => [t.currencyCode, t.payable]), viewer).toEqual([
        ['JOD', 10],
        ['USD', 10],
      ]);
      expect(owed.map((o) => o.amount)).not.toContain(20);
    }
  });
});

describe('the figures are the whole month; only the list is cut, and it says so (A-071)', () => {
  it('1001 accrued entries: «محتسبة» 1001.000, the list 1000 long and marked cut', async () => {
    for (let i = 0; i < 1001; i++) entry(`e${i}`, { amount: 1, currencyCode: 'JOD', status: 'ACCRUED' });
    // ACCRUED on a SETTLED order is owed; on an order not yet settled it is only accrued.
    for (const o of state.orders) o.settlementStatus = 'COLLECTED';
    const body = await read();
    expect(body.totals).toEqual([{ userId: 'sara', name: 'موظفة تجريبية', currencyCode: 'JOD', accrued: 1001, payable: 0, paid: 0, reversed: 0 }]);
    expect(body.entries).toHaveLength(1000);
    expect(body.entriesTotal).toBe(1001);
    expect(body.entriesCut).toBe(true);
  });

  it('a month that fits is not marked cut', async () => {
    entry('one', { amount: 3, currencyCode: 'JOD' });
    const body = await read();
    expect([body.entriesTotal, body.entriesCut]).toEqual([1, false]);
  });

  it('sums are whole thousandths, not floats: 0.1 + 0.2 is 0.3', async () => {
    entry('a', { amount: 0.1, currencyCode: 'JOD' });
    entry('b', { amount: 0.2, currencyCode: 'JOD' });
    const body = await read();
    expect(body.totals[0].payable).toBe(0.3);
    expect(body.owed[0].amount).toBe(0.3);
  });
});

describe('the month is read as the ledger writes it', () => {
  it('a malformed month is refused, not read as no month', async () => {
    const res = await GET(new Request('http://localhost/api/finance/commission?period=2026-13'));
    expect(res.status).toBe(400);
  });
});
