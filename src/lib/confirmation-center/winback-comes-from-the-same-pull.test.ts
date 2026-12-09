import { World, always, at, minutesBefore, pullFrom, rule } from './rules-engine/pull-proof-world';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readQueueHealth } from '@/lib/queue-health';
import { countSharedWinbackWaiting } from '@/lib/winback-waiting';

/**
 * A WIN-BACK IS PULLED FROM «اسحبي الطلب التالي», FROM THE WIN-BACK BUCKET AND NOWHERE ELSE — through the real pull door, the real contact door, the real list
 * door and the real switch door, over the strict database in memory. Stand-ins: the signed-in person, the offers and the fixed costs, the owner's 1/3 prices,
 * the order-closing helper, the audit sink.
 */
const seam = vi.hoisted(() => ({ world: null as unknown as { mem: { row: (t: string, id: string) => Record<string, unknown> } }, closed: [] as { orderId: string; reason: string }[] }));

vi.mock('@/lib/audit', () => ({ logAudit: async () => {} }));
vi.mock('@/lib/product-fixed-cost', () => ({ fixedCostsOf: async () => new Map() }));
vi.mock('@/lib/winback-prices', async (original) => ({
  ...(await original<typeof import('@/lib/winback-prices')>()),
  readWinbackPrices: async () => ({ p1: { one: 10, three: 20, currency: 'JOD' } }),
}));
vi.mock('@/lib/winback-customer', async (original) => ({ ...(await original<typeof import('@/lib/winback-customer')>()), customerWinbackVerdicts: async () => new Map() }));
vi.mock('@/lib/offers', async (original) => ({
  ...(await original<typeof import('@/lib/offers')>()),
  activeOffersForProducts: async (_tx: unknown, _company: string, ids: string[]) =>
    new Map(ids.map((id) => [id, [{ id: 'of3', productId: id, name: '3 قطع', quantity: 3, freeQuantity: 0, price: 30, isDefault: true, deliveryIncluded: true }]])),
}));
vi.mock('@/lib/rbac', async (original) => ({
  ...(await original<object>()),
  assertOrderAccess: async (id: string) => ({ allowed: true, order: { ...seam.world.mem.row('order', id) } }),
}));
vi.mock('@/lib/order-cancel', () => ({
  endOrder: async (input: { orderId: string; reason: string }) => {
    Object.assign(seam.world.mem.row('order', input.orderId), { confirmationStatus: 'CANCELLED', rejectionReason: input.reason });
    seam.closed.push({ orderId: input.orderId, reason: input.reason });
    return { ok: true, afterCommit: async () => {} };
  },
}));

let pullRoute: () => Promise<Response>;
let attemptRoute: typeof import('@/app/api/orders/[id]/contact-attempts/route').POST;
let listPatch: typeof import('@/app/api/confirmation/winback/list/[id]/route').PATCH;
let switchPut: (req: Request) => Promise<Response>;
let mineRoute: (req: Request) => Promise<Response>;
beforeAll(async () => {
  mineRoute = (await import('@/app/api/confirmation/mine/route')).GET;
  vi.useFakeTimers({ toFake: ['Date'] });
  pullRoute = (await import('@/app/api/confirmation/pull/route')).POST;
  attemptRoute = (await import('@/app/api/orders/[id]/contact-attempts/route')).POST;
  listPatch = (await import('@/app/api/confirmation/winback/list/[id]/route')).PATCH;
  switchPut = (await import('@/app/api/settings/confirmation-center/rules-engine/switch/route')).PUT;
});
afterAll(() => vi.useRealTimers());
beforeEach(() => {
  seam.closed.length = 0;
});

const DAY = 86_400_000;
const WINBACK_RULES = { afterDays: 3, reasons: [{ code: 'PRICE_TOO_HIGH', pricing: 'DISCOUNT' as const }], discounts: [{ offerId: 'of3', kind: 'PERCENT' as const, value: 10 }] };
const ORDER = ['NEW', 'DEFERRED_DUE', 'WINBACK', 'NO_ANSWER_DUE'] as const;

