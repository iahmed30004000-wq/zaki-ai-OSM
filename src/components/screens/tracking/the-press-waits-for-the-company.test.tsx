// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
/**
 * «الشركة لسا ما قالت» (item أ) — on a company linked by API, «رفض / ملغى» before the company said «راجع», and «استلم» before it said
 * «تم التوصيل», open a window and write nothing. Its first button writes a note and waits; the confirmed press needs a written reason,
 * which rides to the door as the note with `againstCourier`. When the company already said the word — or the company is not linked —
 * the buttons are exactly as they were.
 */
const { api, confirm, ask } = vi.hoisted(() => ({
  api: vi.fn(),
  confirm: vi.fn<(options: { title: string }) => Promise<boolean>>(async () => true),
  ask: vi.fn<(options: { title: string }) => Promise<string | null>>(async () => null),
}));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/ops/tracking',
}));
vi.mock('@/components/ui/Confirm', () => ({ useAsk: () => (o: never) => ask(o), useConfirm: () => (o: never) => confirm(o), useTell: () => async () => undefined }));
vi.mock('@/components/screens/tracking/TransferDialog', () => ({ TransferDialog: () => null }));
vi.mock('@/components/screens/tracking/CollectDialog', () => ({ CollectDialog: () => null }));
vi.mock('@/components/screens/tracking/DeliverDialog', () => ({ DeliverDialog: () => null }));
vi.mock('@/components/screens/tracking/WriteOffDialog', () => ({ WriteOffDialog: () => null }));
vi.mock('@/hooks/useMayOpen', () => ({ useMayOpen: () => () => true }));
vi.mock('@/hooks/useIsPhone', () => ({ useIsPhone: () => false }));

import { TrackingScreen } from '@/components/screens/TrackingScreen';

configure({ asyncUtilTimeout: 8000 });
vi.setConfig({ testTimeout: 60000 });

const ID = '22222222-2222-4222-8222-222222222222';
const word = (status: string, label: string) => ({ status, label, note: null, at: '2026-12-27T10:00:00.000Z', ageMinutes: 120 });
const parcel = (over: Record<string, unknown> = {}) => ({
  id: ID,
  orderNumber: 'SY1-2026-0042',
  merchantRef: null,
  trackingNumber: 'KSA42',
  shippingStatus: 'OUT_FOR_DELIVERY',
  collectionStatus: 'NOT_APPLICABLE',
  settlementStatus: 'NOT_APPLICABLE',
  daysInTransit: 2,
  lateThresholdDays: 3,
  late: false,
  totalAmount: 40,
  currency: 'USD',
  deliveryFailureReason: null,
  customer: { fullName: 'زبون', phone: '0900000000', city: 'دمشق' },
  region: { name: 'دمشق' },
  deliveryProvider: { id: 'p1', name: 'الباشا', kind: 'COMPANY' },
  barcodeExpected: true,
  expectedCollection: 37.5,
  _count: { deliveryAttempts: 0, notes: 0 },
  alert: null,
  courierSaid: null,
  ...over,
});

let rows: ReturnType<typeof parcel>[];
let posts: { url: string; body: Record<string, unknown> }[];

beforeEach(() => {
  vi.clearAllMocks();
  confirm.mockImplementation(async () => true);
  ask.mockImplementation(async () => null);
  posts = [];
  api.mockImplementation(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      posts.push({ url, body: JSON.parse(String(init.body)) });
      return { message: 'تم' };
    }
    return {
      count: rows.length, orders: rows, lateCount: 0, dialCode: '963',
      pagination: { total: rows.length, page: 1, limit: 25, totalPages: 1 },
      facts: {
        total: rows.length, tasks: { CANCELLED: 0, CHANGED: 0, FAILED: 0, RETURNING: 0, LATE: 0, NO_BARCODE: 0, COLLECT: 0 }, lateCount: 0, notLate: 0,
        couriers: [{ id: 'p1', name: 'x', count: rows.length }], regions: [], ages: { fresh: 1, few: 0, week: 0, old: 0 },
        said: { DELIVERED: 0, PARTIALLY_DELIVERED: 0, RETURNED: 0, CANCELLED: 0, FAILED_DELIVERY: 0 },
      },
      applied: {}, capped: false, access: { money: true, returns: true, collect: false },
      acts: { deliver: true, transfer: true, writeOff: true },
    };
  });
});
afterEach(() => cleanup());

