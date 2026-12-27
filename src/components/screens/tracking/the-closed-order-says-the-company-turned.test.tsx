// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, configure, render, screen } from '@testing-library/react';
import React from 'react';
/**
 * «الشركة صارت تقول عكس حالتنا» ON THE ROW (item ب) — red, naming the fix that already exists; the state is not touched. And the
 * alert's link opens the screen on the order's own state, since a returned order is not in the default view.
 */
const { api, search } = vi.hoisted(() => ({ api: vi.fn(), search: { value: '' } }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(search.value),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/ops/tracking',
}));
vi.mock('@/components/ui/Confirm', () => ({ useAsk: () => async () => null, useConfirm: () => async () => true, useTell: () => async () => undefined }));
vi.mock('@/components/screens/tracking/TransferDialog', () => ({ TransferDialog: () => null }));
vi.mock('@/components/screens/tracking/CollectDialog', () => ({ CollectDialog: () => null }));
vi.mock('@/components/screens/tracking/DeliverDialog', () => ({ DeliverDialog: () => null }));
vi.mock('@/components/screens/tracking/WriteOffDialog', () => ({ WriteOffDialog: () => null }));
vi.mock('@/hooks/useMayOpen', () => ({ useMayOpen: () => () => true }));
vi.mock('@/hooks/useIsPhone', () => ({ useIsPhone: () => false }));

import { TrackingScreen } from '@/components/screens/TrackingScreen';

configure({ asyncUtilTimeout: 8000 });
vi.setConfig({ testTimeout: 60000 });

const word = (status: string, label: string) => ({ status, label, note: null, at: '2026-12-27T10:00:00.000Z', ageMinutes: 120 });
const row = (over: Record<string, unknown>) => ({
  id: '33333333-3333-4333-8333-333333333333', orderNumber: 'SY1-2026-0077', merchantRef: null, trackingNumber: 'KSA77',
  shippingStatus: 'DELIVERED', collectionStatus: 'PENDING_COLLECTION', settlementStatus: 'PENDING_COLLECTION',
  daysInTransit: 3, lateThresholdDays: 3, late: false, totalAmount: 40, currency: 'USD', deliveryFailureReason: null,
  customer: { fullName: 'زبون', phone: '0900000000', city: 'دمشق' }, region: { name: 'دمشق' },
  deliveryProvider: { id: 'p1', name: 'الباشا', kind: 'COMPANY' }, barcodeExpected: true, expectedCollection: 37.5,
  _count: { deliveryAttempts: 0, notes: 0 }, alert: null, courierSaid: null, returnCounted: false, ...over,
});
let rows: ReturnType<typeof row>[];

beforeEach(() => {
  vi.clearAllMocks();
  search.value = '';
  api.mockImplementation(async () => ({
    count: rows.length, orders: rows, lateCount: 0, dialCode: '963',
    pagination: { total: rows.length, page: 1, limit: 25, totalPages: 1 },
    facts: {
      total: rows.length, tasks: { CANCELLED: 0, CHANGED: 0, FAILED: 0, RETURNING: 0, LATE: 0, NO_BARCODE: 0, COLLECT: 0 }, lateCount: 0, notLate: 0,
      couriers: [{ id: 'p1', name: 'x', count: rows.length }], regions: [], ages: { fresh: 1, few: 0, week: 0, old: 0 },
      said: { DELIVERED: 0, PARTIALLY_DELIVERED: 0, RETURNED: 0, CANCELLED: 0, FAILED_DELIVERY: 0 },
    },
    applied: {}, capped: false, access: { money: true, returns: true, collect: false },
    acts: { deliver: true, transfer: true, writeOff: true, undoDelivery: true },
  }));
});
afterEach(() => cleanup());

const draw = async () => {
  render(<TrackingScreen />);
  await screen.findByLabelText('جهة الشحن');
};

describe('the red line', () => {
  it('delivered, and the company now says «راجع» → names «تراجع عن التسليم»', async () => {
    rows = [row({ courierSaid: word('RETURNED', 'تم ارجاعها') })];
    await draw();
    expect(screen.getAllByText(/الشركة صارت تقول إنه راجع، وعنا مسلَّم — الحالة ما تغيّرت — «تراجع عن التسليم»/).length).toBeGreaterThan(0);
  });

  it('returned, and the company now says «تم التوصيل» → names «تراجع عن المرتجع»', async () => {
    rows = [row({ shippingStatus: 'RETURNED', courierSaid: word('DELIVERED', 'تم التوصيل') })];
    await draw();
    expect(screen.getAllByText(/الشركة صارت تقول إنه انسلّم، وعنا مرتجع/).length).toBeGreaterThan(0);
  });

  it('a postponement on a delivered order, or a word on the road, draws no red line', async () => {
    rows = [row({ courierSaid: word('FAILED_DELIVERY', 'مؤجلة') }), row({ id: '44444444-4444-4444-8444-444444444444', shippingStatus: 'SHIPPED', courierSaid: word('RETURNED', 'تم ارجاعها') })];
    await draw();
    expect(screen.queryByText(/الشركة صارت تقول/)).toBeNull();
  });
});

describe('the alert\'s link', () => {
  it('opens the screen on the order and its state', async () => {
    search.value = 'order=SY1-2026-0077&status=RETURNED';
    rows = [];
    await draw();
    const first = api.mock.calls[0][0] as string;
    expect(first).toContain('status=RETURNED');
    expect(first).toContain('q=SY1-2026-0077');
  });
});
