// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * F-23 · A-059/A-060 — the card «عروض المنتج» on /products/[id].
 *
 * «تعديل» copies the WHOLE row into the form's draft (status, default star, place in the list). The row's own presses
 * («إيقاف/تفعيل» · «اجعله الافتراضي» · «حذف» · the arrows) stay live while the form is open and write to the door at
 * once. «حفظ العرض» then sends the draft's old `status` / `isDefault` / `sortOrder` back, and the door writes what it
 * is sent.
 *
 * So: the owner opens «تعديل» on an offer, sees the price is wrong, presses «إيقاف» on its row to take it off sale,
 * fixes the name and presses «حفظ العرض» — the offer is ACTIVE again, with no word on the screen.
 *
 * CORRECT behaviour asserted here (the audit's proof; it failed before F-23): once the door was told «INACTIVE», saving the open edit of that same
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

describe('the offers form writes only what it shows (F-23)', () => {
  it('«حفظ العرض» on an existing offer carries no `status`, no `sortOrder`, and no `isDefault` it did not move', async () => {
    render(<ProductOffers productId="prod-1" basePrice={20} currency="JOD" canManage />);
    await screen.findAllByRole('listitem');
    await click(within(rowsOf()[0]).getByLabelText('تعديل'));
    fireEvent.change(screen.getByLabelText('اسم العرض'), { target: { value: 'ثلاث قطع — شتاء' } });
    await click(screen.getByText('حفظ العرض'));
    await waitFor(() => expect(sent.filter((s) => s.method === 'PATCH')).toHaveLength(1));
    const body = sent.find((s) => s.method === 'PATCH')!.body!;
    expect(body.name).toBe('ثلاث قطع — شتاء');
    for (const k of ['status', 'sortOrder', 'isDefault']) expect(k in body).toBe(false);
  });

  it('the default box on the form IS sent when the form moved it', async () => {
    render(<ProductOffers productId="prod-1" basePrice={20} currency="JOD" canManage />);
    await screen.findAllByRole('listitem');
    await click(within(rowsOf()[0]).getByLabelText('تعديل'));
    await click(screen.getByLabelText('العرض الافتراضي'));
    await click(screen.getByText('حفظ العرض'));
    await waitFor(() => expect(sent.filter((s) => s.method === 'PATCH')).toHaveLength(1));
    expect(sent.find((s) => s.method === 'PATCH')!.body!.isDefault).toBe(true);
  });

  it('the end date typed in «ينتهي العرض» is sent, and a cleared box is sent as null', async () => {
    render(<ProductOffers productId="prod-1" basePrice={20} currency="JOD" canManage />);
    await screen.findAllByRole('listitem');
    await click(within(rowsOf()[0]).getByLabelText('تعديل'));
    fireEvent.change(screen.getByLabelText('ينتهي العرض'), { target: { value: '2027-01-05T10:30' } });
    await click(screen.getByText('حفظ العرض'));
    await waitFor(() => expect(sent.filter((s) => s.method === 'PATCH')).toHaveLength(1));
    expect(sent[0].body!.endsAt).toBe(new Date('2027-01-05T10:30').toISOString());

    rows = rows.map((r) => (r.id === 'offer-a' ? { ...r, endsAt: '2027-01-05T10:30:00.000Z' } : r));
    cleanup();
    sent = [];
    render(<ProductOffers productId="prod-1" basePrice={20} currency="JOD" canManage />);
    await screen.findAllByRole('listitem');
    await click(within(rowsOf()[0]).getByLabelText('تعديل'));
    fireEvent.change(screen.getByLabelText('ينتهي العرض'), { target: { value: '' } });
    await click(screen.getByText('حفظ العرض'));
    await waitFor(() => expect(sent.filter((s) => s.method === 'PATCH')).toHaveLength(1));
    expect(sent[0].body!.endsAt).toBeNull();
  });

  it('the box shows the end date on the seller\'s own clock: what she typed is what she reads back', async () => {
    rows = rows.map((r) => (r.id === 'offer-a' ? { ...r, endsAt: new Date('2027-01-05T10:30').toISOString() } : r));
    render(<ProductOffers productId="prod-1" basePrice={20} currency="JOD" canManage />);
    await screen.findAllByRole('listitem');
    await click(within(rowsOf()[0]).getByLabelText('تعديل'));
    expect((screen.getByLabelText('ينتهي العرض') as HTMLInputElement).value).toBe('2027-01-05T10:30');
  });

  it('an existing offer whose end date the form did not touch does not send it (a date changed elsewhere is not overwritten)', async () => {
    rows = rows.map((r) => (r.id === 'offer-a' ? { ...r, endsAt: '2027-03-01T08:00:00.000Z' } : r));
    render(<ProductOffers productId="prod-1" basePrice={20} currency="JOD" canManage />);
    await screen.findAllByRole('listitem');
    await click(within(rowsOf()[0]).getByLabelText('تعديل'));
    fireEvent.change(screen.getByLabelText('اسم العرض'), { target: { value: 'اسم جديد' } });
    await click(screen.getByText('حفظ العرض'));
    await waitFor(() => expect(sent.filter((s) => s.method === 'PATCH')).toHaveLength(1));
    expect('endsAt' in sent[0].body!).toBe(false);
  });

  it('a new offer with an end date sends it with the rest', async () => {
    render(<ProductOffers productId="prod-1" basePrice={20} currency="JOD" canManage />);
    await screen.findAllByRole('listitem');
    await click(screen.getByText('عرض جديد'));
    fireEvent.change(screen.getByLabelText('اسم العرض'), { target: { value: 'عرض الأسبوع' } });
    fireEvent.change(screen.getByLabelText('ينتهي العرض'), { target: { value: '2027-02-01T09:00' } });
    await click(screen.getByText('حفظ العرض'));
    await waitFor(() => expect(sent.filter((s) => s.method === 'POST')).toHaveLength(1));
    const body = sent.find((s) => s.method === 'POST')!.body!;
    expect(body.endsAt).toBe(new Date('2027-02-01T09:00').toISOString());
    expect(body).toMatchObject({ isDefault: false, sortOrder: 2 });
  });

  it('while the form is open the row presses are off (stop, star, delete, arrows)', async () => {
    render(<ProductOffers productId="prod-1" basePrice={20} currency="JOD" canManage />);
    await screen.findAllByRole('listitem');
    await click(within(rowsOf()[0]).getByLabelText('تعديل'));
    for (const li of rowsOf()) {
      for (const label of ['اجعله الافتراضي', 'إيقاف', 'تفعيل', 'حذف', 'لأعلى', 'لأسفل']) {
        const b = within(li).queryByLabelText(label) as HTMLButtonElement | null;
        if (b) expect(b.disabled, `${label} is off while a form is open`).toBe(true);
      }
    }
  });
});
