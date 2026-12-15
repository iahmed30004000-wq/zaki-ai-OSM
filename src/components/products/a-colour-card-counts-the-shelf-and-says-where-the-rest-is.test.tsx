// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

/**
 * ═════════════════════════════════════════════════════════════════
 * THE COLOUR CARD COUNTS THE SHELF AND SAYS WHERE THE REST IS (13/12 — the stock buckets, PR-4)
 *
 * «المخزون» used to be the book, and the line under it said «العدد الموجود على الرف» — so a person who counted the shelf and typed what
 * she found wrote the courier's pieces out of the books. Now:
 *   - the box is «عالرف»: it starts at the server's shelf figure (`GET …/variants/stock`), never at the book;
 *   - «محجوز · مشحون · متاح» are the owner's buckets as the server read them (nothing is added up on the screen);
 *   - the save sends the figure back as `onHandWas` — the basis the door checks — and an untouched box goes back exactly as it was;
 *   - when the door could not answer, the boxes of saved combinations are shut with a word saying why, and a SKU still saves.
 *
 * Every assertion reads what is drawn or THE BODY ON THE WIRE.
 * ═════════════════════════════════════════════════════════════════
 */

vi.mock('next/link', () => ({ default: ({ children }: { children: React.ReactNode }) => <span>{children}</span> }));

const api = vi.hoisted(() => ({
  variants: null as unknown,
  shelf: null as unknown,
  /** The shelf door throws (a 5xx, a timeout). */
  shelfFails: false,
  sent: [] as { url: string; body: Record<string, unknown> }[],
  asked: [] as string[],
}));
vi.mock('@/lib/api-client', async (orig) => ({
  ...(await orig<typeof import('@/lib/api-client')>()),
  apiJson: async (url: string, init?: RequestInit) => {
    if (init?.method && init.method !== 'GET') {
      api.sent.push({ url, body: JSON.parse(String(init.body)) });
      return {};
    }
    api.asked.push(url);
    if (url.endsWith('/variants/stock')) {
      if (api.shelfFails) throw new Error('boom');
      return api.shelf;
    }
    return api.variants;
  },
}));

import { ProductVariants } from './ProductVariants';

/* ── the product: one option, three colours; the book and the shelf of the case in small numbers ── */

const OPTIONS = [
  {
    id: 'colour',
    name: 'اللون',
    values: [
      { id: 'navy', label: 'كحلي', swatch: null },
      { id: 'grey', label: 'رمادي', swatch: null },
      { id: 'red', label: 'أحمر', swatch: null },
    ],
  },
];
const combo = (id: string, v: string, onHand: number, held: number, extra: Record<string, unknown> = {}) => ({
  id,
  values: [v],
  label: v,
  sku: null,
  priceDelta: 0,
  onHand,
  held,
  free: onHand - held,
  status: 'ACTIVE',
  ...extra,
});
const buckets = (free: number, booked: number, withCourier: number, comingBack: number, inWarehouse: number, owned: number) => ({
  free,
  booked,
  shipped: { total: withCourier + comingBack, withCourier, comingBack },
  inWarehouse,
  owned,
});
const figure = (onHand: number, offShelf: number, b: ReturnType<typeof buckets>) => ({ onHand, offShelf, onShelf: onHand - offShelf, buckets: b });

/** navy: book 130, 51 off the shelf (45 with the courier, 6 packed) → shelf 79 · grey: book 60, 10 out → 50 · red: 20 */
const variantsAnswer = (extra: Record<string, unknown> = {}) => ({
  options: OPTIONS,
  combinations: [combo('v-navy', 'navy', 130, 69), combo('v-grey', 'grey', 60, 10), combo('v-red', 'red', 20, 0)],
  ...extra,
});
const shelfAnswer = (over: Record<string, unknown> = {}) => ({
  shelf: {
    combinations: {
      'v-navy': figure(130, 51, buckets(61, 24, 45, 0, 85, 130)),
      'v-grey': figure(60, 10, buckets(50, 0, 10, 0, 50, 60)),
      'v-red': figure(20, 0, buckets(20, 0, 0, 0, 20, 20)),
    },
    gap: null,
    ...over,
  },
});

