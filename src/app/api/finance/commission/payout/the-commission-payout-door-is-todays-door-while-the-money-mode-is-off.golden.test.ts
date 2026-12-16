import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * THE COMMISSION PAYOUT DOOR, MONEY MODE OFF — TODAY'S DOOR, PINNED (S31 golden)
 *
 * With the country's money mode OFF (or missing, garbage, unreadable — or no store chosen at all, which this company-level door has always allowed) the door does what it did before S31:
 * `payCommission` is called ONCE in ONE transaction with exactly today's input (no ERP key), one audit row, today's answer; the GET answer holds today's keys and NO `erp` key.
 * Written before the money-mode branch existed; it must keep passing with it.
 * ═════════════════════════════════════════════════════════════════
 */
const h = vi.hoisted(() => {
  const settings = new Map<string, string>();
  const db = {
    user: { findFirst: vi.fn() },
    wallet: { findMany: vi.fn() },
    // read-only, added with the 2nd-round review of S31: the entries' orders say which country's mode a payout follows; entries with no order = the payer's own store and country, as always
    commissionEntry: { findMany: vi.fn(async () => [] as unknown[]) },
    systemSetting: { findUnique: vi.fn(async ({ where }: { where: { key: string } }) => (settings.has(where.key) ? { value: settings.get(where.key) } : null)) },
    $transaction: vi.fn(),
  };
  return { settings, db, requireCompanyTenant: vi.fn(), requireContext: vi.fn(), requirePermission: vi.fn(), payCommission: vi.fn(), owedTo: vi.fn(), logAudit: vi.fn() };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/auth', () => ({ requireCompanyTenant: (...a: unknown[]) => h.requireCompanyTenant(...a) }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => h.requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => h.requirePermission(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/commission-payout', async (orig) => ({
  ...(await orig<typeof import('@/lib/commission-payout')>()),
  payCommission: (...a: unknown[]) => h.payCommission(...a),
  owedTo: (...a: unknown[]) => h.owedTo(...a),
}));

import { GET, POST } from './route';

const U = '11111111-1111-4111-8111-111111111111';
const W = '22222222-2222-4222-8222-222222222222';
const E1 = '33333333-3333-4333-8333-333333333333';
const get = () => GET(new Request(`http://x.test/api/finance/commission/payout?userId=${U}`));
const post = (body: unknown) => POST(new Request('http://x.test/api/finance/commission/payout', { method: 'POST', body: JSON.stringify(body) }));
const TX = { sentinel: 'tx' };

beforeEach(() => {
  vi.clearAllMocks();
  h.settings.clear();
  h.requireCompanyTenant.mockResolvedValue({ user: { id: 'boss' }, companyId: 'c1' });
  h.requireContext.mockResolvedValue({
    user: { id: 'boss' }, companyId: 'c1', storeId: 's1', countryId: 'k1',
    country: { id: 'k1', currencyCode: 'JOD', minorUnit: 3, timezone: 'Asia/Amman' },
  });
  h.requirePermission.mockResolvedValue(undefined);
  h.owedTo.mockResolvedValue([{ currencyCode: 'JOD', amount: 19.75, entries: [E1] }]);
  h.db.user.findFirst.mockResolvedValue({ id: U, name: 'سارة', commissionCurrency: 'JOD' });
  h.db.wallet.findMany.mockResolvedValue([{ id: W, name: 'الدرج', currencyCode: 'JOD', country: { minorUnit: 3 } }]);
  h.db.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(TX));
  h.payCommission.mockResolvedValue({ payoutId: 'p1', amount: 19.75, currencyCode: 'JOD', paidAmount: 19.75, paidCurrency: 'JOD', entries: 1, deducted: { count: 0, amount: 0 } });
});

const MODES = [
  ['no row', null],
  ['OFF', '{"mode":"OFF"}'],
  ['garbage', 'not json'],
  ['an unknown word', '{"mode":"banana"}'],
] as const;

describe('POST — today’s call', () => {
  for (const [label, row] of MODES) {
    it(`mode: ${label}`, async () => {
      if (row !== null) h.settings.set('erp.money.mode:k1', row);
      const res = await post({ userId: U, walletId: W, entryIds: [E1], exchangeRate: 1, note: 'نقداً', erpWalletId: 'ew1' });
      expect(res.status).toBe(201);
      expect(h.db.$transaction).toHaveBeenCalledTimes(1);
      expect(h.payCommission).toHaveBeenCalledTimes(1);
      expect(h.payCommission.mock.calls[0][0]).toBe(TX);
      expect(h.payCommission.mock.calls[0][1]).toStrictEqual({ userId: U, walletId: W, entryIds: [E1], exchangeRate: 1, note: 'نقداً', companyId: 'c1', createdById: 'boss' });
      expect(h.logAudit).toHaveBeenCalledTimes(1);
      expect(h.logAudit.mock.calls[0][0]).toStrictEqual({
        companyId: 'c1', userId: 'boss', action: 'COMMISSION_PAID', entity: 'CommissionPayout', entityId: 'p1',
        newData: { person: U, amount: 19.75, currency: 'JOD', paidAmount: 19.75, paidCurrency: 'JOD', exchangeRate: 1, entries: 1, deducted: { count: 0, amount: 0 } },
      });
      expect(await res.json()).toEqual({ payout: { payoutId: 'p1', amount: 19.75, currencyCode: 'JOD', paidAmount: 19.75, paidCurrency: 'JOD', entries: 1, deducted: { count: 0, amount: 0 } } });
    });
  }

  it('with no store chosen the door is today’s door all the same', async () => {
    h.requireContext.mockRejectedValue(Object.assign(new Error('CONTEXT_REQUIRED'), { name: 'ContextError' }));
    const res = await post({ userId: U, walletId: W, entryIds: [E1], exchangeRate: 1 });
    expect(res.status).toBe(201);
    expect(h.payCommission.mock.calls[0][1]).toStrictEqual({ userId: U, walletId: W, entryIds: [E1], exchangeRate: 1, companyId: 'c1', createdById: 'boss' });
  });

  it('a body without a local wallet is refused as it always was', async () => {
    const res = await post({ userId: U, entryIds: [E1], exchangeRate: 1, erpWalletId: 'ew1' });
    expect(res.status).toBe(400);
    expect(h.payCommission).not.toHaveBeenCalled();
  });
});

describe('GET — today’s keys, and no `erp` key', () => {
  for (const [label, row] of MODES) {
    it(`mode: ${label}`, async () => {
      if (row !== null) h.settings.set('erp.money.mode:k1', row);
      const body = await (await get()).json();
      expect(Object.keys(body).sort()).toEqual(['owed', 'person', 'wallets']);
    });
  }
});
