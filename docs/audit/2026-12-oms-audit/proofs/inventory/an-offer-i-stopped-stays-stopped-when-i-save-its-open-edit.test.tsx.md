# an-offer-i-stopped-stays-stopped-when-i-save-its-open-edit.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-059** — «عروض المنتج»: the «تعديل» form holds a whole copy of the offer while the row's buttons stay live — «حفظ العرض» puts a paused offer back on sale and undoes «الافتراضي» and the order of the rows

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * AUDIT PROOF (inventory) — the card «عروض المنتج» on /products/[id].
 *
 * «تعديل» copies the WHOLE row into the form's draft (status, default star, place in the list). The row's own presses
 * («إيقاف/تفعيل» · «اجعله الافتراضي» · «حذف» · the arrows) stay live while the form is open and write to the door at
 * once. «حفظ العرض» then sends the draft's old `status` / `isDefault` / `sortOrder` back, and the door writes what it
 * is sent.
 *
 * So: the owner opens «تعديل» on an offer, sees the price is wrong, presses «إيقاف» on its row to take it off sale,
 * fixes the name and presses «حفظ العرض» — the offer is ACTIVE again, with no word on the screen.
 *
 * CORRECT behaviour asserted here (fails today): once the door was told «INACTIVE», saving the open edit of that same
 * offer does not turn it back on. (A fix that disables the row presses while the form is open passes too: then the door
 * is never told INACTIVE in this flow.)
 *
 * The scaffold is the one of `src/components/products/the-offers-card-keeps-its-figures-and-wire.test.tsx`.
 */

const { screenApi, confirmMock } = vi.hoisted(() => ({ screenApi: vi.fn(), confirmMock: vi.fn() }));
vi.mock('@/lib/screen-api', () => ({ screenApi }));
vi.mock('@/components/ui/Confirm', () => ({ useConfirm: () => confirmMock }));

import { ProductOffers } from '@/components/products/ProductOffers';

type Row = Record<string, unknown>;
let rows: Row[];
let sent: Array<{ path: string; method: string; body: Row | null }>;

beforeEach(() => {
  // jsdom has no ResizeObserver, and the drag library measures its drop zones with one.
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  rows = [
    {
      id: 'offer-a', name: 'ثلاث قطع', quantity: 3, freeQuantity: 0, sellingPrice: 45, compareAtPrice: null, endsAt: null, discount: 0,
      deliveryIncluded: true, postOrderOffer: false, isDefault: false, sortOrder: 0, status: 'ACTIVE',
    },
    {
      id: 'offer-b', name: 'قطعة واحدة', quantity: 1, freeQuantity: 0, sellingPrice: 20, compareAtPrice: null, endsAt: null, discount: 0,
      deliveryIncluded: true, postOrderOffer: false, isDefault: true, sortOrder: 1, status: 'ACTIVE',
    },
  ];
  sent = [];
  confirmMock.mockReset();
  confirmMock.mockResolvedValue(true);
  // A door that does what `PATCH /api/offers/[id]` does with the columns it is sent: it writes them.
  screenApi.mockImplementation(async (path: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method === 'GET') return { offers: JSON.parse(JSON.stringify(rows)), minorUnit: 3 };
    const body = init?.body === undefined ? null : (JSON.parse(String(init.body)) as Row);
    sent.push({ path, method, body });
    const m = /^\/api\/offers\/(.+)$/.exec(path);
    if (method === 'PATCH' && m && body) {
      rows = rows.map((r) => (r.id === m[1] ? { ...r, ...(body.status !== undefined ? { status: body.status } : {}), ...(body.name !== undefined ? { name: body.name } : {}) } : r));
    }
    return { success: true };
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const rowsOf = () => screen.getAllByRole('listitem');
const click = async (el: Element) => {
  await act(async () => {
    fireEvent.click(el);
  });
};

describe('the offers card: a row press while the edit form is open', () => {
  it('an offer I stopped stays stopped when I then save its open edit', async () => {
    render(<ProductOffers productId="prod-1" basePrice={20} currency="JOD" canManage />);
    await screen.findAllByRole('listitem');

    // 1. «تعديل» on «ثلاث قطع»: the form opens under the list.
    await click(within(rowsOf()[0]).getByLabelText('تعديل'));
    expect(screen.getByText('حفظ العرض')).toBeTruthy();

    // 2. With the form open, «إيقاف» on the same row (if the screen still lets me press it).
    const off = within(rowsOf()[0]).queryByTitle('إيقاف') as HTMLButtonElement | null;
    if (off && !off.disabled) {
      await click(off);
      await waitFor(() => expect(sent.some((s) => s.body?.status === 'INACTIVE')).toBe(true));
    }
    const toldInactive = sent.some((s) => s.path === '/api/offers/offer-a' && s.body?.status === 'INACTIVE');

    // 3. I fix the name and save the form.
    fireEvent.change(screen.getByLabelText('اسم العرض'), { target: { value: 'ثلاث قطع — عرض الشتاء' } });
    await click(screen.getByText('حفظ العرض'));
    await waitFor(() => expect(sent.filter((s) => s.path === '/api/offers/offer-a' && s.body?.name).length).toBe(1));

    // CORRECT: what I stopped is still stopped. TODAY the save carries "status":"ACTIVE" and the door turns it back on.
    const a = rows.find((r) => r.id === 'offer-a')!;
    expect(a.name).toBe('ثلاث قطع — عرض الشتاء');
    expect(a.status).toBe(toldInactive ? 'INACTIVE' : 'ACTIVE');
  });
});
```