function world(opts: { pull?: boolean; pullOrder?: boolean; rulesOn?: boolean } = {}): World {
  const w = new World(['a1', 'a2']);
  seam.world = w as never;
  w.setCenter({ ...(opts.pullOrder ? { pullOrder: [...ORDER] as never } : {}), ...(opts.rulesOn ? { winback: WINBACK_RULES as never } : {}) });
  if (opts.rulesOn) w.switchWinbackRules(true);
  w.switchWinbackPull(opts.pull ?? true);
  w.mem.insert('product', { id: 'p1', companyId: w.ids.companyId, storeId: w.ids.storeId, status: 'ACTIVE' });
  // 2026-12-07: the yes is shut when a piece has no variant chosen (variantRefusalsOf) — flat reads, nothing for products without variants.
  // The strict database in memory has no `variantOptions` column on a product (the product of this file has none): the one read of it
  // is answered here with `variantOptions: null`, every other read of the product goes through untouched.
  const product = (w.mem.client as unknown as { product: { findMany: (ask: { select?: Record<string, unknown> }) => Promise<Record<string, unknown>[]> } }).product;
  const readProducts = product.findMany.bind(product);
  product.findMany = async (ask) => {
    if (!ask.select || !('variantOptions' in ask.select)) return readProducts(ask);
    const { variantOptions: _asked, ...select } = ask.select;
    void _asked;
    return (await readProducts({ ...ask, select })).map((p) => ({ ...p, variantOptions: null }));
  };
  return w;
}

/** A pool win-back as the 26/11 run left it: three pieces at 20 by the old fixed rule, its one line. */
function winback(w: World, id: string, over: Record<string, unknown> = {}, spec: { customer?: string; lostDaysAgo?: number } = {}): string {
  w.winback({ id, lostDaysAgo: spec.lostDaysAgo ?? 10, customer: spec.customer });
  w.mem.row('order', `src-${id}`).rejectionReason = 'PRICE_TOO_HIGH';
  Object.assign(w.mem.row('order', id), { quantity: 3, freeQuantity: 0, sellingPrice: 20, discountAmount: 0, totalAmount: 20, priceIncludesDelivery: true, ...over });
  w.mem.insert('orderItem', { companyId: w.ids.companyId, orderId: id, productId: 'p1', productName: 'منتج', quantity: 3, freeQuantity: 0, unitPrice: 20 / 3, lineTotal: 20 });
  return id;
}

/** A win-back somebody already called: «لا رد», unclaimed, in no list. */
const touched = (w: World, id: string, spec: { customer?: string } = {}) => {
  winback(w, id, { confirmationStatus: 'NO_ANSWER' }, spec);
  w.call(id, 'a2', minutesBefore(w.now, 3 * 24 * 60));
  return id;
};

const retry = (w: World, id: string, minutesOld: number) => w.order({ id, createdAt: minutesBefore(w.now, minutesOld), confirmationStatus: 'NO_ANSWER', attempts: 1 });
const row = (w: World, id: string) => w.mem.row('order', id) as Record<string, unknown>;
const pull = (w: World, agent: string, work = false) => w.pull(pullRoute, agent, { work });

const press = async (w: World, agent: string, orderId: string, result = 'NO_ANSWER') => {
  const res = await w.door(
    (req) => attemptRoute(req, { params: Promise.resolve({ id: orderId }) }),
    'POST',
    { contactMethod: 'PHONE', result }
  );
  void agent;
  return res;
};

describe('the bucket: a win-back is dealt by the win-back bucket alone', () => {
  it('a called pool win-back is never dealt as «جديد», «مؤجّل» or «لا رد»: with the win-back switch OFF nothing is dealt', async () => {
    const w = world({ pull: false, pullOrder: true });
    touched(w, 'wb');
    winback(w, 'wb-new');
    winback(w, 'wb-later', { confirmationStatus: 'POSTPONED', postponedUntil: minutesBefore(w.now, 60) });
    expect((await pull(w, 'a1')).id).toBeNull();
    expect(w.faults).toEqual([]);
  });

  it('switch OFF and no saved pull order: today’s pull never deals one either — the ordinary retry comes instead', async () => {
    const w = world({ pull: false });
    touched(w, 'wb');
    winback(w, 'wb-new');
    retry(w, 'r', 60);
    expect((await pull(w, 'a1')).id).toBe('r');
    expect((await pull(w, 'a2')).id).toBeNull();
    expect(w.faults).toEqual([]);
  });

  it('pull order [جديد، مؤجّل، استرجاع، لا رد]: the win-back comes before the retry, and its line says it is a win-back', async () => {
    const w = world({ pullOrder: true });
    retry(w, 'r-old', 5 * 24 * 60);
    touched(w, 'wb');
    const got = await pull(w, 'a1');
    expect(got.id).toBe('wb');
    expect(w.line('wb')?.why).toMatch(/^WINBACK_/);
    expect(w.faults).toEqual([]);
  });

  it('with no saved pull order the win-back bucket sits last, after the retry', async () => {
    const w = world();
    retry(w, 'r', 60);
    touched(w, 'wb');
    expect((await pull(w, 'a1')).id).toBe('r');
  });

  it('her own win-back list comes from the same button, and leaves the list into her hand; a colleague never gets it', async () => {
    const w = world();
    winback(w, 'mine', { winbackListUserId: 'a1', claimedById: 'a1' });
    expect((await pull(w, 'a2')).id).toBeNull();
    expect(row(w, 'mine')).toMatchObject({ claimedById: 'a1', winbackListUserId: 'a1' });
    const got = await pull(w, 'a1');
    expect(got.id).toBe('mine');
    expect(row(w, 'mine')).toMatchObject({ claimedById: 'a1', winbackListUserId: null, confirmationStatus: 'IN_PROGRESS' });
    expect(row(w, 'mine').winbackListAt).toBeTruthy();
    expect(w.faults).toEqual([]);
  });
});

