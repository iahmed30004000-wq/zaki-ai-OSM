import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-30 (A-090) — RIGHT BEFORE A WRITE, THE TURN'S WORD MUST STILL BE THE LAST ONE.
 *
 * Beside the audit's proof (`a-word-that-arrives-while-the-bot-thinks-is-read-before-it-confirms.test.ts`), the two
 * edges its block names: a person who paused the bot between the read and the write, and the other two writes (a change
 * of offer, a change of details). Fakes only: the database, the door and the send; the model is a scripted `fetch`.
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
  amend: vi.fn(),
  changeOffer: vi.fn(),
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
    amend: h.amend,
    changeOffer: h.changeOffer,
    confirm: h.confirm,
  }),
}));

import { converse, runBotTurn } from './engine';
import type { BotDoor, BotOrderView } from './door';

const NOW = new Date('2026-11-26T12:00:00.000Z');
const at = (secondsAgo: number) => new Date(NOW.getTime() - secondsAgo * 1000);

const ORDER: BotOrderView = {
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

const conv = { id: 'cv1', companyId: 'co1', customerId: 'cu1', customerPhone: '962790000001', customerName: 'زبون تجريبي', status: 'OPEN', botPaused: false, botChangedAt: null, lastInboundAt: at(30) };
const settings = { companyId: 'co1', enabled: true, name: 'سارة', avatarText: 'س', persona: '', productNotes: [], baseUrl: 'https://glm.example-host.io/v1', model: 'glm-test', apiKey: 'fake-model-key-for-tests', keyUnreadable: false };
const SUMMARY = { id: 'b1', direction: 'OUTBOUND', messageType: 'TEXT', text: 'المبلغ عند الاستلام 23 دينار مع التوصيل. منأكد؟', sentByBot: true, meta: null, createdAt: at(120), externalMessageId: 'wamid.b1' };
const YES = { id: 'm1', direction: 'INBOUND', messageType: 'TEXT', text: 'إي أكدولي الطلب', sentByBot: false, meta: null, createdAt: at(30), externalMessageId: 'wamid.m1' };

type Call = { name: string; args: object };
/** The model's first answer asks for `calls`; `whileThinking` runs before it answers; then it says «تمام». */
function model(calls: Call[], whileThinking: () => void = () => {}) {
  let n = 0;
  return vi.fn(async () => {
    n++;
    if (n === 1) whileThinking();
    const message =
      n === 1
        ? { content: '', tool_calls: calls.map((c, k) => ({ id: `t${k}`, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } })) }
        : { content: 'تمام', tool_calls: [] };
    return new Response(JSON.stringify({ choices: [{ message, finish_reason: n === 1 ? 'tool_calls' : 'stop' }] }), { status: 200 });
  }) as unknown as typeof fetch;
}
const CONFIRM: Call = { name: 'confirm_order', args: { order_number: 'A-1001', customer_words: 'إي أكدولي الطلب' } };
const OFFER: Call = { name: 'change_order_offer', args: { order_number: 'A-1001', offer_id: 'o1' } };
const AMEND: Call = { name: 'update_customer_details', args: { order_number: 'A-1001', address: 'شارع 2' } };

beforeEach(() => {
  vi.clearAllMocks();
  h.db.whatsAppConversation.findUnique.mockResolvedValue(conv);
  h.db.whatsAppConversation.updateMany.mockResolvedValue({ count: 1 });
  h.db.whatsAppConversation.update.mockResolvedValue({});
  h.db.whatsAppMessage.count.mockResolvedValue(0);
  h.db.whatsAppMessage.findMany.mockImplementation(async (args: { where?: { sentByBot?: boolean } }) => (args?.where?.sentByBot ? [SUMMARY] : [YES, SUMMARY]));
  h.db.whatsAppMessage.findFirst.mockResolvedValue(YES);
  h.settings.mockResolvedValue(settings);
  h.send.mockResolvedValue({ ok: true, message: { id: 'out1' } });
  h.typing.mockResolvedValue(true);
  h.pause.mockResolvedValue(true);
  h.confirm.mockResolvedValue({ ok: true, order: { ...ORDER, status: 'CONFIRMED' } });
  h.amend.mockResolvedValue({ ok: true, order: ORDER });
  h.changeOffer.mockResolvedValue({ ok: true, order: ORDER });
});

describe('a person paused the bot while the model was thinking', () => {
  it('CONTROL: nobody paused it — the order is confirmed and the reply leaves', async () => {
    expect(await runBotTurn('cv1', { fetchImpl: model([CONFIRM]), now: () => NOW, send: h.send, typing: h.typing })).toBe('SENT');
    expect(h.confirm).toHaveBeenCalledTimes(1);
  });

  it('the order is not confirmed, nothing is sent, nothing is flagged — their word stands', async () => {
    const paused = () => h.db.whatsAppConversation.findUnique.mockResolvedValue({ ...conv, botPaused: true });
    expect(await runBotTurn('cv1', { fetchImpl: model([CONFIRM], paused), now: () => NOW, send: h.send, typing: h.typing })).toBe('NEWER');
    expect(h.confirm).not.toHaveBeenCalled();
    expect(h.send).not.toHaveBeenCalled();
    expect(h.pause).not.toHaveBeenCalled();
  });
});

describe('every write asks first, and a stale turn ends without a reply', () => {
  const door: BotDoor = { orders: async () => [ORDER], order: async () => ORDER, product: async () => null, amend: h.amend, changeOffer: h.changeOffer, confirm: h.confirm };
  const conn = { baseUrl: 'https://glm.example-host.io/v1', apiKey: 'fake-model-key-for-tests', model: 'glm-test' };
  const ctx = (latest: boolean) => ({ door, customerText: 'إي أكدولي الطلب', lastCustomerText: 'إي أكدولي الطلب', amountSaid: async () => true, onChanged: async () => {}, stillLatest: async () => latest });

  it('CONTROL: still the latest — the three writes go through', async () => {
    const out = await converse(conn, 'rules', [], ctx(true), { fetchImpl: model([AMEND, OFFER, CONFIRM]) });
    expect([h.amend.mock.calls.length, h.changeOffer.mock.calls.length, h.confirm.mock.calls.length]).toEqual([1, 1, 1]);
    expect(out.newer).toBeUndefined();
  });

  it.each([
    ['a change of details', AMEND],
    ['a change of offer', OFFER],
    ['a confirmation', CONFIRM],
  ])('NEGATIVE: %s is not written, and the model is not asked for a reply', async (_name, call) => {
    const fetchImpl = model([call, CONFIRM]);
    const out = await converse(conn, 'rules', [], ctx(false), { fetchImpl });
    expect(h.amend).not.toHaveBeenCalled();
    expect(h.changeOffer).not.toHaveBeenCalled();
    expect(h.confirm).not.toHaveBeenCalled();
    expect(out).toMatchObject({ reply: '', newer: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
