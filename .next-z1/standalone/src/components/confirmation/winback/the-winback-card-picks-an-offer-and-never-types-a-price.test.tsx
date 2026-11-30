// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * «كرت طلب الاسترجاع» (2.5-D): the server's offers and prices, no box a price could be typed into, «تأكيد» only after a call and a
 * pick, her pick sent as an id and the version and nothing else, «ما ردّ» told it is final before it is sent, and the ordinary card
 * drawn for any other order.
 */
const { api, yes } = vi.hoisted(() => ({ api: vi.fn(), yes: vi.fn(async () => true) }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a) }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ failed: vi.fn(), done: vi.fn(), warn: vi.fn() }) }));
vi.mock('@/components/ui/Confirm', () => ({ useConfirm: () => yes }));
vi.mock('@/components/orders/OrderRef', () => ({ OrderRef: ({ number }: { number: string }) => <span>{number}</span> }));
vi.mock('@/components/orders/ContactButtons', () => ({ ContactButtons: () => <div data-testid="contact" /> }));

import { WinbackOrderCard } from './WinbackOrderCard';

const offer = (offerId: string, name: string, units: number, price: number, listPrice: number) => ({
  offerId, name, quantity: units, freeQuantity: 0, units, price, listPrice, discounted: price < listPrice, deliveryIncluded: true, isDefault: false,
});
const card = (over: Record<string, unknown> = {}) => ({
  active: true,
  order: {
    id: 'w1', orderNumber: 'WB-1', version: 4, status: 'NEW', ended: false, product: 'منتج ألف', pieces: 1, total: 15, currency: 'USD', minorUnit: 2,
    oldOrderNumber: 'ORD-1', lostReasonAr: 'السعر مرتفع', appointmentAt: null, preferredTime: null, regionRequiredAr: null,
  },
  customer: { name: 'ألف', city: 'عمّان', address: null, phone: '0790000000' },
  pricing: 'DISCOUNT',
  productActive: true,
  offers: [offer('o1', 'قطعة', 1, 12, 15), offer('o3', 'تلات قطع', 3, 25, 30)],
  selectedOfferId: null,
  attempts: 1,
  callProof: null,
  callHelperLink: null,
  ...over,
});

let current: unknown = card();
const posts = () => api.mock.calls.filter((c) => c[1]?.method === 'POST').map((c) => [c[0], JSON.parse(c[1].body)]);
const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;

beforeEach(() => {
  vi.clearAllMocks();
  yes.mockResolvedValue(true);
  current = card();
  api.mockImplementation(async (url: string, init?: { method?: string }) => {
    if (!init?.method) return { card: current };
    if (url === '/api/confirmation/winback/card/w1') return { ok: true, version: 5 };
    return { success: true };
  });
});
afterEach(cleanup);

describe('the offers are the server’s, and nothing is typed', () => {
  it('both offers with their prices, the list price struck, and no price box anywhere', async () => {
    const { container } = render(<WinbackOrderCard orderId="w1" onDone={() => {}} />);
    await screen.findByText('تلات قطع');
    expect(container.textContent).toContain('25');
    expect(container.textContent).toContain('30');
    expect(container.querySelectorAll('input[type="radio"]')).toHaveLength(2);
    expect(container.querySelectorAll('input[type="number"], input[type="text"]')).toHaveLength(0);
    expect(container.textContent).not.toMatch(/[٠-٩]/);
  });

  it('«تأكيد» waits for a pick; her press sends the offer’s id and the version, then confirms at the new version', async () => {
    const onDone = vi.fn();
    render(<WinbackOrderCard orderId="w1" onDone={onDone} />);
    await screen.findByText('تلات قطع');
    expect(button('تأكيد الطلب').disabled).toBe(true);
    fireEvent.click(screen.getAllByRole('radio')[1]);
    expect(button('تأكيد الطلب').disabled).toBe(false);
    fireEvent.click(button('تأكيد الطلب'));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(posts()).toEqual([
      ['/api/confirmation/winback/card/w1', { offerId: 'o3', expectedVersion: 4 }],
      ['/api/orders/w1/confirmation', { action: 'confirm', expectedVersion: 5 }],
    ]);
  });

  it('NEGATIVE: with no call on the order, «تأكيد» and «طلب موعد» stay shut', async () => {
    current = card({ attempts: 0 });
    render(<WinbackOrderCard orderId="w1" onDone={() => {}} />);
    await screen.findByText('تلات قطع');
    fireEvent.click(screen.getAllByRole('radio')[0]);
    expect(button('تأكيد الطلب').disabled).toBe(true);
    expect(button('طلب موعد').disabled).toBe(true);
  });

  it('a refusal of the confirmation is said as the server said it, and the card is read again', async () => {
    api.mockImplementation(async (url: string, init?: { method?: string }) => {
      if (!init?.method) return { card: current };
      if (url.endsWith('/confirmation')) throw new Error('سعر الطلب مو سعر عرض من العروض المسموحة هلّق.');
      return { ok: true, version: 5 };
    });
    const onDone = vi.fn();
    render(<WinbackOrderCard orderId="w1" onDone={onDone} />);
    await screen.findByText('تلات قطع');
    fireEvent.click(screen.getAllByRole('radio')[1]);
    fireEvent.click(button('تأكيد الطلب'));
    await screen.findByText('سعر الطلب مو سعر عرض من العروض المسموحة هلّق.');
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe('«ما ردّ» is final, and says so', () => {
  it('asks first; only her yes sends the attempt', async () => {
    yes.mockResolvedValueOnce(false);
    render(<WinbackOrderCard orderId="w1" onDone={() => {}} />);
    await screen.findByText('تلات قطع');
    fireEvent.click(button('لا يرد'));
    await waitFor(() => expect(yes).toHaveBeenCalledTimes(1));
    expect(JSON.stringify(yes.mock.calls[0])).toContain('نهائي');
    expect(posts()).toEqual([]);
    fireEvent.click(button('مشغول'));
    await waitFor(() => expect(posts()).toEqual([['/api/orders/w1/contact-attempts', { contactMethod: 'PHONE', result: 'BUSY' }]]));
  });

  it.each([
    [{ state: 'NO_OPENED', unlocksAtMs: null }],
    [{ state: 'WAIT', unlocksAtMs: Date.now() + 20_000 }],
  ])('NEGATIVE: shut while the server’s proof says %o', async (proof) => {
    current = card({ callProof: { ...proof, serverNow: Date.now() } });
    render(<WinbackOrderCard orderId="w1" onDone={() => {}} />);
    await screen.findByText('تلات قطع');
    for (const name of ['لا يرد', 'مشغول', 'مغلق']) expect(button(name).disabled).toBe(true);
  });
});

describe('any other order', () => {
  it('draws the ordinary card it was handed', async () => {
    current = { active: false };
    render(<WinbackOrderCard orderId="w1" onDone={() => {}} fallback={<div>الكرت العادي</div>} />);
    await screen.findByText('الكرت العادي');
    expect(screen.queryByTestId('winback-order-card')).toBeNull();
  });
});
