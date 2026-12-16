// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

/**
 * «بيانات الطلب» SAYS WHICH OFFER AND WHICH DELIVERY PROMISE THE ORDER KEEPS (F-10 · A-007).
 *
 * With «تعديل السطور بيربط الطلب بالعرض الجديد» OFF — the default — a lines save sets counts and prices only: the order stays on
 * the offer it holds and on its «شامل التوصيل». The offer list in the editor stays (no feature removed); the card now says so, and
 * when a line is set on a live offer whose own delivery promise differs from the order's it says — with the kit's warning icon —
 * what will happen, and — with the tools icon — who can change it and where. ON, it says the order follows the new lines' offer. The body the save sends does not change.
 */

const { apiFetch, apiJson, ask, state } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  apiJson: vi.fn(),
  ask: vi.fn(),
  state: { switch: 'off' as 'off' | 'on' | 'fails', storeIncludes: false },
}));

vi.mock('@/lib/api-client', () => ({ apiFetch, apiJson }));
vi.mock('@/components/ui/Confirm', () => ({ useAsk: () => ask }));
vi.mock('@/components/ui/ProductThumb', () => ({ ProductThumb: () => <span data-testid="thumb" /> }));

import { OrderLinesCard } from './OrderLinesCard';

const CURRENCY = { code: 'JOD', minorUnit: 3 };

const ONE = { id: 'offerOne', name: 'قطعة واحدة', quantity: 1, freeQuantity: 0, price: 7, listPrice: null, discount: 0, isDefault: true, deliveryIncluded: false, endsAt: null };
const THREE = { id: 'offerThree', name: 'تلات قطع', quantity: 3, freeQuantity: 0, price: 14, listPrice: null, discount: 0, isDefault: false, deliveryIncluded: true, endsAt: null };
const SOAP = { id: 'prodSoap', name: 'صابون', basePrice: 7, offers: [], liveOffers: [ONE, THREE] };

const LINE_ONE = { id: 'i1', productId: SOAP.id, productName: 'صابون', quantity: 1, freeQuantity: 0, unitPrice: 7, discountShare: 0, lineTotal: 7, beforeDiscount: 7 };
const LINE_THREE = { ...LINE_ONE, quantity: 3, unitPrice: 4.667, lineTotal: 14, beforeDiscount: 14 };

function draw(on: 'one' | 'three', confirmationStatus = 'NEW') {
  const order = {
    id: 'o1', version: 7, confirmationStatus, discountAmount: 0, deliveryFee: 2.5, internalNotes: null, customerNotes: null,
    product: { name: 'صابون', image: null }, productNameSnapshot: 'صابون', productImageSnapshot: null, deliveryProvider: { id: 'dp1', name: 'شركة' },
    ...(on === 'one'
      ? { totalAmount: 9.5, quantity: 1, sellingPrice: 7, priceIncludesDelivery: false, items: [LINE_ONE], offer: { id: ONE.id, name: ONE.name, quantity: 1, sellingPrice: 7 } }
      : { totalAmount: 14, quantity: 3, sellingPrice: 14, priceIncludesDelivery: true, items: [LINE_THREE], offer: { id: THREE.id, name: THREE.name, quantity: 3, sellingPrice: 14 } }),
  };
  return render(<OrderLinesCard order={order} currency={CURRENCY} canEdit onAcquireLock={() => {}} onSaved={() => {}} />);
}

const promise = () => screen.getByTestId('offer-promise');
const offerSelect = () => screen.getByRole('option', { name: 'بلا عرض — سعر مباشر' }).closest('select') as HTMLSelectElement;

async function openAndPick(user: ReturnType<typeof userEvent.setup>, offerId: string) {
  await user.click(screen.getByRole('button', { name: /تعديل/ }));
  await waitFor(() => expect(screen.getAllByPlaceholderText('سعر السطر').length).toBeGreaterThan(0));
  await waitFor(() => expect(screen.getByRole('option', { name: /تلات قطع/ })).toBeTruthy());
  await user.selectOptions(offerSelect(), offerId);
}

