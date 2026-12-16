import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * THE STAFF PAYOUTS ON THE MONEY SWAP (S31) — the REAL doors (commission payout, payslip), the REAL writers (`payCommission`, `paySalary`), the REAL outbox writer, over an in-memory database
 * whose transaction really rolls back.
 *
 *  · ON: the payout row / payslip is saved with the ERP wallet, NO `wallet_movements` row is written, the local wallet is never read, exactly ONE `payout.requested` is staged — in the SAME
 *    transaction. The fact carries the ROLE of the person and never the name: a name planted in the user row and in the note is nowhere in the body that is written.
 *  · The second identical press changes nothing (the entries are PAID / the month has its payslip): still one fact.
 *  · SHADOW: today's writer (the local movement) AND one fact; with no ERP wallet sent it is today's writer alone, the row marked NOT_SENT; a local wallet in another currency is refused.
 *  · A wallet that is not linked to the store, another store's, an inactive one, one in another currency, no wallet at all (ON), the link off (ON): refused with a code, NOTHING written.
 *  · A failure after the row is written leaves neither the row nor the fact.
 *  · (The OFF doors are pinned by the two `*.golden.test.ts` beside the doors and the one in `src/lib`.)
 * ═════════════════════════════════════════════════════════════════
 */

type Row = Record<string, any>;
const h = vi.hoisted(() => {
  const state = {
    settings: new Map<string, string>(),
    users: [] as Row[],
    entries: [] as Row[],
    payouts: [] as Row[],
    payslips: [] as Row[],
    movements: [] as Row[],
    outbox: [] as Row[],
    localWallets: [] as Row[],
    erpWallets: [] as Row[],
    erpLinks: [] as Row[],
    reads: [] as string[],
    userSelects: [] as Row[],
    seq: 0,
    failClaim: false,
    onTx: null as null | (() => void),
  };
  const TABLES = ['entries', 'payouts', 'payslips', 'movements', 'outbox'] as const;
  const match = (r: Row, where: Row) =>
    Object.entries(where).every(([k, v]) => {
      if (k === 'OR' || k === 'AND') return true;
      if (v && typeof v === 'object' && !(v instanceof Date) && 'in' in v) return (v.in as unknown[]).includes(r[k]);
      if (v instanceof Date) return r[k] instanceof Date && r[k].getTime() === v.getTime();
      if (v && typeof v === 'object') return true; // relation / range filters are not needed by these fixtures
      return r[k] === v;
    });
  const setting = async ({ where }: { where: { key: string } }) => (state.settings.has(where.key) ? { value: state.settings.get(where.key) } : null);
  const db: Row = {
    systemSetting: { findUnique: setting },
    commissionEntry: {
      findMany: async ({ where }: { where: Row }) => {
        if (where.status === 'REVERSED') return []; // the deductions of a paid share: none here
        const rows = where.id?.in ? state.entries.filter((e) => where.id.in.includes(e.id) && e.companyId === where.companyId) : state.entries.filter((e) => e.userId === where.userId && !e.payoutId && e.status === 'PAYABLE');
        return rows.map((e) => ({ ...e, reversedBy: null }));
      },
      updateMany: async ({ where, data }: { where: Row; data: Row }) => {
        if (where.OR) return { count: 0 }; // the promotion of what a settlement already made payable: nothing waits here
        if (state.failClaim) return { count: 0 };
        const rows = state.entries.filter((e) => match(e, where) && e.status === where.status && (where.payoutId === null ? !e.payoutId : true));
        for (const r of rows) Object.assign(r, data);
        return { count: rows.length };
      },
    },
    commissionPayout: {
      create: async ({ data }: { data: Row }) => {
        const row = { id: `p${++state.seq}`, ...data };
        state.payouts.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Row }) => Object.assign(state.payouts.find((p) => p.id === where.id)!, data),
    },
    wallet: {
      findFirst: async ({ where }: { where: Row }) => {
        state.reads.push('wallet');
        const w = state.localWallets.find((x) => x.id === where.id && x.isActive);
        return w ? { id: w.id, currencyCode: w.currencyCode, country: { minorUnit: w.minorUnit } } : null;
      },
      findMany: async () => state.localWallets.map((w) => ({ id: w.id, name: w.name, currencyCode: w.currencyCode, country: { minorUnit: w.minorUnit } })),
    },
    walletMovement: {
      create: async ({ data }: { data: Row }) => {
        const row = { id: `m${++state.seq}`, ...data };
        state.movements.push(row);
        return row;
      },
    },
    user: {
      findFirst: async ({ where, select }: { where: Row; select: Row }) => {
        state.userSelects.push(select);
        const u = state.users.find((x) => x.id === where.id && (where.companyId === undefined || x.companyId === where.companyId));
        return u ?? null;
      },
    },
    penalty: { findMany: async () => [], updateMany: async () => ({ count: 0 }) },
    payslip: {
      findFirst: async ({ where }: { where: Row }) => state.payslips.find((p) => match(p, where)) ?? null,
      create: async ({ data }: { data: Row }) => {
        const row = { id: `s${++state.seq}`, ...data };
        state.payslips.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Row }) => Object.assign(state.payslips.find((p) => p.id === where.id)!, data),
    },
    erpWallet: {
      findFirst: async ({ where }: { where: Row }) => state.erpWallets.find((w) => w.companyId === where.companyId && w.id === where.id && (where.isActive === undefined || w.isActive === where.isActive)) ?? null,
      findMany: async ({ where }: { where: Row }) =>
        state.erpWallets
          .filter((w) => w.companyId === where.companyId && where.id.in.includes(w.id) && w.isActive === where.isActive && w.currency === where.currency)
          .map((w) => ({ id: w.id, name: w.name, currency: w.currency, kind: w.kind })), // the select: no company, no flag
    },
    erpWalletStore: {
      findFirst: async ({ where }: { where: Row }) => state.erpLinks.find((l) => l.companyId === where.companyId && l.walletRef === where.walletRef && l.storeId === where.storeId) ?? null,
      findMany: async ({ where }: { where: Row }) => state.erpLinks.filter((l) => l.companyId === where.companyId && l.storeId === where.storeId),
    },
    // the outbox writer's one INSERT: (strings, companyId, type, key, payloadJson)
    $queryRaw: async (_s: TemplateStringsArray, companyId: string, type: string, key: string | null, payload: string) => {
      if (key && state.outbox.some((o) => o.companyId === companyId && o.key === key)) throw new Error('unique violation on the outbox key');
      state.outbox.push({ companyId, type, key, payload: JSON.parse(payload), raw: payload });
      return [{ id: BigInt(state.outbox.length) }];
    },
    $executeRaw: async () => 0,
    $transaction: async (fn: (tx: any) => Promise<unknown>) => {
      state.onTx?.(); // a change that lands between the door's check and the transaction
      const snap = Object.fromEntries(TABLES.map((t) => [t, structuredClone((state as any)[t])]));
      try {
        return await fn(db);
      } catch (e) {
        for (const t of TABLES) (state as any)[t] = snap[t]; // the whole transaction is gone
        throw e;
      }
    },
  };
  return { state, db, logAudit: vi.fn(), requireContext: vi.fn(), requireCompanyTenant: vi.fn(), requirePermission: vi.fn() };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/auth', () => ({ requireCompanyTenant: (...a: unknown[]) => h.requireCompanyTenant(...a) }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => h.requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => h.requirePermission(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/apps/events', () => ({ emitErpPoke: async () => 0 }));

