import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * CANCELLING AN EXPENSE THE ERP WAS TOLD ABOUT (S29) — through the REAL `cancelExpense` and `markExpenseVoided` (the two roads to a cancel meet there), over an in-memory transaction.
 *
 *  · An expense recorded in ON (no local wallet, no movement) is cancelled: marked, and ONE `expense.voided` is staged in the same transaction, with the same ids as the recorded fact.
 *  · A second cancel is refused (`ALREADY_VOID`) and stages nothing — the fact is told once.
 *  · An expense the ERP never heard of (every expense of an OFF country, every old row) is cancelled as today: no outbox row, no extra write.
 *  · The link off: an expense the ERP booked cannot be cancelled (`ERP_LINK_OFF`) — the whole cancel rolls back, nothing marked.
 * ═════════════════════════════════════════════════════════════════
 */
type Row = Record<string, any>;
const h = vi.hoisted(() => {
  const state = { settings: new Map<string, string>(), expenses: [] as Row[], outbox: [] as Row[], told: [] as Row[], writes: [] as string[] };
  const matches = (row: Row, where: Row): boolean =>
    Object.entries(where).every(([k, v]) => (k === 'OR' ? (v as Row[]).some((w) => matches(row, w)) : row[k] === v));
  const tx = {
    systemSetting: { findUnique: async ({ where }: { where: { key: string } }) => (state.settings.has(where.key) ? { value: state.settings.get(where.key) } : null) },
    expense: {
      findFirst: async ({ where }: { where: Row }) => state.expenses.find((e) => matches(e, where)) ?? null,
      updateMany: async ({ where, data }: { where: Row; data: Row }) => {
        const hit = state.expenses.filter((e) => matches(e, where));
        for (const e of hit) { Object.assign(e, data); state.writes.push(`expense.updateMany:${Object.keys(data).join(',')}`); }
        return { count: hit.length };
      },
    },
    store: {
      findFirst: async () => ({ id: 's1', countryId: 'k1', country: { currencyCode: 'JOD', minorUnit: 3, timezone: 'Asia/Amman' } }),
    },
    walletMovement: { findFirst: async () => null },
    // the recorded fact, numbered (`erpOutbox`) or still staged (`erpOutboxPending`): the cancel reads its day from here
    erpOutbox: { findFirst: async ({ where }: { where: Row }) => state.told.find((r) => r.key === where.key && r.numbered) ?? null },
    erpOutboxPending: { findFirst: async ({ where }: { where: Row }) => state.told.find((r) => r.key === where.key && !r.numbered) ?? null },
    $queryRaw: async (_s: TemplateStringsArray, companyId: string, type: string, key: string | null, payload: string) => {
      state.outbox.push({ companyId, type, key, payload: JSON.parse(payload) });
      return [{ id: BigInt(state.outbox.length) }];
    },
    $executeRaw: async () => 0,
  };
  return { state, tx };
});

import { cancelExpense } from '../expense-void';
import { ExpenseRefused, expenseVoidWasAnnounced } from '../wallets';

const S = h.state;
const cancel = (id: string) => cancelExpense(h.tx as never, { companyId: 'c1', storeId: 's1', expenseId: id, reason: 'سُجِّل بالخطأ', userId: 'u1' });
const onExpense = (over: Row = {}): Row => ({
  id: 'x1', companyId: 'c1', storeId: 's1', walletId: null, movementId: null, voidedAt: null, amount: 50, expenseDate: new Date('2026-12-10T00:00:00Z'), notes: 'شهر كانون',
  erpWalletId: 'ew1', erpTypeId: 't1', commissionAmount: 1.5, syncState: 'SENT', ...over,
});

beforeEach(() => {
  S.settings.clear();
  S.settings.set('erp.link:c1', '{"on":true}');
  S.expenses = [onExpense()];
  S.outbox = [];
  S.told = [];
  S.writes = [];
});

