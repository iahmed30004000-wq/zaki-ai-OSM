// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, configure, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';

/**
 * «قيد عكسي» ON MONEY THAT HAS AN OWNER — THE DIALOG SAYS WHAT IT LEAVES (F-27, A-074, the owner's open decision D-20 «ج»).
 *
 * A hand collection, a statement receipt, a payslip and a commission payout are each the money of a row the reversal leaves as it was.
 * The dialog asks the door what the movement belongs to (`movements/owner`) and says, before the press, the warning in the owner's own
 * numbers and the right way back. A movement with no reference asks nothing and says nothing new. With the company switch ON the door
 * would refuse it, so the dialog says so and does not offer the press.
 */

configure({ asyncUtilTimeout: 5000 });

const { api, answers } = vi.hoisted(() => ({ api: vi.fn(), answers: new Map<string, unknown>() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/finance/wallets',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/link', () => ({ default: ({ children }: { children: React.ReactNode }) => <span>{children}</span> }));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({ currentUser: { id: 'u1', status: 'ACTIVE', role: 'CUSTOM', permissions: ['finance.cashbox_view', 'finance.cashbox'] } }),
}));
vi.mock('@/components/ui/Confirm', () => ({ useConfirm: () => vi.fn(async () => true), useAsk: () => async () => null, useTell: () => vi.fn() }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ show: vi.fn(), push: vi.fn(), failed: vi.fn() }) }));
vi.mock('@/hooks/useMayOpen', () => ({ useMayOpen: () => () => true }));

import { WalletsScreen } from './WalletsScreen';
import { OWNER_FIX_AR, REVERSAL_HAS_OWNER_AR, SWITCH_ON_NOTE_AR, ownerWarningAr, type MovementOwner } from '@/lib/reversal-owner';

const WALLET = {
  id: 'w1', name: 'الصندوق', currencyCode: 'JOD', isActive: true, opening: 0, in: 0, out: 0, balance: 0,
  movements: 5, country: { id: 'c1', name: 'الأردن' }, openingCount: null,
};
const move = (over: Record<string, unknown>) => ({
  direction: 'IN', party: 'x', category: 'COURIER_SETTLEMENT', amount: 10, createdAt: '2026-12-16T09:00:00.000Z', isReversal: false, wasReversed: false,
  referenceType: null, referenceId: null, ...over,
});

/** The owners, with real numbers — the words are the server's (`reversal-owner.ts`), the screen prints them as they come. */
const OWNERS: Array<[string, string, MovementOwner]> = [
  ['ملاحظة التحصيل', 'm-coll', { kind: 'MANUAL_COLLECTION', orderNumbers: ['JO-1001', 'JO-1002', 'JO-1003'] }],
  ['ملاحظة الكشف', 'm-stat', { kind: 'STATEMENT', reference: 'ST-77', matchingClosed: true }],
  ['ملاحظة الراتب', 'm-slip', { kind: 'PAYSLIP', periodStart: '2026-11-01', periodEnd: '2026-11-30' }],
  ['ملاحظة العمولة', 'm-pay', { kind: 'COMMISSION_PERIOD', entries: 2 }],
];
const MOVES = [
  move({ id: 'm-coll', amount: 72, note: 'ملاحظة التحصيل', referenceType: 'MANUAL_COLLECTION', referenceId: 'o1' }),
  move({ id: 'm-stat', amount: 310.5, note: 'ملاحظة الكشف', referenceType: 'STATEMENT', referenceId: 'st1' }),
  move({ id: 'm-slip', direction: 'OUT', amount: 400, category: 'EXPENSE', note: 'ملاحظة الراتب', referenceType: 'PAYSLIP', referenceId: 'ps1' }),
  move({ id: 'm-pay', direction: 'OUT', amount: 25, category: 'COMMISSION', note: 'ملاحظة العمولة', referenceType: 'COMMISSION_PERIOD', referenceId: 'po1' }),
  move({ id: 'm-plain', category: 'ADJUSTMENT', note: 'ملاحظة يدوية' }),
];

let switchOn: boolean;
beforeEach(() => {
  vi.clearAllMocks();
  switchOn = false;
  answers.clear();
  for (const [, movementId, owner] of OWNERS) {
    answers.set(movementId, { owner: { kind: owner.kind, warningAr: ownerWarningAr(owner), fixAr: OWNER_FIX_AR[owner.kind] } });
  }
  api.mockImplementation(async (url: string, init?: { method?: string; body?: string }) => {
    if (init?.method === 'PATCH') return { reversal: { id: 'rev-1' } };
    const u = String(url);
    if (u.includes('/movements/owner')) {
      const movementId = new URL(u, 'http://x').searchParams.get('movementId')!;
      const a = answers.get(movementId) as { owner: { kind: keyof typeof REVERSAL_HAS_OWNER_AR } } | undefined;
      if (!a) return { owner: null, refusedAr: null };
      return { ...a, refusedAr: switchOn ? REVERSAL_HAS_OWNER_AR[a.owner.kind] : null };
    }
    if (u.includes('/movements')) return { movements: MOVES };
    if (u.startsWith('/api/finance/wallets')) return { wallets: [WALLET] };
    return {};
  });
});
afterEach(cleanup);

const dialogFor = async (note: string) => {
  render(<WalletsScreen />);
  const row = (await screen.findAllByText(note))[0].closest('tr') as HTMLElement;
  fireEvent.click(within(row).getByRole('button', { name: /قيد عكسي/ }));
  return within(await screen.findByRole('dialog', { name: 'قيد عكسي' }));
};
const ownerReads = () => api.mock.calls.map((c) => String(c[0])).filter((u) => u.includes('/movements/owner'));