describe('never twice', () => {
  it('the cancelled order behind a win-back is never dealt, whatever is pressed', async () => {
    const w = world({ pullOrder: true });
    winback(w, 'wb');
    const dealt: (string | null)[] = [];
    for (const agent of ['a1', 'a2', 'a1']) dealt.push((await pull(w, agent, true)).id);
    expect(dealt.filter(Boolean)).toEqual(['wb']);
    expect(row(w, 'src-wb').claimedById ?? null).toBeNull();
  });

  it('all three «اسحب» buttons press one door, so one rule covers them', () => {
    for (const file of ['components/screens/confirmation/shughli/PullBar.tsx', 'components/confirmation/PullPanel.tsx', 'components/shell/CommandPalette.tsx']) {
      const source = readFileSync(join(process.cwd(), 'src', file), 'utf8');
      const doors = [...source.matchAll(/\/api\/[a-z0-9/[\]-]*(pull|claim)\b/g)].map((m) => m[0]);
      expect(doors.filter((d) => d !== '/api/confirmation/pull'), file).toEqual([]);
    }
  });

  it('two pool win-backs of one customer: the window offers one of them, never both', async () => {
    const w = world();
    winback(w, 'first', {}, { customer: 'twice', lostDaysAgo: 20 });
    winback(w, 'second', {}, { customer: 'twice', lostDaysAgo: 9 });
    const { winbackPoolWindow } = await import('@/lib/winback-pool-pull');
    const window = await winbackPoolWindow(w.mem.client as never, { scope: w.ids, now: w.now, forUserId: 'a1' }, { afterDays: 3 }, 'ANY');
    expect(window.map((r) => r.id)).toEqual(['first']);
  });

  it('with the store’s win-back rules ON the price is worked out once, on the same row, before she gets it', async () => {
    const w = world({ rulesOn: true });
    winback(w, 'wb');
    const orders = w.mem.rows('order').length;
    expect((await pull(w, 'a1')).id).toBe('wb');
    expect(row(w, 'wb')).toMatchObject({ totalAmount: 27, quantity: 3, discountAmount: 0 });
    expect(row(w, 'wb').winbackTerms).toMatchObject({ v: 1, productId: 'p1', reason: 'PRICE_TOO_HIGH', selected: null });
    expect(w.mem.rows('order')).toHaveLength(orders);
    expect(w.mem.rows('orderItem').filter((i) => i.orderId === 'wb')).toHaveLength(1);
    expect(w.faults).toEqual([]);
  });

  it('rules OFF: the price is left exactly as it was', async () => {
    const w = world();
    winback(w, 'wb');
    expect((await pull(w, 'a1')).id).toBe('wb');
    expect(row(w, 'wb')).toMatchObject({ totalAmount: 20, quantity: 3 });
    expect(row(w, 'wb').winbackTerms ?? null).toBeNull();
  });

  it('rules ON: an order somebody already worked is never re-priced', async () => {
    const w = world({ rulesOn: true });
    touched(w, 'wb');
    expect((await pull(w, 'a1')).id).toBe('wb');
    expect(row(w, 'wb')).toMatchObject({ totalAmount: 20, quantity: 3 });
    expect(row(w, 'wb').winbackTerms ?? null).toBeNull();
  });
});