const renderCard = async () => {
  render(<ProductVariants productId="p-1" canManage canChangePrice currency="JOD" />);
  await waitFor(() => expect(screen.getByText('حفظ المقاسات والألوان')).toBeTruthy());
};
const box = (label: string) => screen.getAllByLabelText(label)[0] as HTMLInputElement;
const save = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByText('حفظ المقاسات والألوان'));
  await waitFor(() => expect(api.sent).toHaveLength(1));
  return (api.sent[0].body.combinations as Record<string, unknown>[]).map((c) => ({ onHand: c.onHand, onHandWas: c.onHandWas, sku: c.sku }));
};
/** The desk table's row of a combination, as the cells say it. */
const cellsOf = (label: string) => {
  const row = [...document.querySelectorAll('table tbody tr')].find((tr) => tr.textContent?.includes(label));
  if (!row) throw new Error(`no row for ${label}`);
  return [...row.querySelectorAll('td')].map((td) => td.textContent?.trim() ?? '');
};
const headers = () => [...document.querySelectorAll('table thead th')].map((th) => th.textContent?.trim());

beforeEach(() => {
  api.variants = variantsAnswer();
  api.shelf = shelfAnswer();
  api.shelfFails = false;
  api.sent = [];
  api.asked = [];
});
afterEach(cleanup);

describe('a store with no warehouses: the box is the shelf', () => {
  it('starts at the SHELF (79), not the book (130); the columns say what is booked, with the courier and free — as the server read them', async () => {
    await renderCard();
    expect(box('مخزون كحلي').value).toBe('79');
    expect(box('مخزون رمادي').value).toBe('50');
    expect(box('مخزون أحمر').value).toBe('20');
    expect(headers()).toEqual(expect.arrayContaining(['عالرف', 'محجوز', 'مشحون', 'متاح']));
    expect(headers()).not.toContain('المخزون');
    // the switch that used to be called «متاحة» no longer shares a word with the free-stock column
    expect(headers()).toContain('للبيع');
    expect(headers()).not.toContain('متاحة');
    const navy = cellsOf('كحلي');
    // …booked 24 · with the courier 45 · free 61 (the cell order is the column order)
    expect(navy.slice(-4, -1).map((c) => c.replace(/\D+/g, ''))).toEqual(['24', '45', '61']);
    expect(api.asked.sort()).toEqual(['/api/products/p-1/variants', '/api/products/p-1/variants/stock']);
  });

  it('the courier’s pieces coming back are said under «مشحون»', async () => {
    api.shelf = shelfAnswer({
      combinations: {
        'v-navy': figure(130, 51, buckets(61, 24, 41, 4, 85, 130)),
        'v-grey': figure(60, 10, buckets(50, 0, 10, 0, 50, 60)),
        'v-red': figure(20, 0, buckets(20, 0, 0, 0, 20, 20)),
      },
    });
    await renderCard();
    expect(cellsOf('كحلي').some((c) => c.includes('منها راجع 4'))).toBe(true);
    expect(cellsOf('رمادي').some((c) => c.includes('منها راجع'))).toBe(false);
  });

  it('she counts 82 where it said 79: the body carries the shelf she typed AND the shelf she saw — an untouched box goes back as it was', async () => {
    const user = userEvent.setup();
    await renderCard();
    await user.clear(box('مخزون كحلي'));
    await user.type(box('مخزون كحلي'), '82');
    expect(await save(user)).toEqual([
      { onHand: 82, onHandWas: 79, sku: null },
      { onHand: 50, onHandWas: 50, sku: null },
      { onHand: 20, onHandWas: 20, sku: null },
    ]);
  });

  it('a SKU alone changes no count: every box goes back as loaded, so the door writes none', async () => {
    const user = userEvent.setup();
    await renderCard();
    await user.type(screen.getAllByLabelText('SKU كحلي')[0], 'HD-N');
    expect(await save(user)).toEqual([
      { onHand: 79, onHandWas: 79, sku: 'HD-N' },
      { onHand: 50, onHandWas: 50, sku: null },
      { onHand: 20, onHandWas: 20, sku: null },
    ]);
  });

  it('a shelf that reads NEGATIVE (the book holds fewer than the orders took off it) is shown as it is and goes back untouched, unclamped', async () => {
    api.shelf = shelfAnswer({
      combinations: {
        'v-navy': figure(40, 51, buckets(-29, 0, 45, 0, -5, 40)),
        'v-grey': figure(60, 10, buckets(50, 0, 10, 0, 50, 60)),
        'v-red': figure(20, 0, buckets(20, 0, 0, 0, 20, 20)),
      },
    });
    const user = userEvent.setup();
    await renderCard();
    expect(box('مخزون كحلي').value).toBe('-11');
    expect(await save(user)).toEqual([
      { onHand: -11, onHandWas: -11, sku: null },
      { onHand: 50, onHandWas: 50, sku: null },
      { onHand: 20, onHandWas: 20, sku: null },
    ]);
  });

  it('a count she types is whole and never below zero on the wire — even over a negative shelf', async () => {
    api.shelf = shelfAnswer({
      combinations: {
        'v-navy': figure(40, 51, buckets(-29, 0, 45, 0, -5, 40)),
        'v-grey': figure(60, 10, buckets(50, 0, 10, 0, 50, 60)),
        'v-red': figure(20, 0, buckets(20, 0, 0, 0, 20, 20)),
      },
    });
    const user = userEvent.setup();
    await renderCard();
    // set directly: a keystroke-by-keystroke «-» is not a number yet, and the box turns it into 0 on the way
    fireEvent.change(box('مخزون كحلي'), { target: { value: '-3' } });
    fireEvent.change(box('مخزون رمادي'), { target: { value: '52.9' } });
    expect((await save(user)).slice(0, 2)).toEqual([
      { onHand: 0, onHandWas: -11, sku: null },
      { onHand: 52, onHandWas: 50, sku: null },
    ]);
  });

  it('the colours do not add up to the batches: the line says by how much, signed, in the owner’s buckets', async () => {
    api.shelf = shelfAnswer({ gap: buckets(-6, 0, 0, 0, -6, -6) });
    await renderCard();
    const line = screen.getByText(/فرق الألوان عن دفعات المنتج/);
    expect(line.textContent).toMatch(/الكل\s*−6/);
    expect(line.textContent).toMatch(/بالمستودع\s*−6/);
    expect(line.textContent).toMatch(/محجوز\s*0/);
  });

  it('colours that add up say nothing', async () => {
    await renderCard();
    expect(screen.queryByText(/فرق الألوان عن دفعات المنتج/)).toBeNull();
  });

  it('the help line no longer calls the book «the number on the shelf»', async () => {
    await renderCard();
    expect(screen.queryByText(/المخزون هو العدد الموجود على الرف/)).toBeNull();
    expect(screen.getByText(/«عالرف» هو اللي بتلاقيه على الرف فعلاً/)).toBeTruthy();
  });
});

