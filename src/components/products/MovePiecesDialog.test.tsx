// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — THE SCREEN OF «نقل قطع لمنتج تاني» (the owner, 13/12; PR-7)
 *
 *  1. IT COMPUTES NOTHING. Every figure it prints (what is free, the unit cost, the rounding) is the server's; the counterpart of
 *     each colour is the server's own match. It draws the order of the steps and refuses nothing the server does not.
 *  2. THE STEPS: choose the product (and, in a placed store, the warehouse) → the pieces per colour + a reason → «راجع النقلة»
 *     (a rehearsal: no key, written nowhere) → «انقل هلأ» (the real one, with a key). Any change after the review takes the
 *     review away and starts a new key; a press that failed and is pressed again keeps its key (so it can never be two moves).
 *  3. A person who may not see cost is shown none (the figure is absent from the answer, so no line is drawn).
 *  4. THE UNDO is the same door the other way: the pieces of the first move, colour for colour, from the product that holds them
 *     now — never a second mechanism.
 *  5. THE SERVER'S SENTENCE is shown as it came (the number that IS free, the colour with no counterpart).
 *
 * Blockers: nothing written from the browser but through the door · no money computed here.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a) }));

import { MovePiecesDialog } from './MovePiecesDialog';

const cand = (id: string, name: string, hasOptions: boolean) => ({ id, name, hasOptions });
const INFO = {
  placed: false,
  warehouses: [] as { id: string; name: string }[],
  from: cand('p-old', 'هودي قديم', true),
  candidates: [cand('p-new', 'هودي جديد', true), cand('p-plain', 'كوب', false)],
  preview: null as unknown,
};
const PREVIEW = {
  to: cand('p-new', 'هودي جديد', true),
  compatible: true,
  warehouseId: null,
  free: 50,
  variants: [
    { id: 'o-bur', label: 'خمري', status: 'ACTIVE', onHand: 10, free: 10, suggestedToVariantId: 'n-bur' },
    { id: 'o-nav', label: 'كحلي', status: 'ACTIVE', onHand: 40, free: 40, suggestedToVariantId: 'n-nav' },
    { id: 'o-gry', label: 'رمادي', status: 'ACTIVE', onHand: 5, free: 5, suggestedToVariantId: null },
  ],
  toVariants: [
    { id: 'n-bur', label: 'عنابي', status: 'ACTIVE' },
    { id: 'n-nav', label: 'كحلي', status: 'ACTIVE' },
    { id: 'n-gry', label: 'رمادي', status: 'ACTIVE' },
    { id: 'n-old', label: 'قديم', status: 'ARCHIVED' },
  ],
};
const TOLD = {
  moveId: '0a1b2c3d-1111-2222-3333-444444444444',
  dryRun: true,
  units: 7,
  fromReturnBatch: 2,
  warehouseId: null,
  from: { id: 'p-old', name: 'هودي قديم' },
  to: { id: 'p-new', name: 'هودي جديد' },
  lines: [{ fromVariantId: 'o-nav', toVariantId: 'n-nav', fromLabel: 'كحلي', toLabel: 'كحلي', quantity: 7 }],
  costOut: 70,
  costIn: 70,
  unitCost: 10,
  roundingGap: 0,
};

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: Record<string, unknown> | null;
}
let calls: Call[] = [];
let respond: (c: Call) => unknown;