const draw = async () => {
  render(<TrackingScreen />);
  await screen.findByLabelText('جهة الشحن');
};
// The desk's table and the phone's cards are both drawn: the first of each is the row's.
const refuse = () => screen.getAllByRole('button', { name: /رفض \/ ملغى/ })[0];
const receive = () => screen.getAllByRole('button', { name: 'استلم' })[0];

describe('a linked company that has not said the word', () => {
  it('«مؤجلة» + «رفض» → the window, and nothing is written', async () => {
    rows = [parcel({ courierSaid: word('FAILED_DELIVERY', 'مؤجلة') })];
    await draw();
    fireEvent.click(refuse());
    expect(await screen.findByText('الشركة لسا ما قالت «راجع»')).toBeTruthy();
    expect(screen.getByText(/آخر شي قالته الشركة: «مؤجلة»/)).toBeTruthy();
    expect(confirm).not.toHaveBeenCalled();
    expect(posts).toEqual([]);
  });

  it('«رفض مؤكد» needs a written reason, then sends it as the note with the flag', async () => {
    rows = [parcel()];
    await draw();
    fireEvent.click(refuse());
    const sure = (await screen.findByRole('button', { name: 'رفض مؤكد' })) as HTMLButtonElement;
    expect(sure.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('سبب الرفض المؤكد'), { target: { value: '....' } });
    expect(sure.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('سبب الرفض المؤكد'), { target: { value: 'الزبون رفض بالهاتف' } });
    expect(sure.disabled).toBe(false);
    fireEvent.click(sure);
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({ url: '/api/ops/tracking/deliver', body: { orderId: ID, outcome: 'NONE', note: 'الزبون رفض بالهاتف', againstCourier: true } });
    // The window already asked: the old «لم يستلم شيئاً؟» is not asked a second time.
    expect(confirm).not.toHaveBeenCalled();
  });

  it('«اكتب ملاحظة واستنى الشركة» opens the note and writes no delivery', async () => {
    rows = [parcel()];
    await draw();
    fireEvent.click(refuse());
    fireEvent.click(await screen.findByRole('button', { name: 'اكتب ملاحظة واستنى الشركة' }));
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
    expect(posts).toEqual([]);
    expect(screen.queryByText('الشركة لسا ما قالت «راجع»')).toBeNull();
  });

  it('«استلم» before «تم التوصيل» → the window, in its own words', async () => {
    rows = [parcel()];
    await draw();
    fireEvent.click(receive());
    expect(await screen.findByText('الشركة لسا ما قالت «تم التوصيل»')).toBeTruthy();
    expect(screen.getByText(/حالته عندنا «/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'استلام مؤكد' })).toBeTruthy();
    expect(posts).toEqual([]);
  });
});

describe('as it always was', () => {
  it('the company said «راجع»: «رفض» asks the old question and sends no flag', async () => {
    rows = [parcel({ courierSaid: word('RETURNED', 'تم ارجاعها') })];
    await draw();
    fireEvent.click(refuse());
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(posts[0].body).toEqual({ orderId: ID, outcome: 'NONE' });
  });

  it('the company said «تم التوصيل»: «استلم» writes at once', async () => {
    rows = [parcel({ courierSaid: word('DELIVERED', 'تم التوصيل') })];
    await draw();
    fireEvent.click(receive());
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0].body).toEqual({ orderId: ID, outcome: 'ALL' });
  });

  it('a company that is not linked has no word to wait for', async () => {
    rows = [parcel({ barcodeExpected: false })];
    await draw();
    fireEvent.click(refuse());
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(posts[0].body).toEqual({ orderId: ID, outcome: 'NONE' });
    fireEvent.click(receive());
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1].body).toEqual({ orderId: ID, outcome: 'ALL' });
  });
});