beforeEach(() => {
  vi.clearAllMocks();
  state.switch = 'off';
  state.storeIncludes = false;
  apiJson.mockImplementation(async (url: string) => {
    if (url === '/api/settings/offer-follows-lines') {
      if (state.switch === 'fails') throw new Error('down');
      return { offerFollowsLines: { enabled: state.switch === 'on', enabledAt: null }, storeIncludesDelivery: state.storeIncludes };
    }
    return { products: [SOAP] };
  });
  apiFetch.mockResolvedValue(new Response('{"ok":true}', { status: 200 }));
  ask.mockResolvedValue(null);
});

afterEach(cleanup);

describe('OFF — the order keeps its offer and its promise, and the card says so', () => {
  it('names the recorded offer and its promise, and that picking an offer sets the count and the price only', async () => {
    const user = userEvent.setup();
    draw('one');
    await user.click(screen.getByRole('button', { name: /تعديل/ }));
    await waitFor(() => expect(promise().textContent).toContain('بيغيّر الكمية والسعر بس'));
    expect(promise().textContent).toContain('العرض المسجّل: قطعة واحدة · التوصيل بينضاف فوق السعر');
    expect(screen.queryByTestId('offer-promise-warning')).toBeNull();
  });

  it('an offer that includes delivery, picked on an order that does not: the warning says the fee is still added, the fix says who and where', async () => {
    const user = userEvent.setup();
    draw('one');
    await openAndPick(user, THREE.id);
    await waitFor(() => expect(screen.getByTestId('offer-promise-warning')).toBeTruthy());
    expect(promise().textContent).toContain('عرض «تلات قطع» شامل التوصيل، بس الطلب مش شامل — بعد الحفظ الأجرة بتنضاف فوق السعر');
    expect(screen.getByTestId('offer-promise-fix').textContent).toMatch(/الحل: صاحب صلاحية «إعدادات النظام الحسّاسة».*«إعدادات النظام»/);
  });

  it('the reverse: an offer that does not include delivery, picked on an order that does — the warning says the fee is not added', async () => {
    const user = userEvent.setup();
    draw('three');
    await openAndPick(user, ONE.id);
    await waitFor(() => expect(screen.getByTestId('offer-promise-warning')).toBeTruthy());
    expect(promise().textContent).toContain('عرض «قطعة واحدة» مش شامل التوصيل، بس الطلب شامل التوصيل — بعد الحفظ الأجرة ما بتنضاف');
  });

  it('the save sends what it always sent — no offer id, no promise', async () => {
    const user = userEvent.setup();
    draw('one');
    await openAndPick(user, THREE.id);
    await user.click(screen.getByRole('button', { name: /حفظ بيانات الطلب/ }));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(1));
    const body = JSON.parse((apiFetch.mock.calls[0] as [string, { body: string }])[1].body);
    expect(Object.keys(body).sort()).toEqual(['customerNotes', 'discountAmount', 'expectedVersion', 'items']);
    expect(body.items.map((i: Record<string, unknown>) => Object.keys(i).sort())).toEqual([['priceChecked', 'productId', 'quantity', 'unitPrice']]);
  });
});

describe('ON — the card says the order follows the new lines, and what the save will write', () => {
  it('«تلات قطع» picked on «قطعة واحدة»: after the save, delivery included and no fee — no warning', async () => {
    state.switch = 'on';
    const user = userEvent.setup();
    draw('one');
    await openAndPick(user, THREE.id);
    await waitFor(() => expect(promise().textContent).toContain('الحفظ بيربط الطلب بعرض السطور الجديدة'));
    await waitFor(() => expect(screen.getByTestId('offer-promise-after').textContent).toContain('بعد الحفظ: تلات قطع · السعر شامل التوصيل — الأجرة ما بتنضاف'));
    expect(screen.queryByTestId('offer-promise-warning')).toBeNull();
  });

  it('«قطعة واحدة» picked on «تلات قطع»: the offer says no, so the store’s policy decides — here the fee is added', async () => {
    state.switch = 'on';
    const user = userEvent.setup();
    draw('three');
    await openAndPick(user, ONE.id);
    await waitFor(() => expect(screen.getByTestId('offer-promise-after').textContent).toContain('بعد الحفظ: قطعة واحدة · الأجرة بتنضاف فوق السعر'));
  });

  it('the same, in a store whose policy includes delivery: no fee', async () => {
    state.switch = 'on';
    state.storeIncludes = true;
    const user = userEvent.setup();
    draw('three');
    await openAndPick(user, ONE.id);
    await waitFor(() => expect(screen.getByTestId('offer-promise-after').textContent).toContain('بعد الحفظ: قطعة واحدة · السعر شامل التوصيل'));
  });
});

