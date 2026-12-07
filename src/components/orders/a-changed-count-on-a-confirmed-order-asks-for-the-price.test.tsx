// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

/**
 * «تأكدت من السعر» ON A CONFIRMED ORDER (6/12). The card raises a request; a new count goes WITH the price she typed for it
 * (`changes.sellingPrice`, the line's total) and the word `priceChecked` — never the count alone, never the old price divided.
 */
const { apiFetch, apiJson, ask } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  apiJson: vi.fn(),
  ask: vi.fn(),
}));

vi.mock('@/lib/api-client', () => ({ apiFetch, apiJson }));
// The reason dialog, spied on: `useOrderPatch` and the confirmed-order request both open it.
vi.mock('@/components/ui/Confirm', () => ({ useAsk: () => ask }));
// next/image is not this test's subject.
vi.mock('@/components/ui/ProductThumb', () => ({
  ProductThumb: () => <span data-testid="thumb" />,
}));

import { OrderLinesCard } from './OrderLinesCard';

const CURRENCY = { code: 'JOD', minorUnit: 3 };

/**
 * ONE LINE, THREE UNITS AT 14 — AND THE ORDER'S OWN 42 TAKES IT TO ZERO.
 *
 * Stored: share 42, line total 0. Before the discount the line is 42, which
 * is the figure the server sends, and the discount box opens on 42 beside it.
 */
const ZERO_LINE = {
  id: 'i1',
  productId: 'p1',
  productName: 'مقشر',
  quantity: 3,
  freeQuantity: 0,
  unitPrice: '14' as unknown as number,
  discountShare: '42' as unknown as number,
  lineTotal: '0' as unknown as number,
  beforeDiscount: 42,
};

type Line = typeof ZERO_LINE;

function order(items: Line[], over: Record<string, unknown> = {}) {
  return {
    id: 'o1',
    version: 7,
    // Before confirmation: after it the card raises a request instead of
    // saving, which is the last describe below.
    confirmationStatus: 'NEW',
    totalAmount: 2.5,
    quantity: 3,
    sellingPrice: 42,
    discountAmount: 42,
    deliveryFee: 2.5,
    priceIncludesDelivery: false,
    internalNotes: null,
    customerNotes: null,
    items,
    product: { name: 'مقشر', image: null },
    productNameSnapshot: 'مقشر',
    productImageSnapshot: null,
    offer: null,
    deliveryProvider: { id: 'dp1', name: 'شركة' },
    ...over,
  };
}

function draw(items: Line[] = [ZERO_LINE], over: Record<string, unknown> = {}) {
  return render(
    <OrderLinesCard
      order={order(items, over)}
      currency={CURRENCY}
      canEdit
      onAcquireLock={() => {}}
      onSaved={() => {}}
    />
  );
}

/** Every line-price box inside `ProductLinesEditor`, by its own placeholder. */
const priceBoxes = () => screen.getAllByPlaceholderText('سعر السطر') as HTMLInputElement[];
const priceBox = () => priceBoxes()[0];


const LINE = {
  id: 'i-cream', productId: 'p-cream', productName: 'كريم', quantity: 3, freeQuantity: 0,
  unitPrice: '25' as unknown as number, discountShare: '0' as unknown as number, lineTotal: '25' as unknown as number, beforeDiscount: 25,
};
const CONFIRMED = { confirmationStatus: 'CONFIRMED', discountAmount: 0, sellingPrice: 25, quantity: 3, totalAmount: 27.5 };

const saveButton = () => screen.getByRole('button', { name: /حفظ بيانات الطلب/ }) as HTMLButtonElement;

async function openEditor() {
  await userEvent.click(screen.getByRole('button', { name: /تعديل/ }));
  await waitFor(() => expect(priceBoxes().length).toBeGreaterThan(0));
}

