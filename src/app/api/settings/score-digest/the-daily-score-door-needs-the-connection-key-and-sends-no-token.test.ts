import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «سكور التأكيد اليومي» — THE DOOR. Asked: the connection's own key before anything; OFF by default; never a token or a chat id in an
 * answer or an audit row; the recipient is a username (never a typed chat id); a changed recipient forgets the old chat; a test goes at
 * most once every twenty seconds and marks nothing.
 */
const h = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  logAudit: vi.fn(),
  store: { cfg: null as unknown as Record<string, unknown> },
  botConfigured: vi.fn(),
  getMe: vi.fn(),
  find: vi.fn(),
  send: vi.fn(),
}));

vi.mock('@/lib/geo-context', () => ({ requireContext: async () => ({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1' }) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => h.requirePermission(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/score-digest/bot', () => ({ botConfigured: () => h.botConfigured(), getMe: () => h.getMe() }));
vi.mock('@/lib/score-digest/link', () => ({ findRecipientChat: (...a: unknown[]) => h.find(...a) }));
vi.mock('@/lib/score-digest/run', () => ({ sendDigest: (...a: unknown[]) => h.send(...a) }));
vi.mock('@/lib/score-digest/config', async (orig) => {
  const real = await orig<typeof import('@/lib/score-digest/config')>();
  return {
    ...real,
    readConfig: async () => real.normalizeConfig(h.store.cfg),
    patchConfig: async (_c: string, patch: Record<string, unknown>) => {
      const base = real.normalizeConfig(h.store.cfg);
      const merged = { ...base, ...patch };
      if (patch.recipientUsername !== undefined && patch.recipientUsername !== base.recipientUsername && patch.chatId === undefined) merged.chatId = null;
      h.store.cfg = merged;
      return merged;
    },
  };
});

import { GET, POST, PUT } from './route';

const req = (method: string, payload?: unknown) =>
  new Request('http://localhost/api/settings/score-digest', { method, headers: { 'Content-Type': 'application/json' }, body: payload === undefined ? undefined : JSON.stringify(payload) });

beforeEach(() => {
  // every clock read is a minute later, so the 20-second gap between presses never trips a test that is not about it
  let t = 1_800_000_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => (t += 60_000));
  h.requirePermission.mockReset().mockResolvedValue(undefined);
  h.logAudit.mockReset();
  h.store.cfg = { enabled: false, recipientUsername: '', hour: 22, timezone: 'Asia/Amman', chatId: '555', lastSentDay: null };
  h.botConfigured.mockReset().mockResolvedValue(true);
  h.getMe.mockReset().mockResolvedValue({ ok: true, result: { username: 'zaki_score_bot' } });
  h.find.mockReset();
  h.send.mockReset().mockResolvedValue({ sent: true, parts: 1 });
});

describe('the keys and the answers', () => {
  it('asks telegram.connect before anything, on every verb, and does nothing when refused', async () => {
    h.requirePermission.mockRejectedValue(new Error('Forbidden: missing required permission telegram.connect'));
    for (const call of [() => GET(), () => PUT(req('PUT', { enabled: true })), () => POST(req('POST', { action: 'test' }))]) {
      const res = await call();
      expect(res.status).toBe(403);
    }
    expect(h.requirePermission).toHaveBeenCalledWith('telegram.connect');
    expect(h.send).not.toHaveBeenCalled();
    expect(h.logAudit).not.toHaveBeenCalled();
  });

  it('GET is OFF with the owner’s hour by default and carries «linked», never the chat id or a token', async () => {
    const out = await (await GET()).json();
    expect(out).toMatchObject({ enabled: false, hour: 22, timezone: 'Asia/Amman', linked: true, botConfigured: true, botUsername: 'zaki_score_bot' });
    expect(JSON.stringify(out)).not.toContain('555');
    expect(out).not.toHaveProperty('chatId');
    expect(out).not.toHaveProperty('token');
  });
});

describe('saving', () => {
  it('cannot be switched on with nobody to send to', async () => {
    const res = await PUT(req('PUT', { enabled: true }));
    expect(res.status).toBe(400);
    expect(h.store.cfg.enabled).toBe(false);
  });

  it('takes a username (with or without @, any case), writes an audit row without any token or chat id, and forgets the old chat', async () => {
    const res = await PUT(req('PUT', { recipientUsername: '@Test_Recipient', enabled: true, hour: 21 }));
    expect(res.status).toBe(200);
    expect(h.store.cfg).toMatchObject({ recipientUsername: 'test_recipient', enabled: true, hour: 21, chatId: null });
    const audit = JSON.stringify(h.logAudit.mock.calls);
    expect(audit).toContain('SCORE_DIGEST_SETTINGS_SAVED');
    expect(audit).not.toContain('555');
  });

  it('refuses a bad username, hour, zone or an unknown field (a chat id cannot be typed in)', async () => {
    for (const bad of [{ recipientUsername: 'a b' }, { hour: 24 }, { hour: 5 }, { hour: 1.5 }, { timezone: 'Mars/Base' }, { chatId: '123' }, { token: 'x' }]) {
      const res = await PUT(req('PUT', bad));
      expect(res.status, JSON.stringify(bad)).toBe(400);
    }
    expect(h.store.cfg.chatId).toBe('555');
  });
});

describe('linking and testing', () => {
  beforeEach(() => {
    h.store.cfg = { enabled: true, recipientUsername: 'test_recipient', hour: 22, timezone: 'Asia/Amman', chatId: null, lastSentDay: null };
  });

  it('link learns the chat from the bot and says «not started» plainly when he has not pressed Start', async () => {
    h.find.mockResolvedValueOnce({ ok: false, reason: 'NOT_STARTED' });
    const no = await POST(req('POST', { action: 'link' }));
    expect(no.status).toBe(409);
    expect((await no.json()).error).toContain('Start');
    h.find.mockResolvedValueOnce({ ok: true, chatId: '901' });
    const yes = await POST(req('POST', { action: 'link' }));
    expect(await yes.json()).toEqual({ ok: true, linked: true });
    expect(h.store.cfg.chatId).toBe('901');
  });

  it('a test sends, is audited without the chat id, and marks no day', async () => {
    const first = await POST(req('POST', { action: 'test' }));
    expect(first.status).toBe(200);
    expect(h.send).toHaveBeenCalledWith('c1', expect.anything(), expect.any(Date), false);
    expect(JSON.stringify(h.logAudit.mock.calls)).toContain('SCORE_DIGEST_TEST_SENT');
    expect(JSON.stringify(h.logAudit.mock.calls)).not.toContain('555');
  });

  it('a second test or link press inside twenty seconds is refused and reaches nothing', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_900_000_000_000);
    const ok = await POST(req('POST', { action: 'test' }));
    expect(ok.status).toBe(200);
    const again = await POST(req('POST', { action: 'test' }));
    expect(again.status).toBe(429);
    expect(h.send).toHaveBeenCalledTimes(1);
    h.find.mockResolvedValue({ ok: false, reason: 'NOT_STARTED' });
    expect((await POST(req('POST', { action: 'link' }))).status).toBe(409);
    expect((await POST(req('POST', { action: 'link' }))).status).toBe(429);
    expect(h.find).toHaveBeenCalledTimes(1);
  });
});