beforeEach(() => {
  calls = [];
  api.mockReset();
  respond = (c) => {
    if (c.method === 'POST') return c.body?.dryRun ? TOLD : { ...TOLD, dryRun: false };
    if (c.url.startsWith('/api/products/p-old/move-pieces?')) return { ...INFO, preview: PREVIEW };
    if (c.url === '/api/products/p-old/move-pieces') return INFO;
    // the undo: the product that holds the pieces now is the source
    if (c.url.startsWith('/api/products/p-new/move-pieces?')) {
      return {
        ...INFO,
        from: cand('p-new', 'هودي جديد', true),
        candidates: [cand('p-old', 'هودي قديم', true)],
        preview: {
          ...PREVIEW,
          to: cand('p-old', 'هودي قديم', true),
          variants: [{ id: 'n-nav', label: 'كحلي', status: 'ACTIVE', onHand: 7, free: 7, suggestedToVariantId: 'o-nav' }],
          toVariants: [{ id: 'o-nav', label: 'كحلي', status: 'ACTIVE' }],
        },
      };
    }
    if (c.url === '/api/products/p-new/move-pieces') return { ...INFO, from: cand('p-new', 'هودي جديد', true), candidates: [cand('p-old', 'هودي قديم', true)] };
    throw new Error(`unexpected call ${c.method} ${c.url}`);
  };
  api.mockImplementation(async (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => {
    const call: Call = { url, method: init?.method ?? 'GET', headers: init?.headers ?? {}, body: init?.body ? JSON.parse(init.body) : null };
    calls.push(call);
    const out = respond(call);
    if (out instanceof Error) throw out;
    return out;
  });
});
afterEach(cleanup);

const posts = () => calls.filter((c) => c.method === 'POST');

async function open(props: Partial<React.ComponentProps<typeof MovePiecesDialog>> = {}) {
  const onClose = vi.fn();
  const onMoved = vi.fn();
  render(<MovePiecesDialog productId="p-old" onClose={onClose} onMoved={onMoved} {...props} />);
  await screen.findByLabelText('انقل من «هودي قديم» إلى');
  return { onClose, onMoved };
}
async function chooseTarget(id = 'p-new') {
  fireEvent.change(screen.getByLabelText('انقل من «هودي قديم» إلى'), { target: { value: id } });
  await screen.findByTestId('move-rows');
}
const rowOf = (label: string) => screen.getByText(label, { selector: 'p' }).closest('li') as HTMLElement;
const typeQty = (label: string, n: number | string) => fireEvent.change(within(rowOf(label)).getByLabelText('الكمّية'), { target: { value: String(n) } });
const typeReason = (text = 'الطلبات الجديدة كلها على YUVA 2') => fireEvent.change(screen.getByLabelText('سبب النقل'), { target: { value: text } });
const reviewButton = () => screen.getByRole('button', { name: /راجع النقلة|جارٍ المراجعة/ }) as HTMLButtonElement;
/** The product and a colour chosen, seven pieces and a reason typed — one step before the review. */
async function ready() {
  const handlers = await open();
  await chooseTarget();
  typeQty('كحلي', 7);
  typeReason();
  typeQty('خمري', 0);
  return handlers;
}

describe('the first screen: the store’s products, nothing computed here', () => {
  it('asks the door for the products, and offers only those with the same kind of options (colours with colours)', async () => {
    await open();
    expect(calls).toEqual([expect.objectContaining({ url: '/api/products/p-old/move-pieces', method: 'GET' })]);
    const select = screen.getByLabelText('انقل من «هودي قديم» إلى') as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual(['اختار المنتج', 'هودي جديد']); // «كوب» has no options: not offered
  });

  it('says so when no other product of the same kind exists', async () => {
    respond = () => ({ ...INFO, candidates: [cand('p-plain', 'كوب', false)] });
    await open();
    expect(screen.getByText(/ما في منتج تاني بألوان أو مقاسات/)).toBeTruthy();
  });

  it('a read that fails shows the server’s sentence', async () => {
    respond = () => new Error('ما عندك صلاحية');
    render(<MovePiecesDialog productId="p-old" onClose={vi.fn()} onMoved={vi.fn()} />);
    expect(await screen.findByText('ما عندك صلاحية')).toBeTruthy();
  });

  it('with no pieces and no reason, the review button is off', async () => {
    await open();
    await chooseTarget();
    expect(reviewButton().disabled).toBe(true);
  });
});

describe('choosing the pieces', () => {
  it('prints the server’s free figure per colour, and the counterpart it chose (by ids), with a way to change it', async () => {
    await open();
    await chooseTarget();
    expect(calls[1].url).toBe('/api/products/p-old/move-pieces?to=p-new');
    expect(screen.getByText('المتاح للنقل:', { exact: false }).textContent).toContain('50');
    expect(within(rowOf('كحلي')).getByText(/← كحلي/)).toBeTruthy();
    expect(within(rowOf('خمري')).getByText(/← عنابي/)).toBeTruthy();
    expect(within(rowOf('خمري')).getByText('10')).toBeTruthy();
    // «رمادي» has no counterpart: the owner must pick one, and only an ACTIVE one is offered (never a stopped colour)
    const pick = within(rowOf('رمادي')).getByLabelText('مقابله بـ«هودي جديد»') as HTMLSelectElement;
    expect([...pick.options].map((o) => o.textContent)).toEqual(['اختار المقابل', 'عنابي', 'كحلي', 'رمادي']);
  });

  it('«غيّر» opens the counterpart choice of a colour that already has one', async () => {
    await open();
    await chooseTarget();
    fireEvent.click(within(rowOf('خمري')).getByRole('button', { name: 'غيّر' }));
    expect(within(rowOf('خمري')).getByLabelText('مقابله بـ«هودي جديد»')).toBeTruthy();
  });

  it('the button counts what is typed, and wakes only with a colour quantity AND a reason of three characters', async () => {
    await open();
    await chooseTarget();
    typeQty('كحلي', 7);
    expect(reviewButton().disabled).toBe(true); // no reason yet
    typeReason('ab');
    expect(reviewButton().disabled).toBe(true);
    typeReason('سبب');
    expect(reviewButton().disabled).toBe(false);
    expect(reviewButton().textContent).toContain('7 قطعة');
    typeQty('خمري', 3);
    expect(reviewButton().textContent).toContain('10 قطعة');
    typeQty('كحلي', 0);
    typeQty('خمري', 2.5); // not a whole number: not a line
    expect(reviewButton().disabled).toBe(true);
  });

  it('an incompatible product (options on one side only) says so, and offers nothing to move', async () => {
    respond = (c) => (c.url.includes('?to=') ? { ...INFO, preview: { ...PREVIEW, compatible: false } } : INFO);
    await open();
    fireEvent.change(screen.getByLabelText('انقل من «هودي قديم» إلى'), { target: { value: 'p-new' } });
    expect(await screen.findByText(/أحد المنتجين بألوان والتاني بلا/)).toBeTruthy();
    expect(screen.queryByTestId('move-rows')).toBeNull();
  });
});

describe('the review (a rehearsal) and the real press', () => {
  it('«راجع النقلة» sends a rehearsal: the lines with the server’s counterpart, the reason, NO key — and prints what the server said', async () => {
    await ready();
    fireEvent.click(reviewButton());
    const review = await screen.findByTestId('move-review');
    expect(posts()).toHaveLength(1);
    expect(posts()[0].url).toBe('/api/products/p-old/move-pieces');
    expect(posts()[0].body).toEqual({
      toProductId: 'p-new',
      warehouseId: null,
      reason: 'الطلبات الجديدة كلها على YUVA 2',
      orderNumber: null,
      lines: [{ fromVariantId: 'o-nav', toVariantId: 'n-nav', quantity: 7 }],
      dryRun: true,
    });
    expect(posts()[0].headers).not.toHaveProperty('Idempotency-Key');
    expect(review.textContent).toContain('رح تنتقل 7 قطعة من «هودي قديم» لـ«هودي جديد»');
    expect(review.textContent).toContain('منها 2 من دفعة الطلب المرتجع');
    expect(review.textContent).toContain('الكلفة: 10 للقطعة');
    expect(review.textContent).toContain('مراجعة بس');
    expect(review.textContent).not.toContain('فرق التقريب'); // a gap of zero is not mentioned
    expect(screen.getByRole('button', { name: 'انقل هلأ' })).toBeTruthy();
  });

  it('a rounding gap is stated as the server gave it, with the reason', async () => {
    respond = (c) => (c.method === 'POST' ? { ...TOLD, unitCost: 33.33, roundingGap: 0.01 } : c.url.includes('?to=') ? { ...INFO, preview: PREVIEW } : INFO);
    await ready();
    fireEvent.click(reviewButton());
    const review = await screen.findByTestId('move-review');
    expect(review.textContent).toContain('الكلفة: 33.33 للقطعة');
    expect(review.textContent).toContain('فرق التقريب 0.01');
  });

  it('a person who may not see cost is told none: the figures are absent from the answer, so no cost line is drawn', async () => {
    respond = (c) => {
      if (c.method === 'POST') {
        const { costOut: _a, costIn: _b, unitCost: _c, roundingGap: _d, ...noCost } = TOLD;
        void [_a, _b, _c, _d];
        return noCost;
      }
      return c.url.includes('?to=') ? { ...INFO, preview: PREVIEW } : INFO;
    };
    await ready();
    fireEvent.click(reviewButton());
    const review = await screen.findByTestId('move-review');
    expect(review.textContent).not.toContain('الكلفة');
    expect(review.textContent).toContain('رح تنتقل 7 قطعة');
  });

  it('«انقل هلأ» is the real move: not a rehearsal, with an Idempotency-Key — then the done view, and closing tells the page', async () => {
    const { onClose, onMoved } = await ready();
    fireEvent.click(reviewButton());
    fireEvent.click(await screen.findByRole('button', { name: 'انقل هلأ' }));
    const done = await screen.findByTestId('move-done');
    expect(posts()).toHaveLength(2);
    expect(posts()[1].body).not.toHaveProperty('dryRun');
    expect(posts()[1].body).toMatchObject({ toProductId: 'p-new', lines: [{ fromVariantId: 'o-nav', toVariantId: 'n-nav', quantity: 7 }] });
    expect(posts()[1].headers['Idempotency-Key']).toMatch(/^[\w-]{8,}$/);
    expect(done.textContent).toContain('تمّ النقل: 7 قطعة من «هودي قديم» لـ«هودي جديد»');
    expect(done.textContent).toContain('كحلي ← كحلي: 7');
    expect(done.textContent).toContain('0a1b2c3d'); // the move's number, for the ledger
    expect(onMoved).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'تمام' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onMoved).toHaveBeenCalledTimes(1); // the page refreshes only because a move happened
  });

  it('closing before any move does NOT tell the page to refresh', async () => {
    const { onClose, onMoved } = await open();
    fireEvent.click(within(screen.getByTestId('move-pieces')).getByRole('button', { name: 'إغلاق' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onMoved).not.toHaveBeenCalled();
  });

  it('ANY change after the review takes the review away — the sentence it printed is no longer true', async () => {
    await ready();
    fireEvent.click(reviewButton());
    await screen.findByTestId('move-review');
    typeQty('كحلي', 8);
    expect(screen.queryByTestId('move-review')).toBeNull();
    expect(screen.queryByRole('button', { name: 'انقل هلأ' })).toBeNull();
    fireEvent.click(reviewButton());
    await screen.findByTestId('move-review');
    typeReason('سبب تاني تماماً');
    expect(screen.queryByTestId('move-review')).toBeNull();
    fireEvent.change(screen.getByLabelText('رقم الطلب المرتجع (اختياري)'), { target: { value: '10042' } });
    fireEvent.click(reviewButton());
    await screen.findByTestId('move-review');
    expect(posts().at(-1)!.body).toMatchObject({ orderNumber: '10042', reason: 'سبب تاني تماماً' });
  });

  it('a real press that FAILED and is pressed again keeps its key (so it can never be two moves); a changed one gets a new key', async () => {
    let real = 0;
    respond = (c) => {
      if (c.method === 'POST') {
        if (c.body?.dryRun) return TOLD;
        return ++real === 1 ? new Error('انقطع الاتصال') : { ...TOLD, dryRun: false };
      }
      return c.url.includes('?to=') ? { ...INFO, preview: PREVIEW } : INFO;
    };
    await ready();
    fireEvent.click(reviewButton());
    fireEvent.click(await screen.findByRole('button', { name: 'انقل هلأ' }));
    expect(await screen.findByText('انقطع الاتصال')).toBeTruthy(); // the network dropped: was it written or not? nobody knows
    expect(screen.queryByTestId('move-done')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'انقل هلأ' })); // pressed again: the same key, so the server answers the first move if it happened
    await screen.findByTestId('move-done');
    const reals = posts().filter((p) => !p.body?.dryRun);
    expect(reals).toHaveLength(2);
    expect(reals[0].headers['Idempotency-Key']).toBeTruthy();
    expect(reals[0].headers['Idempotency-Key']).toBe(reals[1].headers['Idempotency-Key']);
    expect(reals[0].body).toEqual(reals[1].body);
  });

  it('…but a CHANGED move never reuses the old key (the server would refuse a different body under one key)', async () => {
    let real = 0;
    respond = (c) => {
      if (c.method === 'POST') {
        if (c.body?.dryRun) return TOLD;
        return ++real === 1 ? new Error('انقطع الاتصال') : { ...TOLD, dryRun: false };
      }
      return c.url.includes('?to=') ? { ...INFO, preview: PREVIEW } : INFO;
    };
    await ready();
    fireEvent.click(reviewButton());
    fireEvent.click(await screen.findByRole('button', { name: 'انقل هلأ' }));
    await screen.findByText('انقطع الاتصال');
    typeQty('كحلي', 6); // she changes her mind
    fireEvent.click(reviewButton());
    fireEvent.click(await screen.findByRole('button', { name: 'انقل هلأ' }));
    await screen.findByTestId('move-done');
    const reals = posts().filter((p) => !p.body?.dryRun);
    expect(reals[0].headers['Idempotency-Key']).not.toBe(reals[1].headers['Idempotency-Key']);
    expect(reals[1].body).toMatchObject({ lines: [{ quantity: 6 }] });
  });

  it('the server’s refusal is shown exactly as it came — the number that IS free — and nothing is marked done', async () => {
    respond = (c) =>
      c.method === 'POST'
        ? new Error('المتاح من «كحلي» 3 بس، والمطلوب 7 — المحجوز والمشحون والراجع ما بينتقلوا.')
        : c.url.includes('?to=')
          ? { ...INFO, preview: PREVIEW }
          : INFO;
    await ready();
    fireEvent.click(reviewButton());
    expect(await screen.findByText(/المتاح من «كحلي» 3 بس، والمطلوب 7/)).toBeTruthy();
    expect(screen.queryByTestId('move-review')).toBeNull();
    expect(screen.queryByTestId('move-done')).toBeNull();
  });

  it('while a press is on its way the button is off (no second press)', async () => {
    let release: (v: unknown) => void = () => undefined;
    respond = (c) => {
      if (c.method === 'POST') return new Promise((r) => (release = r)) as unknown;
      return c.url.includes('?to=') ? { ...INFO, preview: PREVIEW } : INFO;
    };
    api.mockImplementation(async (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => {
      const call: Call = { url, method: init?.method ?? 'GET', headers: init?.headers ?? {}, body: init?.body ? JSON.parse(init.body) : null };
      calls.push(call);
      return respond(call);
    });
    await ready();
    fireEvent.click(reviewButton());
    await waitFor(() => expect(reviewButton().disabled).toBe(true));
    fireEvent.click(reviewButton());
    expect(posts()).toHaveLength(1);
    await act(async () => release(TOLD));
    await screen.findByTestId('move-review');
  });
});

describe('the key of a real press follows what the press says (a different body under one key would be refused — a same one must never be two moves)', () => {
  /** The first real press fails (the network dropped: was it written?), the next ones are answered. */
  const failFirstReal = () => {
    let real = 0;
    const base = respond;
    respond = (c) => (c.method === 'POST' && !c.body?.dryRun ? (++real === 1 ? new Error('انقطع الاتصال') : { ...TOLD, dryRun: false }) : base(c));
  };
  const lastRealKey = () => posts().filter((p) => !p.body?.dryRun).at(-1)!.headers['Idempotency-Key'];
  const pressFailing = async () => {
    fireEvent.click(reviewButton());
    fireEvent.click(await screen.findByRole('button', { name: 'انقل هلأ' }));
    await screen.findByText('انقطع الاتصال');
    return lastRealKey();
  };
  const pressAgain = async () => {
    fireEvent.click(reviewButton());
    fireEvent.click(await screen.findByRole('button', { name: 'انقل هلأ' }));
    await screen.findByTestId('move-done');
    return lastRealKey();
  };

  it.each([
    ['the reason', () => typeReason('سبب مختلف تماماً')],
    ['the returned order number', () => fireEvent.change(screen.getByLabelText('رقم الطلب المرتجع (اختياري)'), { target: { value: '10042' } })],
    [
      'the counterpart of a colour',
      () => {
        fireEvent.click(within(rowOf('كحلي')).getByRole('button', { name: 'غيّر' }));
        fireEvent.change(within(rowOf('كحلي')).getByLabelText('مقابله بـ«هودي جديد»'), { target: { value: 'n-bur' } });
      },
    ],
  ])('after a failed press, a change of %s gives the next press a NEW key', async (_what, change) => {
    failFirstReal();
    await ready();
    const first = await pressFailing();
    expect(first).toBeTruthy();
    change();
    expect(await pressAgain()).not.toBe(first);
  });

  it('after a failed press, another TARGET product gives a new key (and the pieces are typed again for it)', async () => {
    const base = respond;
    respond = (c) => (c.method === 'GET' && c.url === '/api/products/p-old/move-pieces' ? { ...INFO, candidates: [...INFO.candidates, cand('p-new2', 'هودي تالت', true)] } : base(c));
    failFirstReal();
    await ready();
    const first = await pressFailing();
    fireEvent.change(screen.getByLabelText('انقل من «هودي قديم» إلى'), { target: { value: 'p-new2' } });
    await screen.findByTestId('move-rows');
    typeQty('كحلي', 7);
    const second = await pressAgain();
    expect(second).not.toBe(first);
    expect(posts().filter((p) => !p.body?.dryRun).at(-1)!.body).toMatchObject({ toProductId: 'p-new2' });
  });

  it('after a failed press, another WAREHOUSE gives a new key (a placed store)', async () => {
    const PLACED = { ...INFO, placed: true, warehouses: [{ id: 'w1', name: 'عين ترما' }, { id: 'w2', name: 'المركزي' }] };
    respond = (c) => (c.method === 'POST' ? (c.body?.dryRun ? TOLD : { ...TOLD, dryRun: false }) : c.url.includes('?to=') ? { ...PLACED, preview: { ...PREVIEW, warehouseId: 'w1' } } : PLACED);
    failFirstReal();
    await open();
    fireEvent.change(screen.getByLabelText('انقل من «هودي قديم» إلى'), { target: { value: 'p-new' } });
    fireEvent.change(screen.getByLabelText('من مخزن'), { target: { value: 'w1' } });
    await screen.findByTestId('move-rows');
    typeQty('كحلي', 7);
    typeReason();
    const first = await pressFailing();
    fireEvent.change(screen.getByLabelText('من مخزن'), { target: { value: 'w2' } });
    await screen.findByTestId('move-rows');
    typeQty('كحلي', 7);
    expect(await pressAgain()).not.toBe(first);
    expect(posts().filter((p) => !p.body?.dryRun).at(-1)!.body).toMatchObject({ warehouseId: 'w2' });
  });
});

describe('a returned order the owner typed that gave nothing (or less) says so before the press', () => {
  const orderField = () => screen.getByLabelText('رقم الطلب المرتجع (اختياري)');

  it('nothing came out of its batch: a warning, and the cost is the oldest batches’ own', async () => {
    respond = (c) => (c.method === 'POST' ? { ...TOLD, fromReturnBatch: 0 } : c.url.includes('?to=') ? { ...INFO, preview: PREVIEW } : INFO);
    await ready();
    fireEvent.change(orderField(), { target: { value: '10042' } });
    fireEvent.click(reviewButton());
    await screen.findByTestId('move-review');
    expect(screen.getByTestId('move-return-empty').textContent).toContain('ما طلعت ولا قطعة من دفعة الطلب المرتجع');
    expect(screen.getByTestId('move-review').textContent).not.toContain('منها');
  });

  it('no order typed: no warning even when nothing came from a returned batch (there was nothing to expect)', async () => {
    respond = (c) => (c.method === 'POST' ? { ...TOLD, fromReturnBatch: 0 } : c.url.includes('?to=') ? { ...INFO, preview: PREVIEW } : INFO);
    await ready();
    fireEvent.click(reviewButton());
    await screen.findByTestId('move-review');
    expect(screen.queryByTestId('move-return-empty')).toBeNull();
  });

  it('only part came out of its batch: it says how many, and that the rest came from the oldest batches', async () => {
    await ready(); // the default answer: 2 of 7 from the returned batch
    fireEvent.change(orderField(), { target: { value: '10042' } });
    fireEvent.click(reviewButton());
    await screen.findByTestId('move-review');
    expect(screen.getByTestId('move-review').textContent).toContain('منها 2 من دفعة الطلب المرتجع، والباقي من الدفعات الأقدم');
    expect(screen.queryByTestId('move-return-empty')).toBeNull();
  });

  it('all of it came out of its batch: no «والباقي»', async () => {
    respond = (c) => (c.method === 'POST' ? { ...TOLD, fromReturnBatch: 7 } : c.url.includes('?to=') ? { ...INFO, preview: PREVIEW } : INFO);
    await ready();
    fireEvent.change(orderField(), { target: { value: '10042' } });
    fireEvent.click(reviewButton());
    await screen.findByTestId('move-review');
    const text = screen.getByTestId('move-review').textContent ?? '';
    expect(text).toContain('منها 7 من دفعة الطلب المرتجع.');
    expect(text).not.toContain('والباقي');
  });
});

describe('the undo is the same door the other way', () => {
  it('a move whose lines ended in ONE colour is undone with ONE row holding the sum — no piece is dropped', async () => {
    const TWO = {
      ...TOLD,
      dryRun: false,
      units: 7,
      lines: [
        { fromVariantId: 'o-nav', toVariantId: 'n-nav', fromLabel: 'كحلي', toLabel: 'كحلي', quantity: 4 },
        { fromVariantId: 'o-bur', toVariantId: 'n-nav', fromLabel: 'خمري', toLabel: 'كحلي', quantity: 3 },
      ],
    };
    const base = respond;
    respond = (c) => (c.method === 'POST' ? (c.body?.dryRun ? { ...TWO, dryRun: true } : TWO) : base(c));
    await open();
    await chooseTarget();
    typeQty('كحلي', 4);
    typeQty('خمري', 3);
    typeReason();
    fireEvent.click(reviewButton());
    fireEvent.click(await screen.findByRole('button', { name: 'انقل هلأ' }));
    await screen.findByTestId('move-done');
    fireEvent.click(screen.getByRole('button', { name: 'تراجع عن النقلة' }));
    await screen.findByTestId('move-rows');
    expect((within(rowOf('كحلي')).getByLabelText('الكمّية') as HTMLInputElement).value).toBe('7');
  });

  it('«تراجع عن النقلة» makes the first move’s pieces the new lines — from the product that holds them now, colour for colour, reason empty', async () => {
    await open();
    await chooseTarget();
    typeQty('كحلي', 7);
    typeReason();
    fireEvent.click(reviewButton());
    fireEvent.click(await screen.findByRole('button', { name: 'انقل هلأ' }));
    await screen.findByTestId('move-done');

    fireEvent.click(screen.getByRole('button', { name: 'تراجع عن النقلة' }));
    await screen.findByTestId('move-rows');
    // the door of the OTHER product, aimed back at the first one
    expect(calls.some((c) => c.url === '/api/products/p-new/move-pieces')).toBe(true);
    expect(calls.some((c) => c.url === '/api/products/p-new/move-pieces?to=p-old')).toBe(true);
    // the quantity of the first move is typed in, the reason is empty and must be given again
    const qty = within(rowOf('كحلي')).getByLabelText('الكمّية') as HTMLInputElement;
    expect(qty.value).toBe('7');
    expect((screen.getByLabelText('سبب النقل') as HTMLInputElement).value).toBe('');
    expect(reviewButton().disabled).toBe(true);
    typeReason('رجّعتها — النقلة كانت غلط');
    fireEvent.click(reviewButton());
    await screen.findByTestId('move-review');
    const back = posts().at(-1)!;
    expect(back.url).toBe('/api/products/p-new/move-pieces');
    expect(back.body).toMatchObject({ toProductId: 'p-old', lines: [{ fromVariantId: 'n-nav', toVariantId: 'o-nav', quantity: 7 }], dryRun: true });
  });
});

describe('a store placed in warehouses', () => {
  const PLACED = { ...INFO, placed: true, warehouses: [{ id: 'w1', name: 'عين ترما' }] };

  it('asks for the warehouse first: nothing is read for the pieces until one is chosen, and the preview names it', async () => {
    respond = (c) => (c.method === 'POST' ? TOLD : c.url.includes('?to=') ? { ...PLACED, preview: { ...PREVIEW, warehouseId: 'w1', free: 12 } } : PLACED);
    await open();
    fireEvent.change(screen.getByLabelText('انقل من «هودي قديم» إلى'), { target: { value: 'p-new' } });
    await Promise.resolve();
    expect(calls.filter((c) => c.url.includes('?to='))).toHaveLength(0);
    expect(screen.queryByTestId('move-rows')).toBeNull();
    fireEvent.change(screen.getByLabelText('من مخزن'), { target: { value: 'w1' } });
    await screen.findByTestId('move-rows');
    expect(calls.at(-1)!.url).toBe('/api/products/p-old/move-pieces?to=p-new&warehouse=w1');
    expect(screen.getByText('المتاح للنقل بهالمخزن:', { exact: false }).textContent).toContain('12');
    typeQty('كحلي', 2);
    typeReason();
    fireEvent.click(reviewButton());
    await screen.findByTestId('move-review');
    expect(posts()[0].body).toMatchObject({ warehouseId: 'w1' });
  });
});

describe('a product with no options', () => {
  it('moves a plain quantity — no colour rows, no counterpart', async () => {
    const PLAIN = cand('p-a', 'كوب', false);
    respond = (c) => {
      if (c.method === 'POST') return { ...TOLD, lines: [{ fromVariantId: null, toVariantId: null, fromLabel: null, toLabel: null, quantity: 4 }], units: 4 };
      const info = { ...INFO, from: PLAIN, candidates: [cand('p-b', 'كوب كبير', false), cand('p-new', 'هودي جديد', true)] };
      return c.url.includes('?to=') ? { ...info, preview: { to: cand('p-b', 'كوب كبير', false), compatible: true, warehouseId: null, free: 9, variants: [], toVariants: [] } } : info;
    };
    render(<MovePiecesDialog productId="p-a" onClose={vi.fn()} onMoved={vi.fn()} />);
    const select = (await screen.findByLabelText('انقل من «كوب» إلى')) as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual(['اختار المنتج', 'كوب كبير']); // the hoodie has colours: not offered
    fireEvent.change(select, { target: { value: 'p-b' } });
    await screen.findByTestId('move-rows');
    fireEvent.change(screen.getByLabelText('الكمّية'), { target: { value: '4' } });
    typeReason();
    fireEvent.click(reviewButton());
    await screen.findByTestId('move-review');
    expect(posts()[0].body).toMatchObject({ lines: [{ fromVariantId: null, toVariantId: null, quantity: 4 }], dryRun: true });
  });
});
