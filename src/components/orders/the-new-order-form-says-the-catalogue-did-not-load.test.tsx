// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * F-49 (A-017) — «طلب سريع جديد» SAYS WHEN THE CATALOGUE DID NOT LOAD, AND ASKS AGAIN ON ONE PRESS.
 *
 * One failed `GET /api/products` left the product picker empty for the whole visit, with nothing on screen: an empty list
 * reads as «المنتج مش موجود». The form now draws the kit's load-failed state (`LoadFailed`) with the server's own words,
 * and its button asks the catalogue again; once it answers, the state goes. The hook is the REAL `useProducts`.
 */

const { apiFetch, apiJson, user } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  apiJson: vi.fn(),
  user: { current: null as unknown },
}));

vi.mock('@/lib/api-client', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a), apiJson: (...a: unknown[]) => apiJson(...a) }));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({ t: (k: string) => k, locale: 'ar', isRtl: true, currentUser: user.current }),
}));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ done: vi.fn(), warn: vi.fn(), failed: vi.fn() }) }));
vi.mock('@/hooks/useMayOpen', () => ({ useMayOpen: () => () => true }));
vi.mock('@/hooks/useRegions', () => ({
  useRegions: () => ({
    regions: [{ id: 'r1', name: 'عمّان', delivery: null, deliveryAr: null }],
    countryName: 'الأردن',
    currency: { code: 'JOD', minorUnit: 3 },
    loading: false,
  }),
}));
vi.mock('@/hooks/useDeliveryEta', () => ({ useDeliveryEta: () => ({ eta: null, loading: false }) }));

import { CreateOrderModal } from './CreateOrderModal';

const catalogueReads = () => apiJson.mock.calls.filter(([url]) => url === '/api/products').length;

beforeEach(() => {
  vi.clearAllMocks();
  user.current = { id: 'u1', status: 'ACTIVE', role: 'MODERATOR', permissions: ['orders.create'] };
  apiFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
  apiJson
    .mockRejectedValueOnce(new Error('انتهت مهلة الطلب. تحقق من الاتصال وحاول مجدداً.'))
    .mockResolvedValue({ products: [{ id: 'p1', name: 'كريم', basePrice: 10, offers: [] }] });
});
afterEach(cleanup);

describe('«طلب سريع جديد» when the catalogue did not load', () => {
  it('says so in the server’s words, and «جرّب مرة ثانية» asks again', async () => {
    render(<CreateOrderModal isOpen onClose={() => {}} onSuccess={() => {}} />);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('ما قدرنا نحمّل قائمة المنتجات');
    expect(alert.textContent).toContain('انتهت مهلة الطلب');
    expect(catalogueReads()).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'جرّب مرة ثانية' }));

    await waitFor(() => expect(catalogueReads()).toBe(2));
    await waitFor(() => expect(screen.queryByText(/ما قدرنا نحمّل قائمة المنتجات/)).toBeNull());
  });
});