import { POST as commissionPost, GET as commissionGet } from '@/app/api/finance/commission/payout/route';
import { POST as payslipPost, GET as payslipGet } from '@/app/api/payroll/payslip/route';
import { customerKeysIn } from './pii-guard';

const S = h.state;
const U = '11111111-1111-4111-8111-111111111111';
const LOCAL = '22222222-2222-4222-8222-222222222222';
const E1 = '33333333-3333-4333-8333-333333333333';
const E2 = '44444444-4444-4444-8444-444444444444';
const NAME = 'سارة المحاسبة'; // the person's name: it must be nowhere in anything sent
const json = async (r: Response) => (await r.json()) as Row;
const payCommission = (body: Row) => commissionPost(new Request('http://x.test/api/finance/commission/payout', { method: 'POST', body: JSON.stringify({ userId: U, entryIds: [E1, E2], exchangeRate: 1, ...body }) }));
const paySlip = (body: Row) => payslipPost(new Request('http://x.test/api/payroll/payslip', { method: 'POST', body: JSON.stringify({ userId: U, exchangeRate: 1, period: '2026-11', ...body }) }));
const nothingWritten = () => {
  expect(S.payouts).toEqual([]);
  expect(S.payslips).toEqual([]);
  expect(S.movements).toEqual([]);
  expect(S.outbox).toEqual([]);
  expect(S.entries.every((e) => e.status === 'PAYABLE' && !e.payoutId)).toBe(true);
  expect(h.logAudit).not.toHaveBeenCalled();
};

