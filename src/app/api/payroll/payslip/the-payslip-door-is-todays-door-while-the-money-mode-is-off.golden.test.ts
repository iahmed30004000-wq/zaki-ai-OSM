import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * THE PAYSLIP DOOR, MONEY MODE OFF — TODAY'S DOOR, PINNED (S31 golden)
 *
 * With the country's money mode OFF (or missing, or garbage, or unreadable) the door must do what it did before S31: `paySalary` is called ONCE, in ONE transaction, with exactly today's
 * input (no ERP key at all), one audit row, today's answer; the preview's answer holds today's keys and NO `erp` key; any ERP field in the body is ignored. Written before the money-mode
 * branch existed; it must keep passing with it.
 * ═════════════════════════════════════════════════════════════════
 */
const h = vi.hoisted(() => {
  const settings = new Map<string, string>();
  const db = {
    payslip: { findFirst: vi.fn() },
    wallet: { findMany: vi.fn() },
    systemSetting: { findUnique: vi.fn(async ({ where }: { where: { key: string } }) => (settings.has(where.key) ? { value: settings.get(where.key) } : null)) },
    $transaction: vi.fn(),
  };
  return {
    settings, db, requireContext: vi.fn(), requirePermission: vi.fn(), previewPayslip: vi.fn(), paySalary: vi.fn(), owedTo: vi.fn(), logAudit: vi.fn(),
  };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => h.requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => h.requirePermission(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/commission-payout', () => ({ owedTo: (...a: unknown[]) => h.owedTo(...a) }));
vi.mock('@/lib/payroll', async (orig) => ({
  ...(await orig<typeof import('@/lib/payroll')>()),
  previewPayslip: (...a: unknown[]) => h.previewPayslip(...a),
  paySalary: (...a: unknown[]) => h.paySalary(...a),
}));

import { GET, POST } from './route';

const U = '11111111-1111-4111-8111-111111111111';
const W = '22222222-2222-4222-8222-222222222222';
const get = () => GET(new Request(`http://x.test/api/payroll/payslip?userId=${U}`));
const post = (body: unknown) => POST(new Request('http://x.test/api/payroll/payslip', { method: 'POST', body: JSON.stringify(body) }));
const TX = { sentinel: 'tx' };

beforeEach(() => {
  vi.clearAllMocks();
  h.settings.clear();
  h.requireContext.mockResolvedValue({
    user: { id: 'boss' }, companyId: 'c1', storeId: 's1', countryId: 'k1',
    country: { id: 'k1', currencyCode: 'JOD', minorUnit: 3, timezone: 'Asia/Amman' },
  });
  h.requirePermission.mockResolvedValue(undefined);
  h.db.payslip.findFirst.mockResolvedValue(null);
  h.db.wallet.findMany.mockResolvedValue([{ id: W, name: 'الدرج', currencyCode: 'JOD', country: { minorUnit: 3 } }]);
  h.db.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(TX));
  h.previewPayslip.mockResolvedValue({ salary: 500, currencyCode: 'JOD', penaltyTotal: 0, net: 500, carriedOver: 0, penaltyIds: [], undecided: [], otherCurrency: [], converted: null });
  h.owedTo.mockResolvedValue([]);
  h.paySalary.mockResolvedValue({ payslipId: 'slip1', salary: 500, penaltyTotal: 0, net: 500, carriedOver: 0, currencyCode: 'JOD', paidAmount: 500, paidCurrency: 'JOD', appliedUndecided: 0 });
});

const MODES = [
  ['no row', null],
  ['OFF', '{"mode":"OFF"}'],
  ['garbage', 'not json'],
  ['an unknown word', '{"mode":"banana"}'],
  ['a lower-case word', '{"mode":"on"}'],
] as const;

describe('POST — today’s call, whatever the mode row says while it does not say SHADOW or ON', () => {
  for (const [label, row] of MODES) {
    it(`mode: ${label}`, async () => {
      if (row !== null) h.settings.set('erp.money.mode:k1', row);
      const res = await post({ userId: U, walletId: W, exchangeRate: 1.25, period: '2026-11', note: 'نقداً', erpWalletId: 'ew1' });
      expect(res.status).toBe(200);
      expect(h.db.$transaction).toHaveBeenCalledTimes(1);
      expect(h.paySalary).toHaveBeenCalledTimes(1);
      expect(h.paySalary.mock.calls[0][0]).toBe(TX);
      expect(h.paySalary.mock.calls[0][1]).toStrictEqual({
        companyId: 'c1', storeId: 's1', userId: U, walletId: W, periodStart: new Date(Date.UTC(2026, 10, 1)), periodEnd: new Date(Date.UTC(2026, 10, 30)),
        exchangeRate: 1.25, convert: null, note: 'نقداً', createdById: 'boss',
      });
      expect(h.logAudit).toHaveBeenCalledTimes(1);
      expect(h.logAudit.mock.calls[0][0]).toMatchObject({ companyId: 'c1', userId: 'boss', action: 'SALARY_PAID', entity: 'Payslip', entityId: 'slip1' });
      expect(Object.keys(h.logAudit.mock.calls[0][0].newData).sort()).toEqual(
        ['appliedUndecided', 'carriedOver', 'currency', 'employeeId', 'net', 'paid', 'paidCurrency', 'penalties', 'rate', 'salary']
      );
      expect(await res.json()).toEqual({
        result: { payslipId: 'slip1', salary: 500, penaltyTotal: 0, net: 500, carriedOver: 0, currencyCode: 'JOD', paidAmount: 500, paidCurrency: 'JOD', appliedUndecided: 0 },
      });
    });
  }

  it('a body without a local wallet is refused as it always was (the id is required)', async () => {
    const res = await post({ userId: U, exchangeRate: 1, erpWalletId: 'ew1' });
    expect(res.status).toBe(400);
    expect(h.paySalary).not.toHaveBeenCalled();
    expect(h.db.$transaction).not.toHaveBeenCalled();
  });
});

describe('GET — today’s keys, and no `erp` key', () => {
  for (const [label, row] of MODES) {
    it(`mode: ${label}`, async () => {
      if (row !== null) h.settings.set('erp.money.mode:k1', row);
      const body = await (await get()).json();
      expect(Object.keys(body).sort()).toEqual(['commission', 'period', 'preview', 'wallets']);
      expect(body.wallets).toEqual([{ id: W, name: 'الدرج', currencyCode: 'JOD', country: { minorUnit: 3 } }]);
    });
  }
});
