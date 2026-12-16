// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * «طلب سريع جديد» — THE KEY FOLLOWS THE ORDER, NOT THE DIALOG (F-04 · A-010).
 *
 * The audit's proof (`a-timed-out-order-is-sent-again-as-the-same-order.test.tsx`) pins the retry: the same typed order sent
 * again carries the same `Idempotency-Key`. This file pins the other half of the rule, «a typed order travels under one key
 * until the form is reset»:
 *
 *   · she changes a field after the timeout and presses again → a NEW key (the door refuses another body under an old key,
 *     and a changed order is a new order by intent);
 *   · the dialog opened again after a success → a new key, even for the very same order typed again;
 *   · the door's replay of the first answer (`Idempotent-Replay: true`) is read exactly like a first success;
 *   · the ledger's «still being written» refusal is shown in its Arabic words, not the English it also carries.
 *
 * Setup copied from the audit's proof. Fake values only.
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

const TIMED_OUT = 'انتهت مهلة الطلب. تحقق من الاتصال وحاول مجدداً.';
const CREATED = { success: true, order: { id: 'o-1', orderNumber: 'ORD-26-0001' } };

const orderPosts = () => apiFetch.mock.calls.filter((c) => c[0] === '/api/orders' && (c[1] as RequestInit | undefined)?.method === 'POST');
const keyOf = (call: unknown[]) => new Headers(((call[1] as RequestInit | undefined)?.headers ?? {}) as HeadersInit).get('Idempotency-Key');

/** What the order door answers, press by press; anything else is an empty 200. */
let answers: Array<() => unknown> = [];

beforeEach(() => {
  vi.clearAllMocks();
  user.current = { id: 'u1', status: 'ACTIVE', role: 'MODERATOR', permissions: ['orders.create'] };
  answers = [];
  apiFetch.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url === '/api/orders' && init?.method === 'POST') {
      const next = answers.shift();
      if (!next) throw new Error('no answer set for this press');
      return next();
    }
    return { ok: true, json: async () => ({}) };
  });
  apiJson.mockResolvedValue({});
});
afterEach(cleanup);

const timeout = () => () => {
  throw new Error(TIMED_OUT);
};
const ok = (body: unknown = CREATED, headers: Record<string, string> = {}) => () => ({
  ok: true,
  status: 200,
  headers: new Headers(headers),
  json: async () => body,
});

async function fill(address = 'عمّان - شارع تجريبي 1') {
  await screen.findByLabelText('المحافظة');
  fireEvent.change(screen.getByPlaceholderText('مثال: 0936654998'), { target: { value: '0790000001' } });
  fireEvent.change(screen.getByPlaceholderText('مثال: عبدالله عبدالقادر'), { target: { value: 'زبون تجريبي' } });
  fireEvent.change(screen.getByPlaceholderText('الشارع، البناء، المنطقة...'), { target: { value: address } });
  fireEvent.change(screen.getByLabelText('المحافظة'), { target: { value: 'r1' } });
}

const press = async () => {
  const button = await screen.findByRole('button', { name: /إنشاء الطلب/ });
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
  await act(async () => {
    fireEvent.click(button);
  });
};

