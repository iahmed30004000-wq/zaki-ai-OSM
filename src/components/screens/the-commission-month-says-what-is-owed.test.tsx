// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * F-25 — «عمولات الشهر» ON THE SCREEN (A-070 · A-072 · A-080).
 *
 *   · a refused or failed read of the month's figures is said on its card, in the server's words — never a silent «—»;
 *   · JOD and USD are two figures, each with its own code — never one «20»;
 *   · «صرف» follows `owed` (every month): a person owed only from an earlier month has it, once;
 *   · the two arrows read another month by its key, and the screen never goes past the current month.
 */

const { apiJson, user } = vi.hoisted(() => ({ apiJson: vi.fn(), user: { current: null as unknown } }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a) }));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({ locale: 'ar', isRtl: true, t: {}, currentUser: user.current }),
}));
vi.mock('@/hooks/useIsPhone', () => ({ useIsPhone: () => false }));
vi.mock('@/components/screens/commission/PeriodProgress', () => ({ PeriodProgress: () => null }));
vi.mock('@/components/screens/commission/FairnessPanel', () => ({ FairnessPanel: vi.fn(() => null) }));
vi.mock('@/components/screens/commission/PayoutDialog', () => ({ PayoutDialog: () => null }));
vi.mock('@/components/screens/commission/TeamShareCard', () => ({ TeamShareCard: () => null }));
vi.mock('@/components/settings/AgentCommissionCard', () => ({ AgentCommissionCard: () => null }));
// The live refresh, as the hook does it: once, and again whenever its `key` changes.
vi.mock('@/hooks/useLiveRefresh', () => ({
  useLiveRefresh: (load: () => unknown, options?: { key?: unknown }) => {
    const latest = React.useRef(load);
    latest.current = load;
    React.useEffect(() => {
      void latest.current();
    }, [options?.key]);
  },
}));

import { CommissionSettingsScreen } from './CommissionSettingsScreen';

const RULE = {
  id: 'r1', name: 'قاعدة الشهر', appliesToRole: 'MODERATOR', appliesToUserId: null, appliesToUserName: null,
  type: 'PER_ORDER', value: 2, metric: 'ORDER_DELIVERED', period: 'PER_ORDER', tiers: null, minOrders: null,
  effectiveFrom: '2026-10-01', effectiveTo: null, isActive: true, inForce: true,
};
const THIS_MONTH = new Date().toISOString().slice(0, 7);
const LAST_MONTH = (() => {
  const [y, m] = THIS_MONTH.split('-').map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
})();

let month: unknown;
beforeEach(() => {
  vi.clearAllMocks();
  user.current = { id: 'u1', name: 'موظف', status: 'ACTIVE', role: 'COMPANY_ADMIN', permissions: ['commission.view', 'finance.view', 'finance.create'] };
  month = { totals: [], owed: [], currencyCode: 'JOD', fairness: null };
  apiJson.mockImplementation(async (url: string) => {
    const u = String(url);
    if (u.startsWith('/api/settings/commission')) return { rules: [RULE], noRuleInForce: false };
    if (u.startsWith('/api/finance/commission?')) {
      if (month instanceof Error) throw month;
      return month;
    }
    return {};
  });
});
afterEach(cleanup);

const draw = async () => {
  render(<CommissionSettingsScreen />);
  await screen.findAllByText('قاعدة الشهر');
};
const figures = () => [...document.querySelectorAll('span[dir="ltr"]')].map((s) => s.textContent ?? '');

describe('a refused totals read is shown as refused (A-080)', () => {
  it('the server’s own sentence on the month’s card, with a way to ask again — not «—»', async () => {
    month = new Error('لا تملك صلاحية «عرض المالية» (finance.view). اطلبها من مدير النظام إن كانت من عملك.');
    await draw();
    const said = await screen.findByRole('alert');
    expect(said.textContent).toContain('عرض المالية');
    expect(screen.getByRole('button', { name: 'جرّب مرة ثانية' })).toBeTruthy();
    const card = screen.getByText(/عمولات الشهر الحالي/).closest('section, div[class*="overflow-hidden"]')!;
    expect(card.contains(said)).toBe(true);
    expect([...card.querySelectorAll('p')].map((p) => p.textContent)).not.toContain('—');
    expect(screen.queryByText(/لا عمولات محتسبة هذا الشهر/)).toBeNull();
  });
});

describe('a figure is one currency (A-072)', () => {
  it('10.000 JOD and 10.00 USD owed to one person are two figures, each with its code — never one «20»', async () => {
    month = {
      currencyCode: 'USD', // the viewer stands in another country: the rows keep their own currencies
      fairness: null,
      totals: [
        { userId: 'sara', name: 'سارة', currencyCode: 'JOD', accrued: 0, payable: 10, paid: 0, reversed: 0 },
        { userId: 'sara', name: 'سارة', currencyCode: 'USD', accrued: 0, payable: 10, paid: 0, reversed: 0 },
      ],
      owed: [
        { userId: 'sara', currencyCode: 'JOD', amount: 10 },
        { userId: 'sara', currencyCode: 'USD', amount: 10 },
      ],
    };
    await draw();
    await waitFor(() => expect(figures().some((f) => f.includes('JOD'))).toBe(true));
    const owed = figures().filter((f) => /^10(\.0+)?\s/.test(f));
    expect(owed.some((f) => f.includes('JOD'))).toBe(true);
    expect(owed.some((f) => f.includes('USD'))).toBe(true);
    expect(figures().filter((f) => /^20(\.0+)?(\s|$)/.test(f))).toEqual([]);
    // One person, two currencies: «صرف» once for her on each drawing of the rows (the table and the phone cards), not once per currency.
    const once = screen.getAllByRole('button', { name: 'صرف' }).length;
    cleanup();
    month = { ...(month as object), totals: [(month as { totals: unknown[] }).totals[0]], owed: [{ userId: 'sara', currencyCode: 'JOD', amount: 10 }] };
    await draw();
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'صرف' }).length).toBe(once));
  });
});

