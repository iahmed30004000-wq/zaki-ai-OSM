import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «المرتجعات المتأخرة» (board task 2): the order bot NEVER answers a number the late-returns sheet goes to — whatever it writes,
 * whatever the courier's mode — and its words reach no model; its reply waits in the inbox for a person. Any other number is
 * answered as before. The fakes are the ones of `the-bots-hourly-cap-is-the-owners-number.test.ts`; nothing leaves.
 */
const h = vi.hoisted(() => ({
  settingsDoc: { doc: {} as Record<string, unknown> },
  db: {
    company: { findUnique: vi.fn() },
    whatsAppConversation: { findUnique: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
    whatsAppMessage: { count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
  },
  settings: vi.fn(),
  send: vi.fn(),
  typing: vi.fn(),
  pause: vi.fn(),
}));
vi.mock('../../db', () => ({ db: h.db }));
vi.mock('./settings', async (orig) => ({ ...(await orig<typeof import('./settings')>()), loadBotSettings: h.settings }));
vi.mock('../send', () => ({ sendBotText: h.send, botTyping: h.typing }));
vi.mock('./state', async (orig) => ({ ...(await orig<typeof import('./state')>()), pauseBot: h.pause }));
vi.mock('./order-door', () => ({ realDoor: () => ({}) }));

import { runBotTurn } from './engine';
import { forgetLateReturnsRules } from '../../late-returns/config';

const NOW = new Date('2026-12-28T09:00:00.000Z');
const conv = (phone: string) => ({ id: 'cv1', companyId: 'lr1', customerId: null, customerPhone: phone, customerName: null, status: 'OPEN', botPaused: false, botChangedAt: null, lastInboundAt: new Date(NOW.getTime() - 60_000) });
const settings = { companyId: 'lr1', enabled: true, name: 'سارة', avatarText: 'س', persona: '', productNotes: [], baseUrl: 'https://glm.example-host.io/v1', model: 'glm-test', apiKey: 'fake-model-key-for-tests', keyUnreadable: false };
const inbound = { id: 'm1', direction: 'INBOUND', messageType: 'TEXT', text: 'وصلنا الكشف', sentByBot: false, meta: null, createdAt: new Date(NOW.getTime() - 60_000), externalMessageId: 'wamid.1' };
const fetchImpl = vi.fn();
const deps = () => ({ fetchImpl: fetchImpl as unknown as typeof fetch, now: () => NOW, send: h.send, typing: h.typing });

beforeEach(() => {
  vi.clearAllMocks();
  forgetLateReturnsRules();
  h.settingsDoc.doc = {
    lateReturns: { v: 1, rules: { 'p1:s1': { mode: 'OFF', recipients: [{ name: 'هيثم', phone: '962790000001' }] } } },
  };
  h.db.company.findUnique.mockImplementation(async () => ({ settings: JSON.stringify(h.settingsDoc.doc) }));
  h.db.whatsAppConversation.updateMany.mockResolvedValue({ count: 1 });
  h.db.whatsAppConversation.update.mockResolvedValue({});
  h.db.whatsAppMessage.findMany.mockResolvedValue([inbound]);
  h.db.whatsAppMessage.count.mockResolvedValue(25);
  h.settings.mockResolvedValue(settings);
  h.pause.mockResolvedValue(true);
});

describe('the courier’s people', () => {
  it('a recipient of the sheet writes: the bot is OFF there — no lock taken, no model asked, nothing sent', async () => {
    h.db.whatsAppConversation.findUnique.mockResolvedValue(conv('962790000001'));
    expect(await runBotTurn('cv1', deps())).toBe('OFF');
    expect(h.db.whatsAppConversation.updateMany).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(h.send).not.toHaveBeenCalled();
  });

  it('any other number goes on as before (here: to the hourly cap)', async () => {
    h.db.whatsAppConversation.findUnique.mockResolvedValue(conv('962790000099'));
    expect(await runBotTurn('cv1', deps())).toBe('RATE_LIMIT');
  });
});