beforeEach(() => {
  vi.clearAllMocks();
  S.settings.clear();
  Object.assign(S, { payouts: [], payslips: [], movements: [], outbox: [], reads: [], userSelects: [], seq: 0, failClaim: false, onTx: null });
  S.users = [{ id: U, companyId: 'c1', name: NAME, role: 'CONFIRMATION_AGENT', roleRef: null, salaryAmount: 500, salaryCurrency: 'JOD', commissionCurrency: 'JOD' }];
  S.entries = [
    { id: E1, companyId: 'c1', userId: U, status: 'PAYABLE', amount: 12.5, currencyCode: 'JOD', payoutId: null },
    { id: E2, companyId: 'c1', userId: U, status: 'PAYABLE', amount: 7.25, currencyCode: 'JOD', payoutId: null },
  ];
  S.localWallets = [
    { id: LOCAL, name: 'الصندوق', currencyCode: 'JOD', minorUnit: 3, isActive: true },
    { id: '55555555-5555-4555-8555-555555555555', name: 'دولار', currencyCode: 'USD', minorUnit: 2, isActive: true },
  ];
  S.erpWallets = [
    { companyId: 'c1', id: 'ew1', name: 'بنك', currency: 'JOD', kind: 'BANK', isActive: true },
    { companyId: 'c1', id: 'ew-usd', name: 'دولار', currency: 'USD', kind: 'CASH', isActive: true },
    { companyId: 'c1', id: 'ew-off', name: 'موقوفة', currency: 'JOD', kind: 'CASH', isActive: false },
    { companyId: 'c1', id: 'ew-other', name: 'متجر تاني', currency: 'JOD', kind: 'CASH', isActive: true },
  ];
  S.erpLinks = [
    { companyId: 'c1', walletRef: 'ew1', storeId: 's1' },
    { companyId: 'c1', walletRef: 'ew-usd', storeId: 's1' },
    { companyId: 'c1', walletRef: 'ew-off', storeId: 's1' },
    { companyId: 'c1', walletRef: 'ew-other', storeId: 's2' },
  ];
  h.requireCompanyTenant.mockResolvedValue({ user: { id: 'boss' }, companyId: 'c1' });
  h.requireContext.mockResolvedValue({
    user: { id: 'boss' }, companyId: 'c1', storeId: 's1', countryId: 'k1',
    country: { id: 'k1', currencyCode: 'JOD', minorUnit: 3, timezone: 'Asia/Amman' },
  });
  h.requirePermission.mockResolvedValue(undefined);
  S.settings.set('erp.link:c1', '{"on":true}');
});