describe('an expense the ERP booked', () => {
  it('is cancelled once: marked, and ONE expense.voided staged with the recorded fact’s ids and a key that includes the company', async () => {
    expect(await cancel('x1')).toEqual({ reversalId: null, moneyReturned: false });
    expect(S.expenses[0]).toMatchObject({ syncState: 'VOIDED' });
    expect(S.expenses[0].voidedAt).toBeInstanceOf(Date);
    expect(S.outbox).toHaveLength(1);
    expect(S.outbox[0]).toMatchObject({ companyId: 'c1', type: 'expense.voided', key: 'c1:expense.voided:x1' });
    expect(S.outbox[0].payload).toEqual({
      expense_id: 'x1', store_id: 's1', country_id: 'k1', type_id: 't1', amount: '50.000', currency: 'JOD', wallet_id: 'ew1', commission_amount: '1.500', occurred_on: '2026-12-10', note: null,
    });
  });

  it('a second cancel is refused and tells nothing more', async () => {
    await cancel('x1');
    await expect(cancel('x1')).rejects.toMatchObject({ code: 'ALREADY_VOID' });
    expect(S.outbox).toHaveLength(1);
  });

  it('NEGATIVE: with the link off the cancel is refused (ERP_LINK_OFF) — the ERP would never hear it', async () => {
    S.settings.set('erp.link:c1', '{"on":false}');
    const err = await cancel('x1').catch((e) => e);
    expect(err).toBeInstanceOf(ExpenseRefused);
    expect(err.code).toBe('ERP_LINK_OFF'); // (the in-memory transaction does not roll the mark back; the real one does — the refusal is what aborts it)
    expect(S.outbox).toEqual([]);
  });
});

describe('an expense the ERP never heard of is cancelled exactly as before', () => {
  it('no ERP wallet (an OFF country, an old row): the one mark, no outbox row, no other write', async () => {
    S.expenses = [onExpense({ erpWalletId: null, erpTypeId: null, commissionAmount: null, syncState: null, walletId: null })];
    await cancel('x1');
    expect(S.outbox).toEqual([]);
    expect(S.writes).toEqual(['expense.updateMany:voidedAt,voidReason,voidedById']);
  });

  it('a SHADOW expense saved without ERP fields («NOT_SENT») tells nothing', async () => {
    S.expenses = [onExpense({ erpWalletId: null, erpTypeId: null, syncState: 'NOT_SENT' })];
    await cancel('x1');
    expect(S.outbox).toEqual([]);
  });

  it('another store’s expense is not found, nothing staged', async () => {
    S.expenses = [onExpense({ storeId: 's2' })];
    await expect(cancel('x1')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(S.outbox).toEqual([]);
  });
});

describe('the cancel names the day the recorded fact named', () => {
  it.each([true, false])('whether the recorded fact is numbered (%s) or still staged', async (numbered) => {
    // the stored date would read as 2026-12-10 in the store's zone; the fact told the ERP the 9th, and the cancel repeats it
    S.told = [{ key: 'c1:expense.recorded:x1', numbered, payload: { occurred_on: '2026-12-09' } }];
    await cancel('x1');
    expect(S.outbox[0].payload).toMatchObject({ occurred_on: '2026-12-09' });
  });

  it('an unreadable day in the recorded fact falls back to the stored date', async () => {
    S.told = [{ key: 'c1:expense.recorded:x1', numbered: false, payload: { occurred_on: 'soon' } }];
    await cancel('x1');
    expect(S.outbox[0].payload).toMatchObject({ occurred_on: '2026-12-10' });
  });
});

describe('the audit row of a cancel says whether the ERP was told', () => {
  it('true after an announced cancel, false for an expense the ERP never heard of, false when the row cannot be read', async () => {
    S.expenses = [onExpense()];
    await cancel('x1');
    expect(await expenseVoidWasAnnounced(h.tx as never, 'c1', 'x1')).toBe(true);
    S.expenses = [onExpense({ erpWalletId: null, erpTypeId: null, syncState: 'NOT_SENT' })];
    await cancel('x1');
    expect(await expenseVoidWasAnnounced(h.tx as never, 'c1', 'x1')).toBe(false);
    expect(await expenseVoidWasAnnounced({ expense: { findFirst: async () => { throw new Error('db'); } } } as never, 'c1', 'x1')).toBe(false);
  });
});
