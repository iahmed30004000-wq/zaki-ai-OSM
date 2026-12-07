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
vi.mock('@/hooks/useProducts', () => ({ useProducts: () => ({ products: [], loading: false }) }));
vi.mock('@/components/ui/ProductPicker', () => ({ ProductPicker: () => <span /> }));

import { ChangeRequestDialog } from '@/components/screens/confirmation/ActionDialogs';

afterEach(cleanup);

const draw = (onSubmit = vi.fn()) => {
  render(<ChangeRequestDialog open orderNumber="SY-1" onClose={() => {}} onSubmit={onSubmit} />);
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
