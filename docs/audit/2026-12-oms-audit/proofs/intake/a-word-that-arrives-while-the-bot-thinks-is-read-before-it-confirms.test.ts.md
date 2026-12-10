# a-word-that-arrives-while-the-bot-thinks-is-read-before-it-confirms.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-090** — the bot confirms on the older «yes» when the customer wrote again while the model was thinking

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * THE CUSTOMER'S LATEST WORD DECIDES — AND «LATEST» IS WHEN THE ORDER IS WRITTEN, NOT WHEN THE TURN BEGAN.
 *
 * One real `runBotTurn` over the repository's own harness (`the-bot-turn-stops-instead-of-spamming.test.ts`): the
 * database, the order door and the WhatsApp send are fakes; the model is a scripted `fetch`. Nothing leaves, nothing is
 * written. Fake customer, fake order.
 *
 * The story: the bot wrote the amount; the customer answers «إي أكدولي الطلب»; while the model is thinking (its `fetch`
 * is in flight) the customer writes again — «لا استنو، بدي غيّر العرض». The model, which never saw that line, proposes
 * the confirmation. The line is in the database before the order is written, so the order must not be confirmed on the
 * older message.
 */

const NOW = new Date('2026-11-26T12:00:00.000Z');
const at = (secondsAgo: number) => new Date(NOW.getTime() - secondsAgo * 1000);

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
  order: null as unknown,
}));
vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/whatsapp/bot/settings', async (orig) => ({ ...(await orig<typeof import('@/lib/whatsapp/bot/settings')>()), loadBotSettings: h.settings }));
vi.mock('@/lib/whatsapp/send', () => ({ sendBotText: h.send, botTyping: h.typing }));
vi.mock('@/lib/whatsapp/bot/state', async (orig) => ({ ...(await orig<typeof import('@/lib/whatsapp/bot/state')>()), pauseBot: h.pause }));
vi.mock('@/lib/whatsapp/bot/order-door', () => ({
  realDoor: () => ({
    orders: async () => [h.order],
    order: async () => h.order,
    product: async () => null,
    amend: async () => ({ ok: false, error: 'x' }),
    changeOffer: async () => ({ ok: false, error: 'x' }),
    confirm: h.confirm,
  }),
}));

import { runBotTurn } from '@/lib/whatsapp/bot/engine';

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

const conv = {
  id: 'cv1',
  companyId: 'co1',
  customerId: 'cu1',
  customerPhone: '962790000001',
  customerName: 'زبون تجريبي',
  status: 'OPEN',
  botPaused: false,
  botChangedAt: null,
  lastInboundAt: at(30),
};
const settings = {
  companyId: 'co1',
  enabled: true,
  name: 'سارة',
  avatarText: 'س',
  persona: '',
  productNotes: [],
  baseUrl: 'https://glm.example-host.io/v1',
  model: 'glm-test',
  apiKey: 'fake-model-key-for-tests',
  keyUnreadable: false,
};

type Row = { id: string; direction: string; messageType: string; text: string; sentByBot: boolean; meta: null; createdAt: Date; externalMessageId: string };
const SUMMARY: Row = { id: 'b1', direction: 'OUTBOUND', messageType: 'TEXT', text: 'طلبك كريم قطعة، المبلغ عند الاستلام 23 دينار مع التوصيل. منأكد؟', sentByBot: true, meta: null, createdAt: at(120), externalMessageId: 'wamid.b1' };
const YES: Row = { id: 'm1', direction: 'INBOUND', messageType: 'TEXT', text: 'إي أكدولي الطلب', sentByBot: false, meta: null, createdAt: at(30), externalMessageId: 'wamid.m1' };
const WAIT: Row = { id: 'm2', direction: 'INBOUND', messageType: 'TEXT', text: 'لا استنو، بدي غيّر العرض', sentByBot: false, meta: null, createdAt: at(2), externalMessageId: 'wamid.m2' };

