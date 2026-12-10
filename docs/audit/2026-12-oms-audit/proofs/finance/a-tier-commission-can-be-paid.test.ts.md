# a-tier-commission-can-be-paid.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-073** — A tier («شرائح» / period) commission is accrued every hour and can never become payable

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * finance-06 — A PERIOD («شرائح») COMMISSION IS WRITTEN AND NEVER BECOMES PAYABLE.
 *
 * `accrueForPeriod` (job `accrue-period-commission`, every hour) writes an ACCRUED entry with `orderId: null` for a closed
 * day / week / month. The only two writers of PAYABLE ask for an ORDER: `markPayableForOrders` (by order ids) and
 * `promoteSettledToPayable` (`PROMOTABLE_BY_PAYOUT` — `order: { settlementStatus: 'SETTLED' … }`, which a null relation never
 * satisfies). So `owedTo` — the figure behind «صرف», the payslip and the performance card — never contains it.
 *
 * CORRECT behaviour asserted: a tier commission earned for a period that has closed is owed to the person.
 */

const { db, state } = vi.hoisted(() => {
  const state = { entries: [] as Record<string, unknown>[] };
  function matches(row: unknown, where: unknown): boolean {
    if (row == null || typeof row !== 'object') return false;
    const r = row as Record<string, unknown>;
    for (const [key, cond] of Object.entries((where ?? {}) as Record<string, unknown>)) {
      if (key === 'OR') {
        if (!(cond as unknown[]).some((c) => matches(r, c))) return false;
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
        if ('is' in c) {
          if (c.is === null) {
            if (value != null) return false;
            continue;
          }
          if (!matches(value, c.is)) return false;
          continue;
        }
        // A relation filter on a nullable relation: the related row must EXIST and match (Prisma).
        if (!matches(value, c)) return false;
        continue;
      }
      if (value !== cond) return false;
    }
    return true;
  }
  const db = {
    commissionEntry: {
      findMany: vi.fn(async ({ where }: { where?: unknown }) =>
        state.entries.map((e) => ({ ...e, order: null, reversedBy: null })).filter((r) => matches(r, where))
      ),
    },
  };
  return { db, state };
});

vi.mock('@/lib/db', () => ({ db }));

import { owedTo } from '@/lib/commission-payout';

beforeEach(() => {
  state.entries.length = 0;
});

describe('a tier commission of a closed period is owed', () => {
  it('«150 طلب مؤكَّد بالأسبوع ← 50.000 JOD»: written ACCRUED by the job for last week — the payout door owes her 50.000', async () => {
    // Exactly the row `accrueForPeriod` creates (commission-period.ts:206-225).
    state.entries.push({
      id: 'tier-1', companyId: 'c1', userId: 'sara', orderId: null, ruleId: 'rule-weekly', role: 'CONFIRMATION_AGENT',
      amount: 50, currencyCode: 'JOD', status: 'ACCRUED', payoutId: null, reversalOfId: null,
      periodMonth: '2026-12', periodStart: new Date('2026-11-28T00:00:00Z'), periodEnd: new Date('2026-12-05T00:00:00Z'),
      counted: 150, tierLabel: '150+',
    });
    const owed = await owedTo(db as never, { companyId: 'c1', userId: 'sara' });
    expect(owed).toEqual([{ currencyCode: 'JOD', amount: 50, entries: ['tier-1'] }]);
  });
});
```
