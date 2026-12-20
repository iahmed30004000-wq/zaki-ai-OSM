// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * THE «استلام» WINDOW ASKS EACH COLOUR (the owner, 20/12): a product with colours or sizes shows a table — the colour, how many
 * are there, how many came in — and the receipt's quantity is the table's total. A product without options keeps its one box.
 */

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));

import { ReceiveDialog } from './ReceiveDialog';

const COLOURS = [
  { variantId: 'v1', label: 'أسود', onShelf: 20, warehouses: { w1: 12, w2: 8 } },
  { variantId: 'v2', label: 'خمري', onShelf: 5, warehouses: { w1: 5, w2: 0 } },
  { variantId: 'v3', label: 'كحلي', onShelf: 0, warehouses: { w1: 0, w2: 0 } },
];
const TWO = [{ id: 'w1', name: 'عين ترما' }, { id: 'w2', name: 'قدسيا' }];
let answer: () => Promise<unknown>;

beforeEach(() => {
  api.mockReset();
  answer = async () => ({ combinations: COLOURS });
  api.mockImplementation((url: string) => (url.startsWith('/api/inventory/receive-options') ? answer() : Promise.resolve({ success: true })));
});
afterEach(cleanup);

const draw = (over: { hasOptions?: boolean; warehouses?: typeof TWO } = {}) => {
  const onSaved = vi.fn();
  render(
    <ReceiveDialog
      product={{ id: 'p1', name: 'هودي', remaining: 25, lastUnitCost: 3, ...(over.hasOptions === false ? {} : { hasOptions: true }) }}
      onClose={() => {}}
      onSaved={onSaved}
      warehouses={over.warehouses}
    />
  );
  return onSaved;
};
const box = (label: string) => screen.getByLabelText(`استلمت من «${label}»`) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(box(label), { target: { value } });
const press = () => screen.getByRole('button', { name: 'استلام' }) as HTMLButtonElement;
const shelf = () => [...document.querySelectorAll('[data-figure="onShelf"]')].map((e) => e.textContent);
const total = () => document.querySelector('[data-figure="received"]')!.textContent;
const posted = () => JSON.parse((api.mock.calls.find(([u]) => u === '/api/inventory')![1] as RequestInit).body as string);

describe('a product with colours', () => {
  it('a row per colour with what the chosen warehouse holds; the total adds itself; the body names each colour', async () => {
    const onSaved = draw({ warehouses: TWO });
    await screen.findByText('أسود');
    expect(screen.queryByLabelText('الكمية المستلمة')).toBeNull();
    // No warehouse yet: no figure is claimed.
    expect(shelf()).toEqual(['—', '—', '—']);
    fireEvent.change(screen.getByLabelText('المخزن اللي دخلت عليه البضاعة'), { target: { value: 'w1' } });
    expect(shelf()).toEqual(['12', '5', '0']);
    expect(press().disabled).toBe(true);
    type('أسود', '10');
    type('كحلي', '4');
    expect(total()).toBe('14');
    fireEvent.click(press());
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('أُضيفت 14 وحدة إلى هودي'));
    // «خمري» was left blank: it is not sent at all.
    expect(posted()).toEqual({
      action: 'receive', productId: 'p1', quantity: 14, variants: [{ variantId: 'v1', quantity: 10 }, { variantId: 'v3', quantity: 4 }],
      zeroCostReason: null, note: null, warehouseId: 'w1',
    });
  });

  it('a store that is not placed shows the store’s figure and sends no warehouse', async () => {
    draw();
    await screen.findByText('أسود');
    expect(shelf()).toEqual(['20', '5', '0']);
    type('خمري', '3');
    fireEvent.click(press());
    await waitFor(() => expect(api.mock.calls.some(([u]) => u === '/api/inventory')).toBe(true));
    expect('warehouseId' in posted()).toBe(false);
  });

  it('NEGATIVE: something that is not a whole number holds the press', async () => {
    draw();
    await screen.findByText('أسود');
    type('أسود', '5');
    expect(press().disabled).toBe(false);
    type('خمري', '2.5');
    expect(press().disabled).toBe(true);
    type('خمري', '-1');
    expect(press().disabled).toBe(true);
    type('خمري', '');
    expect(press().disabled).toBe(false);
  });

  it('Enter goes to the next colour and never sends; Arabic digits are read as digits', async () => {
    draw();
    await screen.findByText('أسود');
    type('أسود', '١٠');
    expect(box('أسود').value).toBe('10');
    expect(total()).toBe('10');
    box('أسود').focus();
    // `false` = the default (sending the form) was prevented.
    expect(fireEvent.keyDown(box('أسود'), { key: 'Enter' })).toBe(false);
    expect(document.activeElement).toBe(box('خمري'));
    expect(fireEvent.keyDown(box('كحلي'), { key: 'Enter' })).toBe(false);
  });

  it('a refusal says why, reads the rows again and keeps what was typed', async () => {
    const onSaved = draw();
    await screen.findByText('أسود');
    type('خمري', '3');
    api.mockImplementation((url: string) => (url.startsWith('/api/inventory/receive-options') ? answer() : Promise.reject(new Error('اللون موقوف'))));
    answer = async () => ({ combinations: COLOURS.slice(0, 2) });
    fireEvent.click(press());
    await screen.findByText('اللون موقوف');
    await waitFor(() => expect(screen.queryByText('كحلي')).toBeNull());
    expect(box('خمري').value).toBe('3');
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('a figure that could not be read is a dash, and the receipt still goes', async () => {
    answer = async () => ({ combinations: COLOURS.map((c) => ({ ...c, onShelf: null })) });
    draw();
    await screen.findByText('أسود');
    expect(shelf()).toEqual(['—', '—', '—']);
    type('أسود', '1');
    expect(press().disabled).toBe(false);
  });

  it('the colours could not be read: it says so, nothing can be sent, and «جرّب مرة تانية» asks again', async () => {
    answer = async () => {
      throw new Error('down');
    };
    draw();
    await screen.findByText(/ما قدرنا نجيب ألوان/);
    expect(press().disabled).toBe(true);
    answer = async () => ({ combinations: COLOURS });
    fireEvent.click(screen.getByRole('button', { name: 'جرّب مرة تانية' }));
    await screen.findByText('أسود');
  });

  it('every colour is switched off: one box, like any other product', async () => {
    answer = async () => ({ combinations: [] });
    draw();
    fireEvent.change(await screen.findByLabelText('الكمية المستلمة'), { target: { value: '6' } });
    fireEvent.click(press());
    await waitFor(() => expect(api.mock.calls.some(([u]) => u === '/api/inventory')).toBe(true));
    expect(posted()).toMatchObject({ quantity: 6 });
    expect('variants' in posted()).toBe(false);
  });
});

describe('a product without options', () => {
  it('keeps its one box and asks nothing', () => {
    draw({ hasOptions: false });
    expect(screen.getByLabelText('الكمية المستلمة')).toBeTruthy();
    expect(document.querySelector('[data-receive-colours]')).toBeNull();
    expect(api).not.toHaveBeenCalled();
  });
});