describe('the commission payout — ON: the ERP wallet only', () => {
  beforeEach(() => S.settings.set('erp.money.mode:k1', '{"mode":"ON"}'));

  it('saves the payout with the ERP wallet, claims the entries, writes NO movement, reads NO local wallet, and stages exactly ONE fact — carrying the ROLE, never the name', async () => {
    const res = await payCommission({ erpWalletId: 'ew1', note: `لـ ${NAME}` });
    expect(res.status).toBe(201);
    expect(S.movements).toEqual([]);
    expect(S.reads).not.toContain('wallet');
    expect(S.payouts).toHaveLength(1);
    expect(S.payouts[0]).toMatchObject({ walletId: null, erpWalletId: 'ew1', syncState: 'SENT', amount: 19.75, currencyCode: 'JOD', paidAmount: 19.75, paidCurrency: 'JOD' });
    expect(S.entries.map((e) => [e.status, e.payoutId])).toEqual([['PAID', S.payouts[0].id], ['PAID', S.payouts[0].id]]);
    expect(S.outbox).toHaveLength(1);
    const ev = S.outbox[0];
    expect(ev).toMatchObject({ companyId: 'c1', type: 'payout.requested', key: `c1:payout.requested:${S.payouts[0].id}` });
    expect(ev.payload).toEqual({
      payout_id: S.payouts[0].id, kind: 'COMMISSION', store_id: 's1', wallet_id: 'ew1', amount: '19.750', currency: 'JOD',
      period: expect.stringMatching(/^\d{4}-\d{2}$/), role: 'CONFIRMATION_AGENT',
    });
    // the person's name is nowhere in what was written to the outbox, and no key names a customer
    expect(ev.raw).not.toContain(NAME);
    expect(ev.raw).not.toContain('سارة');
    expect(customerKeysIn(ev.payload)).toEqual([]);
    // …and the name was never even read: the only user read selects the role
    expect(S.userSelects.some((s) => 'name' in s)).toBe(false);
    expect(h.logAudit).toHaveBeenCalledTimes(1);
    expect(h.logAudit.mock.calls[0][0].newData).toMatchObject({ moneyMode: 'ON', erpWalletId: 'ew1', person: U });
    expect(await json(res)).toMatchObject({ payout: { payoutId: S.payouts[0].id, amount: 19.75, paidAmount: 19.75, paidCurrency: 'JOD', entries: 2 } });
  });

  it('the role is the built-in role CODE: a custom role named after a person does not travel — the owner’s free text is never read', async () => {
    S.users[0].roleRef = { name: `مؤكدة ${NAME}` }; // the owner typed a person's name as a custom role's name
    await payCommission({ erpWalletId: 'ew1' });
    expect(S.outbox[0].payload.role).toBe('CONFIRMATION_AGENT');
    expect(S.outbox[0].raw).not.toContain('سارة');
    expect(S.outbox[0].raw).not.toContain('مؤكدة');
    expect(S.userSelects.every((sel) => !('roleRef' in sel) && !('name' in sel))).toBe(true);
  });

  it('the same for a payslip', async () => {
    S.users[0].roleRef = { name: `مؤكدة ${NAME}` };
    await paySlip({ erpWalletId: 'ew1' });
    expect(S.outbox[0].payload.role).toBe('CONFIRMATION_AGENT');
    expect(S.outbox[0].raw).not.toContain('سارة');
  });

  it('a rate: what leaves the ERP wallet is the amount times the typed rate, in the wallet’s currency and its minor unit', async () => {
    S.entries.forEach((e) => (e.currencyCode = 'EGP'));
    S.users[0].commissionCurrency = 'EGP';
    const res = await payCommission({ erpWalletId: 'ew1', exchangeRate: 0.0145 });
    expect(res.status).toBe(201);
    expect(S.payouts[0]).toMatchObject({ amount: 19.75, currencyCode: 'EGP', paidAmount: 0.286, paidCurrency: 'JOD', exchangeRate: 0.0145 });
    expect(S.outbox[0].payload).toMatchObject({ amount: '0.286', currency: 'JOD' });
  });

  it('the second identical press changes nothing: refused, still ONE fact, no movement', async () => {
    expect((await payCommission({ erpWalletId: 'ew1' })).status).toBe(201);
    const again = await payCommission({ erpWalletId: 'ew1' });
    expect(again.status).toBe(400);
    expect((await json(again)).reason).toBe('NOT_PAYABLE');
    expect(S.outbox).toHaveLength(1);
    expect(S.payouts).toHaveLength(1);
    expect(S.movements).toEqual([]);
  });

  it('a claim lost to a concurrent payout rolls the row back — the fact is not written either', async () => {
    S.failClaim = true;
    const res = await payCommission({ erpWalletId: 'ew1' });
    expect(res.status).toBe(400);
    expect(S.payouts).toEqual([]);
    expect(S.outbox).toEqual([]);
  });

  for (const [label, body, status, code] of [
    ['no ERP wallet at all', {}, 400, 'ERP_FIELDS_REQUIRED'],
    ['a wallet of the order system (not an ERP wallet)', { walletId: LOCAL }, 400, 'ERP_FIELDS_REQUIRED'],
    ['an unknown ERP wallet', { erpWalletId: 'nope' }, 404, 'ERP_WALLET_NOT_FOUND'],
    ['an inactive wallet', { erpWalletId: 'ew-off' }, 404, 'ERP_WALLET_NOT_FOUND'],
    ['a wallet not linked to this store (another store’s)', { erpWalletId: 'ew-other' }, 403, 'WALLET_NOT_LINKED_TO_STORE'],
    ['a wallet in another currency than the country’s', { erpWalletId: 'ew-usd' }, 409, 'WALLET_CURRENCY_MISMATCH'],
  ] as const) {
    it(`refuses ${label} with ${code} and writes NOTHING`, async () => {
      const res = await payCommission(body as Row);
      expect(res.status).toBe(status);
      expect((await json(res)).code).toBe(code);
      nothingWritten();
    });
  }

  it('the company link off: refused (409 ERP_LINK_OFF), nothing written — with no local movement the money would leave nowhere', async () => {
    S.settings.set('erp.link:c1', '{"on":false}');
    const res = await payCommission({ erpWalletId: 'ew1' });
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe('ERP_LINK_OFF');
    nothingWritten();
  });

  it('the GET offers only this store’s active ERP wallets in the country’s currency, no balance — and today’s keys beside them', async () => {
    const body = await json(await commissionGet(new Request(`http://x.test/api/finance/commission/payout?userId=${U}`)));
    expect(body.erp).toEqual({ mode: 'ON', currency: 'JOD', minorUnit: 3, wallets: [{ id: 'ew1', name: 'بنك', currency: 'JOD', kind: 'BANK' }] });
    expect(Object.keys(body).sort()).toEqual(['erp', 'owed', 'person', 'wallets']);
  });
});

