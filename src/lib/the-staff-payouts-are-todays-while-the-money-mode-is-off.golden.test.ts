import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * THE TWO STAFF PAYOUTS, MONEY MODE OFF — TODAY'S WRITERS, PINNED (S31 golden)
 *
 * `payCommission` (the commission payout) and `paySalary` (the payslip) are the two places where a person is paid out of a wallet. With a country's money mode OFF — and the mode is OFF
 * unless the owner turned it, and anything unreadable is OFF — they must do EXACTLY what they did before S31: the same reads, the same writes in the same order with the same figures,
 * one wallet movement, and NOTHING for the ERP (no outbox row, no mirror read). The route-level twins of this file sit beside the routes.
 *
 * This file was written BEFORE the money-mode branch existed and passes on the code without it; it must keep passing on the code with it.
 * ═════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => {
  const calls: Array<[string, unknown]> = [];
  const rec = (name: string, result: (a: any) => unknown) => async (a: unknown) => {
    calls.push([name, a]);
    return result(a);
  };
  const tx = {
    commissionEntry: {
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    commissionPayout: { create: vi.fn() },
    wallet: { findFirst: vi.fn() },
    walletMovement: { create: vi.fn() },
    user: { findFirst: vi.fn() },
    penalty: { findMany: vi.fn(), updateMany: vi.fn() },
    payslip: { findFirst: vi.fn(), create: vi.fn() },
  };
  return { calls, rec, tx };
});

vi.mock('./db', () => ({ db: h.tx }));

import { payCommission } from './commission-payout';
import { paySalary } from './payroll';

const names = () => h.calls.map(([n]) => n);
const callOf = (name: string, i = 0) => h.calls.filter(([n]) => n === name)[i]?.[1] as any;

beforeEach(() => {
  vi.resetAllMocks();
  h.calls.length = 0;
  const t = h.tx;
  t.wallet.findFirst.mockImplementation(h.rec('wallet.findFirst', () => ({ id: 'w1', currencyCode: 'JOD', country: { minorUnit: 3 } })));
  t.user.findFirst.mockImplementation(
    h.rec('user.findFirst', () => ({ name: 'سارة', salaryAmount: 500, salaryCurrency: 'JOD', commissionCurrency: 'JOD' }))
  );
  t.walletMovement.create.mockImplementation(h.rec('walletMovement.create', () => ({ id: 'm1' })));
  // commission
  t.commissionEntry.findMany.mockImplementation(
    h.rec('commissionEntry.findMany', ({ where }: { where: { status?: string } }) =>
      where.status === 'REVERSED'
        ? []
        : [
            { id: 'e1', userId: 'u1', status: 'PAYABLE', amount: 12.5, currencyCode: 'JOD', payoutId: null, reversedBy: null },
            { id: 'e2', userId: 'u1', status: 'PAYABLE', amount: 7.25, currencyCode: 'JOD', payoutId: null, reversedBy: null },
          ]
    )
  );
  t.commissionEntry.updateMany.mockImplementation(h.rec('commissionEntry.updateMany', () => ({ count: 2 })));
  t.commissionPayout.create.mockImplementation(h.rec('commissionPayout.create', ({ data }: { data: object }) => ({ id: 'p1', ...data })));
  // payslip
  t.penalty.findMany.mockImplementation(h.rec('penalty.findMany', () => []));
  t.penalty.updateMany.mockImplementation(h.rec('penalty.updateMany', () => ({ count: 0 })));
  t.payslip.findFirst.mockImplementation(h.rec('payslip.findFirst', () => null));
  t.payslip.create.mockImplementation(h.rec('payslip.create', () => ({ id: 'slip1' })));
});

