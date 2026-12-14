// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * ═════════════════════════════════════════════════════════════════
 * THE PRODUCT PAGE SAYS WHERE THE PIECES ARE (the owner, 13/12)
 *
 * «بالمستودع 284 · محجوز 125 · متاح 159» — and the shelf held 208. The page now prints the owner's model as the server sent it:
 * متاح · محجوز · مشحون (مع المندوب · راجع) · بالمستودع · الكل. Held here:
 *
 *  · the hoodie's numbers appear as given — and NOTHING is added up on the screen (an answer whose figures do not add up prints
 *    its figures, so a sum computed here would show);
 *  · «مشحون» says what it is made of only when something is with the courier;
 *  · with no `buckets` (the server could not read them) the card says what it always said — never a mix of the two;
 *  · the headline on top says «متاح X من Y بالمستودع»;
 *  · the headline and the card ask the door ONCE between them, and a finished read is never kept.
 * ═════════════════════════════════════════════════════════════════
 */

const { apiJson } = vi.hoisted(() => ({ apiJson: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a) }));
vi.mock('@/context/AppContext', () => ({ useApp: () => ({ locale: 'ar', t: {}, currentUser: { id: 'u1', role: 'CUSTOM', permissions: [], status: 'ACTIVE' } }) }));
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));

import { ProductStock } from './ProductStock';
import { ProductHeadline } from './ProductHeadline';
import { readProductStock, type ProductStockAnswer } from './stock-read';

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  apiJson.mockReset();
});

/** The same answer with one key left out — what an older door (or one that could not read the buckets) says. */
const without = <T extends object, K extends keyof T>(o: T, key: K): Omit<T, K> =>
  Object.fromEntries(Object.entries(o).filter(([k]) => k !== key)) as Omit<T, K>;

/** The hoodie of 13/12: the old fields as they were (284 · 125 · 159) and, beside them, where the pieces are. */
const HOODIE: ProductStockAnswer = {
  onHand: 284,
  reserved: 125,
  available: 159,
  buckets: { free: 159, booked: 33, shipped: { total: 92, withCourier: 65, comingBack: 27 }, inWarehouse: 192, owned: 284 },
  batchCount: 3,
  currencyCode: 'SYP',
  sourceType: 'PURCHASED',
};

const tile = (label: string) => screen.getByText(label).closest('div.rounded-lg') as HTMLElement;
const draw = () => render(<ProductStock productId="p1" canReceive={false} canProduce={false} />);

describe('the stock card', () => {
  it('prints the hoodie as the server said it: 159 free · 33 booked · 92 shipped (65 with the courier, 27 coming back) · 192 in the warehouse · 284 in all', async () => {
    apiJson.mockResolvedValue(HOODIE);
    draw();
    await screen.findByText('الكل');
    expect(tile('متاح للبيع').textContent).toContain('159');
    expect(tile('محجوز لطلبات').textContent).toContain('33');
    expect(tile('مشحون').textContent).toContain('92');
    expect(tile('مشحون').textContent).toContain('مع المندوب 65');
    expect(tile('مشحون').textContent).toContain('راجع، لسا ما انستلم 27');
    expect(tile('بالمستودع').textContent).toContain('192');
    expect(tile('الكل').textContent).toContain('284');
  });

  it('and the old «محجوز 125» (booked AND shipped, one number) is not on the card — it was the figure that hid the courier’s 92', async () => {
    apiJson.mockResolvedValue(HOODIE);
    draw();
    await screen.findByText('الكل');
    expect(document.body.textContent).not.toContain('125');
  });

  it('NOTHING is added up here: an answer whose figures do not add up is printed as given', async () => {
    apiJson.mockResolvedValue({ ...HOODIE, buckets: { free: 1, booked: 2, shipped: { total: 4, withCourier: 1, comingBack: 1 }, inWarehouse: 50, owned: 99 } });
    draw();
    await screen.findByText('الكل');
    expect(tile('بالمستودع').textContent).toContain('50');
    expect(tile('الكل').textContent).toContain('99');
    expect(tile('مشحون').textContent).toContain('4');
    expect(tile('مشحون').textContent).toContain('مع المندوب 1');
    expect(tile('مشحون').textContent).toContain('راجع، لسا ما انستلم 1');
  });

  it('«مشحون» says what it is made of only when something is with the courier — and each line only when it is not zero', async () => {
    apiJson.mockResolvedValue({ ...HOODIE, buckets: { free: 10, booked: 0, shipped: { total: 0, withCourier: 0, comingBack: 0 }, inWarehouse: 10, owned: 10 } });
    draw();
    await screen.findByText('الكل');
    expect(screen.queryByText(/مع المندوب/)).toBeNull();
    expect(screen.queryByText(/راجع/)).toBeNull();
    cleanup();
    apiJson.mockResolvedValue({ ...HOODIE, buckets: { ...HOODIE.buckets!, shipped: { total: 65, withCourier: 65, comingBack: 0 } } });
    draw();
    await screen.findByText(/مع المندوب 65/);
    expect(screen.queryByText(/راجع، لسا ما انستلم/)).toBeNull();
  });

  it('an oversold shelf is shown as the shortage it is: «متاح» below zero is printed, in the warning tone — never clipped to 0', async () => {
    apiJson.mockResolvedValue({ ...HOODIE, buckets: { free: -5, booked: 8, shipped: { total: 0, withCourier: 0, comingBack: 0 }, inWarehouse: 3, owned: 3 } });
    draw();
    await screen.findByText('الكل');
    expect(tile('متاح للبيع').textContent).toContain('-5');
    expect(tile('متاح للبيع').className).toContain('destructive');
  });

  it('with no `buckets` the card says what it always said — بالمستودع (the batches) · محجوز · متاح — and none of the new tiles', async () => {
    const old = without(HOODIE, 'buckets');
    apiJson.mockResolvedValue(old);
    draw();
    await screen.findByText('بالمستودع');
    expect(tile('بالمستودع').textContent).toContain('284');
    expect(tile('محجوز لطلبات').textContent).toContain('125');
    expect(tile('متاح للبيع').textContent).toContain('159');
    expect(screen.queryByText('مشحون')).toBeNull();
    expect(screen.queryByText('الكل')).toBeNull();
  });

  it('the old tiles never pass for the new figure: with no `buckets` a note says «بالمستودع» there still counts what is with the courier — and with `buckets` there is no such note', async () => {
    apiJson.mockResolvedValue(without(HOODIE, 'buckets'));
    draw();
    await screen.findByText(/هاي أرقام الدفعات القديمة/);
    expect(document.body.textContent).toContain('بيشمل اللي مع المندوب');
    expect(document.body.textContent).toContain('تفصيل «مشحون» ما انقرأ هلأ');
    cleanup();
    apiJson.mockResolvedValue(HOODIE);
    draw();
    await screen.findByText('الكل');
    expect(document.body.textContent).not.toContain('هاي أرقام الدفعات القديمة');
  });
});