describe('the commission payout — SHADOW: today’s writer AND the fact', () => {
  beforeEach(() => S.settings.set('erp.money.mode:k1', '{"mode":"SHADOW"}'));

  it('writes the local movement as always, and ONE fact in the same transaction; the row names both wallets', async () => {
    const res = await payCommission({ walletId: LOCAL, erpWalletId: 'ew1' });
    expect(res.status).toBe(201);
    expect(S.movements).toHaveLength(1);
    expect(S.movements[0]).toMatchObject({ walletId: LOCAL, direction: 'OUT', amount: 19.75, currencyCode: 'JOD', category: 'COMMISSION', referenceType: 'COMMISSION_PERIOD', referenceId: S.payouts[0].id });
    expect(S.payouts[0]).toMatchObject({ walletId: LOCAL, erpWalletId: 'ew1', syncState: 'SENT' });
    expect(S.outbox).toHaveLength(1);
    expect(S.outbox[0].payload).toMatchObject({ kind: 'COMMISSION', wallet_id: 'ew1', amount: '19.750', role: 'CONFIRMATION_AGENT' });
    expect(S.outbox[0].raw).not.toContain('سارة');
  });

  it('with no ERP wallet sent it is today’s writer alone: no fact, the row says NOT_SENT', async () => {
    const res = await payCommission({ walletId: LOCAL });
    expect(res.status).toBe(201);
    expect(S.movements).toHaveLength(1);
    expect(S.outbox).toEqual([]);
    expect(S.payouts[0]).toMatchObject({ walletId: LOCAL, syncState: 'NOT_SENT' });
    expect(S.payouts[0].erpWalletId).toBeNull();
  });

  it('the company link off: today’s writer decides, no fact, the row says NOT_SENT', async () => {
    S.settings.set('erp.link:c1', '{"on":false}');
    const res = await payCommission({ walletId: LOCAL, erpWalletId: 'ew1' });
    expect(res.status).toBe(201);
    expect(S.movements).toHaveLength(1);
    expect(S.outbox).toEqual([]);
    expect(S.payouts[0]).toMatchObject({ erpWalletId: 'ew1', syncState: 'NOT_SENT' });
  });

  it('a local wallet in another currency than the ERP wallet is refused — one rate cannot serve two currencies — and nothing is written', async () => {
    const res = await payCommission({ walletId: '55555555-5555-4555-8555-555555555555', erpWalletId: 'ew1', exchangeRate: 1.41 });
    expect(res.status).toBe(400);
    expect((await json(res)).reason).toBe('WALLET_CURRENCY_MISMATCH');
    nothingWritten();
  });

  it('the second identical press changes nothing: still one movement, one fact', async () => {
    await payCommission({ walletId: LOCAL, erpWalletId: 'ew1' });
    expect((await payCommission({ walletId: LOCAL, erpWalletId: 'ew1' })).status).toBe(400);
    expect(S.movements).toHaveLength(1);
    expect(S.outbox).toHaveLength(1);
  });

  it('a wallet not linked to the store is refused even in SHADOW, before anything is written', async () => {
    const res = await payCommission({ walletId: LOCAL, erpWalletId: 'ew-other' });
    expect(res.status).toBe(403);
    nothingWritten();
  });
});

