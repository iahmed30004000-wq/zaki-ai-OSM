import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  stores: [] as { id: string; name: string; country: object }[],
  scorecard: vi.fn(),
  sendText: vi.fn(),
  find: vi.fn(),
  patch: vi.fn(),
  lane: vi.fn(),
}));
vi.mock('../db', () => ({ db: { store: { findMany: async () => h.stores } } }));
vi.mock('../heavy-lane', () => ({ runInHeavyLane: <T,>(work: () => Promise<T>) => { h.lane(); return work(); } }));
vi.mock('../agent-scorecard', () => ({ readScorecard: (...a: unknown[]) => h.scorecard(...a) }));
vi.mock('./bot', () => ({ sendText: (...a: unknown[]) => h.sendText(...a) }));
vi.mock('./link', () => ({ findRecipientChat: (...a: unknown[]) => h.find(...a) }));
vi.mock('./config', async (orig) => ({ ...(await orig<typeof import('./config')>()), patchConfig: (...a: unknown[]) => h.patch(...a) }));

import { buildDigest, isDue, localDay, sendDigest } from './run';
import { SCORE_DIGEST_DEFAULTS, type ScoreDigestConfig } from './config';

const cfg = (over: Partial<ScoreDigestConfig> = {}): ScoreDigestConfig => ({ ...SCORE_DIGEST_DEFAULTS, enabled: true, recipientUsername: 'test_recipient', chatId: '555', ...over });
const country = { workHoursStart: '09:00', workHoursEnd: '22:00', weekendDays: [5], timezone: 'Asia/Amman' };
const row = (userId: string, name: string, claims: number, confirmed: number, rejected: number, kind = 'AGENT') => ({ userId, name, kind, claims, confirmed, rejected });

// 2026-12-14 22:05 in Amman (UTC+3 all year) = 19:05 UTC.
const at2205 = new Date('2026-12-14T19:05:00Z');

beforeEach(() => {
  h.stores = [
    { id: 's1', name: 'متجر أ', country },
    { id: 's2', name: 'متجر ب', country },
  ];
  h.scorecard.mockReset();
  h.sendText.mockReset().mockResolvedValue({ ok: true });
  h.find.mockReset();
  h.patch.mockReset().mockResolvedValue({});
  h.lane.mockReset();
});

describe('when the day’s message is due', () => {
  it('is never due while OFF', () => expect(isDue(cfg({ enabled: false }), at2205)).toBe(false));
  it('is not due before the hour in the company’s own zone, and is due from it', () => {
    expect(isDue(cfg(), new Date('2026-12-14T18:59:00Z'))).toBe(false); // 21:59 Amman
    expect(isDue(cfg(), new Date('2026-12-14T19:00:00Z'))).toBe(true); // 22:00 Amman
    expect(isDue(cfg({ hour: 21 }), new Date('2026-12-14T18:30:00Z'))).toBe(true);
  });
  it('is due once a local day: not again after it went out, due again the next day', () => {
    expect(isDue(cfg({ lastSentDay: '2026-12-14' }), at2205)).toBe(false);
    expect(isDue(cfg({ lastSentDay: '2026-12-13' }), at2205)).toBe(true);
  });
  it('reads the day in the zone, not in UTC: 00:30 Amman is already tomorrow', () => {
    expect(localDay(new Date('2026-12-14T21:30:00Z'), 'Asia/Amman').key).toBe('2026-12-15');
    expect(localDay(at2205, 'Asia/Amman').start.toISOString()).toBe('2026-12-13T21:00:00.000Z');
  });
});

describe('the numbers', () => {
  it('asks the scorecard store by store, and keeps each store’s girls in that store only', async () => {
    h.scorecard.mockImplementation(async (_c, scope: { storeId: string }) => ({
      rules: {},
      rows: scope.storeId === 's1' ? [row('u1', 'سارة', 20, 12, 3)] : [row('u2', 'لينا', 10, 5, 5)],
    }));
    const { stores } = await buildDigest('c1', cfg(), at2205);
    expect(stores).toEqual([
      { storeName: 'متجر أ', girls: [{ name: 'سارة', pulled: 20, confirmed: 12, refused: 3 }] },
      { storeName: 'متجر ب', girls: [{ name: 'لينا', pulled: 10, confirmed: 5, refused: 5 }] },
    ]);
    const scopes = h.scorecard.mock.calls.map((c) => c[1] as { storeId: string; start: Date; end: Date });
    expect(scopes.map((s) => s.storeId)).toEqual(['s1', 's2']);
    expect(scopes[0].start.toISOString()).toBe('2026-12-13T21:00:00.000Z');
    expect(scopes[0].end).toEqual(at2205);
  });

  it('leaves the bots out and adds one girl’s rows of one store together', async () => {
    h.scorecard.mockResolvedValue({ rules: {}, rows: [row('u1', 'سارة', 5, 2, 1), row('u1', 'سارة', 3, 1, 0), row('automation:x', 'بوت', 9, 9, 0, 'AUTOMATION')] });
    const { stores } = await buildDigest('c1', cfg(), at2205);
    expect(stores[0].girls).toEqual([{ name: 'سارة', pulled: 8, confirmed: 3, refused: 1 }]);
  });
});

