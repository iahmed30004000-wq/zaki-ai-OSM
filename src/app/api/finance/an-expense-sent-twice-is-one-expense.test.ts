import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ONE PRESS IS ONE WRITE — «سجّل مصروفاً» and the hand movement (audit A-078, step F-38; the audit's proof
 * `finance/an-expense-sent-twice-is-one-expense.test.ts`, carried over and run on both doors).
 *
 * The answer of a press is lost (the client gives up after 15 s, a dropped mobile connection), the dialog says «تعذر الحفظ», the person
 * presses «حفظ» again: that was a second expense and a second OUT movement. Now the door holds the wallet row, looks for the press's
 * twin — same company, wallet, person, title or party, kind and amount, written in the last half minute and not cancelled/reversed —
 * and refuses it with a 409 and a sentence; nothing is written. (The partners' draws door has done this since 23/11.) No column is added.
 *
 * Over in-memory tables that EVALUATE the `where` they are handed, so a missing condition shows up as a wrong count.
 */

type Row = Record<string, any>;

const { world, db, requireContext } = vi.hoisted(() => {
  const world = { expenses: [] as Row[], movements: [] as Row[], calls: [] as string[], audits: [] as string[] };
  let seq = 0;
  const matches = (row: Row, where: Row): boolean =>
    Object.entries(where).every(([key, want]) => {
      if (want && typeof want === 'object' && !(want instanceof Date) && 'gte' in want) return row[key] >= (want as { gte: Date }).gte;
      if (key === 'reversedBy') return want === null ? !row.reversedById : true;
      if (want instanceof Date) return row[key] instanceof Date && row[key].getTime() === want.getTime();
      // a column a row was never given reads as NULL, like the database
      return (row[key] ?? null) === want;
    });
  const tx = {
    $queryRaw: vi.fn(async () => {
      world.calls.push('hold');
      return [];
    }),
    expense: {
      findFirst: vi.fn(async ({ where }: { where: Row }) => {
        world.calls.push('expense.twin');
        return world.expenses.find((r) => matches(r, where)) ?? null;
      }),
      create: vi.fn(async ({ data }: { data: Row }) => {
        const row = { id: `e${++seq}`, createdAt: new Date(), voidedAt: null, ...data };
        world.expenses.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Row }) => Object.assign(world.expenses.find((e) => e.id === where.id)!, data)),
    },
    walletMovement: {
      findFirst: vi.fn(async ({ where }: { where: Row }) => {
        world.calls.push('movement.twin');
        return world.movements.find((r) => matches(r, where)) ?? null;
      }),
      create: vi.fn(async ({ data }: { data: Row }) => {
        const row = { id: `m${++seq}`, createdAt: new Date(), reversedById: null, ...data };
        world.movements.push(row);
        return row;
      }),
      aggregate: vi.fn(async () => ({ _sum: { amount: 0 } })),
      count: vi.fn(async () => 0),
    },
    wallet: {
      findFirst: vi.fn(async () => ({ id: '11111111-1111-4111-8111-111111111111', name: 'صندوق', currencyCode: 'JOD', isActive: true, country: { minorUnit: 3, timezone: 'Asia/Amman' } })),
      findUnique: vi.fn(async () => ({ id: '11111111-1111-4111-8111-111111111111', currencyCode: 'JOD', openingBalance: 0 })),
    },
    systemSetting: { findUnique: vi.fn(async () => null) },
  };
  const db = { ...tx, $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)) };
  return { world, db, requireContext: vi.fn() };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined, can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: async ({ action }: { action: string }) => void world.audits.push(action) }));

import { POST as recordExpense } from './route';
import { POST as recordMovementDoor } from './wallets/[id]/movements/route';

const W1 = '11111111-1111-4111-8111-111111111111';
const ME = { id: 'u1', companyId: 'c1', name: 'سلوى' };

const asPerson = (id = 'u1') =>
  requireContext.mockResolvedValue({
    user: { ...ME, id }, companyId: 'c1', storeId: 's1', countryId: 'k1',
    country: { id: 'k1', currencyCode: 'JOD', minorUnit: 3, timezone: 'Asia/Amman' },
  });

const PRESS = { title: 'إيجار تجريبي', category: 'OFFICE', amount: 25, expenseDate: '2026-12-10', notes: '', walletId: W1 };
const expense = (over: Row = {}) =>
  recordExpense(new Request('http://x/api/finance', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...PRESS, ...over }) }));

const HAND = { direction: 'OUT', amount: 40, party: 'مورّد', category: 'OTHER', note: 'دفعة نقدية' };
const hand = (over: Row = {}) =>
  recordMovementDoor(new Request('http://x', { method: 'POST', body: JSON.stringify({ ...HAND, ...over }) }), { params: Promise.resolve({ id: W1 }) });

beforeEach(() => {
  vi.useRealTimers();
  world.expenses.length = 0;
  world.movements.length = 0;
  world.calls.length = 0;
  world.audits.length = 0;
  asPerson();
});