beforeEach(() => {
  apiJson.mockImplementation(async (url: string) =>
    String(url).includes('change-requests')
      ? { request: { id: 'r1' }, readyToApply: false, orderStatus: 'CONFIRMED' }
      : { products: [{ id: 'p-cream', name: 'كريم', basePrice: 9, offers: [], liveOffers: LIVE }] }
  );
  apiFetch.mockResolvedValue(new Response('{}', { status: 200 }));
  ask.mockResolvedValue('الزبون طلب قطعة زيادة');
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// Visible offers of the product (7/12): «٤ بـ٩٠» on sale; there is none for 5.
const LIVE = [{ id: 'o4', name: '٤ بـ٩٠', quantity: 4, price: 90, freeQuantity: 0, isDefault: true }];

const raisedBody = () => {
  const call = apiJson.mock.calls.find((c) => String(c[0]).includes('change-requests'));
  return call ? JSON.parse(call[1].body) : null;
};

describe('a confirmed order: the new count travels with its typed, confirmed price', () => {
  it('the + to a count with no visible offer (5) empties the price box and shuts the save', async () => {
    render(<OrderLinesCard order={order([LINE], CONFIRMED)} currency={CURRENCY} canEdit onAcquireLock={() => {}} onSaved={() => {}} />);
    await openEditor();
    await waitFor(() => expect(screen.getByRole('option', { name: /٤ بـ٩٠/ })).toBeTruthy());
    await userEvent.click(screen.getByRole('button', { name: 'زد الكمية' }));
    await userEvent.click(screen.getByRole('button', { name: 'زد الكمية' }));
    expect(priceBoxes()[0].value).toBe('');
    expect(saveButton().disabled).toBe(true);
  });

  it('type the price, press «تأكدت من السعر», save: the request carries quantity, sellingPrice and priceChecked', async () => {
    render(<OrderLinesCard order={order([LINE], CONFIRMED)} currency={CURRENCY} canEdit onAcquireLock={() => {}} onSaved={() => {}} />);
    await openEditor();
    await waitFor(() => expect(screen.getByRole('option', { name: /٤ بـ٩٠/ })).toBeTruthy());
    await userEvent.click(screen.getByRole('button', { name: 'زد الكمية' }));
    await userEvent.click(screen.getByRole('button', { name: 'زد الكمية' }));
    await userEvent.type(priceBoxes()[0], '30');
    await userEvent.click(screen.getByRole('button', { name: 'تأكدت من السعر' }));
    await userEvent.click(saveButton());
    await waitFor(() => expect(raisedBody()).not.toBeNull());
    const body = raisedBody();
    expect(body.changes.quantity).toEqual({ to: 5 });
    expect(body.changes.sellingPrice).toEqual({ to: 30 });
    expect(body.priceChecked).toBe(true);
  });

  it('a note alone changes no count: no price asked, none sent', async () => {
    render(<OrderLinesCard order={order([LINE], CONFIRMED)} currency={CURRENCY} canEdit onAcquireLock={() => {}} onSaved={() => {}} />);
    await openEditor();
    await userEvent.type(screen.getByPlaceholderText(/ما طلبه العميل/), 'التوصيل بعد العصر');
    expect(screen.queryByTestId('price-confirm')).toBeNull();
    await userEvent.click(saveButton());
    await waitFor(() => expect(raisedBody()).not.toBeNull());
    const body = raisedBody();
    expect(body.changes.sellingPrice).toBeUndefined();
    expect(body.changes.quantity).toBeUndefined();
    expect(body.priceChecked).toBeUndefined();
  });

  it('7/12: 3 → 4 finds the visible «٤ بـ٩٠»: 90 by itself, no press, the request carries 90 and no word', async () => {
    render(<OrderLinesCard order={order([LINE], CONFIRMED)} currency={CURRENCY} canEdit onAcquireLock={() => {}} onSaved={() => {}} />);
    await openEditor();
    await waitFor(() => expect(screen.getByRole('option', { name: /٤ بـ٩٠/ })).toBeTruthy());
    await userEvent.click(screen.getByRole('button', { name: 'زد الكمية' }));
    expect(priceBoxes()[0].value).toBe('90');
    expect(screen.queryByTestId('price-confirm')).toBeNull();
    expect(saveButton().disabled).toBe(false);
    await userEvent.click(saveButton());
    await waitFor(() => expect(raisedBody()).not.toBeNull());
    const body = raisedBody();
    expect(body.changes.quantity).toEqual({ to: 4 });
    expect(body.changes.sellingPrice).toEqual({ to: 90 });
    expect(body.priceChecked).toBe(false);
  });

  it('7/12: 3 → 5 has no visible offer: empty, shut, and the request waits for the typed price and the press', async () => {
    render(<OrderLinesCard order={order([LINE], CONFIRMED)} currency={CURRENCY} canEdit onAcquireLock={() => {}} onSaved={() => {}} />);
    await openEditor();
    await waitFor(() => expect(screen.getByRole('option', { name: /٤ بـ٩٠/ })).toBeTruthy());
    await userEvent.click(screen.getByRole('button', { name: 'زد الكمية' }));
    await userEvent.click(screen.getByRole('button', { name: 'زد الكمية' }));
    expect(priceBoxes()[0].value).toBe('');
    expect(saveButton().disabled).toBe(true);
  });
});
