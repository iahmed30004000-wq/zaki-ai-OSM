// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * S31 — THE TWO PAYOUT PICKERS FOLLOW THE COUNTRY'S MONEY MODE.
 *
 * OFF: the answer carries no `erp` key, the dialogs list the order system's wallets and post exactly what they always posted.
 * SHADOW: the old wallet as always, plus an optional ERP wallet beside it (both ids posted).
 * ON: only the store's linked ERP wallets are listed and only `erpWalletId` is posted — no local wallet id exists in the body.
 */
const { api, toast } = vi.hoisted(() => ({ api: vi.fn(), toast: { done: vi.fn(), warn: vi.fn(), failed: vi.fn() } }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a) }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => toast }));

import { PayoutDialog } from './PayoutDialog';
import { UserSalary } from '../users/UserSalary';

const LOCAL = { id: 'w1', name: 'الصندوق', currencyCode: 'USD', country: { minorUnit: 2 } };
const ERP = { mode: 'ON' as const, currency: 'USD', minorUnit: 2, wallets: [{ id: 'e1', name: 'محفظة الإدارة', currency: 'USD' }, { id: 'e2', name: 'محفظة ثانية', currency: 'USD' }] };

const commission = (erp?: unknown) => ({ owed: [{ currencyCode: 'USD', amount: 10, entries: ['en1'] }], wallets: [LOCAL], ...(erp ? { erp } : {}) });
const slip = (erp?: unknown) => ({
  period: { start: '2026-10-01T00:00:00Z', end: '2026-10-31T00:00:00Z', paid: null },
  preview: { salary: 300, currencyCode: 'USD', penaltyTotal: 0, net: 300, carriedOver: 0, penaltyIds: [], undecided: [], otherCurrency: [], converted: null },
  commission: [],
  wallets: [LOCAL],
  ...(erp ? { erp } : {}),
});
const posts = () => api.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'POST');
const body = () => JSON.parse(String((posts()[0][1] as RequestInit).body));
const optionsOf = (el: HTMLElement) => within(el).getAllByRole('option').map((o) => o.textContent);

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('the commission payout dialog', () => {
  const open = async (answer: unknown) => {
    api.mockImplementation(async (_u: string, init?: RequestInit) => (init?.method === 'POST' ? {} : answer));
    render(<PayoutDialog userId="u1" userName="موظف" onClose={() => {}} onPaid={() => {}} />);
    await screen.findByText('تُصرف من محفظة', { exact: false });
  };

  it('OFF: lists the order system wallets and posts today’s body (no ERP key)', async () => {
    await open(commission());
    const select = screen.getAllByRole('combobox')[0];
    expect(optionsOf(select)).toEqual(['— اختر المحفظة —', 'الصندوق (USD)']);
    fireEvent.change(select, { target: { value: 'w1' } });
    fireEvent.click(screen.getByRole('button', { name: 'صرف' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(body()).toEqual({ userId: 'u1', walletId: 'w1', entryIds: ['en1'], exchangeRate: 1, note: null });
  });

  it('ON: lists only the ERP wallets and posts erpWalletId with no walletId', async () => {
    await open(commission(ERP));
    expect(screen.getByText('تُصرف من محفظة الإدارة العامة')).toBeTruthy();
    const select = screen.getAllByRole('combobox')[0];
    expect(optionsOf(select)).toEqual(['— اختر المحفظة —', 'محفظة الإدارة (USD)', 'محفظة ثانية (USD)']);
    fireEvent.change(select, { target: { value: 'e2' } });
    fireEvent.click(screen.getByRole('button', { name: 'صرف' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(body()).toEqual({ userId: 'u1', erpWalletId: 'e2', entryIds: ['en1'], exchangeRate: 1, note: null });
    expect(body()).not.toHaveProperty('walletId');
  });

  it('ON with no linked wallet: says so and the press stays off', async () => {
    await open(commission({ ...ERP, wallets: [] }));
    expect(screen.getByText('ما في محفظة إدارة عامة مربوطة بهالمتجر بعملته.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'صرف' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('SHADOW: the old wallet as always, and the ERP wallet beside it', async () => {
    await open(commission({ ...ERP, mode: 'SHADOW' }));
    const [old, beside] = screen.getAllByRole('combobox');
    expect(optionsOf(old)).toEqual(['— اختر المحفظة —', 'الصندوق (USD)']);
    expect(optionsOf(beside)).toEqual(['— بدون —', 'محفظة الإدارة (USD)', 'محفظة ثانية (USD)']);
    fireEvent.change(old, { target: { value: 'w1' } });
    fireEvent.change(beside, { target: { value: 'e1' } });
    fireEvent.click(screen.getByRole('button', { name: 'صرف' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(body()).toEqual({ userId: 'u1', walletId: 'w1', erpWalletId: 'e1', entryIds: ['en1'], exchangeRate: 1, note: null });
  });

  it('SHADOW with «بدون»: today’s body', async () => {
    await open(commission({ ...ERP, mode: 'SHADOW' }));
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'w1' } });
    fireEvent.click(screen.getByRole('button', { name: 'صرف' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(body()).toEqual({ userId: 'u1', walletId: 'w1', entryIds: ['en1'], exchangeRate: 1, note: null });
  });
});

describe('the payslip dialog', () => {
  const open = async (answer: unknown) => {
    api.mockImplementation(async (_u: string, init?: RequestInit) => (init?.method === 'POST' ? {} : answer));
    render(<UserSalary userId="u1" initial={{ salaryAmount: 300, salaryCurrency: 'USD' }} canEdit={false} canPay />);
    fireEvent.click(screen.getByRole('button', { name: /اصرف الراتب/ }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('الراتب');
    return dialog;
  };
  const pay = (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole('button', { name: 'اصرف' }));

  it('OFF: today’s picker and today’s body', async () => {
    const dialog = await open(slip());
    const select = within(dialog).getAllByRole('combobox').at(-1)!;
    expect(optionsOf(select)).toEqual(['اختر…', 'الصندوق (USD)']);
    fireEvent.change(select, { target: { value: 'w1' } });
    pay(dialog);
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(body()).toEqual({ userId: 'u1', walletId: 'w1', exchangeRate: 1 });
  });

  it('ON: the ERP wallets only, erpWalletId and no walletId', async () => {
    const dialog = await open(slip(ERP));
    expect(within(dialog).getByText('من محفظة الإدارة العامة')).toBeTruthy();
    const select = within(dialog).getAllByRole('combobox').at(-1)!;
    expect(optionsOf(select)).toEqual(['اختر…', 'محفظة الإدارة (USD)', 'محفظة ثانية (USD)']);
    fireEvent.change(select, { target: { value: 'e1' } });
    pay(dialog);
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(body()).toEqual({ userId: 'u1', erpWalletId: 'e1', exchangeRate: 1 });
  });

  it('SHADOW: both ids', async () => {
    const dialog = await open(slip({ ...ERP, mode: 'SHADOW' }));
    const boxes = within(dialog).getAllByRole('combobox');
    const old = boxes.find((b) => optionsOf(b).includes('الصندوق (USD)'))!;
    const beside = boxes.find((b) => optionsOf(b).includes('بدون'))!;
    fireEvent.change(old, { target: { value: 'w1' } });
    fireEvent.change(beside, { target: { value: 'e2' } });
    pay(dialog);
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(body()).toEqual({ userId: 'u1', walletId: 'w1', erpWalletId: 'e2', exchangeRate: 1 });
  });
});