describe('the payslip — ON: the ERP wallet only', () => {
  beforeEach(() => S.settings.set('erp.money.mode:k1', '{"mode":"ON"}'));

  it('saves the payslip with the ERP wallet, writes NO movement, reads NO local wallet, stages exactly ONE fact for the salary month — a role, never the name', async () => {
    const res = await paySlip({ erpWalletId: 'ew1', note: `راتب ${NAME}` });
    expect(res.status).toBe(200);
    expect(S.movements).toEqual([]);
    expect(S.reads).not.toContain('wallet');
    expect(S.payslips).toHaveLength(1);
    expect(S.payslips[0]).toMatchObject({ walletId: null, erpWalletId: 'ew1', syncState: 'SENT', salaryAmount: 500, netAmount: 500, paidAmount: 500, paidCurrency: 'JOD', storeId: 's1' });
    expect(S.outbox).toHaveLength(1);
    expect(S.outbox[0]).toMatchObject({ companyId: 'c1', type: 'payout.requested', key: `c1:payout.requested:${S.payslips[0].id}` });
    expect(S.outbox[0].payload).toEqual({
      payout_id: S.payslips[0].id, kind: 'PAYSLIP', store_id: 's1', wallet_id: 'ew1', amount: '500.000', currency: 'JOD', period: '2026-11', role: 'CONFIRMATION_AGENT',
    });
    expect(S.outbox[0].raw).not.toContain('سارة');
    expect(customerKeysIn(S.outbox[0].payload)).toEqual([]);
    expect(S.userSelects.some((s) => 'name' in s)).toBe(false);
    expect(h.logAudit.mock.calls[0][0].newData).toMatchObject({ moneyMode: 'ON', erpWalletId: 'ew1' });
  });

  it('the second identical press changes nothing: 409 ALREADY_PAID, still ONE fact', async () => {
    expect((await paySlip({ erpWalletId: 'ew1' })).status).toBe(200);
    const again = await paySlip({ erpWalletId: 'ew1' });
    expect(again.status).toBe(409);
    expect((await json(again)).code).toBe('ALREADY_PAID');
    expect(S.outbox).toHaveLength(1);
    expect(S.payslips).toHaveLength(1);
  });

  for (const [label, body, status, code] of [
    ['no ERP wallet at all', {}, 400, 'ERP_FIELDS_REQUIRED'],
    ['an unknown ERP wallet', { erpWalletId: 'nope' }, 404, 'ERP_WALLET_NOT_FOUND'],
    ['an inactive wallet', { erpWalletId: 'ew-off' }, 404, 'ERP_WALLET_NOT_FOUND'],
    ['a wallet not linked to this store', { erpWalletId: 'ew-other' }, 403, 'WALLET_NOT_LINKED_TO_STORE'],
    ['a wallet in another currency than the country’s', { erpWalletId: 'ew-usd' }, 409, 'WALLET_CURRENCY_MISMATCH'],
  ] as const) {
    it(`refuses ${label} with ${code} and writes NOTHING`, async () => {
      const res = await paySlip(body as Row);
      expect(res.status).toBe(status);
      expect((await json(res)).code).toBe(code);
      nothingWritten();
    });
  }

  it('the company link off: refused (409 ERP_LINK_OFF), nothing written', async () => {
    S.settings.set('erp.link:c1', '{"on":false}');
    const res = await paySlip({ erpWalletId: 'ew1' });
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe('ERP_LINK_OFF');
    nothingWritten();
  });

  it('a month that has not begun writes nothing — before the ERP wallet is even asked', async () => {
    const res = await paySlip({ erpWalletId: 'ew1', period: '2099-01' });
    expect(res.status).toBe(400);
    nothingWritten();
  });

  it('the GET offers the ERP wallets beside today’s keys', async () => {
    const body = await json(await payslipGet(new Request(`http://x.test/api/payroll/payslip?userId=${U}`)));
    expect(body.erp).toEqual({ mode: 'ON', currency: 'JOD', minorUnit: 3, wallets: [{ id: 'ew1', name: 'بنك', currency: 'JOD', kind: 'BANK' }] });
    expect(Object.keys(body).sort()).toEqual(['commission', 'erp', 'period', 'preview', 'wallets']);
  });
});