describe('when the shelf door could not answer', () => {
  it.each([
    ['answers {shelf: null} (the server could not read it)', () => void (api.shelf = { shelf: null })],
    ['throws (a 5xx or a timeout)', () => void (api.shelfFails = true)],
    ['answers something that is not a shelf', () => void (api.shelf = { ok: true })],
  ])('the door %s: the boxes of saved combinations are shut with a word saying why, the buckets show a dash — the card still opens', async (_n, arrange) => {
    arrange();
    await renderCard();
    expect(box('مخزون كحلي').disabled).toBe(true);
    expect(box('مخزون رمادي').disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toMatch(/تعذّر تحميل أرقام الرف/);
    expect(cellsOf('كحلي').slice(-4, -1)).toEqual(['—', '—', '—']);
    // nothing was guessed: the box shows the book as the old card did, and nothing is written on a save
    expect(box('مخزون كحلي').value).toBe('130');
  });

  it('a SKU still saves: every box goes back as the book it shows, typed = was, so the door writes no count', async () => {
    api.shelfFails = true;
    const user = userEvent.setup();
    await renderCard();
    await user.type(screen.getAllByLabelText('SKU أحمر')[0], 'HD-R');
    expect(await save(user)).toEqual([
      { onHand: 130, onHandWas: 130, sku: null },
      { onHand: 60, onHandWas: 60, sku: null },
      { onHand: 20, onHandWas: 20, sku: 'HD-R' },
    ]);
  });

  it('a combination she has just added has no shelf yet and its box is open — it is counted as typed, with no basis', async () => {
    api.shelfFails = true;
    const user = userEvent.setup();
    await renderCard();
    await user.click(screen.getByText('قيمة'));
    await user.type(screen.getByLabelText('قيمة 4 من اللون'), 'أخضر');
    const fresh = box('مخزون أخضر');
    expect(fresh.disabled).toBe(false);
    await user.clear(fresh);
    await user.type(fresh, '7');
    const sent = await save(user);
    expect(sent[3]).toEqual({ onHand: 7, onHandWas: undefined, sku: null });
  });
});

/* ── a placed store: the box is the CHOSEN warehouse's shelf; the three buckets are the store's ── */

const MAIN = { id: 'wh-main', name: 'المخزن الرئيسي' };
const BRANCH = { id: 'wh-branch', name: 'مخزن الفرع' };
const placedVariants = (defaultWarehouseId: string | null) =>
  variantsAnswer({
    placed: true,
    warehouses: [MAIN, BRANCH],
    defaultWarehouseId,
    combinations: [
      combo('v-navy', 'navy', 130, 69, { places: [{ warehouseId: MAIN.id, onHand: 100 }, { warehouseId: BRANCH.id, onHand: 30 }] }),
      combo('v-grey', 'grey', 60, 10, { places: [{ warehouseId: MAIN.id, onHand: 60 }] }),
      combo('v-red', 'red', 20, 0, { places: [{ warehouseId: MAIN.id, onHand: 20 }] }),
    ],
  });
const PLACED_WAREHOUSES = {
  [MAIN.id]: { 'v-navy': { onHand: 100, offShelf: 45, onShelf: 55 }, 'v-grey': { onHand: 60, offShelf: 10, onShelf: 50 }, 'v-red': { onHand: 20, offShelf: 0, onShelf: 20 } },
  [BRANCH.id]: { 'v-navy': { onHand: 30, offShelf: 6, onShelf: 24 }, 'v-grey': { onHand: 0, offShelf: 0, onShelf: 0 }, 'v-red': { onHand: 0, offShelf: 0, onShelf: 0 } },
};
const placedShelf = () => shelfAnswer({ warehouses: PLACED_WAREHOUSES });

describe('a store placed in warehouses', () => {
  beforeEach(() => {
    api.variants = placedVariants(MAIN.id);
    api.shelf = placedShelf();
  });

  it("the box of the chosen warehouse starts at THAT warehouse's shelf (55 where it holds 100 and 45 are shipped); the buckets stay the store's", async () => {
    await renderCard();
    expect(box('عدد كحلي بالمخزن').value).toBe('55');
    expect(box('عدد رمادي بالمخزن').value).toBe('50');
    expect(cellsOf('كحلي').slice(-4, -1).map((c) => c.replace(/\D+/g, ''))).toEqual(['24', '45', '61']);
    // the book's own distribution is still said under the box
    expect(screen.getAllByText(/^الكل 130:/)[0].textContent).toContain('المخزن الرئيسي 100');
  });

  it('a count with a reason: that warehouse’s shelf she typed, the shelf she saw, the warehouse and the reason', async () => {
    const user = userEvent.setup();
    await renderCard();
    await user.clear(box('عدد كحلي بالمخزن'));
    await user.type(box('عدد كحلي بالمخزن'), '58');
    await user.type(screen.getByLabelText('سبب العدّ'), 'جرد آخر الشهر');
    expect(await save(user)).toEqual([
      { onHand: 58, onHandWas: 55, sku: null },
      { onHand: 50, onHandWas: 50, sku: null },
      { onHand: 20, onHandWas: 20, sku: null },
    ]);
    expect(api.sent[0].body.warehouseId).toBe(MAIN.id);
    expect(api.sent[0].body.reason).toBe('جرد آخر الشهر');
  });

  it('switching to the other warehouse starts its own boxes at ITS shelf (24) and drops what was typed for the first', async () => {
    const user = userEvent.setup();
    await renderCard();
    await user.clear(box('عدد كحلي بالمخزن'));
    await user.type(box('عدد كحلي بالمخزن'), '58');
    await user.selectOptions(screen.getByLabelText('المخزن اللي عدّيته'), BRANCH.id);
    expect(box('عدد كحلي بالمخزن').value).toBe('24');
    expect(box('عدد رمادي بالمخزن').value).toBe('0');
  });

  it('no warehouse chosen: the boxes are shut at the store’s shelf, and the TOTALS go back as the book has them with no basis — only a SKU changes', async () => {
    api.variants = placedVariants(null);
    const user = userEvent.setup();
    await renderCard();
    expect(box('عدد كحلي بالمخزن').disabled).toBe(true);
    expect(box('عدد كحلي بالمخزن').value).toBe('79');
    await user.type(screen.getAllByLabelText('SKU كحلي')[0], 'HD-N');
    expect(await save(user)).toEqual([
      { onHand: 130, onHandWas: undefined, sku: 'HD-N' },
      { onHand: 60, onHandWas: undefined, sku: null },
      { onHand: 20, onHandWas: undefined, sku: null },
    ]);
    expect('warehouseId' in api.sent[0].body).toBe(false);
  });

  it('the warehouse’s figures missing from the answer: that warehouse’s boxes are shut — never started from a guess — and the card says why', async () => {
    api.shelf = shelfAnswer({ warehouses: { [BRANCH.id]: PLACED_WAREHOUSES[BRANCH.id] } });
    await renderCard();
    expect(box('عدد كحلي بالمخزن').disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toContain('تعذّر تحميل أرقام الرف');
  });

  it('the old parcels: navy has 7 pieces off the shelf on orders that name NO warehouse — its box is SHUT and says so (the count sheet named), the other colours stay open, and the save sends navy untouched', async () => {
    const answer = placedShelf();
    (answer.shelf.combinations as Record<string, Record<string, unknown>>)['v-navy'].noWarehouse = 7;
    api.shelf = answer;
    const user = userEvent.setup();
    await renderCard();
    expect(box('عدد كحلي بالمخزن').disabled).toBe(true);
    expect(box('عدد كحلي بالمخزن').value).toBe('55');
    expect(box('عدد رمادي بالمخزن').disabled).toBe(false);
    const sentence = [...document.querySelectorAll('p')].filter((p) => /قطعة طالعة بطلبات ما إلها مخزن/.test(p.textContent ?? ''));
    // the table draws each row twice (the desk's and the phone's), and only navy's row says it
    expect(sentence.length).toBeGreaterThanOrEqual(1);
    expect(sentence.length).toBeLessThanOrEqual(2);
    for (const p of sentence) {
      expect(p.textContent).toContain('7');
      expect(p.textContent).toContain('ورقة الجرد');
    }
    // the shelf figure is there, so no «could not load» notice
    expect(screen.queryByRole('status')).toBeNull();
    // she counts grey; navy goes back as loaded, so the door writes nothing for it
    await user.clear(box('عدد رمادي بالمخزن'));
    await user.type(box('عدد رمادي بالمخزن'), '48');
    await user.type(screen.getByLabelText('سبب العدّ'), 'جرد');
    expect(await save(user)).toEqual([
      { onHand: 55, onHandWas: 55, sku: null },
      { onHand: 48, onHandWas: 50, sku: null },
      { onHand: 20, onHandWas: 20, sku: null },
    ]);
  });

  it('a colour with nothing off no warehouse’s shelf says nothing about it, and an unplaced store never shuts a box for it', async () => {
    await renderCard();
    expect([...document.querySelectorAll('p')].some((p) => /ما إلها مخزن/.test(p.textContent ?? ''))).toBe(false);
    cleanup();
    api.variants = variantsAnswer();
    const plain = shelfAnswer();
    (plain.shelf.combinations as Record<string, Record<string, unknown>>)['v-navy'].noWarehouse = 7; // never sent for an unplaced store: ignored if it were
    api.shelf = plain;
    await renderCard();
    expect(box('مخزون كحلي').disabled).toBe(false);
  });
});

describe('the card is the card', () => {
  it('the box of a saved combination is still labelled the way the other screens and tests find it', async () => {
    await renderCard();
    const table = document.querySelector('table')!;
    expect(within(table).getByLabelText('مخزون كحلي')).toBeTruthy();
  });
});