describe('switch OFF — the reversal is allowed, and the dialog says what it leaves', () => {
  it.each(OWNERS)('%s: the warning in the owner’s own numbers, and the right way back', async (note, movementId, owner) => {
    const dialog = await dialogFor(note);
    expect((await dialog.findByTestId('reversal-owner-warning')).textContent).toBe(ownerWarningAr(owner));
    expect(dialog.getByTestId('reversal-owner-fix').textContent).toBe(OWNER_FIX_AR[owner.kind]);
    expect(dialog.queryByTestId('reversal-owner-refused')).toBeNull();
    expect((dialog.getByRole('button', { name: 'تسجيل القيد العكسي' }) as HTMLButtonElement).disabled).toBe(false);
    expect(ownerReads()).toEqual([`/api/finance/wallets/w1/movements/owner?movementId=${movementId}`]);
  });

  it('the hand collection names its three orders and says they stay settled with no door to collect them again', async () => {
    const dialog = await dialogFor('ملاحظة التحصيل');
    const text = (await dialog.findByTestId('reversal-owner-warning')).textContent ?? '';
    expect(text).toContain('3 طلبات (#JO-1001 · #JO-1002 · #JO-1003)');
    expect(text).toContain('الطلبات بتضل «مسوّاة»');
    expect(text).toContain('ما في باب بيحصّلها مرة تانية');
  });

  it('NEGATIVE: a movement with no owner asks nothing and says nothing new', async () => {
    const dialog = await dialogFor('ملاحظة يدوية');
    expect(dialog.getByText(/القيد الأصلي لا يُحذف ولا يُعدَّل/)).toBeTruthy();
    expect(dialog.queryByTestId('reversal-owner-warning')).toBeNull();
    expect(dialog.queryByTestId('reversal-owner-fix')).toBeNull();
    expect(ownerReads()).toEqual([]);
  });

  it('the press still goes out as it always did', async () => {
    const dialog = await dialogFor('ملاحظة التحصيل');
    await dialog.findByTestId('reversal-owner-warning');
    fireEvent.change(dialog.getByRole('textbox'), { target: { value: 'سُجّلت بالغلط' } });
    fireEvent.click(dialog.getByRole('button', { name: 'تسجيل القيد العكسي' }));
    expect(await screen.findByText('سُجِّل القيد العكسي — القيد الأصلي باقٍ كما هو')).toBeTruthy();
    const patch = api.mock.calls.find((c) => (c[1] as { method?: string } | undefined)?.method === 'PATCH')!;
    expect(JSON.parse(String((patch[1] as { body: string }).body))).toEqual({ movementId: 'm-coll', reason: 'سُجّلت بالغلط' });
  });
});

describe('switch ON — the door would refuse it', () => {
  it.each(OWNERS)('%s: the dialog says the switch refuses it, and the press is not offered', async (note) => {
    switchOn = true;
    const dialog = await dialogFor(note);
    expect((await dialog.findByTestId('reversal-owner-refused')).textContent).toBe(SWITCH_ON_NOTE_AR);
    expect(dialog.getByTestId('reversal-owner-fix')).toBeTruthy();
    expect((dialog.getByRole('button', { name: 'تسجيل القيد العكسي' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('NEGATIVE: a movement with no owner is still offered', async () => {
    switchOn = true;
    const dialog = await dialogFor('ملاحظة يدوية');
    expect(dialog.queryByTestId('reversal-owner-refused')).toBeNull();
    expect((dialog.getByRole('button', { name: 'تسجيل القيد العكسي' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('the press waits for the owner', () => {
  it('is not offered while the answer is on its way, so the warning is always seen first', async () => {
    let answer: (v: unknown) => void = () => undefined;
    const base = api.getMockImplementation()!;
    api.mockImplementation(async (url: string, init?: { method?: string; body?: string }) =>
      String(url).includes('/movements/owner') ? new Promise((r) => (answer = r)) : base(url, init)
    );
    const dialog = await dialogFor('ملاحظة التحصيل');
    const press = () => dialog.getByRole('button', { name: 'تسجيل القيد العكسي' }) as HTMLButtonElement;
    expect(press().disabled).toBe(true);
    expect(dialog.queryByTestId('reversal-owner-warning')).toBeNull();
    const owner = OWNERS[0][2];
    answer({ owner: { kind: owner.kind, warningAr: ownerWarningAr(owner), fixAr: OWNER_FIX_AR[owner.kind] }, refusedAr: null });
    expect(await dialog.findByTestId('reversal-owner-warning')).toBeTruthy();
    expect(press().disabled).toBe(false);
  });

  it('a door that does not answer: the press is offered, with a line saying the owner was not read', async () => {
    api.mockImplementation(async (url: string) => {
      const u = String(url);
      if (u.includes('/movements/owner')) throw new Error('down');
      if (u.includes('/movements')) return { movements: MOVES };
      if (u.startsWith('/api/finance/wallets')) return { wallets: [WALLET] };
      return {};
    });
    const dialog = await dialogFor('ملاحظة التحصيل');
    expect((await dialog.findByTestId('reversal-owner-unread')).textContent).toContain('ما قدرنا نقرأ صاحب الحركة');
    expect(dialog.queryByTestId('reversal-owner-warning')).toBeNull();
    expect((dialog.getByRole('button', { name: 'تسجيل القيد العكسي' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('NEGATIVE: a movement with no owner never waits and never says the line', async () => {
    const dialog = await dialogFor('ملاحظة يدوية');
    expect((dialog.getByRole('button', { name: 'تسجيل القيد العكسي' }) as HTMLButtonElement).disabled).toBe(false);
    expect(dialog.queryByTestId('reversal-owner-unread')).toBeNull();
  });
});