describe('counts', () => {
  it('«جديد المستني» never counts a win-back, called or not', async () => {
    const w = world();
    winback(w, 'wb');
    touched(w, 'wb2');
    w.order({ id: 'n1', createdAt: minutesBefore(w.now, 10) });
    const { readyToPullWhere } = await import('@/lib/confirmation-queue');
    const found = await (w.mem.client as unknown as { order: { findMany: (a: object) => Promise<{ id: string }[]> } }).order.findMany({ where: readyToPullWhere(w.ids, undefined, w.now) });
    expect(found.map((o) => o.id)).toEqual(['n1']);
  });

  it('auto-pause: above N truly-new waiting the win-back bucket deals nothing, and resumes by itself below it', async () => {
    const w = world();
    // The rules engine is what can put a win-back ahead of the new ones, so it is what shows the pause.
    w.setEngine([rule('e1', { when: always, then: [pullFrom(['WINBACK_NEW', 'WINBACK_OLD', 'NEW'] as never) as never] })]);
    w.goto(at(12));
    winback(w, 'wb');
    w.order({ id: 'n1', createdAt: minutesBefore(w.now, 20) });
    w.order({ id: 'n2', createdAt: minutesBefore(w.now, 10) });
    const saved = await w.door(switchPut, 'PUT', { winbackPause: { enabled: true, newWaiting: 1 } });
    expect(saved.status).toBe(200);
    w.advance(1);
    expect((await pull(w, 'a1', true)).id).toBe('n1');
    // One truly-new order waits now — not above 1: the win-back comes back by itself.
    expect((await pull(w, 'a2', true)).id).toBe('wb');
  });

  it('auto-pause refuses a number outside 1..500', async () => {
    const w = world();
    for (const newWaiting of [0, 501, 2.5]) expect((await w.door(switchPut, 'PUT', { winbackPause: { enabled: true, newWaiting } })).status).toBe(400);
  });
});

/** «الطلب يرجع للطابور فوراً» on, by its own two switches — set after the world's rules, which rewrite the settings. */
const returnsOn = (w: World) => {
  const company = w.mem.row('company', w.ids.companyId) as { settings: string };
  const on = { enabled: true, enabledAt: '2026-11-01T00:00:00Z' };
  company.settings = JSON.stringify({ ...(JSON.parse(company.settings) as object), noAnswerRounds: on, noAnswerReturns: on });
};
/** What the contact door says of a press, the part that decides the order's life. */
const verdictOf = (body: Record<string, unknown>) => ({ autoClosed: body.autoClosed, noAnswerCount: body.noAnswerCount, noAnswerLimit: body.noAnswerLimit, returned: body.returnedToQueue ?? false });
/** An ordinary order already in her hand, beside the win-back: whatever the door says of one, it says of the other. */
const hers = (w: World, id: string) => w.order({ id, createdAt: minutesBefore(w.now, 90), claimedById: 'a1', confirmationStatus: 'IN_PROGRESS' });

