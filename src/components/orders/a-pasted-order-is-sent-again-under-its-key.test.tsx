// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * «إدخال طلب بالذكاء الاصطناعي» — ONE PRESS OF «تسجيل الطلب» IS ONE ORDER (F-04 · A-010).
 *
 * The same rule as «طلب سريع جديد»: the reviewed order travels under one `Idempotency-Key` until the dialog is reset. A press
 * after «انتهت مهلة الطلب» sends the same order under the same key (the door answers with the first order); a box changed
 * before the next press is a new key. The READING of the pasted text makes nothing and carries no key — the door never puts it
 * through the ledger (`ai-intake/route.ts`).
 *
 * Setup copied from `the-ai-order-has-the-delivery-box.test.tsx`. Fake values only.
 */

const { apiFetch, toast } = vi.hoisted(() => ({ apiFetch: vi.fn(), toast: { done: vi.fn(), warn: vi.fn(), failed: vi.fn() } }));

vi.mock('@/lib/api-client', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a), apiJson: vi.fn() }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => toast }));
vi.mock('@/context/AppContext', () => ({ useApp: () => ({ t: { cancel: 'إلغاء' }, locale: 'ar', isRtl: true }) }));
vi.mock('@/context/StoreCurrency', () => ({ useStoreCurrency: () => ({ code: 'JOD', minorUnit: 2 }) }));
vi.mock('@/hooks/useRegions', () => ({
  useRegions: () => ({ regions: [{ id: 'r1', name: 'دمشق' }], countryName: 'سوريا', currency: { code: 'JOD', minorUnit: 2 } }),
}));
vi.mock('@/hooks/useProducts', () => ({
  useProducts: () => ({ products: [{ id: 'prod-a', name: 'كريم' }, { id: 'prod-b', name: 'زيت' }] }),
}));
vi.mock('@/components/ui/ProductPicker', () => ({
  ProductPicker: ({ value, onChange, products }: { value: string; onChange: (id: string) => void; products: { id: string; name: string }[] }) => (
    <select aria-label="المنتج" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">—</option>
      {products.map((p) => (
        <option key={p.id} value={p.id}>{p.name}</option>
      ))}
    </select>
  ),
}));

import { AiOrderModal } from './AiOrderModal';

const TIMED_OUT = 'انتهت مهلة الطلب. تحقق من الاتصال وحاول مجدداً.';
const PREVIEW = {
  parsed: {
    customerName: 'عبدالله', phone: '0936654998', governorate: 'دمشق', address: 'بانياس',
    productQuery: 'كريم', quantity: 1, price: 22, notes: '', source: 'الشيت',
  },
  engine: 'deterministic',
  matchedProduct: { id: 'prod-a', name: 'كريم', score: 40 },
  productMatchConfident: true,
  suggestedPrice: 22,
  suggestedOfferName: 'قطعة',
  priceFromOffer: false,
  typedPrice: null,
  offerPrices: [],
  existingCustomer: null,
  aiSkipped: null,
};

const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
let confirms: Array<() => unknown> = [];

beforeEach(() => {
  vi.clearAllMocks();
  confirms = [];
  apiFetch.mockImplementation(async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    if (!body.confirm) return reply(200, PREVIEW);
    const next = confirms.shift();
    if (!next) throw new Error('no answer set for this press');
    return next();
  });
});
afterEach(cleanup);

const posts = () => apiFetch.mock.calls.map((c) => c[1] as RequestInit);
const confirmPosts = () => posts().filter((i) => JSON.parse(String(i.body)).confirm);
const keyOf = (init: RequestInit) => new Headers((init.headers ?? {}) as HeadersInit).get('Idempotency-Key');

async function parse() {
  const view = render(<AiOrderModal isOpen onClose={vi.fn()} onSuccess={vi.fn()} />);
  fireEvent.change(screen.getByPlaceholderText(/الاسم:/), { target: { value: 'الاسم: عبدالله' } });
  fireEvent.click(screen.getByRole('button', { name: /تحليل الطلب/ }));
  await waitFor(() => expect((screen.getByLabelText(/الإجمالي/) as HTMLInputElement).value).toBe('22'));
  return view;
}
const save = async (n: number) => {
  fireEvent.click(screen.getByRole('button', { name: /تسجيل الطلب/ }));
  await waitFor(() => expect(confirmPosts()).toHaveLength(n));
};
const timeout = () => () => {
  throw new Error(TIMED_OUT);
};
const ok = () => () => reply(200, { success: true, order: { id: 'o-1', orderNumber: 'ORD-26-0001' } });

describe('«إدخال طلب بالذكاء الاصطناعي»: one key per reviewed order', () => {
  it('after «انتهت مهلة الطلب» the second press sends the same order under the SAME key', async () => {
    confirms = [timeout(), ok()];
    await parse();
    await save(1);
    await waitFor(() => expect(toast.failed).toHaveBeenCalledWith(TIMED_OUT));
    await save(2);

    const [first, second] = confirmPosts();
    expect(second.body).toBe(first.body);
    expect(keyOf(first)).toBeTruthy();
    expect(keyOf(second)).toBe(keyOf(first));
  });

  it('a box changed before the next press goes under a NEW key', async () => {
    confirms = [timeout(), ok()];
    await parse();
    await save(1);
    await waitFor(() => expect(toast.failed).toHaveBeenCalledWith(TIMED_OUT));
    fireEvent.click(screen.getByRole('checkbox', { name: /شامل التوصيل/ }));
    await save(2);

    const [first, second] = confirmPosts();
    expect(second.body).not.toBe(first.body);
    expect(keyOf(first)).toBeTruthy();
    expect(keyOf(second)).toBeTruthy();
    expect(keyOf(second)).not.toBe(keyOf(first));
  });

  it('the door’s replay of the first order (`Idempotent-Replay: true`) is read like a first success', async () => {
    const onSuccess = vi.fn();
    const onClose = vi.fn();
    confirms = [timeout(), () => ({ ...reply(200, { success: true, order: { id: 'o-1', orderNumber: 'ORD-26-0001' } }), headers: new Headers({ 'Idempotent-Replay': 'true' }) })];
    render(<AiOrderModal isOpen onClose={onClose} onSuccess={onSuccess} />);
    fireEvent.change(screen.getByPlaceholderText(/الاسم:/), { target: { value: 'الاسم: عبدالله' } });
    fireEvent.click(screen.getByRole('button', { name: /تحليل الطلب/ }));
    await waitFor(() => expect((screen.getByLabelText(/الإجمالي/) as HTMLInputElement).value).toBe('22'));
    await save(1);
    await waitFor(() => expect(toast.failed).toHaveBeenCalledWith(TIMED_OUT));
    await save(2);
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(toast.failed).toHaveBeenCalledTimes(1);
    const [first, second] = confirmPosts();
    expect(keyOf(second)).toBe(keyOf(first));
  });

  it('NEGATIVE: reading the pasted text carries no key — it makes nothing', async () => {
    await parse();
    const reads = posts().filter((i) => !JSON.parse(String(i.body)).confirm);
    expect(reads).toHaveLength(1);
    expect(keyOf(reads[0])).toBeNull();
  });
});