describe('the payslip — SHADOW: today’s writer AND the fact', () => {
  beforeEach(() => S.settings.set('erp.money.mode:k1', '{"mode":"SHADOW"}'));

  it('writes the local movement as always, and ONE fact in the same transaction', async () => {
    const res = await paySlip({ walletId: LOCAL, erpWalletId: 'ew1' });
    expect(res.status).toBe(200);
    expect(S.movements).toHaveLength(1);
    expect(S.movements[0]).toMatchObject({ walletId: LOCAL, direction: 'OUT', amount: 500, currencyCode: 'JOD', referenceType: 'PAYSLIP', referenceId: S.payslips[0].id });
    expect(S.payslips[0]).toMatchObject({ walletId: LOCAL, erpWalletId: 'ew1', syncState: 'SENT' });
    expect(S.outbox).toHaveLength(1);
    expect(S.outbox[0].payload).toMatchObject({ kind: 'PAYSLIP', wallet_id: 'ew1', amount: '500.000', period: '2026-11', role: 'CONFIRMATION_AGENT' });
  });

  it('with no ERP wallet sent it is today’s writer alone: no fact, the row says NOT_SENT', async () => {
    expect((await paySlip({ walletId: LOCAL })).status).toBe(200);
    expect(S.movements).toHaveLength(1);
    expect(S.outbox).toEqual([]);
    expect(S.payslips[0]).toMatchObject({ walletId: LOCAL, syncState: 'NOT_SENT' });
  });

  it('a local wallet in another currency than the ERP wallet is refused, nothing written', async () => {
    const res = await paySlip({ walletId: '55555555-5555-4555-8555-555555555555', erpWalletId: 'ew1' });
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe('WALLET_CURRENCY_MISMATCH');
    nothingWritten();
  });

  it('the second identical press changes nothing', async () => {
    await paySlip({ walletId: LOCAL, erpWalletId: 'ew1' });
    expect((await paySlip({ walletId: LOCAL, erpWalletId: 'ew1' })).status).toBe(409);
    expect(S.movements).toHaveLength(1);
    expect(S.outbox).toHaveLength(1);
  });
});