describe('«لا يرد» and an appointment on a win-back are every order’s (the owner, 3/12): one mechanism, none of its own', () => {
  it.each([['the store’s win-back rules off', false], ['the store’s win-back rules on', true]])('%s: the first «لا يرد» closes nothing, the limit is the order’s three, and the price does not move', async (_what, rulesOn) => {
    const w = world({ rulesOn });
    winback(w, 'wb');
    expect((await pull(w, 'a1')).id).toBe('wb');
    const price = row(w, 'wb').totalAmount;
    hers(w, 'plain');
    const [mine, plain] = [await press(w, 'a1', 'wb'), await press(w, 'a1', 'plain')];
    expect(verdictOf(mine.body)).toEqual(verdictOf(plain.body));
    expect(mine.body).toMatchObject({ autoClosed: false, noAnswerCount: 1, noAnswerLimit: 3 });
    expect(mine.body).not.toHaveProperty('winbackAttempt');
    expect(row(w, 'wb')).toMatchObject({ claimedById: 'a1', totalAmount: price });
    expect(seam.closed).toEqual([]);
  });

  it('the third closes it, under the ordinary code, exactly as the third on any order', async () => {
    const w = world();
    winback(w, 'wb');
    await pull(w, 'a1');
    const said: unknown[] = [];
    for (let i = 0; i < 3; i++) {
      w.advance(4 * 60);
      said.push(verdictOf((await press(w, 'a1', 'wb')).body));
    }
    expect(said.map((s) => (s as { autoClosed: boolean }).autoClosed)).toEqual([false, false, true]);
    expect(seam.closed).toEqual([{ orderId: 'wb', reason: 'NO_ANSWER_3_ATTEMPTS' }]);
    w.goto(new Date(w.now.getTime() + 3 * DAY));
    expect((await pull(w, 'a2')).id).toBeNull();
  });

  it('with «يرجع للطابور فوراً» on: it leaves her hand as any order does, waits the same three working hours, and comes back by the win-back bucket alone', async () => {
    const w = world({ pullOrder: true });
    winback(w, 'wb');
    returnsOn(w);
    expect((await pull(w, 'a1')).id).toBe('wb');
    const first = await press(w, 'a1', 'wb');
    expect(first.body).toMatchObject({ autoClosed: false, returnedToQueue: true });
    expect(row(w, 'wb')).toMatchObject({ claimedById: null, totalAmount: 20, quantity: 3 });
    w.advance(60);
    expect((await pull(w, 'a2')).id).toBeNull();
    w.advance(3 * 60);
    expect((await pull(w, 'a2')).id).toBe('wb');
    expect(w.line('wb')?.why).toMatch(/^WINBACK_/);
    expect(w.faults).toEqual([]);
  });

  it('a row on her private list stays on it, and outside «يرجع للطابور فوراً» the button never takes it again', async () => {
    const w = world();
    winback(w, 'mine', { winbackListUserId: 'a1', claimedById: 'a1' });
    expect((await press(w, 'a1', 'mine')).body).toMatchObject({ autoClosed: false });
    expect(row(w, 'mine')).toMatchObject({ claimedById: 'a1', winbackListUserId: 'a1' });
    w.advance(4 * 60);
    expect((await pull(w, 'a1')).id).toBeNull();
  });

  it('a postponed win-back is due when a postponed order is: two lead days ahead of its date', async () => {
    const w = world({ pullOrder: true });
    winback(w, 'wb', { confirmationStatus: 'POSTPONED', postponedUntil: new Date(w.now.getTime() + 3 * DAY) });
    expect((await pull(w, 'a1')).id).toBeNull();
    w.advance(36 * 60);
    expect((await pull(w, 'a1')).id).toBe('wb');
  });

  it('…and with «يرجع للطابور فوراً» on, at its date, with no lead — as a postponed order', async () => {
    const w = world({ pullOrder: true });
    winback(w, 'wb', { confirmationStatus: 'POSTPONED', postponedUntil: new Date(w.now.getTime() + DAY) });
    returnsOn(w);
    expect((await pull(w, 'a1')).id).toBeNull();
    w.advance(25 * 60);
    expect((await pull(w, 'a1')).id).toBe('wb');
  });

  it('under a saved «لا رد» plan a rung win-back waits for the plan, as any rung order', async () => {
    const w = world();
    w.setCenter({ pullOrder: [...ORDER] as never, noAnswerPlan: { minGapMinutes: 0, attempts: [{ day: 1, when: { kind: 'AFTER' as const, minutes: 60 }, who: 'ANY' as const }] } });
    winback(w, 'wb', { confirmationStatus: 'NO_ANSWER' });
    w.call('wb', 'a2', minutesBefore(w.now, 20));
    expect((await pull(w, 'a1')).id).toBeNull();
    w.advance(60);
    expect((await pull(w, 'a1')).id).toBe('wb');
    expect(w.faults).toEqual([]);
  });
});

describe('the 1 / 3 switch on a pulled win-back', () => {
  const patch = async (w: World, orderId: string, body: unknown) => w.door((req) => listPatch(req, { params: Promise.resolve({ id: orderId }) }), 'PATCH', body);

  it('she changes the pieces on the order she pulled, at the server’s price; a price in the body is refused', async () => {
    const w = world();
    winback(w, 'wb');
    expect((await pull(w, 'a1')).id).toBe('wb');
    const typed = await patch(w, 'wb', { pieces: 1, totalAmount: 1 });
    expect(typed.status).toBe(400);
    const done = await patch(w, 'wb', { pieces: 1 });
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ pieces: 1, total: 10 });
    expect(row(w, 'wb')).toMatchObject({ quantity: 1, totalAmount: 10 });
  });
});