describe('«سجّل مصروفاً»: one press is one expense', () => {
  it('the same press arriving twice writes ONE expense of 25 and ONE movement out of the wallet — the second is a 409 with its sentence', async () => {
    const first = await expense();
    expect(first.status).toBe(200);
    const second = await expense();
    expect(second.status).toBe(409);
    const body = await second.json();
    expect(body.code).toBe('DUPLICATE_EXPENSE');
    expect(body.error).toContain('قبل لحظات');
    expect(world.expenses).toHaveLength(1);
    expect(world.movements).toHaveLength(1);
    expect(world.movements[0]).toMatchObject({ direction: 'OUT', amount: 25, category: 'EXPENSE' });
    // The refused press leaves no audit line of its own.
    expect(world.audits.filter((a) => a === 'EXPENSE_RECORDED')).toHaveLength(1);
  });

  it('the wallet row is held BEFORE the twin is looked for — two presses at one instant cannot both pass', async () => {
    await expense();
    expect(world.calls.slice(0, 2)).toEqual(['hold', 'expense.twin']);
  });

  it('a second identical expense after the window is a new expense (the sentence says to wait half a minute)', async () => {
    await expense();
    world.expenses[0].createdAt = new Date(Date.now() - 31_000);
    expect((await expense()).status).toBe(200);
    expect(world.expenses).toHaveLength(2);
    expect(world.movements).toHaveLength(2);
  });

  it('NEGATIVE: anything that makes it another expense is written — another amount, title, type, wallet, person', async () => {
    expect((await expense()).status).toBe(200);
    expect((await expense({ amount: 26 })).status).toBe(200);
    expect((await expense({ title: 'إيجار آخر' })).status).toBe(200);
    expect((await expense({ category: 'MARKETING' })).status).toBe(200);
    asPerson('u2');
    expect((await expense()).status).toBe(200);
    expect(world.expenses).toHaveLength(5);
  });

  it('NEGATIVE: the same title and amount for another typed day (rent of two months) is another expense', async () => {
    expect((await expense({ expenseDate: '2026-11-10' })).status).toBe(200);
    expect((await expense({ expenseDate: '2026-12-10' })).status).toBe(200);
    expect((await expense({ expenseDate: '2026-12-10' })).status).toBe(409);
    expect(world.expenses).toHaveLength(2);
  });

  it('NEGATIVE: a twin that was cancelled is not a twin — the person may record it again at once', async () => {
    await expense();
    world.expenses[0].voidedAt = new Date();
    expect((await expense()).status).toBe(200);
    expect(world.expenses).toHaveLength(2);
  });

  it('NEGATIVE: a press that is refused for another reason does not look for a twin or hold the wallet', async () => {
    expect((await expense({ category: 'NOT_A_TYPE' })).status).toBe(400);
    expect(world.calls).toEqual([]);
  });
});

describe('the hand movement: one press is one movement', () => {
  it('the same press twice writes ONE movement — the second is a 409 with its sentence', async () => {
    const first = await hand();
    expect(first.status).toBe(201);
    const second = await hand();
    expect(second.status).toBe(409);
    expect((await second.json()).code).toBe('DUPLICATE_MOVEMENT');
    expect(world.movements).toHaveLength(1);
    expect(world.audits.filter((a) => a === 'WALLET_MOVEMENT_RECORDED')).toHaveLength(1);
  });

  it('the wallet row is held BEFORE the twin is looked for', async () => {
    await hand();
    expect(world.calls.slice(0, 2)).toEqual(['hold', 'movement.twin']);
  });

  it('after the window, or once the twin was reversed, the same movement is written again', async () => {
    await hand();
    world.movements[0].createdAt = new Date(Date.now() - 31_000);
    expect((await hand()).status).toBe(201);
    world.movements[1].reversedById = 'rev1';
    expect((await hand()).status).toBe(201);
    expect(world.movements).toHaveLength(3);
  });

  it('NEGATIVE: another amount, direction, party, kind or person is another press', async () => {
    expect((await hand()).status).toBe(201);
    expect((await hand({ amount: 41 })).status).toBe(201);
    expect((await hand({ direction: 'IN' })).status).toBe(201);
    expect((await hand({ party: 'مورّد آخر' })).status).toBe(201);
    expect((await hand({ category: 'ADJUSTMENT' })).status).toBe(201);
    asPerson('u2');
    expect((await hand()).status).toBe(201);
    expect(world.movements).toHaveLength(6);
  });

  it('NEGATIVE: the reversing entry of a movement is not its twin — reverse an OUT and enter the right IN at once', async () => {
    await hand();
    // What `reverseMovement` writes: the same party, kind and amount, the other way, pointing back at the original.
    world.movements.push({ id: 'rv1', companyId: 'c1', walletId: W1, direction: 'IN', amount: 40, party: 'مورّد', category: 'OTHER', createdById: 'u1', createdAt: new Date(), reversedById: null, reversalOfId: world.movements[0].id });
    world.movements[0].reversedById = 'rv1';
    expect((await hand({ direction: 'IN' })).status).toBe(201);
  });

  it('NEGATIVE: a refused movement (a typed courier settlement) writes nothing and holds nothing', async () => {
    const refused = await hand({ category: 'COURIER_SETTLEMENT', direction: 'IN' });
    expect(refused.status).toBe(409);
    expect(world.movements).toHaveLength(0);
    expect(world.calls).toEqual([]);
  });
});