describe('2nd round of review — which mode a commission payout follows, and what is checked again inside the transaction', () => {
  const placed = (e1: Row, e2: Row = e1) => {
    S.entries[0].order = e1;
    S.entries[1].order = e2;
  };
  beforeEach(() => {
    S.settings.set('erp.money.mode:k1', '{"mode":"ON"}');
    S.settings.set('erp.money.mode:k2', '{"mode":"OFF"}');
  });

  it('entries of the payer’s own ON country and store: paid through the ERP as always', async () => {
    placed({ countryId: 'k1', storeId: 's1' });
    const res = await payCommission({ erpWalletId: 'ew1' });
    expect(res.status).toBe(201);
    expect(S.outbox).toHaveLength(1);
  });

  it('entries in two countries with different modes: refused MIXED_MONEY_MODE, nothing written', async () => {
    placed({ countryId: 'k1', storeId: 's1' }, { countryId: 'k2', storeId: 's9' });
    const res = await payCommission({ erpWalletId: 'ew1' });
    expect(res.status).toBe(409);
    expect(await json(res)).toMatchObject({ code: 'MIXED_MONEY_MODE' });
    nothingWritten();
  });

  it('entries all earned in an OFF country while the payer stands in an ON one: refused, not guessed', async () => {
    placed({ countryId: 'k2', storeId: 's9' });
    const res = await payCommission({ erpWalletId: 'ew1' });
    expect(res.status).toBe(409);
    expect(await json(res)).toMatchObject({ code: 'MIXED_MONEY_MODE' });
    nothingWritten();
  });

  it('entries from another STORE of the ON country: refused (the ERP wallet is linked to the payer’s store)', async () => {
    placed({ countryId: 'k1', storeId: 's2' });
    const res = await payCommission({ erpWalletId: 'ew1' });
    expect(res.status).toBe(409);
    expect(await json(res)).toMatchObject({ code: 'MIXED_MONEY_MODE' });
    nothingWritten();
  });

  it('entries from two stores of the ON country: refused', async () => {
    placed({ countryId: 'k1', storeId: 's1' }, { countryId: 'k1', storeId: 's2' });
    expect((await payCommission({ erpWalletId: 'ew1' })).status).toBe(409);
    nothingWritten();
  });

  it('the payer is in an OFF country but the entries were earned in an ON one: refused, and the old wallet is not touched', async () => {
    S.settings.set('erp.money.mode:k1', '{"mode":"OFF"}');
    S.settings.set('erp.money.mode:k2', '{"mode":"ON"}');
    placed({ countryId: 'k2', storeId: 's9' });
    const res = await payCommission({ walletId: LOCAL });
    expect(res.status).toBe(409);
    expect(await json(res)).toMatchObject({ code: 'MIXED_MONEY_MODE' });
    nothingWritten();
  });

  it('entries earned in OTHER OFF countries while the payer is in an OFF one: today’s door', async () => {
    S.settings.set('erp.money.mode:k1', '{"mode":"OFF"}');
    placed({ countryId: 'k2', storeId: 's9' });
    const res = await payCommission({ walletId: LOCAL });
    expect(res.status).toBe(201);
    expect(S.outbox).toEqual([]);
  });

  it('a request that is not a store’s page any more (the store changed) is NOT paid the old way: the door fails closed', async () => {
    h.requireContext.mockRejectedValue(Object.assign(new Error('The store changed in another window'), { name: 'StoreChanged' }));
    const res = await payCommission({ walletId: LOCAL });
    expect(res.status).toBeGreaterThanOrEqual(400);
    nothingWritten();
  });

  it('an ERP wallet switched off after the door’s check is refused INSIDE the transaction — commission', async () => {
    S.onTx = () => (S.erpWallets.find((w) => w.id === 'ew1')!.isActive = false);
    const res = await payCommission({ erpWalletId: 'ew1' });
    expect(res.status).toBe(400);
    expect(await json(res)).toMatchObject({ reason: 'ERP_WALLET_REFUSED' });
    nothingWritten();
  });

  it('an ERP wallet unlinked from the store after the door’s check is refused inside the transaction — payslip', async () => {
    S.onTx = () => (S.erpLinks.length = 0);
    const res = await paySlip({ erpWalletId: 'ew1' });
    expect(res.status).toBe(409);
    expect(await json(res)).toMatchObject({ code: 'ERP_WALLET_REFUSED' });
    nothingWritten();
  });

  it('outside ON a local wallet is required: a SHADOW payout with none is refused by the door and, if it ever reached the writer, by the writer', async () => {
    S.settings.set('erp.money.mode:k1', '{"mode":"SHADOW"}');
    expect((await payCommission({ erpWalletId: 'ew1' })).status).toBe(400);
    expect((await paySlip({ erpWalletId: 'ew1' })).status).toBe(400);
    nothingWritten();
    const { payCommission: writer, PayoutRefused } = await import('@/lib/commission-payout');
    const plan = { mode: 'SHADOW' as const, walletId: 'ew1', storeId: 's1', currency: 'JOD', minorUnit: 3, timeZone: 'Asia/Amman', announce: true };
    await expect(h.db.$transaction((tx: unknown) => writer(tx as never, { companyId: 'c1', userId: U, entryIds: [E1, E2], exchangeRate: 1, createdById: 'boss', erp: plan }))).rejects.toBeInstanceOf(PayoutRefused);
    nothingWritten();
  });
});
