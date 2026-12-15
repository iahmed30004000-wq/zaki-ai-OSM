import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * THE EXPENSE DOOR ON THE MONEY SWAP (S29) — the REAL door, the REAL outbox writer, over an in-memory database whose transaction really rolls back.
 *
 *  · ON: the expense is saved with its ERP wallet / type / commission, NO `wallet_movements` row is written, exactly ONE outbox row is staged — in the SAME transaction (a failure
 *    after it leaves neither). The local wallet is not even read.
 *  · SHADOW: today's door (expense + movement) AND the outbox row, in one transaction. Without the ERP fields it is today's door alone, marked «NOT_SENT».
 *  · A wallet not linked to the store, another store's, an inactive one, one in another currency, an unknown/inactive type: refused with a code, NOTHING written.
 *  · The payload is the contract's `expense.recorded`: ids, amounts as text, currency, day — no customer key; a note with a phone number is left out.
 *  · The link off: ON refuses (nothing written); SHADOW saves the old way and marks the row not sent.
 *  · (The OFF door is pinned by `the-expense-door-is-todays-door-while-the-money-mode-is-off.golden.test.ts`.)
 * ═════════════════════════════════════════════════════════════════
 */

type Row = Record<string, any>;
const h = vi.hoisted(() => {
  const state = {
    settings: new Map<string, string>(),
    erpWallets: [] as Row[],
    erpLinks: [] as Row[],
    erpTypes: [] as Row[],
    localWallets: [] as Row[],
    committed: { expenses: [] as Row[], movements: [] as Row[], outbox: [] as Row[] },
    reads: [] as string[],
    failAfterOutbox: false,
    seq: 0,
  };
  const makeTx = () => {
    const staged = { expenses: [] as Row[], movements: [] as Row[], outbox: [] as Row[] };
    const find = (list: Row[], where: Row) => list.find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) ?? null;
    const tx = {
      staged,
      systemSetting: { findUnique: async ({ where }: { where: { key: string } }) => (state.settings.has(where.key) ? { value: state.settings.get(where.key) } : null) },
      expense: {
        create: async ({ data }: { data: Row }) => { const row = { id: `x${++state.seq}`, ...data }; staged.expenses.push(row); return row; },
        update: async ({ where, data }: { where: { id: string }; data: Row }) => { const row = staged.expenses.find((r) => r.id === where.id)!; Object.assign(row, data); return row; },
      },
      walletMovement: { create: async ({ data }: { data: Row }) => { const row = { id: `m${++state.seq}`, ...data }; staged.movements.push(row); return row; } },
      // the outbox writer's one INSERT: (strings, companyId, type, key, payloadJson)
      $queryRaw: async (_s: TemplateStringsArray, companyId: string, type: string, key: string | null, payload: string) => {
        staged.outbox.push({ companyId, type, key, payload: JSON.parse(payload) });
        return [{ id: BigInt(staged.outbox.length) }];
      },
      $executeRaw: async () => 0,
    };
    return tx;
  };
  const db = {
    systemSetting: { findUnique: async ({ where }: { where: { key: string } }) => (state.settings.has(where.key) ? { value: state.settings.get(where.key) } : null) },
    wallet: { findFirst: vi.fn(async () => { state.reads.push('wallet'); return state.localWallets[0] ?? null; }) },
    erpWallet: { findFirst: async ({ where }: { where: Row }) => state.erpWallets.find((w) => w.companyId === where.companyId && w.id === where.id && (where.isActive === undefined || w.isActive === where.isActive)) ?? null },
    erpWalletStore: { findFirst: async ({ where }: { where: Row }) => state.erpLinks.find((l) => l.companyId === where.companyId && l.walletRef === where.walletRef && l.storeId === where.storeId) ?? null },
    erpExpenseType: { findFirst: async ({ where }: { where: Row }) => state.erpTypes.find((t) => t.companyId === where.companyId && t.id === where.id && (where.isActive === undefined || t.isActive === where.isActive)) ?? null },
    $transaction: async (fn: (tx: any) => Promise<unknown>) => {
      const tx = makeTx();
      const out = await fn(tx); // a throw leaves `committed` untouched: the whole transaction is gone
      state.committed.expenses.push(...tx.staged.expenses);
      state.committed.movements.push(...tx.staged.movements);
      state.committed.outbox.push(...tx.staged.outbox);
      return out;
    },
  };
  return { state, db, logAudit: vi.fn(), requireContext: vi.fn(), requirePermission: vi.fn() };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => h.requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => h.requirePermission(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/apps/events', () => ({ emitErpPoke: async () => 0 }));

import { POST } from './route';
import { customerKeysIn } from '@/lib/erp/pii-guard';

const S = h.state;
const post = (body: unknown) => POST(new Request('http://x.test/api/finance', { method: 'POST', body: JSON.stringify(body) }));
const json = async (r: Response) => (await r.json()) as Row;
const base = { title: 'إيجار', category: 'OFFICE', amount: 50, expenseDate: '2026-12-10', notes: 'شهر كانون' };
const erpBody = { erpWalletId: 'ew1', erpTypeId: 't1', commission: 1.5 };
const nothingWritten = () => {
  expect(S.committed.expenses).toEqual([]);
  expect(S.committed.movements).toEqual([]);
  expect(S.committed.outbox).toEqual([]);
  expect(h.logAudit).not.toHaveBeenCalled();
};

beforeEach(() => {
  vi.clearAllMocks();
  S.settings.clear();
  S.committed = { expenses: [], movements: [], outbox: [] };
  S.reads = [];
  S.seq = 0;
  S.localWallets = [{ id: 'w1', name: 'الصندوق', currencyCode: 'JOD' }];
  S.erpWallets = [
    { companyId: 'c1', id: 'ew1', name: 'بنك', currency: 'JOD', isActive: true },
    { companyId: 'c1', id: 'ew-usd', name: 'دولار', currency: 'USD', isActive: true },
    { companyId: 'c1', id: 'ew-off', name: 'موقوفة', currency: 'JOD', isActive: false },
    { companyId: 'c1', id: 'ew-other', name: 'متجر تاني', currency: 'JOD', isActive: true },
  ];
  S.erpLinks = [
    { companyId: 'c1', walletRef: 'ew1', storeId: 's1' },
    { companyId: 'c1', walletRef: 'ew-usd', storeId: 's1' },
    { companyId: 'c1', walletRef: 'ew-off', storeId: 's1' },
    { companyId: 'c1', walletRef: 'ew-other', storeId: 's2' },
  ];
  S.erpTypes = [
    { companyId: 'c1', id: 't1', name: 'إيجار', groupName: 'ثابتة', isActive: true },
    { companyId: 'c1', id: 't-off', name: 'قديم', groupName: 'ثابتة', isActive: false },
  ];
  h.requireContext.mockResolvedValue({
    user: { id: 'u1' }, companyId: 'c1', storeId: 's1', countryId: 'k1',
    country: { id: 'k1', currencyCode: 'JOD', minorUnit: 3, timezone: 'Asia/Amman' },
  });
  h.requirePermission.mockResolvedValue({});
  S.settings.set('erp.link:c1', '{"on":true}');
});

describe('ON — the ERP wallet only', () => {
  beforeEach(() => S.settings.set('erp.money.mode:k1', '{"mode":"ON"}'));

  it('saves the expense with its ERP fields, writes NO wallet movement and exactly ONE outbox row — in the same transaction — and never reads the local wallet', async () => {
    const res = await post({ ...base, ...erpBody });
    expect(res.status).toBe(200);
    expect(S.committed.movements).toEqual([]);
    expect(S.reads).not.toContain('wallet');
    expect(S.committed.expenses).toHaveLength(1);
    expect(S.committed.expenses[0]).toMatchObject({ walletId: null, storeId: 's1', erpWalletId: 'ew1', erpTypeId: 't1', commissionAmount: 1.5, syncState: 'SENT', amount: 50 });
    expect(S.committed.expenses[0]).not.toHaveProperty('movementId');
    expect(S.committed.outbox).toHaveLength(1);
    const ev = S.committed.outbox[0];
    expect(ev).toMatchObject({ companyId: 'c1', type: 'expense.recorded', key: `c1:expense.recorded:${S.committed.expenses[0].id}` });
    expect(ev.payload).toEqual({
      expense_id: S.committed.expenses[0].id, store_id: 's1', country_id: 'k1', type_id: 't1', amount: '50.000', currency: 'JOD', wallet_id: 'ew1',
      commission_amount: '1.500', occurred_on: '2026-12-10', note: 'شهر كانون',
    });
    expect(h.logAudit).toHaveBeenCalledTimes(1);
  });

  it('the commission is optional: none is sent as «0.000», never null (the ERP reads a text)', async () => {
    await post({ ...base, erpWalletId: 'ew1', erpTypeId: 't1' });
    expect(S.committed.outbox[0].payload.commission_amount).toBe('0.000');
    expect(S.committed.expenses[0].commissionAmount).toBeNull();
  });

  it('the fact and the expense are ONE transaction: a failure after the outbox write leaves neither', async () => {
    const real = h.db.$transaction;
    h.db.$transaction = async (fn: (tx: any) => Promise<unknown>) => real(async (tx) => { const out = await fn(tx); throw new Error('boom after the outbox'); void out; });
    try {
      const res = await post({ ...base, ...erpBody });
      expect(res.status).toBeGreaterThanOrEqual(400);
      nothingWritten();
    } finally {
      h.db.$transaction = real;
    }
  });

  it('NEGATIVE: the ERP fields are required — the old wallet alone is refused, nothing written', async () => {
    const res = await post({ ...base, walletId: 'w1' });
    expect(res.status).toBe(400);
    expect((await json(res)).code).toBe('ERP_FIELDS_REQUIRED');
    nothingWritten();
  });

  it('NEGATIVE: the link off refuses (ERP_LINK_OFF) — money may not leave nowhere — and nothing is written', async () => {
    S.settings.set('erp.link:c1', '{"on":false}');
    const res = await post({ ...base, ...erpBody });
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe('ERP_LINK_OFF');
    nothingWritten();
  });

  it('NEGATIVE: the link turned off between the check and the write rolls the expense back too', async () => {
    const real = h.db.systemSetting.findUnique;
    let calls = 0;
    // the door asks the link twice (the check, then the outbox writer inside the transaction): answer «on» the first time, «off» after
    h.db.systemSetting.findUnique = async (a: any) => (a.where.key === 'erp.link:c1' && ++calls > 1 ? { value: '{"on":false}' } : real(a));
    const txOf = h.db.$transaction;
    h.db.$transaction = async (fn: (tx: any) => Promise<unknown>) => txOf(async (tx) => { tx.systemSetting.findUnique = async () => ({ value: '{"on":false}' }); return fn(tx); });
    try {
      const res = await post({ ...base, ...erpBody });
      expect(res.status).toBe(409);
      expect((await json(res)).code).toBe('ERP_LINK_OFF');
      nothingWritten();
    } finally {
      h.db.systemSetting.findUnique = real;
      h.db.$transaction = txOf;
    }
  });
});

describe('the wallet and the type are checked against THIS store — a refusal writes nothing', () => {
  beforeEach(() => S.settings.set('erp.money.mode:k1', '{"mode":"ON"}'));
  const refused = async (body: Row, status: number, code: string) => {
    const res = await post({ ...base, ...body });
    expect(res.status).toBe(status);
    expect((await json(res)).code).toBe(code);
    nothingWritten();
  };

  it('a wallet linked to ANOTHER store', () => refused({ erpWalletId: 'ew-other', erpTypeId: 't1' }, 403, 'WALLET_NOT_LINKED_TO_STORE'));
  it('a wallet that exists but is linked to no store', async () => {
    S.erpWallets.push({ companyId: 'c1', id: 'ew-free', name: 'حرة', currency: 'JOD', isActive: true });
    await refused({ erpWalletId: 'ew-free', erpTypeId: 't1' }, 403, 'WALLET_NOT_LINKED_TO_STORE');
  });
  it('an inactive wallet', () => refused({ erpWalletId: 'ew-off', erpTypeId: 't1' }, 404, 'ERP_WALLET_NOT_FOUND'));
  it('an unknown wallet, and a wallet of another company', async () => {
    await refused({ erpWalletId: 'nope', erpTypeId: 't1' }, 404, 'ERP_WALLET_NOT_FOUND');
    S.erpWallets.push({ companyId: 'c2', id: 'ew-c2', name: 'غريبة', currency: 'JOD', isActive: true });
    S.erpLinks.push({ companyId: 'c2', walletRef: 'ew-c2', storeId: 's1' });
    await refused({ erpWalletId: 'ew-c2', erpTypeId: 't1' }, 404, 'ERP_WALLET_NOT_FOUND');
  });
  it('a wallet in another currency than the store’s (the ERP never guesses a conversion)', () => refused({ erpWalletId: 'ew-usd', erpTypeId: 't1' }, 409, 'WALLET_CURRENCY_MISMATCH'));
  it('an inactive or unknown type', async () => {
    await refused({ erpWalletId: 'ew1', erpTypeId: 't-off' }, 404, 'ERP_TYPE_NOT_FOUND');
    await refused({ erpWalletId: 'ew1', erpTypeId: 'nope' }, 404, 'ERP_TYPE_NOT_FOUND');
  });
  it('half the ERP fields, or a bad commission', async () => {
    await refused({ erpWalletId: 'ew1' }, 400, 'BAD_ERP_FIELDS');
    await refused({ erpTypeId: 't1' }, 400, 'BAD_ERP_FIELDS');
    await refused({ ...erpBody, commission: -1 }, 400, 'BAD_ERP_FIELDS');
    await refused({ ...erpBody, commission: '12abc' }, 400, 'BAD_ERP_FIELDS');
  });
  it('an amount with more digits than the currency has (the ERP would book another figure than the one saved)', () => refused({ ...erpBody, amount: 10.1234 }, 400, 'AMOUNT_TOO_PRECISE'));
});

describe('SHADOW — today’s door, and the ERP fact beside it', () => {
  beforeEach(() => S.settings.set('erp.money.mode:k1', '{"mode":"SHADOW"}'));

  it('writes BOTH: the expense with its movement (the old wallet) and the one outbox row, in one transaction', async () => {
    const res = await post({ ...base, walletId: 'w1', ...erpBody });
    expect(res.status).toBe(200);
    expect(S.committed.expenses).toHaveLength(1);
    expect(S.committed.expenses[0]).toMatchObject({ walletId: 'w1', movementId: S.committed.movements[0].id, erpWalletId: 'ew1', erpTypeId: 't1', syncState: 'SENT' });
    expect(S.committed.movements).toHaveLength(1);
    expect(S.committed.movements[0]).toMatchObject({ walletId: 'w1', direction: 'OUT', amount: 50, referenceType: 'EXPENSE', referenceId: S.committed.expenses[0].id });
    expect(S.committed.outbox).toHaveLength(1);
    expect(S.committed.outbox[0].type).toBe('expense.recorded');
    expect(S.committed.outbox[0].payload.wallet_id).toBe('ew1'); // the ERP's wallet, not the old one
  });

  it('without the ERP fields it is today’s door alone — no outbox row — and the row says it was not sent', async () => {
    const res = await post({ ...base, walletId: 'w1' });
    expect(res.status).toBe(200);
    expect(S.committed.movements).toHaveLength(1);
    expect(S.committed.outbox).toEqual([]);
    expect(S.committed.expenses[0]).toMatchObject({ walletId: 'w1', syncState: 'NOT_SENT' });
    expect(S.committed.expenses[0].erpWalletId).toBeUndefined();
  });

  it('the old wallet is still required and still checked (today’s refusals)', async () => {
    expect((await post({ ...base, ...erpBody })).status).toBe(400);
    S.localWallets = [];
    expect((await post({ ...base, walletId: 'w1', ...erpBody })).status).toBe(404);
    nothingWritten();
  });

  it('a wallet of another store is refused even here — nothing written, the old wallet untouched', async () => {
    const res = await post({ ...base, walletId: 'w1', erpWalletId: 'ew-other', erpTypeId: 't1' });
    expect(res.status).toBe(403);
    nothingWritten();
  });

  it('with the link off the old books still decide: the expense and its movement are saved, nothing is staged, the row says «NOT_SENT»', async () => {
    S.settings.set('erp.link:c1', '{"on":false}');
    const res = await post({ ...base, walletId: 'w1', ...erpBody });
    expect(res.status).toBe(200);
    expect(S.committed.outbox).toEqual([]);
    expect(S.committed.movements).toHaveLength(1);
    expect(S.committed.expenses[0].syncState).toBe('NOT_SENT');
  });
});

describe('the fact carries no customer', () => {
  beforeEach(() => S.settings.set('erp.money.mode:k1', '{"mode":"ON"}'));

  it('every key of the payload is clean (the guard that runs before the INSERT agrees)', async () => {
    await post({ ...base, ...erpBody });
    expect(customerKeysIn(S.committed.outbox[0].payload)).toEqual([]);
    expect(Object.keys(S.committed.outbox[0].payload).sort()).toEqual(
      ['amount', 'commission_amount', 'country_id', 'currency', 'expense_id', 'note', 'occurred_on', 'store_id', 'type_id', 'wallet_id']
    );
  });

  it('a note carrying a phone number (Latin or Arabic digits) or an e-mail is left out of the fact — the expense keeps it', async () => {
    for (const notes of ['اتصل على 0791234567', 'رقم ٠٧٩١٢٣٤٥٦٧', '+962 79 123 4567', 'a@b.co']) {
      S.committed = { expenses: [], movements: [], outbox: [] };
      await post({ ...base, notes, ...erpBody });
      expect(S.committed.outbox[0].payload.note, notes).toBeNull();
      expect(S.committed.expenses[0].notes).toBe(notes);
    }
  });

  it('a plain note travels, a short number (an invoice 123) does not stop it, and an empty one is null', async () => {
    await post({ ...base, notes: 'فاتورة 123', ...erpBody });
    expect(S.committed.outbox[0].payload.note).toBe('فاتورة 123');
    S.committed = { expenses: [], movements: [], outbox: [] };
    await post({ ...base, notes: '  ', ...erpBody });
    expect(S.committed.outbox[0].payload.note).toBeNull();
  });
});
