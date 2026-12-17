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

  const view = (e: Record<string, unknown>): Record<string, unknown> => ({
    ...e,
    order: state.orders.find((o) => o.id === e.orderId) ?? null,
    reversedBy: state.entries.find((x) => x.reversalOfId === e.id) ?? null,
    reversalOf: state.entries.find((x) => x.id === e.reversalOfId) ?? null,
  });

  const db = {
    commissionEntry: {
      findMany: vi.fn(async ({ where, take }: { where?: unknown; take?: number }) => {
        const rows = state.entries
          .map(view)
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

/** A payable entry (or ACCRUED on a SETTLED order — the door pays both), in its own currency and month. */
function entry(id: string, over: { userId?: string; amount: number; currencyCode: string; periodMonth?: string; status?: string }) {
  state.orders.push({ id: `o-${id}`, companyId: 'c1', settlementStatus: 'SETTLED', activities: [] });
  state.entries.push({
    id, companyId: 'c1', userId: over.userId ?? 'sara', orderId: `o-${id}`, role: 'CONFIRMATION_AGENT',
    amount: over.amount, currencyCode: over.currencyCode, status: over.status ?? 'PAYABLE', periodMonth: over.periodMonth ?? PERIOD,
    payoutId: null, reversalOfId: null, sourceEntryId: null, createdAt: new Date(Date.UTC(2026, 11, 5, 0, 0, clock++)),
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

describe('«صرف» follows what is owed, not the calendar (A-070)', () => {
  beforeEach(() => {
    entry('nov-jod', { amount: 1, currencyCode: 'JOD', periodMonth: '2026-11' });
    entry('dec-jod', { amount: 10, currencyCode: 'JOD' });
    entry('dec-usd', { amount: 10, currencyCode: 'USD', status: 'ACCRUED' });
    entry('oct-usd', { userId: 'omar', amount: 2.5, currencyCode: 'USD', periodMonth: '2026-10' });
  });

  it('`owed` is the payout door’s answer, person by person and currency by currency', async () => {
    const body = await read();
    for (const userId of ['sara', 'omar']) {
      const door = (await owedTo(db as never, { companyId: 'c1', userId })).map(({ currencyCode, amount }) => ({ currencyCode, amount }));
      const screen = body.owed.filter((o) => o.userId === userId).map(({ currencyCode, amount }) => ({ currencyCode, amount }));
      const order = (a: { currencyCode: string }, b: { currencyCode: string }) => a.currencyCode.localeCompare(b.currencyCode);
      expect(screen.sort(order), userId).toEqual(door.sort(order));
    }
    expect(body.owed.find((o) => o.userId === 'sara' && o.currencyCode === 'JOD')?.amount).toBe(11);
  });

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