describe('payCommission — the same rows, in the same order, with no ERP', () => {
  it('promotes, reads, takes the wallet, writes the payout, claims the entries, writes ONE movement — and nothing else', async () => {
    const r = await payCommission(h.tx as never, {
      companyId: 'c1', userId: 'u1', walletId: 'w1', entryIds: ['e1', 'e2'], exchangeRate: 1, note: 'نقداً', createdById: 'boss',
    });
    expect(names()).toEqual([
      'commissionEntry.updateMany', // promote what is already settled
      'commissionEntry.findMany', // the entries asked for
      'commissionEntry.findMany', // the deductions among them
      'commissionEntry.findMany', // every open deduction of the person
      'wallet.findFirst',
      'commissionPayout.create',
      'commissionEntry.updateMany', // the claim
      'user.findFirst',
      'walletMovement.create',
    ]);
    expect(callOf('commissionPayout.create')).toEqual({
      data: {
        companyId: 'c1', userId: 'u1', walletId: 'w1', amount: 19.75, currencyCode: 'JOD', paidAmount: 19.75, paidCurrency: 'JOD', exchangeRate: 1, note: 'نقداً', createdById: 'boss',
      },
    });
    expect(callOf('commissionEntry.updateMany', 1)).toEqual({
      where: { id: { in: ['e1', 'e2'] }, companyId: 'c1', status: 'PAYABLE', payoutId: null },
      data: { status: 'PAID', payoutId: 'p1' },
    });
    expect(callOf('user.findFirst')).toEqual({ where: { id: 'u1' }, select: { name: true } });
    expect(callOf('walletMovement.create')).toEqual({
      data: {
        companyId: 'c1', walletId: 'w1', direction: 'OUT', amount: 19.75, currencyCode: 'JOD', party: 'سارة', category: 'COMMISSION',
        note: 'صرف عمولة — 2 قيد', referenceType: 'COMMISSION_PERIOD', referenceId: 'p1', createdById: 'boss',
      },
    });
    expect(r).toEqual({ payoutId: 'p1', amount: 19.75, currencyCode: 'JOD', paidAmount: 19.75, paidCurrency: 'JOD', entries: 2, deducted: { count: 0, amount: 0 } });
  });

  it('a payout in another currency than the wallet: the rate is applied to the wallet’s own minor unit and written in the movement’s note', async () => {
    h.tx.wallet.findFirst.mockImplementation(h.rec('wallet.findFirst', () => ({ id: 'w1', currencyCode: 'USD', country: { minorUnit: 2 } })));
    const r = await payCommission(h.tx as never, {
      companyId: 'c1', userId: 'u1', walletId: 'w1', entryIds: ['e1', 'e2'], exchangeRate: 1.41, createdById: 'boss',
    });
    expect(r.paidAmount).toBe(27.85); // 19.75 × 1.41, to the wallet's two decimals
    expect(callOf('walletMovement.create').data).toMatchObject({ amount: 27.85, currencyCode: 'USD', note: 'صرف عمولة — 2 قيد — 19.75 JOD بسعر 1.41' });
    expect(callOf('commissionPayout.create').data).not.toHaveProperty('erpWalletId');
    expect(callOf('commissionPayout.create').data).not.toHaveProperty('syncState');
  });
});

describe('paySalary — the same rows, in the same order, with no ERP', () => {
  const input = {
    companyId: 'c1', storeId: 's1', userId: 'u1', walletId: 'w1',
    periodStart: new Date('2026-11-01T00:00:00Z'), periodEnd: new Date('2026-11-30T00:00:00Z'), exchangeRate: 1, note: null, createdById: 'boss',
  };

  it('previews, checks the wallet, writes the payslip, writes ONE movement — and nothing else', async () => {
    const r = await paySalary(h.tx as never, input);
    expect(names()).toEqual(['user.findFirst', 'penalty.findMany', 'payslip.findFirst', 'wallet.findFirst', 'payslip.create', 'user.findFirst', 'walletMovement.create']);
    expect(callOf('payslip.create')).toEqual({
      data: {
        companyId: 'c1', storeId: 's1', userId: 'u1', periodStart: input.periodStart, periodEnd: input.periodEnd, salaryAmount: 500, currencyCode: 'JOD',
        penaltyTotal: 0, netAmount: 500, carriedOver: 0, walletId: 'w1', paidAmount: 500, paidCurrency: 'JOD', exchangeRate: 1,
        settledAmount: null, settledCurrency: null, settledRate: null, note: null, createdById: 'boss',
      },
    });
    expect(callOf('walletMovement.create')).toEqual({
      data: {
        companyId: 'c1', walletId: 'w1', direction: 'OUT', amount: 500, currencyCode: 'JOD', party: 'سارة', category: 'EXPENSE',
        note: 'راتب 500 JOD', referenceType: 'PAYSLIP', referenceId: 'slip1', createdById: 'boss',
      },
    });
    expect(r).toEqual({
      payslipId: 'slip1', salary: 500, penaltyTotal: 0, net: 500, carriedOver: 0, currencyCode: 'JOD', paidAmount: 500, paidCurrency: 'JOD', appliedUndecided: 0,
    });
  });

  it('a payslip already written for the month is refused before any wallet is read', async () => {
    h.tx.payslip.findFirst.mockImplementation(h.rec('payslip.findFirst', () => ({ id: 'old' })));
    await expect(paySalary(h.tx as never, input)).rejects.toMatchObject({ reason: 'ALREADY_PAID' });
    expect(names()).not.toContain('wallet.findFirst');
    expect(names()).not.toContain('payslip.create');
    expect(names()).not.toContain('walletMovement.create');
  });
});
