# saving-one-lines-pieces-keeps-the-other-lines-picks.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-005** — «حفظ القطع» on one line throws away the unsaved size/colour picks of the other lines, and says «تم الحفظ»

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * orders-03 — «المقاس واللون لكل قطعة»: «حفظ القطع» ON ONE LINE MUST NOT THROW AWAY WHAT SHE PICKED ON ANOTHER.
 *
 * `OrderPieces.tsx` keeps ONE draft for all lines (`draft: Record<lineId, string[]>`), has one «حفظ القطع» button PER line
 * (line 123) that PUTs that line only (line 64), and then calls `load()` (line 76), which rebuilds the draft of EVERY line
 * from the server (line 45). A colour changed on line 2 and not yet saved is replaced by the stored one, with «تم الحفظ»
 * on the screen.
 *
 * Correct behaviour (asserted): after saving line 1, the box of line 2 still shows the colour she picked for it.
 */

const { apiJson } = vi.hoisted(() => ({ apiJson: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a), apiFetch: vi.fn() }));

import { OrderPieces } from '@/components/orders/OrderPieces';

const combos = (prefix: string) => ({
  combinations: [
    { id: `${prefix}-red`, label: 'أحمر', available: true, free: 5, priceDelta: 0 },
    { id: `${prefix}-blue`, label: 'أزرق', available: true, free: 5, priceDelta: 0 },
  ],
});

/** Two lines of products with colours, each one piece, each already saved as «أحمر». */
const STORED = {
  lines: [
    {
      id: 'line1', productId: 'p1', productName: 'قميص', quantity: 1, freeQuantity: 0, variantSummary: 'أحمر',
      units: [{ variantId: 'a-red', label: 'أحمر', free: false }], variants: combos('a'),
    },
    {
      id: 'line2', productId: 'p2', productName: 'بنطال', quantity: 1, freeQuantity: 0, variantSummary: 'أحمر',
      units: [{ variantId: 'b-red', label: 'أحمر', free: false }], variants: combos('b'),
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  apiJson.mockImplementation(async (_url: string, init?: { method?: string }) => {
    if (init?.method === 'PUT') return { variantDelta: 0 };
    // The server only knows what was SAVED: line 1 after its PUT, line 2 as it always was.
    return STORED;
  });
});
afterEach(cleanup);

describe('the pieces card with two lines', () => {
  it('saving line 1 leaves the unsaved pick of line 2 in its box', async () => {
    render(<OrderPieces orderId="o1" canEdit />);
    await waitFor(() => expect(screen.getAllByRole('combobox')).toHaveLength(2));
    const [first, second] = screen.getAllByRole('combobox') as HTMLSelectElement[];
    expect(second.value).toBe('b-red');

    // She changes BOTH lines to «أزرق» …
    fireEvent.change(first, { target: { value: 'a-blue' } });
    fireEvent.change(second, { target: { value: 'b-blue' } });
    expect((screen.getAllByRole('combobox')[1] as HTMLSelectElement).value).toBe('b-blue');

    // … and presses «حفظ القطع» under the first line.
    fireEvent.click(screen.getAllByRole('button', { name: 'حفظ القطع' })[0]);
    await waitFor(() => expect(apiJson.mock.calls.some((c) => (c[1] as { method?: string } | undefined)?.method === 'PUT')).toBe(true));
    await screen.findByText('تم الحفظ');

    // Only line 1 went to the server.
    const puts = apiJson.mock.calls.filter((c) => (c[1] as { method?: string } | undefined)?.method === 'PUT');
    expect(puts.map((c) => JSON.parse(String((c[1] as { body: string }).body)).itemId)).toEqual(['line1']);
    // Line 2 was never saved — its box must still say what she picked, not silently go back to «أحمر».
    expect(
      (screen.getAllByRole('combobox')[1] as HTMLSelectElement).value,
      'the colour she picked for line 2 was replaced by the stored one while the card said «تم الحفظ»'
    ).toBe('b-blue');
  });
});
```
