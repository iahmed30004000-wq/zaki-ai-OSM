# commission-ledger-screen.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-070** — «صرف» exists only on the table of the CURRENT month: commission that became payable after its month ended cannot be paid until the same person has a payable in the new month
- **A-071** — «عمولات الشهر الحالي» adds up only the newest 1000 entries of the whole company
- **A-072** — The commission table adds JOD and USD (and every store) into one number and prints it with the viewer's country currency

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * finance-03 / finance-04 / finance-05 — «عمولات الشهر الحالي» (GET /api/finance/commission).
 *
 * The CORRECT behaviour asserted here:
 *   1. a person's totals are the totals of ALL their entries of the period, however many there are;
 *   2. a figure on the screen is never the sum of two currencies.
 * Both fail today: the route reads `take: 1000` and sums that slice, and it adds `Number(entry.amount)` of every
 * entry whatever `entry.currencyCode` is, then labels the sum with the viewer's country currency.
 *
 * The fake honours what Prisma honours: `where` (scalar equality, `in`, OR, nested relation), `orderBy createdAt desc`, `take`.
 */

const { db, state } = vi.hoisted(() => {
  const state = { entries: [] as Record<string, unknown>[], orders: [] as Record<string, unknown>[] };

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

  const view = (e: Record<string, unknown>) => ({
    ...e,
    order: state.orders.find((o) => o.id === e.orderId) ?? null,
    reversedBy: state.entries.find((x) => x.reversalOfId === e.id) ?? null,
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
    user: { findMany: vi.fn(async () => [{ id: 'sara', name: 'موظفة تجريبية', role: 'CONFIRMATION_AGENT' }]) },
  };
  return { db, state };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({
    user: { id: 'boss' },
    companyId: 'c1',
    storeId: 's-jordan',
    country: { currencyCode: 'JOD', minorUnit: 3 },
  }),
}));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined }));
vi.mock('@/lib/audit', () => ({ logAudit: async () => undefined }));

import { GET } from '@/app/api/finance/commission/route';
import { owedTo } from '@/lib/commission-payout';

const PERIOD = '2026-12';

const order = (id: string) => {
  state.orders.push({
    id, companyId: 'c1', orderNumber: id, merchantRef: null,
    deliveredAt: new Date('2026-12-05T10:00:00Z'), shippingStatus: 'DELIVERED', settlementStatus: 'SETTLED',
    activities: [],
  });
};

const entry = (id: string, amount: number, currencyCode: string, at: number) => {
  order(`o-${id}`);
  state.entries.push({
    id, companyId: 'c1', userId: 'sara', orderId: `o-${id}`, ruleId: 'r1', role: 'CONFIRMATION_AGENT',
    amount, currencyCode, status: 'PAYABLE', periodMonth: PERIOD, payoutId: null, reversalOfId: null,
    note: null, createdAt: new Date(Date.UTC(2026, 11, 5, 0, 0, at)),
  });
};

type Total = { userId: string; accrued: number; payable: number; paid: number; reversed: number };

const read = async () => {
  const res = await GET(new Request(`http://localhost/api/finance/commission?period=${PERIOD}`));
  expect(res.status).toBe(200);
  return (await res.json()) as { currencyCode: string; totals: Total[]; entries: unknown[] };
};

beforeEach(() => {
  state.entries.length = 0;
  state.orders.length = 0;
});

describe('«مستحقة» is everything the person is owed for the period', () => {
  it('1001 payable entries of 1.000 JOD are 1001.000 — not the newest 1000', async () => {
    for (let i = 0; i < 1001; i++) entry(`e${i}`, 1, 'JOD', i);
    const body = await read();
    const sara = body.totals.filter((t) => t.userId === 'sara');
    expect(sara.reduce((s, t) => s + t.payable, 0)).toBe(1001);
  });
});

describe('a figure on the commission screen is one currency', () => {
  it('10.000 JOD and 10.00 USD owed to one person are never drawn as one «20»', async () => {
    entry('jod', 10, 'JOD', 1);
    entry('usd', 10, 'USD', 2);
    const body = await read();
    const sara = body.totals.filter((t) => t.userId === 'sara');
    // Whatever shape the answer takes (a row per currency, or amounts keyed by currency), no single number may be 20.
    expect(sara.map((t) => t.payable)).not.toContain(20);
  });
});

describe('finance-03 — what the payout door owes her is on the only screen that has «صرف»', () => {
  it('delivered 28 November, settled 3 December: the screen of December (the only month it asks for) shows her 1.000 JOD', async () => {
    // The screen asks `?period=<the current UTC month>` and nothing else (CommissionSettingsScreen.tsx:100,133), and draws «صرف»
    // only on a row of that answer with `payable > 0` (:369). The entry's month is the UTC month of `deliveredAt` (commission.ts:193-194).
    order('o-nov');
    state.entries.push({
      id: 'nov', companyId: 'c1', userId: 'sara', orderId: 'o-nov', ruleId: 'r1', role: 'CONFIRMATION_AGENT',
      amount: 1, currencyCode: 'JOD', status: 'PAYABLE', periodMonth: '2026-11', payoutId: null, reversalOfId: null,
      note: null, createdAt: new Date('2026-11-28T20:00:00Z'),
    });
    // The door owes it — «صرف» would pay it if the button were drawn.
    expect(await owedTo(db as never, { companyId: 'c1', userId: 'sara' })).toEqual([{ currencyCode: 'JOD', amount: 1, entries: ['nov'] }]);
    const body = await read(); // period=2026-12
    const sara = body.totals.filter((t) => t.userId === 'sara');
    expect(sara.reduce((sum, t) => sum + t.payable, 0)).toBe(1);
  });
});
```
