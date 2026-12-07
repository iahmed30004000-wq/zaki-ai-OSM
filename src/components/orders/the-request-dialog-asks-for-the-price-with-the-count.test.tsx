// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

/**
 * «تأكدت من السعر» IN THE «تعديل» DIALOG OF A CONFIRMED ORDER (the owner, 6/12).
 * Choosing «الكمية» asks for the line's new price as well and the press; nothing can be sent without both, and typing again asks again.
 * Every other field is asked exactly as before.
 */
vi.mock('@/hooks/useRegions', () => ({ useRegions: () => ({ regions: [], countryName: '', loading: false }) }));
// The catalogue the dialog reads (7/12): a product with a visible «٤ بـ٩٠» — and none for 5. A hidden offer is never in `liveOffers`.
const { catalogue } = vi.hoisted(() => ({
  catalogue: {
    current: [{ id: 'p1', name: 'كريم', basePrice: 9, offers: [], liveOffers: [{ id: 'o4', name: '٤ بـ٩٠', quantity: 4, price: 90, freeQuantity: 0, isDefault: true }] }] as unknown[],
  },
}));
vi.mock('@/hooks/useProducts', () => ({ useProducts: () => ({ products: catalogue.current, loading: false }) }));
vi.mock('@/components/ui/ProductPicker', () => ({ ProductPicker: () => <span /> }));

import { ChangeRequestDialog } from '@/components/screens/confirmation/ActionDialogs';

afterEach(cleanup);

const draw = (onSubmit = vi.fn(), productId?: string) => {
  render(<ChangeRequestDialog open orderNumber="SY-1" productId={productId} onClose={() => {}} onSubmit={onSubmit} />);
  return onSubmit;
};
const fieldSelect = () => screen.getAllByRole('combobox')[0] as HTMLSelectElement;
const send = () => screen.getByRole('button', { name: /إرسال الطلب|طبّق الآن/ }) as HTMLButtonElement;

describe('the count carries its price in the dialog', () => {
  it('the count alone cannot be sent; the typed price alone cannot; both and the press can — and the value carries them', async () => {
    const onSubmit = draw();
    fireEvent.change(fieldSelect(), { target: { value: 'quantity' } });
    const [count] = screen.getAllByRole('spinbutton') as HTMLInputElement[];
    await userEvent.type(count, '4');
    expect(send().disabled).toBe(true);

    const price = screen.getByTestId('quantity-price').querySelector('input') as HTMLInputElement;
    await userEvent.type(price, '30');
    expect(send().disabled).toBe(true);

    await userEvent.click(screen.getByRole('button', { name: 'تأكدت من السعر' }));
    expect(send().disabled).toBe(false);

    // typing the price (or the count) again asks again
    await userEvent.type(price, '5');
    expect(send().disabled).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'تأكدت من السعر' }));

    fireEvent.submit(count.closest('form')!);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ intent: 'EDIT', field: 'quantity', to: '4', linePrice: '305', priceChecked: true });
  });

  it('another field is asked as before: no price box, nothing to press', () => {
    draw();
    fireEvent.change(fieldSelect(), { target: { value: 'customerNotes' } });
    expect(screen.queryByTestId('quantity-price')).toBeNull();
    expect(screen.queryByRole('button', { name: 'تأكدت من السعر' })).toBeNull();
  });
});

describe('7/12 · a count with a visible offer takes its price by itself', () => {
  it('4 has the visible «٤ بـ٩٠»: the offer is said, no price box, no press, and the value carries 90 without the word', async () => {
    const onSubmit = draw(vi.fn(), 'p1');
    fireEvent.change(fieldSelect(), { target: { value: 'quantity' } });
    const [count] = screen.getAllByRole('spinbutton') as HTMLInputElement[];
    await userEvent.type(count, '4');
    expect(screen.getByTestId('quantity-offer').textContent).toContain('90');
    expect(screen.queryByTestId('quantity-price')).toBeNull();
    expect(send().disabled).toBe(false);
    fireEvent.submit(count.closest('form')!);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ field: 'quantity', to: '4', linePrice: '90', priceChecked: false });
  });

  it('5 has no visible offer: the price box and the press are back, and the send is shut until both', async () => {
    draw(vi.fn(), 'p1');
    fireEvent.change(fieldSelect(), { target: { value: 'quantity' } });
    const [count] = screen.getAllByRole('spinbutton') as HTMLInputElement[];
    await userEvent.type(count, '5');
    expect(screen.queryByTestId('quantity-offer')).toBeNull();
    expect(screen.getByTestId('quantity-price')).toBeTruthy();
    expect(send().disabled).toBe(true);
  });

  it('a product the dialog does not know falls back to the typed price and the press (never a guess)', async () => {
    draw(vi.fn(), 'unknown');
    fireEvent.change(fieldSelect(), { target: { value: 'quantity' } });
    const [count] = screen.getAllByRole('spinbutton') as HTMLInputElement[];
    await userEvent.type(count, '4');
    expect(screen.getByTestId('quantity-price')).toBeTruthy();
    expect(send().disabled).toBe(true);
  });
});
