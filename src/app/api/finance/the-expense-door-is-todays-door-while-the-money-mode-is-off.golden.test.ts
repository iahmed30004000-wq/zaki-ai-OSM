import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * THE EXPENSE DOOR, MONEY MODE OFF — TODAY'S DOOR, PINNED (S29 golden)
 *
 * A country's money mode (`erp.money.mode:<countryId>`) is OFF unless the owner turned it, and anything that cannot be read is OFF too. With it OFF the door must do EXACTLY what it did
 * before S29: the same rows, in the same order, with the same figures, one audit row, the same answer — and NOTHING for the ERP (no outbox row, no mirror read). This file was written BEFORE the
 * money-mode branch existed and passes on the code without it; it must keep passing on the code with it.
 *
 * The transaction handed to the door has only the three writes today's door makes: any other write (an outbox insert, a second movement) is a TypeError and the test fails.
 * ═════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => {
  const writes: Array<[string, unknown]> = [];
  const tx = {
    expense: {
      create: vi.fn(async (a: unknown) => { writes.push(['expense.create', a]); return { id: 'x1', ...(a as { data: object }).data }; }),
      update: vi.fn(async (a: unknown) => { writes.push(['expense.update', a]); return { id: 'x1', movementId: 'm1' }; }),
      findFirst: vi.fn(async () => null), // A-078: the twin look-up of `press-twin.ts` finds none (a read: nothing is written)
    },
    walletMovement: {
      create: vi.fn(async (a: unknown) => { writes.push(['walletMovement.create', a]); return { id: 'm1' }; }),
    },
    $queryRaw: vi.fn(async () => []), // A-078: the wallet row is held (a read: nothing is written)
  };
  const settings = new Map<string, string>();
  const db = {
    wallet: { findFirst: vi.fn(async () => ({ id: 'w1', name: 'الصندوق', currencyCode: 'JOD' })) },
    systemSetting: { findUnique: vi.fn(async ({ where }: { where: { key: string } }) => (settings.has(where.key) ? { value: settings.get(where.key) } : null)) },
    $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
  };
  return { writes, tx, db, settings, logAudit: vi.fn(), requireContext: vi.fn(), requirePermission: vi.fn(), cancelExpense: vi.fn(), TX0: { sentinel: 'tx' } };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => h.requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => h.requirePermission(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/expense-void', () => ({ cancelExpense: (...a: unknown[]) => h.cancelExpense(...a) }));

import { PATCH, POST } from './route';

const post = (body: unknown) => POST(new Request('http://x.test/api/finance', { method: 'POST', body: JSON.stringify(body) }));
const patch = (body: unknown) => PATCH(new Request('http://x.test/api/finance', { method: 'PATCH', body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  h.writes.length = 0;
  h.settings.clear();
  h.requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1', countryId: 'k1', country: { id: 'k1', currencyCode: 'JOD', timezone: 'Asia/Amman' } });
  h.requirePermission.mockResolvedValue({});
  h.cancelExpense.mockResolvedValue({ reversalId: 'r1', moneyReturned: true });
});

const body = { title: ' إيجار ', category: 'OFFICE', amount: 50, expenseDate: '2026-12-10', notes: ' شهر كانون ', walletId: 'w1' };

describe('POST — the same rows, in the same order, whatever the mode row says while it does not say SHADOW or ON', () => {
  for (const [label, row] of [
    ['no row', null],
    ['OFF', '{"mode":"OFF"}'],
    ['garbage', 'not json'],
    ['an unknown word', '{"mode":"banana"}'],
    ['a lower-case word', '{"mode":"on"}'],
    ['an array', '[]'],
  ] as const) {
    it(`mode: ${label}`, async () => {
      if (row !== null) h.settings.set('erp.money.mode:k1', row);
      const res = await post(body);
      expect(res.status).toBe(200);
      expect(h.writes.map(([k]) => k)).toEqual(['expense.create', 'walletMovement.create', 'expense.update']);
      expect(h.writes[0][1]).toEqual({
        data: { companyId: 'c1', title: 'إيجار', category: 'OFFICE', amount: 50, expenseDate: new Date('2026-12-10'), notes: 'شهر كانون', walletId: 'w1', storeId: 's1', createdById: 'u1' },
      });
      expect(h.writes[1][1]).toEqual({
        data: {
          companyId: 'c1', walletId: 'w1', direction: 'OUT', amount: 50, currencyCode: 'JOD', party: 'إيجار', category: 'EXPENSE',
          note: 'شهر كانون', referenceType: 'EXPENSE', referenceId: 'x1', createdById: 'u1',
        },
      });
      expect(h.writes[2][1]).toEqual({ where: { id: 'x1' }, data: { movementId: 'm1' } });
      expect(h.logAudit).toHaveBeenCalledTimes(1);
      expect(h.logAudit.mock.calls[0][0]).toMatchObject({ companyId: 'c1', userId: 'u1', action: 'EXPENSE_RECORDED', entity: 'Expense', entityId: 'x1' });
      expect(await res.json()).toEqual({ success: true, expense: { id: 'x1', movementId: 'm1' } });
    });
  }

  it('the refusals are today’s: no wallet → 400 «اختر المحفظة…», an unknown wallet → 404, nothing written', async () => {
    const noWallet = await post({ ...body, walletId: undefined });
    expect(noWallet.status).toBe(400);
    expect((await noWallet.json()).error).toBe('اختر المحفظة التي خرج منها المال');
    h.db.wallet.findFirst.mockResolvedValueOnce(null as never);
    const unknown = await post(body);
    expect(unknown.status).toBe(404);
    expect((await unknown.json()).error).toBe('المحفظة غير موجودة أو موقوفة');
    expect(h.writes).toEqual([]);
    expect(h.logAudit).not.toHaveBeenCalled();
  });

  it('ERP fields in the body are ignored while the mode is OFF: the row carries none of them', async () => {
    await post({ ...body, erpWalletId: 'ew1', erpTypeId: 't1', commission: 3 });
    const data = (h.writes[0][1] as { data: Record<string, unknown> }).data;
    for (const k of ['erpWalletId', 'erpTypeId', 'commissionAmount', 'syncState']) expect(data).not.toHaveProperty(k);
  });
});

describe('PATCH — the cancel is today’s: the same one call in one transaction, one audit row, no ERP', () => {
  it('cancels through cancelExpense inside the transaction and answers what it said', async () => {
    const res = await patch({ expenseId: 'e1', reason: 'سُجِّل بالخطأ' });
    expect(res.status).toBe(200);
    expect(h.cancelExpense).toHaveBeenCalledTimes(1);
    expect(h.cancelExpense.mock.calls[0][1]).toEqual({ companyId: 'c1', storeId: 's1', expenseId: 'e1', reason: 'سُجِّل بالخطأ', userId: 'u1' });
    expect(h.logAudit).toHaveBeenCalledTimes(1);
    expect(h.logAudit.mock.calls[0][0]).toMatchObject({
      companyId: 'c1', userId: 'u1', action: 'EXPENSE_VOIDED', entity: 'Expense', entityId: 'e1', newData: { reason: 'سُجِّل بالخطأ', moneyReturned: true, reversalId: 'r1' },
    });
    expect(await res.json()).toEqual({ success: true, reversalId: 'r1', moneyReturned: true });
    expect(h.writes).toEqual([]); // the cancel itself is mocked: nothing else wrote
  });
});