describe('«طلباتي» says what the card is', () => {
  type Card = { id: string; typeBadge: { key: string; label: string; detail?: string }; dueReason: string; attemptWords?: string; noAnswerCount: number; winback?: Record<string, unknown>; previousOrders: number };
  const desk = async (w: World) => {
    const res = await w.door(mineRoute, 'GET', undefined);
    expect(res.status).toBe(200);
    const body = res.body as unknown as { work: Card[]; noAnswer: Card[] };
    return { work: body.work, noAnswer: body.noAnswer, card: (id: string) => [...body.work, ...body.noAnswer].find((c) => c.id === id)! };
  };

  it('a pulled win-back comes with its badge, the lost order, the new offer, the 1 / 3 options and an opener — and is counted as every order', async () => {
    const w = world();
    winback(w, 'wb');
    await pull(w, 'a1');
    const card = (await desk(w)).card('wb');
    expect(card.typeBadge).toEqual({ key: 'WINBACK', label: 'استرجاع', detail: 'كان ملغى' });
    expect(card).toMatchObject({ dueReason: 'WINBACK', dueNow: true, dueWords: 'طلب استرجاع — اتصلي هلّق', noAnswerCount: 0 });
    expect(card).not.toHaveProperty('attemptWords');
    expect(card.winback).toMatchObject({
      old: { number: 'N-src-wb', total: 10, currency: 'JOD', how: 'ملغي قبل الشحن', reasonAr: 'السعر مرتفع' },
      offer: { pieces: 3, total: 20, currency: 'JOD' },
      options: { one: 10, three: 20 },
      offersCard: false,
    });
    expect(String(card.winback!.opener)).toMatch(/[؀-ۿ]/);
    expect((card.winback!.old as { lostAt: string }).lostAt).toBeTruthy();
  });

  it('a lost order that had shipped and came back reads «ملغي بعد الشحن / مرتجع», with the return’s own reason', async () => {
    const w = world();
    winback(w, 'wb');
    Object.assign(row(w, 'src-wb'), { rejectionReason: null, shippedAt: minutesBefore(w.now, 20 * 24 * 60), shippingStatus: 'RETURNED', returnReason: 'CUSTOMER_REFUSED' });
    await pull(w, 'a1');
    const old = ((await desk(w)).card('wb').winback as { old: { how: string; reasonAr: string } }).old;
    expect(old.how).toBe('ملغي بعد الشحن / مرتجع');
    expect(old.reasonAr).toMatch(/[؀-ۿ]/);
    expect(old.reasonAr).not.toContain('CUSTOMER_REFUSED');
  });

  it('every other card says its own type: «جديد», «لا رد» with the attempt, «متابعة», «مؤجل» with the date — and a win-back’s badge is never «لا رد», its count and its tab are every order’s', async () => {
    const w = world();
    const held = { claimedById: 'a1' };
    w.order({ id: 'fresh', createdAt: minutesBefore(w.now, 50), ...held, confirmationStatus: 'IN_PROGRESS' });
    w.order({ id: 'nobody', createdAt: minutesBefore(w.now, 60), ...held, confirmationStatus: 'NO_ANSWER', attempts: 1 });
    w.order({ id: 'chase', createdAt: minutesBefore(w.now, 70), ...held, confirmationStatus: 'FOLLOW_UP_REQUIRED' });
    w.order({ id: 'later', createdAt: minutesBefore(w.now, 80), ...held, confirmationStatus: 'POSTPONED', postponedUntil: minutesBefore(w.now, 5) });
    for (const id of ['fresh', 'nobody', 'chase', 'later']) {
      w.mem.insert('customer', { id: `c-${id}`, fullName: 'زبون', phone: '0790000000', rawPhone: '0790000000' });
      row(w, id).customerId = `c-${id}`;
    }
    // (The world's builder answers a held order «IN_PROGRESS» whatever is asked.)
    row(w, 'nobody').confirmationStatus = 'NO_ANSWER';
    row(w, 'chase').confirmationStatus = 'FOLLOW_UP_REQUIRED';
    row(w, 'later').confirmationStatus = 'POSTPONED';
    touched(w, 'wb');
    Object.assign(row(w, 'wb'), { claimedById: 'a1', claimedAt: w.now, confirmationStatus: 'IN_PROGRESS' });
    const d = await desk(w);
    expect(d.card('fresh').typeBadge).toEqual({ key: 'NEW', label: 'جديد' });
    expect(d.card('nobody').typeBadge).toMatchObject({ key: 'NO_ANSWER', label: 'لا رد', detail: expect.stringMatching(/^محاولة 2 من \d/) });
    expect(d.card('chase').typeBadge).toEqual({ key: 'FOLLOW_UP', label: 'متابعة' });
    expect(d.card('later').typeBadge).toMatchObject({ key: 'POSTPONED', label: 'مؤجل', detail: 'حان موعده' });
    expect(d.card('wb')).toMatchObject({ typeBadge: { key: 'WINBACK', label: 'استرجاع', detail: 'كان ملغى' }, noAnswerCount: 1 });
    expect(d.noAnswer.map((c) => c.id).includes('wb')).toBe(d.noAnswer.map((c) => c.id).includes('nobody'));
    expect(d.card('fresh')).not.toHaveProperty('winback');
  });
});

