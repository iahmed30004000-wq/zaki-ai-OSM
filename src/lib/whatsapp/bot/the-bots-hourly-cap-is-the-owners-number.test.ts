import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «أرقام اللعبة» — `botMaxRepliesPerHour`: unset, the bot stops at the old 20 replies an hour; set to 5, the same conversation stops at 5, and the hand-off note says 5.
 * The fakes are the ones of `the-bot-turn-stops-instead-of-spamming.test.ts`; nothing leaves.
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
import { forgetGameNumbers } from '../../game-numbers-store';

const NOW = new Date('2026-11-26T12:00:00.000Z');
const conv = { id: 'cv1', companyId: 'gnb', customerId: null, customerPhone: '962790000000', customerName: 'سارة', status: 'OPEN', botPaused: false, botChangedAt: null, lastInboundAt: new Date(NOW.getTime() - 60_000) };
const settings = { companyId: 'gnb', enabled: true, name: 'سارة', avatarText: 'س', persona: '', productNotes: [], baseUrl: 'https://glm.example-host.io/v1', model: 'glm-test', apiKey: 'fake-model-key-for-tests', keyUnreadable: false };
const inbound = { id: 'm1', direction: 'INBOUND', messageType: 'TEXT', text: 'مرحبا', sentByBot: false, meta: null, createdAt: new Date(NOW.getTime() - 60_000), externalMessageId: 'wamid.1' };
const deps = () => ({ fetchImpl: vi.fn() as unknown as typeof fetch, now: () => NOW, send: h.send, typing: h.typing });

beforeEach(() => {
  vi.clearAllMocks();
  forgetGameNumbers('gnb');
  h.db.company.findUnique.mockImplementation(async () => ({ settings: JSON.stringify(h.settingsDoc.doc) }));
  h.db.whatsAppConversation.findUnique.mockResolvedValue(conv);
  h.db.whatsAppConversation.updateMany.mockResolvedValue({ count: 1 });
  h.db.whatsAppConversation.update.mockResolvedValue({});
  h.db.whatsAppMessage.findMany.mockResolvedValue([inbound]);
  h.settings.mockResolvedValue(settings);
  h.pause.mockResolvedValue(true);
});

describe('the bot’s hourly cap', () => {
  it('unset: 19 replies an hour is not yet the cap (the turn goes on to the model), 20 is', async () => {
    h.settingsDoc.doc = {};
    h.db.whatsAppMessage.count.mockResolvedValue(20);
    expect(await runBotTurn('cv1', deps())).toBe('RATE_LIMIT');
    forgetGameNumbers('gnb');
    h.db.whatsAppMessage.count.mockResolvedValue(19);
    expect(await runBotTurn('cv1', deps())).not.toBe('RATE_LIMIT');
  });

  it('set to 5: five replies stop it, and the note names five', async () => {
    h.settingsDoc.doc = { gameNumbers: { botMaxRepliesPerHour: 5 } };
    h.db.whatsAppMessage.count.mockResolvedValue(5);
    expect(await runBotTurn('cv1', deps())).toBe('RATE_LIMIT');
    expect(h.pause).toHaveBeenCalledWith('cv1', 'RATE_LIMIT', expect.objectContaining({ note: 'البوت ردّ 5 مرة بساعة وحدة ووقف' }));
  });
});
