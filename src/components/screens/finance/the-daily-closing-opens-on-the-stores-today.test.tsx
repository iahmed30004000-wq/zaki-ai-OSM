// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * F-37 (A-076) — the closing screen opens on the STORE's today, as the server says it.
 *
 * It took `new Date().toISOString().slice(0, 10)`: the UTC date. Between 00:00 and 03:00 in Amman that is yesterday, so
 * the screen opened on yesterday and its `max` forbade the real today. Now the first request names no day, the server
 * answers with the store's `date` and `today`, the field shows that day and is capped at it, and the count is sent for it.
 * The day below is far from the real clock on purpose: whatever the machine's date, only the server's answer can put it there.
 */

const { apiJson, user } = vi.hoisted(() => ({ apiJson: vi.fn(), user: { current: null as unknown } }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a) }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/finance/closing',
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({ locale: 'ar', isRtl: true, t: { cancel: 'تراجع' }, currentUser: user.current }),
}));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ failed: vi.fn(), done: vi.fn(), show: vi.fn() }) }));
vi.mock('@/hooks/useIsPhone', () => ({ useIsPhone: () => false }));

import { ClosingScreen } from './ClosingScreen';

const STORE_TODAY = '2020-01-02';
const FRESH = { walletId: 'w3', walletName: 'جديدة', currencyCode: 'JOD', minorUnit: 3, bookBalance: 20, closing: null, blockedBy: null };

beforeEach(() => {
  vi.clearAllMocks();
  user.current = { id: 'u1', status: 'ACTIVE', role: 'COMPANY_ADMIN', permissions: ['finance.cashbox_view', 'finance.cashbox', 'finance.closing_approve'] };
  apiJson.mockImplementation(async (url: string, init?: { method?: string }) => {
    if (init?.method) return {};
    const asked = new URL(url, 'http://x').searchParams.get('date');
    return { date: asked ?? STORE_TODAY, today: STORE_TODAY, rows: [FRESH] };
  });
});
afterEach(cleanup);

describe('the closing screen’s «اليوم» is the store’s, from the server', () => {
  it('the first request names no day; the field shows the store’s today and is capped at it', async () => {
    render(<ClosingScreen />);
    await screen.findByText('جديدة');
    expect(apiJson.mock.calls[0][0]).toBe('/api/finance/closing');
    const day = screen.getByLabelText('يوم الإغلاق') as HTMLInputElement;
    expect(day.value).toBe(STORE_TODAY);
    expect(day.getAttribute('max')).toBe(STORE_TODAY);
  });

  it('the count is sent for the store’s today', async () => {
    render(<ClosingScreen />);
    await screen.findByText('جديدة');
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل الجرد' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(dialog.querySelector('input[type="number"]')!, { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الجرد' }));
    await screen.findByText('سُجِّل الجرد — يبقى بانتظار اعتماد شخص آخر');
    const [, init] = apiJson.mock.calls.find(([, i]) => i?.method === 'POST')!;
    expect(JSON.parse(init.body)).toMatchObject({ walletId: 'w3', date: STORE_TODAY, actualBalance: 20 });
  });

  it('clearing the field goes back to the store’s today (not an empty day)', async () => {
    render(<ClosingScreen />);
    await screen.findByText('جديدة');
    const day = screen.getByLabelText('يوم الإغلاق') as HTMLInputElement;
    fireEvent.change(day, { target: { value: '2019-12-30' } });
    await waitFor(() => expect(apiJson).toHaveBeenLastCalledWith('/api/finance/closing?date=2019-12-30'));
    fireEvent.change(day, { target: { value: '' } });
    await waitFor(() => expect(apiJson).toHaveBeenLastCalledWith('/api/finance/closing'));
    await screen.findByText('جديدة');
    expect((screen.getByLabelText('يوم الإغلاق') as HTMLInputElement).value).toBe(STORE_TODAY);
  });
});