describe('the counts', () => {
  it('«الجديد المستني» never counts a win-back; the shared win-backs waiting are their own number, without the private lists', async () => {
    const w = world();
    w.order({ id: 'fresh', createdAt: minutesBefore(w.now, 20) });
    winback(w, 'wb');
    touched(w, 'wb-called');
    winback(w, 'listed', { winbackListUserId: 'a1', claimedById: 'a1' });
    // A date holds it as it holds any order: a postponement beyond the lead days is not waiting yet.
    winback(w, 'later', { confirmationStatus: 'POSTPONED', postponedUntil: new Date(w.now.getTime() + 3 * DAY) });
    const scope = { companyId: w.ids.companyId, storeId: w.ids.storeId };
    const cal = { workHoursStart: '00:00', workHoursEnd: '23:59', weekendDays: [], timezone: 'Asia/Amman' };
    expect((await readQueueHealth(w.mem.client as never, scope, cal, w.now)).newWaiting).toBe(1);
    expect(await countSharedWinbackWaiting(scope, w.now, w.mem.client as never)).toBe(2);
    expect(w.faults).toEqual([]);
  });
});

// The helpers a rule-engine proof uses, kept imported so the engine path is exercised too.
describe('the rules engine deals a win-back the same way', () => {
  it('a rule that pulls «استرجاع» then «لا رد» deals the called win-back from the win-back bucket', async () => {
    const w = world();
    retry(w, 'r', 5 * 24 * 60);
    touched(w, 'wb');
    w.setEngine([rule('e1', { when: always, then: [pullFrom(['WINBACK_NEW', 'WINBACK_OLD', 'NO_ANSWER_DUE'] as never) as never] })]);
    w.goto(at(12));
    expect((await pull(w, 'a1')).id).toBe('wb');
  });
});

/** A win-back as an older pull left it: taken once, worked by nobody, let go — «قيد المتابعة», unclaimed. */
const pulledAndLetGo = (w: World, id: string) => {
  winback(w, id, { confirmationStatus: 'IN_PROGRESS' });
  for (const action of ['CLAIMED', 'RELEASED']) w.mem.insert('orderClaimHistory', { companyId: w.ids.companyId, orderId: id, userId: 'a2', action, createdAt: minutesBefore(w.now, 3 * 24 * 60) });
};

describe('every source of a win-back: «جديد», «مؤجّل», «لا رد» and one an older pull let go', () => {
  // The last column: is a call owed the moment it lands. One that did not answer reads «بانتظار» on the «لا رد» tab, exactly as an ordinary order with the same facts does.
  const SOURCES: [string, (w: World) => void, boolean][] = [
    ['new in the pool', (w) => void winback(w, 'wb'), true],
    ['postponed, its date come', (w) => void winback(w, 'wb', { confirmationStatus: 'POSTPONED', postponedUntil: minutesBefore(w.now, 60) }), true],
    ['didn’t answer', (w) => void touched(w, 'wb'), false],
    ['pulled before and let go', (w) => pulledAndLetGo(w, 'wb'), true],
  ];

  it.each(SOURCES)('%s: no ordinary bucket and no usual pull deals it — the win-back bucket does, and its card says it is a win-back', async (_name, make, owed) => {
    const off = world({ pull: false });
    make(off);
    expect((await pull(off, 'a1')).id).toBeNull();
    const ordered = world({ pull: false, pullOrder: true });
    make(ordered);
    expect((await pull(ordered, 'a1')).id).toBeNull();

    const w = world({ pullOrder: true });
    make(w);
    expect((await pull(w, 'a1')).id).toBe('wb');
    expect(w.line('wb')?.why).toMatch(/^WINBACK_/);
    expect(w.faults).toEqual([]);
    const body = (await w.door(mineRoute, 'GET', undefined)).body as unknown as Record<'work' | 'noAnswer', { id: string; typeBadge: { key: string }; dueWords?: string | null; dueNow: boolean }[] | undefined>;
    const card = [...(body.work ?? []), ...(body.noAnswer ?? [])].find((c) => c.id === 'wb');
    expect(card).toMatchObject({ typeBadge: { key: 'WINBACK' }, dueNow: owed });
    expect(card?.dueWords ?? null).toBe(owed ? 'طلب استرجاع — اتصلي هلّق' : null);
  });
});