/** The thread as the database holds it NOW. The second customer line is added while the model's request is in flight. */
let thread: Row[] = [];

/** The model: its first answer proposes the confirmation of the yes it was shown; `whileThinking` runs before it answers. */
function model(whileThinking: () => void) {
  let n = 0;
  return vi.fn(async () => {
    n++;
    if (n === 1) whileThinking();
    const message =
      n === 1
        ? { content: '', tool_calls: [{ id: 't1', type: 'function', function: { name: 'confirm_order', arguments: JSON.stringify({ order_number: 'A-1001', customer_words: 'إي أكدولي الطلب' }) } }] }
        : { content: 'تمام', tool_calls: [] };
    return new Response(JSON.stringify({ choices: [{ message, finish_reason: n === 1 ? 'tool_calls' : 'stop' }] }), { status: 200 });
  }) as unknown as typeof fetch;
}

const deps = (fetchImpl: typeof fetch) => ({ fetchImpl, now: () => NOW, send: h.send, typing: h.typing });

beforeEach(() => {
  vi.clearAllMocks();
  thread = [SUMMARY, YES];
  h.order = ORDER;
  h.confirm.mockResolvedValue({ ok: true, order: { ...ORDER, status: 'CONFIRMED' } });
  h.db.whatsAppConversation.findUnique.mockResolvedValue(conv);
  h.db.whatsAppConversation.updateMany.mockResolvedValue({ count: 1 });
  h.db.whatsAppConversation.update.mockResolvedValue({});
  // Every read of the messages answers from the thread as it stands at that moment — whichever read a fix uses.
  h.db.whatsAppMessage.findMany.mockImplementation(async (args: { where?: Record<string, unknown>; orderBy?: unknown }) => {
    const w = args?.where ?? {};
    let rows = [...thread];
    if (w.sentByBot === true) rows = rows.filter((r) => r.sentByBot);
    if (w.direction) rows = rows.filter((r) => r.direction === w.direction);
    const c = w.createdAt as { gt?: Date; gte?: Date; lt?: Date } | undefined;
    if (c?.gt) rows = rows.filter((r) => r.createdAt > c.gt!);
    if (c?.gte) rows = rows.filter((r) => r.createdAt >= c.gte!);
    if (c?.lt) rows = rows.filter((r) => r.createdAt < c.lt!);
    return rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  });
  h.db.whatsAppMessage.findFirst.mockImplementation(async (args: { where?: Record<string, unknown> }) => {
    const w = args?.where ?? {};
    const rows = thread.filter((r) => (w.direction ? r.direction === w.direction : true)).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return rows[0] ?? null;
  });
  h.db.whatsAppMessage.count.mockImplementation(async (args: { where?: Record<string, unknown> }) => {
    const w = args?.where ?? {};
    if (w.sentByBot === true) return 0; // the hourly cap: far below it
    const c = w.createdAt as { gt?: Date } | undefined;
    return thread.filter((r) => (w.direction ? r.direction === w.direction : true) && (c?.gt ? r.createdAt > c.gt : true)).length;
  });
  h.settings.mockResolvedValue(settings);
  h.send.mockResolvedValue({ ok: true, message: { id: 'out1' } });
  h.typing.mockResolvedValue(true);
  h.pause.mockResolvedValue(true);
});

describe('the bot wrote the amount, the customer said yes — and then wrote again while the model was thinking', () => {
  it('CONTROL: nothing arrives meanwhile — the order is confirmed once', async () => {
    await runBotTurn('cv1', deps(model(() => {})));
    expect(h.confirm).toHaveBeenCalledTimes(1);
  });

  it('«لا استنو، بدي غيّر العرض» is in the database before the order is written — the order is NOT confirmed on the older yes', async () => {
    await runBotTurn('cv1', deps(model(() => thread.push(WAIT))));
    expect(h.confirm).not.toHaveBeenCalled();
  });
});
```