describe('the headline', () => {
  it('«متاح 159 من 192 بالمستودع · مشحون 92»', async () => {
    apiJson.mockResolvedValue(HOODIE);
    render(<ProductHeadline productId="p1" />);
    await screen.findByText(/من 192 بالمستودع/);
    expect(screen.getByText('159')).toBeTruthy();
    expect(screen.getByText(/مشحون 92/)).toBeTruthy();
    expect(document.body.textContent).not.toContain('284');
  });

  it('nothing with the courier: no «مشحون» is said', async () => {
    apiJson.mockResolvedValue({ ...HOODIE, buckets: { free: 10, booked: 0, shipped: { total: 0, withCourier: 0, comingBack: 0 }, inWarehouse: 10, owned: 10 } });
    render(<ProductHeadline productId="p1" />);
    await screen.findByText(/من 10 بالمستودع/);
    expect(screen.queryByText(/مشحون/)).toBeNull();
  });

  it('with no `buckets`: «متاح 159 من 284», as it always said', async () => {
    const old = without(HOODIE, 'buckets');
    apiJson.mockResolvedValue(old);
    render(<ProductHeadline productId="p1" />);
    await screen.findByText('من 284');
    expect(screen.getByText('159')).toBeTruthy();
  });
});

describe('one read for the two of them', () => {
  it('the headline and the card ask the door ONCE between them, and both draw from the one answer', async () => {
    apiJson.mockResolvedValue(HOODIE);
    render(
      <>
        <ProductHeadline productId="p1" />
        <ProductStock productId="p1" canReceive={false} canProduce={false} />
      </>
    );
    await screen.findByText('الكل');
    await screen.findByText(/من 192 بالمستودع/);
    expect(apiJson).toHaveBeenCalledTimes(1);
    expect(apiJson).toHaveBeenCalledWith('/api/products/p1/stock');
  });

  it('a read that has FINISHED is not kept: the next ask (after a save) goes to the door again', async () => {
    apiJson.mockResolvedValue(HOODIE);
    await readProductStock('p9');
    await readProductStock('p9');
    expect(apiJson).toHaveBeenCalledTimes(2);
  });

  it('two products are two reads, and one ask in flight is shared by everyone who asks while it is', async () => {
    const finishers: Array<(v: unknown) => void> = [];
    apiJson.mockImplementation(() => new Promise((resolve) => { finishers.push(resolve); }));
    const a = readProductStock('pa');
    const b = readProductStock('pa');
    const c = readProductStock('pb');
    expect(apiJson).toHaveBeenCalledTimes(2);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    for (const finish of finishers) finish(HOODIE);
    await expect(a).resolves.toBe(HOODIE);
    await expect(c).resolves.toBe(HOODIE);
  });

  it('a read that FAILED is not kept either, and both readers hear the failure', async () => {
    apiJson.mockRejectedValueOnce(new Error('boom'));
    const first = readProductStock('pf');
    const second = readProductStock('pf');
    await expect(first).rejects.toThrow('boom');
    await expect(second).rejects.toThrow('boom');
    apiJson.mockResolvedValueOnce(HOODIE);
    await expect(readProductStock('pf')).resolves.toBe(HOODIE);
    await waitFor(() => expect(apiJson).toHaveBeenCalledTimes(2));
  });
});
