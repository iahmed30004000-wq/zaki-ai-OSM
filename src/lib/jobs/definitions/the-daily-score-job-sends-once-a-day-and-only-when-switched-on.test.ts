import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ companies: [] as { id: string; settings: string | null }[], send: vi.fn(), where: vi.fn(), patch: vi.fn() }));
vi.mock('../../db', () => ({ db: { company: { findMany: async (a: unknown) => { h.where(a); return h.companies; } } } }));
vi.mock('../../score-digest/config', async (orig) => ({ ...(await orig<typeof import('../../score-digest/config')>()), patchConfig: async (...a: unknown[]) => { h.patch(...a); return {}; } }));
vi.mock('../../score-digest/run', async (orig) => ({ ...(await orig<typeof import('../../score-digest/run')>()), sendDigest: (...a: unknown[]) => h.send(...a) }));

import { scoreDigestJob } from './score-digest';
import type { JobContext } from '../runner';

const ctx = (now: Date) => ({ now, db: {} }) as unknown as JobContext;

const on = (over: Record<string, unknown> = {}) => JSON.stringify({ scoreDigest: { enabled: true, recipientUsername: 'test_recipient', hour: 22, timezone: 'Asia/Amman', ...over } });
const T2205 = new Date('2026-12-14T19:05:00Z'); // 22:05 in Amman

beforeEach(() => {
  h.companies = [];
  h.send.mockReset().mockResolvedValue({ sent: true, parts: 1 });
  h.where.mockReset();
  h.patch.mockReset();
});

describe('«سكور التأكيد اليومي»', () => {
  it('has no clock time of its own: the hour is the company’s setting', () => {
    expect(scoreDigestJob.at).toBeUndefined();
    expect(scoreDigestJob.everySeconds).toBe(900);
  });

  it('sends nothing for a company that never switched it on (no key, a broken key, or OFF)', async () => {
    h.companies = [
      { id: 'a', settings: null },
      { id: 'b', settings: '{broken' },
      { id: 'c', settings: JSON.stringify({ scoreDigest: { enabled: false, recipientUsername: 'test_recipient' } }) },
    ];
    await scoreDigestJob.run(ctx(T2205));
    expect(h.send).not.toHaveBeenCalled();
  });

  it('sends at the hour in the company’s zone, not before, and marks the day', async () => {
    h.companies = [{ id: 'a', settings: on() }];
    await scoreDigestJob.run(ctx(new Date('2026-12-14T18:50:00Z'))); // 21:50
    expect(h.send).not.toHaveBeenCalled();
    const out = await scoreDigestJob.run(ctx(T2205));
    expect(h.send).toHaveBeenCalledWith('a', expect.objectContaining({ recipientUsername: 'test_recipient' }), T2205, true);
    expect(out.processed).toBe(1);
  });

  it('does not send a day twice, and tries again on the next wake when it could not send', async () => {
    h.companies = [{ id: 'a', settings: on({ lastSentDay: '2026-12-14' }) }];
    await scoreDigestJob.run(ctx(T2205));
    expect(h.send).not.toHaveBeenCalled();
    h.companies = [{ id: 'a', settings: on() }];
    h.send.mockResolvedValue({ sent: false, reason: 'NOT_STARTED' });
    const out = await scoreDigestJob.run(ctx(T2205));
    expect(out.processed).toBe(0);
    expect(out.detail).toContain('بانتظار');
  });

  it('asks the database only for companies that saved the key', async () => {
    await scoreDigestJob.run(ctx(T2205));
    expect(JSON.stringify(h.where.mock.calls[0][0])).toContain('scoreDigest');
  });

  it('one company failing does not stop the next, and the failure waits out the gap', async () => {
    h.companies = [{ id: 'a', settings: on() }, { id: 'b', settings: on() }];
    h.send.mockRejectedValueOnce(new Error('db timeout')).mockResolvedValueOnce({ sent: true, parts: 1 });
    const out = await scoreDigestJob.run(ctx(T2205));
    expect(h.send).toHaveBeenCalledTimes(2);
    expect(out.processed).toBe(1);
    expect(out.detail).toContain('تعذّر');
    expect(h.patch).toHaveBeenCalledWith('a', { lastAttemptAt: T2205.toISOString() });
  });
});