describe('ON, a CONFIRMED order — its save is a change request, which keeps the recorded offer: the card promises no re-bind', () => {
  it('«تلات قطع» picked on a confirmed «قطعة واحدة»: no after-save re-bind; the order keeps its offer, the fee is still added', async () => {
    state.switch = 'on';
    const user = userEvent.setup();
    draw('one', 'CONFIRMED');
    await openAndPick(user, THREE.id);
    await waitFor(() => expect(screen.getByTestId('offer-promise-request-keeps').textContent).toContain('الطلب بيضل على العرض المسجّل ووعد التوصيل تبعه'));
    expect(screen.queryByTestId('offer-promise-after')).toBeNull();
    expect(promise().textContent).not.toContain('الحفظ بيربط الطلب بعرض السطور الجديدة');
    expect(promise().textContent).toContain('عرض «تلات قطع» شامل التوصيل، بس الطلب مش شامل — بعد الحفظ الأجرة بتنضاف فوق السعر');
    expect(screen.getByTestId('offer-promise-fix').textContent).toBe('الحل: صاحب «تغيير أجرة التوصيل» بيغيّر مربع «شامل التوصيل» على الطلب.');
  });
});

describe('the switch is read once per mount', () => {
  it('opening the form twice asks the door once', async () => {
    const user = userEvent.setup();
    draw('one');
    await user.click(screen.getByRole('button', { name: /تعديل/ }));
    await waitFor(() => expect(promise().textContent).toContain('بيغيّر الكمية والسعر بس'));
    await user.click(screen.getByRole('button', { name: 'إلغاء' }));
    await user.click(screen.getByRole('button', { name: /تعديل/ }));
    await waitFor(() => expect(promise().textContent).toContain('بيغيّر الكمية والسعر بس'));
    expect(apiJson.mock.calls.filter(([url]) => url === '/api/settings/offer-follows-lines')).toHaveLength(1);
  });

  it('an answer that arrives after the form was closed changes nothing on screen, and is shown at the next opening', async () => {
    let answer: (v: unknown) => void = () => undefined;
    apiJson.mockImplementation((url: string) =>
      url === '/api/settings/offer-follows-lines'
        ? new Promise((resolve) => {
            answer = resolve;
          })
        : Promise.resolve({ products: [SOAP] })
    );
    const user = userEvent.setup();
    draw('one');
    await user.click(screen.getByRole('button', { name: /تعديل/ }));
    await waitFor(() => expect(screen.getByTestId('offer-promise')).toBeTruthy());
    await user.click(screen.getByRole('button', { name: 'إلغاء' }));
    answer({ offerFollowsLines: { enabled: false, enabledAt: null }, storeIncludesDelivery: false });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByTestId('offer-promise')).toBeNull();
    await user.click(screen.getByRole('button', { name: /تعديل/ }));
    await waitFor(() => expect(promise().textContent).toContain('بيغيّر الكمية والسعر بس'));
    expect(apiJson.mock.calls.filter(([url]) => url === '/api/settings/offer-follows-lines')).toHaveLength(1);
  });
});

describe('the switch cannot be read — nothing is claimed about it', () => {
  it('no sentence about the switch or about what the save does: the clash is said, its consequence and fix are not', async () => {
    state.switch = 'fails';
    const user = userEvent.setup();
    draw('one');
    await openAndPick(user, THREE.id);
    await waitFor(() => expect(screen.getByTestId('offer-promise-warning')).toBeTruthy());
    expect(screen.getByTestId('offer-promise-warning').textContent).toContain('عرض «تلات قطع» شامل التوصيل، بس الطلب مش شامل.');
    expect(promise().textContent).not.toContain('بعد الحفظ');
    expect(promise().textContent).not.toContain('بيغيّر الكمية والسعر بس');
    expect(promise().textContent).not.toContain('الحفظ بيربط');
    expect(screen.queryByTestId('offer-promise-fix')).toBeNull();
  });
});