describe('«ميزة الاسترجاع بنفس الكرت»: turned off from settings, with no rollback', () => {
  const settings = (w: World) => JSON.parse(String((w.mem.row('company', w.ids.companyId) as { settings: string }).settings)) as Record<string, unknown>;
  const set = (w: World, body: unknown) => w.door(switchPut, 'PUT', body);
  const off = async (w: World) => {
    expect((await set(w, { winbackDesk: false })).status).toBe(200);
    w.advance(1);
  };
  const listed = (w: World, id: string) => winback(w, id, { winbackListUserId: 'a1', claimedById: 'a1' });

  it('is on when nothing is saved', async () => {
    const w = world();
    listed(w, 'mine');
    expect((await pull(w, 'a1')).id).toBe('mine');
  });

  it('OFF: the button does not take from her list, nothing is priced at the pick, and the card keeps its type and says nothing more', async () => {
    const w = world({ rulesOn: true });
    listed(w, 'mine');
    winback(w, 'pooled');
    await off(w);
    expect((await pull(w, 'a1')).id).toBe('pooled');
    expect(row(w, 'mine')).toMatchObject({ claimedById: 'a1', winbackListUserId: 'a1' });
    expect(row(w, 'pooled')).toMatchObject({ totalAmount: 20, quantity: 3 });
    expect(row(w, 'pooled').winbackTerms ?? null).toBeNull();
    expect(w.faults).toEqual([]);
    const body = (await w.door(mineRoute, 'GET', undefined)).body as unknown as { work: { id: string; typeBadge: { key: string }; winback?: unknown }[] };
    const card = body.work.find((c) => c.id === 'pooled')!;
    expect(card.typeBadge.key).toBe('WINBACK');
    expect(card).not.toHaveProperty('winback');
  });

  it('OFF keeps what protects the customer: never dealt as ordinary, and a list row she tried stays on her list', async () => {
    const w = world({ pull: false });
    touched(w, 'wb');
    listed(w, 'mine');
    await off(w);
    expect((await pull(w, 'a1')).id).toBeNull();
    const first = await press(w, 'a1', 'mine');
    expect(first.body).toMatchObject({ autoClosed: false, noAnswerLimit: 3 });
    expect(first.body).not.toHaveProperty('returnedToQueue');
    expect(row(w, 'mine')).toMatchObject({ claimedById: 'a1', winbackListUserId: 'a1' });
    expect(seam.closed).toEqual([]);
  });

  it('OFF and ON again: every setting is found as it was left', async () => {
    const w = world();
    await set(w, { winbackPause: { enabled: true, newWaiting: 1 } });
    await off(w);
    const on = await set(w, { winbackDesk: true });
    expect(on.body).toMatchObject({ rulesEngineSwitch: { winbackDesk: true, winbackPause: { enabled: true, newWaiting: 1 } } });
  });

  it('ROLLBACK: the settings live in a key of their own; no older key is renamed, reshaped or written, and an older switch keeps the new one', async () => {
    const w = world({ pullOrder: true });
    const before = settings(w);
    expect(before.confirmationWinbackDesk).toBeUndefined();
    for (const body of [{ winbackPause: { enabled: true, newWaiting: 7 } }, { winbackDesk: false }]) expect((await set(w, body)).status).toBe(200);
    const { confirmationWinbackDesk: own, ...older } = settings(w);
    expect(older).toEqual(before);
    expect(own).toEqual({ v: 1, stores: { [w.ids.storeId]: { pause: { enabled: true, newWaiting: 7 }, enabled: false } } });
    // The engine's document is the one an older build reads — an older switch moves it, and the new key comes back as it was left.
    expect((await set(w, { winbackPull: false })).status).toBe(200);
    expect(settings(w).confirmationWinbackDesk).toEqual(own);
  });

  it('NEGATIVE: a stored value nobody can read stands the feature down, closes nothing, and is never written over', async () => {
    const w = world();
    listed(w, 'mine');
    const company = w.mem.row('company', w.ids.companyId) as { settings: string };
    company.settings = JSON.stringify({ ...settings(w), confirmationWinbackDesk: 'broken' });
    expect((await pull(w, 'a1')).id).toBeNull();
    expect((await press(w, 'a1', 'mine')).body).toMatchObject({ autoClosed: false });
    const refused = await set(w, { winbackDesk: true });
    expect(refused.status).toBe(409);
    expect(settings(w).confirmationWinbackDesk).toBe('broken');
  });
});