describe('«صرف» follows what is owed, not the calendar (A-070)', () => {
  it('owed only from an earlier month: her row says so, and «صرف» is there', async () => {
    month = {
      currencyCode: 'JOD',
      fairness: null,
      totals: [{ userId: 'sara', name: 'سارة', currencyCode: 'JOD', otherMonths: true, accrued: 0, payable: 1, paid: 0, reversed: 0 }],
      owed: [{ userId: 'sara', currencyCode: 'JOD', amount: 1 }],
    };
    await draw();
    expect((await screen.findAllByText('مستحق من أشهر أخرى')).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'صرف' }).length).toBeGreaterThan(0);
  });

  it('NEGATIVE: nothing owed in any month — no «صرف», even with figures this month', async () => {
    month = {
      currencyCode: 'JOD',
      fairness: null,
      totals: [{ userId: 'sara', name: 'سارة', currencyCode: 'JOD', accrued: 5, payable: 0, paid: 4, reversed: 0 }],
      owed: [],
    };
    await draw();
    await waitFor(() => expect(figures().length).toBeGreaterThan(0));
    expect(screen.queryAllByRole('button', { name: 'صرف' })).toHaveLength(0);
  });
});

describe('the month picker (A-070)', () => {
  it('opens on the current month, reads the earlier one by its key, and never goes past the current month', async () => {
    await draw();
    expect(apiJson).toHaveBeenCalledWith(`/api/finance/commission?period=${THIS_MONTH}`);
    expect(screen.getByText(`عمولات الشهر الحالي (${THIS_MONTH})`)).toBeTruthy();
    const next = screen.getByRole('button', { name: 'الشهر التالي' }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'الشهر السابق' }));
    await waitFor(() => expect(apiJson).toHaveBeenCalledWith(`/api/finance/commission?period=${LAST_MONTH}`));
    expect(screen.getByText(`عمولات شهر ${LAST_MONTH}`)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'الشهر التالي' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('five quick presses are ONE read of the month they end on — and the rules are not read again', async () => {
    await draw();
    const back = screen.getByRole('button', { name: 'الشهر السابق' });
    for (let i = 0; i < 5; i++) fireEvent.click(back);
    const [y, m] = THIS_MONTH.split('-').map(Number);
    const fiveBack = new Date(Date.UTC(y, m - 6, 1)).toISOString().slice(0, 7);
    await waitFor(() => expect(apiJson).toHaveBeenCalledWith(`/api/finance/commission?period=${fiveBack}`));
    const months = apiJson.mock.calls.map(([u]) => String(u)).filter((u) => u.startsWith('/api/finance/commission?'));
    expect(months).toEqual([`/api/finance/commission?period=${THIS_MONTH}`, `/api/finance/commission?period=${fiveBack}`]);
    expect(apiJson.mock.calls.filter(([u]) => String(u) === '/api/settings/commission')).toHaveLength(1);
  });

  it('back and forward again within the moment: ONE read of the month it came back to, and the table is filled again', async () => {
    month = {
      currencyCode: 'JOD',
      fairness: null,
      totals: [{ userId: 'sara', name: 'سارة', currencyCode: 'JOD', accrued: 0, payable: 7, paid: 0, reversed: 0 }],
      owed: [{ userId: 'sara', currencyCode: 'JOD', amount: 7 }],
    };
    await draw();
    await screen.findAllByText('سارة');
    const reads = () => apiJson.mock.calls.map(([u]) => String(u)).filter((u) => u.startsWith('/api/finance/commission?'));
    expect(reads()).toEqual([`/api/finance/commission?period=${THIS_MONTH}`]);
    fireEvent.click(screen.getByRole('button', { name: 'الشهر السابق' }));
    fireEvent.click(screen.getByRole('button', { name: 'الشهر التالي' }));
    expect(screen.queryAllByText('سارة')).toHaveLength(0); // the rows left at the first press
    await waitFor(() => expect(reads()).toHaveLength(2));
    expect(reads()).toEqual([`/api/finance/commission?period=${THIS_MONTH}`, `/api/finance/commission?period=${THIS_MONTH}`]);
    expect((await screen.findAllByText('سارة')).length).toBeGreaterThan(0);
  });

  it('another month clears the fairness of the last one at once', async () => {
    const { FairnessPanel } = await import('@/components/screens/commission/FairnessPanel');
    month = { totals: [], owed: [], currencyCode: 'JOD', fairness: { confirmed: [], sourced: [] } };
    await draw();
    await waitFor(() => expect(vi.mocked(FairnessPanel).mock.calls.at(-1)?.[0]).toMatchObject({ data: { confirmed: [] } }));
    fireEvent.click(screen.getByRole('button', { name: 'الشهر السابق' }));
    expect(vi.mocked(FairnessPanel).mock.calls.at(-1)?.[0]).toMatchObject({ data: null });
  });
});
