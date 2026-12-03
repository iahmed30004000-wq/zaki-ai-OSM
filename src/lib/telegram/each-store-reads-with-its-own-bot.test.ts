import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «كل بلد إله لحاله … وما في أي إشي مشترك» — EACH STORE'S TELEGRAM ORDERS BOT (the owner, 2/12).
 *
 *  · A message delivered by store A's own bot becomes a row (and so an order) in store A only.
 *  · Store B's bot never speaks for store A's chat: nothing is written.
 *  · Once store A has its own bot, the shared bot stands down for A's chats; a store without one keeps the shared bot,
 *    exactly as before (the migration — nothing copied, nothing deleted).
 *  · A store with no bot of its own has no door of its own: its webhook answers 403 and reads nothing.
 *  · Saving a store's bot tries the token with Telegram first and refuses the shared bot and another store's bot.
 * Telegram is never called: `fetch` is stubbed, and the tokens are sealed with the application's real key.
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => ({
  db: {
    telegramSource: { findFirst: vi.fn() },
    telegramMessage: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    storeTelegramBot: { findUnique: vi.fn(), findFirst: vi.fn(), upsert: vi.fn(), delete: vi.fn() },
    store: { findFirst: vi.fn() },
  },
  ownerCommand: vi.fn(),
  getSetting: vi.fn(),
  logAudit: vi.fn(),
}));
vi.mock('../db', () => ({ db: h.db }));
vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('./owner-commands', () => ({ handleOwnerCommand: (...a: unknown[]) => h.ownerCommand(...a) }));
vi.mock('../integration-settings', () => ({ getSetting: (...a: unknown[]) => h.getSetting(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/auth', () => ({ requireCompanyTenant: async () => ({ companyId: 'co', user: { id: 'owner', name: 'المالك' } }) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined }));

import { encryptSecret } from '../secrets';
import { processTelegramUpdate } from './inbound';
import { botIdOf } from './store-bots';
import { POST as storeWebhook } from '@/app/api/webhooks/telegram/store/[storeId]/route';
import { PUT as saveStoreBot } from '@/app/api/telegram/store-bots/[storeId]/route';
import { GET as listStoreBots } from '@/app/api/telegram/store-bots/route';

const STORE_A = '11111111-1111-4111-8111-111111111111';
const STORE_B = '22222222-2222-4222-8222-222222222222';
const STORE_C = '33333333-3333-4333-8333-333333333333';

/** The chat of each store, as `telegram_sources` maps it. */
const SOURCES: Record<string, { id: string; companyId: string; storeId: string | null; topicName: null }> = {
  '-1001': { id: 'src-a', companyId: 'co', storeId: STORE_A, topicName: null },
  '-1002': { id: 'src-b', companyId: 'co', storeId: STORE_B, topicName: null },
  '-1003': { id: 'src-c', companyId: 'co', storeId: STORE_C, topicName: null },
};
/** Which stores have a bot of their own, and its sealed webhook secret. */
let OWN: Record<string, { webhookSecretEncrypted: string }>;

const update = (chatId: string) => ({
  update_id: 1,
  message: { message_id: 7, chat: { id: Number(chatId), type: 'supergroup', title: 'طلبات' }, text: 'طلب جديد', date: Math.floor(Date.now() / 1000) },
});

const SHARED_TOKEN = '999999999:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const A_TOKEN = '555555555:BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';

beforeAll(() => {
  process.env.APP_ENCRYPTION_KEY = 'e'.repeat(64);
  process.env.APP_URL = 'https://oms.example.test';
});

beforeEach(() => {
  vi.clearAllMocks();
  OWN = { [STORE_A]: { webhookSecretEncrypted: encryptSecret('secret-of-store-a') }, [STORE_B]: { webhookSecretEncrypted: encryptSecret('secret-of-store-b') } };
  h.ownerCommand.mockResolvedValue({ handled: false });
  h.db.telegramSource.findFirst.mockImplementation(async (a: { where: { chatId: string; topicId?: unknown } }) =>
    a.where.topicId === null ? SOURCES[a.where.chatId] ?? null : null
  );
  h.db.storeTelegramBot.findUnique.mockImplementation(async (a: { where: { storeId: string } }) =>
    OWN[a.where.storeId] ? { id: `bot-${a.where.storeId}`, ...OWN[a.where.storeId] } : null
  );
  h.db.telegramMessage.create.mockImplementation(async (a: { data: Record<string, unknown> }) => ({ id: 'm1', ...a.data }));
  h.db.telegramMessage.findUnique.mockResolvedValue(null);
  h.getSetting.mockImplementation(async (k: string) => (k === 'TELEGRAM_BOT_TOKEN' ? SHARED_TOKEN : null));
});

const written = () => h.db.telegramMessage.create.mock.calls.map((c) => (c[0] as { data: { sourceId: string } }).data.sourceId);

describe('the door: which bot may speak for which store', () => {
  it('store A’s bot → store A’s chat is read (a row in A)', async () => {
    await processTelegramUpdate(update('-1001'), { bot: 'store', storeId: STORE_A });
    expect(written()).toEqual(['src-a']);
  });

  it('NEGATIVE: store B’s bot never speaks for store A’s chat — nothing written', async () => {
    const r = await processTelegramUpdate(update('-1001'), { bot: 'store', storeId: STORE_B });
    expect(r.status).toBe('NOT_THIS_BOT');
    expect(h.db.telegramMessage.create).not.toHaveBeenCalled();
  });

  it('NEGATIVE: the shared bot stands down for a store that has its own', async () => {
    const r = await processTelegramUpdate(update('-1001'));
    expect(r.status).toBe('NOT_THIS_BOT');
    expect(h.db.telegramMessage.create).not.toHaveBeenCalled();
  });

  it('a store without its own bot keeps the shared one, exactly as before', async () => {
    await processTelegramUpdate(update('-1003'));
    expect(written()).toEqual(['src-c']);
  });

  it('the owner’s commands are the shared bot’s alone: a store’s bot never asks them', async () => {
    await processTelegramUpdate(update('-1001'), { bot: 'store', storeId: STORE_A });
    expect(h.ownerCommand).not.toHaveBeenCalled();
    await processTelegramUpdate(update('-1003'));
    expect(h.ownerCommand).toHaveBeenCalledTimes(1);
  });
});

describe('a store’s own webhook', () => {
  const post = (storeId: string, secret: string | null, body: unknown = update('-1001')) =>
    storeWebhook(
      new Request(`https://oms.example.test/api/webhooks/telegram/store/${storeId}`, {
        method: 'POST',
        headers: secret ? { 'x-telegram-bot-api-secret-token': secret } : {},
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ storeId }) }
    );

  it('reads with the store’s own secret, as that store', async () => {
    const res = await post(STORE_A, 'secret-of-store-a');
    expect(res.status).toBe(200);
    expect(written()).toEqual(['src-a']);
  });

  it('NEGATIVE: store B’s secret does not open store A’s door', async () => {
    expect((await post(STORE_A, 'secret-of-store-b')).status).toBe(403);
    expect((await post(STORE_A, null)).status).toBe(403);
    expect(h.db.telegramMessage.create).not.toHaveBeenCalled();
  });

  it('NEGATIVE: a store with no bot of its own has no door — 403, nothing read', async () => {
    expect((await post(STORE_C, 'secret-of-store-a', update('-1003'))).status).toBe(403);
    expect(h.db.telegramMessage.create).not.toHaveBeenCalled();
  });

  it('NEGATIVE: even with its own secret, store B’s door does not take store A’s chat', async () => {
    expect((await post(STORE_B, 'secret-of-store-b', update('-1001'))).status).toBe(200);
    expect(h.db.telegramMessage.create).not.toHaveBeenCalled();
  });
});

describe('saving a store’s bot', () => {
  const fetchSpy = vi.fn();
  beforeEach(() => {
    fetchSpy.mockReset();
    fetchSpy.mockImplementation(async (url: string) => {
      const method = String(url).split('/').pop();
      const result = method === 'getMe' ? { id: 555555555, username: 'store_a_orders_bot' } : true;
      return { ok: true, json: async () => ({ ok: true, result }) };
    });
    vi.stubGlobal('fetch', fetchSpy);
    h.db.store.findFirst.mockResolvedValue({ id: STORE_A, name: 'متجر سوريا' });
    h.db.storeTelegramBot.findFirst.mockResolvedValue(null);
    h.db.storeTelegramBot.upsert.mockResolvedValue({});
  });
  const put = (token: string) =>
    saveStoreBot(new Request('https://oms.example.test/x', { method: 'PUT', body: JSON.stringify({ token }) }), { params: Promise.resolve({ storeId: STORE_A }) });

  it('tries the token with Telegram, registers THIS store’s webhook with a fresh secret, keeps it sealed, answers four characters', async () => {
    const res = await put(A_TOKEN);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(JSON.stringify(body)).not.toContain(A_TOKEN);
    expect(body).toMatchObject({ botUsername: 'store_a_orders_bot', hint: A_TOKEN.slice(-4) });

    // Every call went out with store A's token, never the shared one.
    for (const [url] of fetchSpy.mock.calls) {
      expect(String(url)).toContain(`/bot${A_TOKEN}/`);
      expect(String(url)).not.toContain(SHARED_TOKEN);
    }
    const hook = fetchSpy.mock.calls.find(([url]) => String(url).endsWith('/setWebhook'))!;
    const sent = JSON.parse((hook[1] as { body: string }).body);
    expect(sent.url).toBe(`https://oms.example.test/api/webhooks/telegram/store/${STORE_A}`);
    expect(sent.secret_token).toMatch(/^[0-9a-f]{64}$/);

    const saved = h.db.storeTelegramBot.upsert.mock.calls[0][0].create;
    expect(saved).toMatchObject({ companyId: 'co', storeId: STORE_A, botId: '555555555', botUsername: 'store_a_orders_bot' });
    expect(saved.botTokenEncrypted).not.toContain(A_TOKEN);
    expect(saved.webhookSecretEncrypted).not.toContain(sent.secret_token);
    // The audit row names the bot, never the token.
    expect(JSON.stringify(h.logAudit.mock.calls)).not.toContain(A_TOKEN);
  });

  it('NEGATIVE: the shared bot is refused — it already reads every store without one', async () => {
    const res = await put(SHARED_TOKEN);
    expect(res.status).toBe(409);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(h.db.storeTelegramBot.upsert).not.toHaveBeenCalled();
  });

  it('NEGATIVE: another store’s bot is refused — one bot, one webhook, one store', async () => {
    h.db.storeTelegramBot.findFirst.mockResolvedValue({ storeId: STORE_B });
    expect((await put(A_TOKEN)).status).toBe(409);
    expect(h.db.storeTelegramBot.upsert).not.toHaveBeenCalled();
  });

  it('NEGATIVE: Telegram refusing the webhook saves nothing', async () => {
    fetchSpy.mockImplementation(async (url: string) =>
      String(url).endsWith('/getMe')
        ? { ok: true, json: async () => ({ ok: true, result: { id: 555555555, username: 'x' } }) }
        : { ok: false, json: async () => ({ ok: false, description: 'bad' }) }
    );
    expect((await put(A_TOKEN)).status).toBe(502);
    expect(h.db.storeTelegramBot.upsert).not.toHaveBeenCalled();
  });

  it('the screen’s list says which bot reads each store — and asks for no token or secret', async () => {
    Object.assign(h.db.store, { findMany: vi.fn(async () => [
      { id: STORE_A, name: 'متجر سوريا', country: { name: 'سوريا' } },
      { id: STORE_C, name: 'متجر الأردن', country: { name: 'الأردن' } },
    ]) });
    Object.assign(h.db.storeTelegramBot, { findMany: vi.fn(async () => [{ storeId: STORE_A, botUsername: 'a_bot', botTokenHint: 'BBBB', webhookSetAt: null }]) });
    Object.assign(h.db.telegramSource, { findMany: vi.fn(async () => [{ storeId: STORE_A, chatTitle: 'طلبات سوريا', chatId: '-1001', topicId: null, topicName: null, isActive: true }]) });
    const res = await listStoreBots();
    const body = await res.json();
    expect(body.stores).toEqual([
      expect.objectContaining({ id: STORE_A, ownBot: { username: 'a_bot', hint: 'BBBB', webhookSetAt: null }, sources: [expect.objectContaining({ chatId: '-1001' })] }),
      expect.objectContaining({ id: STORE_C, ownBot: null, sources: [] }),
    ]);
    expect(body.shared).toEqual({ configured: true });
    const select = (h.db.storeTelegramBot as unknown as { findMany: ReturnType<typeof vi.fn> }).findMany.mock.calls[0][0].select;
    expect(select).not.toHaveProperty('botTokenEncrypted');
    expect(select).not.toHaveProperty('webhookSecretEncrypted');
  });

  it('a bot token is read for its id; anything else is not one', () => {
    expect(botIdOf(A_TOKEN)).toBe('555555555');
    expect(botIdOf('hello')).toBeNull();
    expect(botIdOf('')).toBeNull();
  });
});
