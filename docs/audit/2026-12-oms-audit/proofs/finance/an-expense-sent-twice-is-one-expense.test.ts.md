# an-expense-sent-twice-is-one-expense.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-078** — «سجّل مصروفاً» and the hand movement carry no key of the press: a retry after a lost answer writes the expense and the wallet movement twice

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * finance-09 — MONEY OUT OF A WALLET WITH NO KEY OF THE PRESS.
 *
 * A statement receipt carries `receiptId`, a transfer `transferId`, and «سحب شريك» refuses a twin of the last moments under a row
 * lock (`partners/draws/route.ts:146-166`, `DUPLICATE_DRAW`). «سجّل مصروفاً» (`POST /api/finance`) and the hand movement
 * (`POST /api/finance/wallets/:id/movements`) have neither: the screen sends no key and the door reads none, so a press that is
 * sent twice (a lost answer after the client's 15 s timeout, a second tap on «حفظ» after «تعذر الحفظ») is two expenses and two
 * OUT movements.
 *
 * CORRECT behaviour asserted: the same press (same key) sent twice leaves ONE expense and ONE movement of 25.000.
 */

type Row = Record<string, unknown>;

const { db, world } = vi.hoisted(() => {
  const world = { expenses: [] as Row[], movements: [] as Row[] };
  const find = (rows: Row[]) =>
    vi.fn(async ({ where }: { where: Row }) => rows.find((r) => Object.entries(where).every(([k, v]) => typeof v === 'object' || r[k] === v)) ?? null);
  const tx = {
    expense: {
      create: vi.fn(async ({ data }: { data: Row }) => {
        const row = { id: `exp-${world.expenses.length + 1}`, ...data };
        world.expenses.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Row }) => Object.assign(world.expenses.find((e) => e.id === where.id)!, data)),
      findFirst: find(world.expenses),
      findUnique: find(world.expenses),
    },
    walletMovement: {
      create: vi.fn(async ({ data }: { data: Row }) => {
        const row = { id: `mv-${world.movements.length + 1}`, ...data };
        world.movements.push(row);
        return row;
      }),
      findFirst: find(world.movements),
      findUnique: find(world.movements),
    },
  };
  const db = {
    ...tx,
    wallet: { findFirst: vi.fn(async () => ({ id: 'w1', name: 'صندوق تجريبي', currencyCode: 'JOD' })) },
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  return { db, world };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'u-acc' }, companyId: 'c1', storeId: 's1', country: { currencyCode: 'JOD', minorUnit: 3, timezone: 'Asia/Amman' } }),
}));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined }));
vi.mock('@/lib/audit', () => ({ logAudit: async () => undefined }));

import { POST } from '@/app/api/finance/route';

beforeEach(() => {
  world.expenses.length = 0;
  world.movements.length = 0;
});

describe('«سجّل مصروفاً»: one press is one expense', () => {
  it('the same press arriving twice writes ONE expense of 25.000 JOD and ONE movement out of the wallet', async () => {
    // What the dialog sends (WalletsScreen.tsx:1134-1144), plus the key of the press a retry would repeat.
    const press = {
      attemptId: '33333333-3333-4333-8333-333333333333',
      title: 'إيجار تجريبي', category: 'OFFICE', amount: 25, expenseDate: '2026-12-10', notes: '', walletId: 'w1',
    };
    const send = () => POST(new Request('http://localhost/api/finance', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(press) }));
    const first = await send();
    expect(first.status).toBe(200);
    await send();
    expect(world.expenses).toHaveLength(1);
    expect(world.movements).toHaveLength(1);
  });
});
```
