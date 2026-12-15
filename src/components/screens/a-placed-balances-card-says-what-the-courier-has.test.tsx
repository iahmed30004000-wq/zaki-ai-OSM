// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import React from 'react';

/**
 * ═════════════════════════════════════════════════════════════════
 * A PLACED STORE'S BALANCES CARD SPEAKS THE OWNER'S WORDS (13/12 — the stock buckets, PR-4)
 *
 * «على الرف» was the books' number, and the books go down only at delivery — so a card that said «على الرف 284 · محجوز 125 · متاح 159»
 * counted the courier's pieces as shelf and as booked. When the server sends the buckets (`places.buckets`, the very figures the
 * product page prints, and `shipped` on each warehouse), the card says «بالمستودع · محجوز · مشحون · متاح» — warehouse by warehouse
 * too, with «مغلّف بانتظار التسليم» when pieces are packed and waiting. Every number is the server's; nothing is added up here.
 *
 * A card the server sent no buckets for (an older answer, a failed read, a store that is not placed) is the card it always was.
 * ═════════════════════════════════════════════════════════════════
 */

const { api, phone } = vi.hoisted(() => ({ api: vi.fn(), phone: { value: false } }));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/inventory/balances',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({
    t: { cancel: 'إلغاء' },
    locale: 'ar',
    currentUser: { id: 'u1', name: 'سارة', role: 'COMPANY_ADMIN', permissions: ['inventory.view', 'inventory.adjust'], status: 'ACTIVE' },
  }),
}));
vi.mock('@/hooks/useIsPhone', () => ({ useIsPhone: () => phone.value }));
vi.mock('@/components/ui/ProductPicker', () => ({ ProductPicker: () => null }));

import { InventoryBalancesScreen } from './InventoryBalancesScreen';

const health = (available: number) => ({
  tone: 'ok', label: 'متوفر', why: 'سبب مكتوب', state: 'healthy', available, perDay: 2, coverDays: 5, windowDays: 13,
  score: 40, bands: [], needsRestock: false,
});
const WAREHOUSES = [
  { id: 'w-a', name: 'عين ترما', mayReceive: true },
  { id: 'w-b', name: 'مخزن الجنوب', mayReceive: false },
];
const ROWS = [
  // The case, in small numbers: the books say 100, the courier has 47 of them, 6 are packed and waiting, 24 are booked and still here.
  {
    id: 'A', name: 'هودي', sku: 'SKU-A', sourceType: 'PURCHASED', produced: 150, sold: 50, remaining: 100, reserved: 71,
    lastUnitCost: 3, health: health(29),
    places: {
      warehouses: [{ id: 'w-a', onHand: 100, held: 71, free: 29, pending: 0, shipped: 47, wrapped: 6, inWarehouse: 53, booked: 24 }],
      buckets: { free: 29, booked: 24, shipped: { total: 47, withCourier: 41, comingBack: 6 }, inWarehouse: 53, owned: 100 },
      unassigned: 0, unsourcedWithCourier: 0, inTransit: 0, withCourier: 53,
    },
  },
  // An answer with no buckets and no `shipped`: the card of before.
  {
    id: 'B', name: 'قميص', sku: 'SKU-B', sourceType: 'PURCHASED', produced: 9, sold: 0, remaining: 9, reserved: 2,
    lastUnitCost: 2, health: health(7),
    places: { warehouses: [{ id: 'w-b', onHand: 9, held: 2, free: 7, pending: 0 }], unassigned: 0, unsourcedWithCourier: 0, inTransit: 0, withCourier: 0 },
  },
];

beforeEach(() => {
  api.mockReset();
  phone.value = false;
  api.mockImplementation(async (url: string) => {
    if (url === '/api/inventory/opening-count') return { count: null, movements: 1, countable: false, products: [] };
    if (url === '/api/inventory/placement') return { placed: true };
    return { ok: true };
  });
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ stockSummary: ROWS, alerts: [], ledgerDays: 13, warehouses: WAREHOUSES }) })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const card = (name: string) => screen.getByText(name).closest('div[class*="space-y-3"]') as HTMLElement;
/** A tile's number: the `<span>` that follows its label. */
const tile = (root: HTMLElement, label: string) => within(root).getAllByText(label).find((el) => el.tagName === 'SPAN' && el.nextElementSibling)?.nextElementSibling?.textContent;
const figure = (root: HTMLElement, f: string) => root.querySelector(`[data-warehouse] [data-figure="${f}"]`)?.textContent;

describe('a card the server sent the buckets for', () => {
  it('the tiles say «بالمستودع · محجوز · مشحون · متاح» with the server’s figures — and the books’ number is no longer called «على الرف»', async () => {
    render(<InventoryBalancesScreen />);
    await screen.findByText('هودي');
    const a = card('هودي');
    expect([tile(a, 'بالمستودع'), tile(a, 'محجوز'), tile(a, 'مشحون'), tile(a, 'متاح')]).toEqual(['53', '24', '47', '29']);
    expect(within(a).queryByText('على الرف')).toBeNull();
    // the hints say what the figure is and how it relates to the books' 100
    expect(within(a).getAllByText('بالمستودع')[0].parentElement!.getAttribute('title')).toMatch(/الكل 100/);
    expect(within(a).getAllByText('مشحون')[0].parentElement!.getAttribute('title')).toMatch(/راجع 6/);
  });

  it('each warehouse says the same four, and «مغلّف بانتظار التسليم» when pieces are packed and waiting', async () => {
    render(<InventoryBalancesScreen />);
    await screen.findByText('هودي');
    const a = card('هودي');
    expect(['inWarehouse', 'booked', 'shipped', 'free'].map((f) => figure(a, f))).toEqual(['53', '24', '47', '29']);
    expect(a.querySelector('[data-warehouse] [data-figure="onHand"]')).toBeNull();
    expect(a.querySelector('[data-figure="wrapped"]')!.textContent).toContain('مغلّف بانتظار التسليم 6');
  });

  it('the figures add up the way the owner reads them: in the building + with the courier = the books; free + booked = in the building', async () => {
    render(<InventoryBalancesScreen />);
    await screen.findByText('هودي');
    const a = card('هودي');
    const n = (f: string) => Number(figure(a, f));
    expect(n('inWarehouse') + n('shipped')).toBe(100);
    expect(n('free') + n('booked')).toBe(n('inWarehouse'));
  });

  it('on a phone the three that matter stay in view and the four buckets unfold under «باقي الأرقام»', async () => {
    phone.value = true;
    render(<InventoryBalancesScreen />);
    await screen.findByText('هودي');
    const folded = card('هودي').querySelector('details')!;
    expect(folded.querySelector('summary')!.textContent).toContain('بالمستودع · محجوز · مشحون · يومياً');
    for (const label of ['بالمستودع', 'محجوز', 'مشحون', 'يومياً']) expect(within(folded as HTMLElement).getByText(label)).toBeTruthy();
  });
});

describe('a card the server sent no buckets for is the card it always was', () => {
  it('«على الرف · محجوز · متاح» and the three figures of each warehouse', async () => {
    render(<InventoryBalancesScreen />);
    await screen.findByText('قميص');
    const b = card('قميص');
    expect([tile(b, 'على الرف'), tile(b, 'محجوز'), tile(b, 'متاح')]).toEqual(['9', '2', '7']);
    expect(within(b).queryByText('مشحون')).toBeNull();
    expect(['onHand', 'held', 'free'].map((f) => figure(b, f))).toEqual(['9', '2', '7']);
    expect(b.querySelector('[data-figure="wrapped"]')).toBeNull();
  });
});