describe('«طلب سريع جديد»: one key per typed order', () => {
  it('a field changed after «انتهت مهلة الطلب» goes under a NEW key — a different order is not the old one', async () => {
    answers = [timeout(), ok()];
    render(<CreateOrderModal isOpen onClose={() => {}} onSuccess={() => {}} />);
    await fill();
    await press();
    await waitFor(() => expect(toast.failed).toHaveBeenCalledWith(TIMED_OUT));

    fireEvent.change(screen.getByPlaceholderText('الشارع، البناء، المنطقة...'), { target: { value: 'عمّان - شارع تجريبي 2' } });
    await press();
    await waitFor(() => expect(orderPosts()).toHaveLength(2));

    const [first, second] = orderPosts();
    expect((second[1] as RequestInit).body).not.toBe((first[1] as RequestInit).body);
    expect(keyOf(first)).toBeTruthy();
    expect(keyOf(second)).toBeTruthy();
    expect(keyOf(second)).not.toBe(keyOf(first));
  });

  it('A, then B, then A again: A goes under A’s key again — the form remembers which key each order it sent went under', async () => {
    answers = [timeout(), timeout(), ok()];
    render(<CreateOrderModal isOpen onClose={() => {}} onSuccess={() => {}} />);
    await fill('عمّان - شارع تجريبي 1');
    await press();
    await waitFor(() => expect(toast.failed).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByPlaceholderText('الشارع، البناء، المنطقة...'), { target: { value: 'عمّان - شارع تجريبي 2' } });
    await press();
    await waitFor(() => expect(toast.failed).toHaveBeenCalledTimes(2));
    fireEvent.change(screen.getByPlaceholderText('الشارع، البناء، المنطقة...'), { target: { value: 'عمّان - شارع تجريبي 1' } });
    await press();
    await waitFor(() => expect(orderPosts()).toHaveLength(3));

    const [a, b, aAgain] = orderPosts();
    expect((aAgain[1] as RequestInit).body).toBe((a[1] as RequestInit).body);
    expect(keyOf(a)).toBeTruthy();
    expect(keyOf(b)).not.toBe(keyOf(a));
    expect(keyOf(aAgain)).toBe(keyOf(a));
  });

  it('the dialog opened again after a success takes a new key — even for the very same order typed again', async () => {
    answers = [ok(), ok({ success: true, order: { id: 'o-2', orderNumber: 'ORD-26-0002' } })];
    const view = render(<CreateOrderModal isOpen onClose={() => {}} onSuccess={() => {}} />);
    await fill();
    await press();
    await waitFor(() => expect(orderPosts()).toHaveLength(1));

    view.rerender(<CreateOrderModal isOpen={false} onClose={() => {}} onSuccess={() => {}} />);
    view.rerender(<CreateOrderModal isOpen onClose={() => {}} onSuccess={() => {}} />);
    await fill();
    await press();
    await waitFor(() => expect(orderPosts()).toHaveLength(2));

    const [first, second] = orderPosts();
    expect((second[1] as RequestInit).body).toBe((first[1] as RequestInit).body);
    expect(keyOf(first)).toBeTruthy();
    expect(keyOf(second)).not.toBe(keyOf(first));
  });

  it('the door’s replay of the first order (`Idempotent-Replay: true`) is read like a first success', async () => {
    const onSuccess = vi.fn();
    answers = [timeout(), ok(CREATED, { 'Idempotent-Replay': 'true' })];
    render(<CreateOrderModal isOpen onClose={() => {}} onSuccess={onSuccess} />);
    await fill();
    await press();
    await waitFor(() => expect(toast.failed).toHaveBeenCalledWith(TIMED_OUT));
    await press();

    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(CREATED.order));
    expect(toast.done.mock.calls[0]?.[0]).toBe('تم إنشاء الطلب ORD-26-0001 بنجاح');
    const [first, second] = orderPosts();
    expect(keyOf(second)).toBe(keyOf(first));
  });

  it('the ledger’s «still being written» is said in Arabic, and the next press keeps the same key', async () => {
    const inProgress = {
      error: 'The first request with this Idempotency-Key has not finished yet',
      errorAr: 'نفس الطلب لسا عم ينحفظ — أعد المحاولة بعد لحظات',
      code: 'IDEMPOTENCY_IN_PROGRESS',
    };
    answers = [() => ({ ok: false, status: 409, headers: new Headers(), json: async () => inProgress }), ok()];
    render(<CreateOrderModal isOpen onClose={() => {}} onSuccess={() => {}} />);
    await fill();
    await press();
    await waitFor(() => expect(toast.failed).toHaveBeenCalledWith(inProgress.errorAr));
    await press();
    await waitFor(() => expect(orderPosts()).toHaveLength(2));
    const [first, second] = orderPosts();
    expect(keyOf(first)).toBeTruthy();
    expect(keyOf(second)).toBe(keyOf(first));
  });
});