describe('sending', () => {
  beforeEach(() => h.scorecard.mockResolvedValue({ rules: {}, rows: [row('u1', 'سارة', 20, 12, 3)] }));

  it('sends the message to the chat, marks the day, and counts the parts', async () => {
    const out = await sendDigest('c1', cfg(), at2205, true);
    expect(out).toEqual({ sent: true, parts: 1 });
    expect(h.sendText).toHaveBeenCalledWith('555', expect.stringContaining('متجر أ'));
    expect(h.patch).toHaveBeenCalledWith('c1', expect.objectContaining({ lastSentDay: '2026-12-14', lastAttemptAt: null }));
  });

  it('a test marks nothing, so tonight’s message still goes', async () => {
    await sendDigest('c1', cfg(), at2205, false);
    expect(h.patch).not.toHaveBeenCalled();
  });

  it('with no chat yet the bot looks for his «Start»; not pressed = a plain answer and nothing sent', async () => {
    h.find.mockResolvedValue({ ok: false, reason: 'NOT_STARTED' });
    expect(await sendDigest('c1', cfg({ chatId: null }), at2205, true)).toEqual({ sent: false, reason: 'NOT_STARTED' });
    expect(h.sendText).not.toHaveBeenCalled();
    h.find.mockResolvedValue({ ok: true, chatId: '901' });
    await sendDigest('c1', cfg({ chatId: null }), at2205, true);
    expect(h.patch).toHaveBeenCalledWith('c1', { chatId: '901' });
    expect(h.sendText).toHaveBeenCalledWith('901', expect.any(String));
  });

  it('a refused send is not marked, so the next wake tries again', async () => {
    h.sendText.mockResolvedValue({ ok: false, errorCode: 'API_ERROR' });
    expect(await sendDigest('c1', cfg(), at2205, true)).toEqual({ sent: false, reason: 'BOT_ERROR' });
    expect(h.patch).not.toHaveBeenCalledWith('c1', expect.objectContaining({ lastSentDay: expect.anything() }));
  });

  it('no recipient = nothing sent', async () => {
    expect(await sendDigest('c1', cfg({ recipientUsername: '' }), at2205, true)).toEqual({ sent: false, reason: 'NO_RECIPIENT' });
  });
});

describe('a failed day', () => {
  beforeEach(() => h.scorecard.mockResolvedValue({ rules: {}, rows: [row('u1', 'سارة', 20, 12, 3)] }));

  it('reads the scorecard on the reports’ lane, once per store', async () => {
    await buildDigest('c1', cfg(), at2205);
    expect(h.lane).toHaveBeenCalledTimes(2);
  });

  it('is not tried again at every wake: the failure is written, and the next try waits half an hour', async () => {
    h.sendText.mockResolvedValue({ ok: false, errorCode: 'API_ERROR' });
    await sendDigest('c1', cfg(), at2205, true);
    expect(h.patch).toHaveBeenCalledWith('c1', expect.objectContaining({ lastAttemptAt: at2205.toISOString() }));
    const soon = new Date(at2205.getTime() + 10 * 60_000);
    const later = new Date(at2205.getTime() + 31 * 60_000);
    expect(isDue(cfg({ lastAttemptAt: at2205.toISOString() }), soon)).toBe(false);
    expect(isDue(cfg({ lastAttemptAt: at2205.toISOString() }), later)).toBe(true);
  });

  it('a retry resumes after the parts that already went out, so nobody gets the same part twice', async () => {
    const girls = Array.from({ length: 40 }, (_, i) => row(`u${i}`, `موظفة رقم ${i}`, 100, 50, 10));
    h.scorecard.mockResolvedValue({ rules: {}, rows: girls });
    h.stores = Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, name: `متجر ${i}`, country }));
    h.sendText.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, errorCode: 'API_ERROR' });
    await sendDigest('c1', cfg(), at2205, true);
    expect(h.patch).toHaveBeenCalledWith('c1', expect.objectContaining({ progressDay: '2026-12-14', progressParts: 1 }));
    h.sendText.mockReset().mockResolvedValue({ ok: true });
    const out = await sendDigest('c1', cfg({ progressDay: '2026-12-14', progressParts: 1 }), at2205, true);
    expect(out.sent).toBe(true);
    const first = h.sendText.mock.calls[0][1] as string;
    expect(first).toContain('(تابع)'); // the second part, not the first, goes out on the retry
  });
});
