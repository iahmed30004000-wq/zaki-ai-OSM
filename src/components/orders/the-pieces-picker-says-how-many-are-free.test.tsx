// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

/**
 * THE PICKER OF THE ORDER WINDOW (8/12): with the piece-correction switch ON the door sends `free` per combination — a 0-free one
 * the piece does not carry is not an <option> at all, and each shown one says «متاح N». Without `free` (switch OFF) it is the
 * picker it always was: «— نفدت» on the sold-out ones, disabled.
 */
const lines = vi.hoisted(() => ({ on: true }));
vi.mock('@/lib/api-client', () => ({
  apiJson: async () => ({
    lines: [
      {
        id: 'i1', productName: 'هودي', quantity: 1, freeQuantity: 0, variantSummary: 'رمادي',
        units: [{ variantId: 'v-grey', label: 'رمادي', free: false }],
        variants: {
          combinations: lines.on
            ? [
                { id: 'v-black', label: 'أسود', priceDelta: 0, available: true, free: 5 },
                { id: 'v-grey', label: 'رمادي', priceDelta: 0, available: false, free: 0 },
              ]
            : [
                { id: 'v-black', label: 'أسود', priceDelta: 0, available: true },
                { id: 'v-navy', label: 'كحلي', priceDelta: 0, available: false },
                { id: 'v-grey', label: 'رمادي', priceDelta: 0, available: false },
              ],
        },
      },
    ],
  }),
}));

import { OrderPieces } from './OrderPieces';

afterEach(cleanup);

describe('OrderPieces', () => {
  it('switch ON: shows «متاح N» on every offered colour, the recorded 0-free one stays, no «نفدت»', async () => {
    lines.on = true;
    render(<OrderPieces orderId="o1" canEdit />);
    await waitFor(() => expect(screen.getByText(/أسود — متاح 5/)).toBeTruthy());
    expect(screen.getByText(/رمادي — متاح 0/)).toBeTruthy();
    expect(screen.queryByText(/نفدت/)).toBeNull();
  });
  it('a colour with 0 free that the piece does not carry is not drawn', async () => {
    lines.on = true;
    render(<OrderPieces orderId="o1" canEdit />);
    await waitFor(() => screen.getByText(/أسود — متاح 5/));
    expect(screen.queryByText(/كحلي/)).toBeNull();
  });
  it('switch OFF: the picker it always was — «— نفدت» on the sold-out ones, no counts', async () => {
    lines.on = false;
    render(<OrderPieces orderId="o1" canEdit />);
    await waitFor(() => expect(screen.getByText(/كحلي — نفدت/)).toBeTruthy());
    expect(screen.queryByText(/متاح/)).toBeNull();
  });
});
