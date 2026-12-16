import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-30 (A-090), the review's edges — a turn that stopped before a write (NEWER) must lose nothing:
 *  · two lines saved in the same millisecond are ONE «last line» for the read and for the check (no false NEWER);
 *  · after NEWER the scheduler runs one more pass, whether or not something new is counted — the customer is answered;
 *  · a hand-off asked in the same round as the stale write still pauses the bot for the team;
 *  · the yes is read on the customer's own caption, not on the note the model is given about the photo.
 * Fakes only: the database, the door and the send; the model is a scripted `fetch`. Only `Date` is faked, so a line that
 * arrives during a pass is after that pass began and before the next one begins.
 */

const h = vi.hoisted(() => ({
  db: {
    whatsAppConversation: { findUnique: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
    whatsAppMessage: { count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
  },
  settings: vi.fn(),
  send: vi.fn(),
  typing: vi.fn(),
  pause: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock('../../db', () => ({ db: h.db }));
vi.mock('./settings', async (orig) => ({ ...(await orig<typeof import('./settings')>()), loadBotSettings: h.settings }));
vi.mock('../send', () => ({ sendBotText: h.send, botTyping: h.typing }));
vi.mock('./state', async (orig) => ({ ...(await orig<typeof import('./state')>()), pauseBot: h.pause }));
vi.mock('./order-door', () => ({
  realDoor: () => ({
    orders: async () => [ORDER],
    order: async () => ORDER,
    product: async () => null,
    amend: async () => ({ ok: true, order: ORDER }),
    changeOffer: async () => ({ ok: true, order: ORDER }),
    confirm: h.confirm,
  }),
}));

import { botAfterInbound, runBotTurn } from './engine';

const ORDER = {
  orderNumber: 'A-1001',
  createdAt: '2026-11-26T08:00:00.000Z',
  status: 'NEW',
  shippingStatus: 'NOT_READY',
  editable: true,
  offerChangeAllowed: true,
  product: { id: 'p1', name: 'كريم' },
  offer: { id: 'o1', name: 'قطعة' },
  items: [{ name: 'كريم', quantity: 1, freeQuantity: 0 }],
  currency: 'JOD',
  total: 20,
  cod: 23,
  deliveryFee: 3,
  deliveryIncluded: false,
  feeKnown: true,
  feeExact: true,
  customer: { name: 'زبون تجريبي', city: 'عمان', address: 'شارع 1', notes: '' },
  offers: [{ id: 'o1', name: 'قطعة', quantity: 1, freeQuantity: 0, price: 20 }],
  cities: ['عمان'],
};
const settings = { companyId: 'co1', enabled: true, name: 'سارة', avatarText: 'س', persona: '', productNotes: [], baseUrl: 'https://glm.example-host.io/v1', model: 'glm-test', apiKey: 'fake-model-key-for-tests', keyUnreadable: false };

type Row = { id: string; direction: string; messageType: string; text: string | null; sentByBot: boolean; meta: null; createdAt: Date; externalMessageId: string };
const ago = (ms: number) => new Date(Date.now() - ms);
const line = (id: string, text: string, createdAt: Date, over: Partial<Row> = {}): Row => ({ id, direction: 'INBOUND', messageType: 'TEXT', text, sentByBot: false, meta: null, createdAt, externalMessageId: `wamid.${id}`, ...over });

let thread: Row[] = [];
const summary = () => line('b1', 'طلبك كريم قطعة، المبلغ عند الاستلام 23 دينار مع التوصيل. منأكد؟', ago(120_000), { direction: 'OUTBOUND', sentByBot: true });

type OrderBy = Record<string, string> | Array<Record<string, string>> | undefined;
const byId = (o: OrderBy) => Array.isArray(o) && o.some((k) => k.id === 'desc');
/**
 * Newest first. With `id` in the order the database answers one row for a tie; without it, either: the list keeps the
 * order the rows were saved in, the single read gives the other one.
 */
function newestFirst(rows: Row[], orderBy: OrderBy, single: boolean): Row[] {
  const tie = byId(orderBy) ? (a: Row, b: Row) => b.id.localeCompare(a.id) : single ? (a: Row, b: Row) => rows.indexOf(b) - rows.indexOf(a) : () => 0;
  return [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || tie(a, b));
}

/** The model's first answer asks for `calls` (and `whileThinking` runs before it answers); later answers say `reply`. */
function model(calls: Array<{ name: string; args: object }>, whileThinking: () => void = () => {}, reply = 'تمام، شو العرض اللي بدك ياه؟') {
  let n = 0;
  return vi.fn(async () => {
    n++;
    if (n === 1) whileThinking();
    const message =
      n === 1
        ? { content: '', tool_calls: calls.map((c, k) => ({ id: `t${k}`, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } })) }
        : { content: reply, tool_calls: [] };
    return new Response(JSON.stringify({ choices: [{ message, finish_reason: n === 1 ? 'tool_calls' : 'stop' }] }), { status: 200 });
  }) as unknown as typeof fetch;
}
const CONFIRM = (words: string) => ({ name: 'confirm_order', args: { order_number: 'A-1001', customer_words: words } });
const HANDOFF = { name: 'transfer_to_human', args: { reason: 'بدو موظف' } };
const deps = (fetchImpl: typeof fetch) => ({ fetchImpl, send: h.send, typing: h.typing, sleep: async () => {} });
/** The customer writes again while the model thinks: the line is after this pass began; the next pass begins after it. */
const laterLine = () => {
  const t = Date.now();
  thread.push(line('m9', 'لا استنو، بدي غيّر العرض', new Date(t + 1)));
  vi.setSystemTime(t + 1_000);
};

afterEach(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-26T12:00:00.000Z') });
  vi.clearAllMocks();
  thread = [summary(), line('m1', 'إي أكدولي الطلب', ago(30_000))];
  h.db.whatsAppConversation.findUnique.mockImplementation(async () => ({
    id: 'cv1', companyId: 'co1', customerId: 'cu1', customerPhone: '962790000001', customerName: 'زبون تجريبي', status: 'OPEN', botPaused: false, botChangedAt: null, lastInboundAt: ago(30_000),
  }));
  h.db.whatsAppConversation.updateMany.mockResolvedValue({ count: 1 });
  h.db.whatsAppConversation.update.mockResolvedValue({});
  h.db.whatsAppMessage.findMany.mockImplementation(async (args: { where?: Record<string, unknown>; orderBy?: OrderBy }) => {
    const w = args?.where ?? {};
    let rows = [...thread];
    if (w.sentByBot === true) rows = rows.filter((r) => r.sentByBot);
    const c = w.createdAt as { gt?: Date; lt?: Date } | undefined;
    if (c?.gt) rows = rows.filter((r) => r.createdAt > c.gt!);
    if (c?.lt) rows = rows.filter((r) => r.createdAt < c.lt!);
    return newestFirst(rows, args?.orderBy, false);
  });
  h.db.whatsAppMessage.findFirst.mockImplementation(async (args: { where?: Record<string, unknown>; orderBy?: OrderBy }) => {
    const w = args?.where ?? {};
    const rows = thread.filter((r) => (w.direction ? r.direction === w.direction : true) && r.messageType !== 'REACTION');
    return newestFirst(rows, args?.orderBy, true)[0] ?? null;
  });
  h.db.whatsAppMessage.count.mockImplementation(async (args: { where?: Record<string, unknown> }) => {
    const w = args?.where ?? {};
    if (w.sentByBot === true) return 0;
    const c = w.createdAt as { gt?: Date } | undefined;
    return thread.filter((r) => (w.direction ? r.direction === w.direction : true) && (c?.gt ? r.createdAt > c.gt : true)).length;
  });
  h.settings.mockResolvedValue(settings);
  h.send.mockResolvedValue({ ok: true, message: { id: 'out1' } });
  h.typing.mockResolvedValue(true);
  h.pause.mockResolvedValue(true);
  h.confirm.mockResolvedValue({ ok: true, order: { ...ORDER, status: 'CONFIRMED' } });
});

describe('two lines of the same millisecond are one «last line»', () => {
  it('the read and the check agree — the clear yes is confirmed, no false NEWER', async () => {
    const t = ago(30_000);
    thread = [summary(), line('m1', 'تمام', t), line('m2', 'إي أكدولي الطلب', t)];
    expect(await runBotTurn('cv1', deps(model([CONFIRM('إي أكدولي الطلب')])))).toBe('SENT');
    expect(h.confirm).toHaveBeenCalledTimes(1);
  });
});

describe('after NEWER the scheduler answers the customer', () => {
  it('a later line arrived: pass 2 reads it and sends once — nothing confirmed', async () => {
    const fetchImpl = model([CONFIRM('إي أكدولي الطلب')], laterLine);
    await botAfterInbound([{ conversationId: 'cv1', messageId: 'm1' }], deps(fetchImpl));
    expect(h.confirm).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(h.send).toHaveBeenCalledTimes(1);
  });

  it('nothing new is counted and nobody paused it: one more pass all the same — the turn is not lost', async () => {
    // The check sees another «newest» once (a race the count cannot see); the next read is the turn's own line again.
    h.db.whatsAppMessage.findFirst
      .mockImplementationOnce(async () => thread[1]) // the scheduler's own «newest»
      .mockImplementationOnce(async () => ({ id: 'gone' })); // the check before the write
    const fetchImpl = model([CONFIRM('إي أكدولي الطلب')]);
    await botAfterInbound([{ conversationId: 'cv1', messageId: 'm1' }], deps(fetchImpl));
    expect(h.send).toHaveBeenCalledTimes(1);
  });
});

describe('a hand-off in the same round as the stale write is kept', () => {
  it.each([
    ['before the write', [HANDOFF, CONFIRM('إي أكدولي الطلب')]],
    ['after the write', [CONFIRM('إي أكدولي الطلب'), HANDOFF]],
  ])('%s: the bot is paused for the team, nothing confirmed, nothing sent', async (_when, calls) => {
    expect(await runBotTurn('cv1', deps(model(calls, laterLine)))).toBe('NEWER');
    expect(h.confirm).not.toHaveBeenCalled();
    expect(h.send).not.toHaveBeenCalled();
    expect(h.pause).toHaveBeenCalledWith('cv1', 'HANDOFF', expect.objectContaining({ handoff: true, note: 'بدو موظف' }));
  });
});

describe('the yes is the customer’s own caption', () => {
  it('a photo with «تمام أكدولي الطلب» is a clear yes — the note about the photo is not read as «ما بتقدر»', async () => {
    thread = [summary(), line('m1', 'تمام أكدولي الطلب', ago(30_000), { messageType: 'IMAGE' })];
    expect(await runBotTurn('cv1', deps(model([CONFIRM('تمام أكدولي الطلب')])))).toBe('SENT');
    expect(h.confirm).toHaveBeenCalledTimes(1);
  });
});
