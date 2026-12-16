// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * AUDIT PROOF (frontend) — «انتهت مهلة الطلب … وحاول مجدداً» MUST NOT MAKE A SECOND ORDER.
 *
 * `apiFetch` gives up after 15 seconds (`REQUEST_TIMEOUT_MS`) by aborting the BROWSER's request. The server is not told: a slow
 * `POST /api/orders` that finishes at second 16 has created the order. The form then says «انتهت مهلة الطلب. تحقق من الاتصال وحاول
 * مجدداً.», keeps everything typed and lights «إنشاء الطلب» again — so the seller does exactly what the sentence says.
 *
 * The door already knows how to make that second press harmless: `POST /api/orders` takes `Idempotency-Key`
 * (`src/app/api/orders/route.ts:191`, `withAppIdempotency`) and answers a repeated key with the FIRST order. The browser's form is
 * the one caller that sends none (`src/lib/app-idempotency.ts`: «the browser's form sends none»).
 *
 * Asserts the CORRECT behaviour — the retry of the same typed order carries the same key as the first try — so it fails today.
 * Setup copied from `src/components/orders/confirm-now-in-the-new-order-form.test.tsx`. Fake values only.

 *
 * COPIED FROM THE AUDIT (F-04 · A-010): `docs/audit/2026-12-oms-audit/proofs/frontend/a-timed-out-order-is-sent-again-as-the-same-order.test.tsx.md`
 * on branch `claude/oms-audit`. One adaptation, nothing else: the phone box's placeholder is «مثال: 0936654998» on main
 * today (it was «مثال: 09xxxxxxxx» when the audit wrote this), the same text `confirm-now-in-the-new-order-form.test.tsx` uses.
 */

const { apiFetch, apiJson, toast, user } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  apiJson: vi.fn(),
  toast: { done: vi.fn(), warn: vi.fn(), failed: vi.fn() },
  user: { current: null as unknown },
}));

vi.mock('@/lib/api-client', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a), apiJson: (...a: unknown[]) => apiJson(...a) }));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({ t: (k: string) => k, locale: 'ar', isRtl: true, currentUser: user.current }),
}));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => toast }));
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
vi.mock('@/hooks/useProducts', () => ({
  useProducts: () => ({ products: [{ id: 'p1', name: 'كريم', basePrice: 10, offers: [] }], loading: false }),
}));

import { CreateOrderModal } from '@/components/orders/CreateOrderModal';

/** The sentence `apiFetch` throws when its 15 seconds run out (`src/lib/api-client.ts`). */
const TIMED_OUT = 'انتهت مهلة الطلب. تحقق من الاتصال وحاول مجدداً.';

const orderPosts = () => apiFetch.mock.calls.filter((c) => c[0] === '/api/orders' && (c[1] as RequestInit | undefined)?.method === 'POST');
const keyOf = (call: unknown[]) => {
  const headers = new Headers(((call[1] as RequestInit | undefined)?.headers ?? {}) as HeadersInit);
  return headers.get('Idempotency-Key');
};

beforeEach(() => {
  vi.clearAllMocks();
  user.current = { id: 'u1', status: 'ACTIVE', role: 'MODERATOR', permissions: ['orders.create'] };
  let tries = 0;
  apiFetch.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url === '/api/orders' && init?.method === 'POST') {
      tries += 1;
      // The first try: the browser gave up at 15 s (the server went on and made the order).
      if (tries === 1) throw new Error(TIMED_OUT);
      return { ok: true, json: async () => ({ order: { id: 'o-2', orderNumber: 'ORD-26-0002' } }) };
    }
    return { ok: true, json: async () => ({}) };
  });
  apiJson.mockResolvedValue({});
});
afterEach(cleanup);

const press = async () => {
  const button = await screen.findByRole('button', { name: /إنشاء الطلب/ });
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
  await act(async () => {
    fireEvent.click(button);
  });
};

describe('«طلب سريع جديد» after «انتهت مهلة الطلب»', () => {
  it('the second press sends the SAME order again — the same Idempotency-Key — not a new one', async () => {
    render(<CreateOrderModal isOpen onClose={() => {}} onSuccess={() => {}} />);
    await screen.findByLabelText('المحافظة');
    fireEvent.change(screen.getByPlaceholderText('مثال: 0936654998'), { target: { value: '0790000001' } });
    fireEvent.change(screen.getByPlaceholderText('مثال: عبدالله عبدالقادر'), { target: { value: 'زبون تجريبي' } });
    fireEvent.change(screen.getByPlaceholderText('الشارع، البناء، المنطقة...'), { target: { value: 'عمّان - شارع تجريبي 1' } });
    fireEvent.change(screen.getByLabelText('المحافظة'), { target: { value: 'r1' } });

    await press();
    // What the seller is shown — and told to do.
    await waitFor(() => expect(toast.failed).toHaveBeenCalledWith(TIMED_OUT));
    // The form kept everything and the button is lit again: she presses it.
    await press();
    await waitFor(() => expect(orderPosts()).toHaveLength(2));

    const [first, second] = orderPosts();
    // The same body twice …
    expect((second[1] as RequestInit).body).toBe((first[1] as RequestInit).body);
    // … so the door must be able to tell it is ONE order: a key on the first try, and the same key on the retry.
    expect(keyOf(first)).toBeTruthy();
    expect(keyOf(second)).toBe(keyOf(first));
  });
});
