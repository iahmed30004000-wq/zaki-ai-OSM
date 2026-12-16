/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-20 — «تسليم ومرتجع المكاتب: مين بيسمع؟»: OFF COSTS NOTHING, A SAVE IS SEEN AT ONCE, AND THE AD PLATFORM IS THE TRACKING KEY'S.
 *
 *   · The option is read like the other settings switches: cached for a few seconds per company, so with it OFF a warm desk press
 *     reads NOTHING more than it did before the option existed — not even the company row.
 *   · A save replaces the cached answer at once (no ten seconds of the old answer after the owner pressed).
 *   · «التطبيقات ومنصة الإعلانات» tells the ad platform: whoever lacks the tracking key can neither choose it nor move AWAY from it,
 *     and the stored answer is judged under the company row's lock, so it cannot be raced.
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => {
  const S = { settings: null as string | null, companyReads: 0, writes: 0 };
  const db: any = {
    company: {
      findUnique: vi.fn(async () => {
        S.companyReads++;
        return { settings: S.settings };
      }),
      update: vi.fn(async ({ data }: any) => {
        S.writes++;
        S.settings = data.settings;
        return {};
      }),
    },
    $queryRaw: vi.fn(async () => [{ settings: S.settings }]),
    $transaction: vi.fn(async (fn: any) => fn(db)),
  };
  return { S, db };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('../db', () => ({ db: h.db }));

import { DESK_ANNOUNCE_CACHE_MS, DeskAnnounceNeedsTracking, deskAnnounceMode, forgetDeskAnnounceMode, saveDeskAnnounceMode } from './desk-announce';

const stored = (mode: string | null) => (h.S.settings = mode === null ? null : JSON.stringify({ deskAnnouncements: { mode } }));

beforeEach(() => {
  forgetDeskAnnounceMode();
  h.S.companyReads = 0;
  h.S.writes = 0;
  stored(null);
});

describe('the option is cached like the other switches', () => {
  it('OFF with a warm cache: the next presses read no company row at all', async () => {
    const t0 = 1_000_000;
    expect(await deskAnnounceMode(h.db, 'c1', t0)).toBe('OFF');
    expect(h.S.companyReads).toBe(1);
    for (let i = 1; i <= 20; i++) expect(await deskAnnounceMode(h.db, 'c1', t0 + i * 100)).toBe('OFF');
    expect(h.S.companyReads).toBe(1);
  });

  it('read again once the few seconds have passed, and per company', async () => {
    const t0 = 2_000_000;
    await deskAnnounceMode(h.db, 'c1', t0);
    await deskAnnounceMode(h.db, 'c2', t0);
    expect(h.S.companyReads).toBe(2);
    stored('APPS');
    expect(await deskAnnounceMode(h.db, 'c1', t0 + DESK_ANNOUNCE_CACHE_MS)).toBe('APPS');
    expect(h.S.companyReads).toBe(3);
  });

  it('a save is seen at once: no stale answer after the owner pressed', async () => {
    expect(await deskAnnounceMode(h.db, 'c1')).toBe('OFF');
    await saveDeskAnnounceMode('c1', 'APPS');
    const reads = h.S.companyReads;
    expect(await deskAnnounceMode(h.db, 'c1')).toBe('APPS');
    expect(h.S.companyReads).toBe(reads);
  });
});

describe('the ad platform is the tracking key’s, both ways', () => {
  it('without the tracking key: choosing «التطبيقات ومنصة الإعلانات» is refused, nothing written', async () => {
    await expect(saveDeskAnnounceMode('c1', 'APPS_AND_CONVERSIONS', false)).rejects.toBeInstanceOf(DeskAnnounceNeedsTracking);
    expect(h.S.writes).toBe(0);
  });

  it('without the tracking key: lowering a STORED «التطبيقات ومنصة الإعلانات» to APPS or OFF is refused, read under the lock', async () => {
    for (const to of ['APPS', 'OFF'] as const) {
      stored('APPS_AND_CONVERSIONS');
      h.S.writes = 0;
      await expect(saveDeskAnnounceMode('c1', to, false)).rejects.toBeInstanceOf(DeskAnnounceNeedsTracking);
      expect(h.S.writes).toBe(0);
      expect(JSON.parse(h.S.settings!).deskAnnouncements.mode).toBe('APPS_AND_CONVERSIONS');
    }
    // The stored answer is the one read under the company row's lock (`SELECT … FOR UPDATE`), never a cached one.
    expect(String(h.db.$queryRaw.mock.calls.at(-1)[0].join('?'))).toMatch(/FOR UPDATE/);
  });

  it('without the tracking key, moving between OFF and APPS is allowed; with it, anything is', async () => {
    stored('OFF');
    expect(await saveDeskAnnounceMode('c1', 'APPS', false)).toEqual({ before: 'OFF', after: 'APPS' });
    expect(await saveDeskAnnounceMode('c1', 'APPS_AND_CONVERSIONS', true)).toEqual({ before: 'APPS', after: 'APPS_AND_CONVERSIONS' });
    expect(await saveDeskAnnounceMode('c1', 'OFF', true)).toEqual({ before: 'APPS_AND_CONVERSIONS', after: 'OFF' });
  });
});
