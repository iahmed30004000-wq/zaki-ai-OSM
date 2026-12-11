import { beforeEach, describe, expect, it, vi } from 'vitest';

/** RE2e — `winback.release`: the document field (Arabic validation), its setter, its sentence in the change log, and the reader (`backlogReleaseOf`) that fails closed and needs the win-back rules acting. */
const store = vi.hoisted(() => ({ settings: null as string | null, throws: false }));
vi.mock('../../db', () => ({
  db: {
    company: {
      findUnique: async () => {
        if (store.throws) throw new Error('boom');
        return { settings: store.settings };
      },
    },
  },
}));

import { CENTER_SETTINGS_TODAY } from '../settings-model';
import { EMPTY_ENGINE_DOCUMENT, validateEngineDocument } from './model';
import { describeChange, engineAt, setWinbackRelease, setWinbackRules } from './storage';
import { backlogReleaseOf } from '../../winback-backlog-release-switch';

const NOW = new Date('2026-12-01T10:00:00Z');
const SAVED = '2026-11-30T00:00:00.000Z';
const ON = { enabled: true, time: '09:30', max: 120 };
const versioned = <T,>(current: T) => ({ v: 1, current, effectiveAt: SAVED, savedAt: SAVED, byUserId: null, previous: [] });
const plant = (winback?: unknown, flow: 'NEW' | 'OLD' = 'NEW') => {
  store.settings = JSON.stringify({
    confirmationCenter: { v: 1, stores: { s1: versioned({ ...CENTER_SETTINGS_TODAY, agentFlow: flow }) } },
    rulesEngine: { v: 1, stores: { s1: versioned({ ...EMPTY_ENGINE_DOCUMENT, ...(winback === undefined ? {} : { winback }) }) } },
  });
};
const doc = (release: unknown) => ({ ...EMPTY_ENGINE_DOCUMENT, winback: { pull: false, rulesOn: true, release } });

beforeEach(() => {
  store.settings = null;
  store.throws = false;
});

describe('the document field', () => {
  it('is optional; an old document reads as OFF; a good one round-trips', () => {
    expect(validateEngineDocument(doc(ON))).toEqual({ ok: true, value: doc(ON) });
    expect(validateEngineDocument({ ...EMPTY_ENGINE_DOCUMENT, winback: { pull: true, rulesOn: true } })).toEqual({ ok: true, value: { ...EMPTY_ENGINE_DOCUMENT, winback: { pull: true, rulesOn: true } } });
    expect(engineAt(null, NOW.getTime()).inForce.winback?.release).toBeUndefined();
  });

  it.each([
    ['a bad time', { ...ON, time: '9:30pm' }],
    ['hour 24', { ...ON, time: '24:00' }],
    ['max 0', { ...ON, max: 0 }],
    ['max 501', { ...ON, max: 501 }],
    ['max 1.5', { ...ON, max: 1.5 }],
    ['enabled as text', { ...ON, enabled: 'yes' }],
    ['an unknown key', { ...ON, days: 3 }],
  ])('NEGATIVE: %s is refused in Arabic', (_n, release) => {
    const refused = validateEngineDocument(doc(release));
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.errorAr).toMatch(/[؀-ۿ]/);
  });

  it('the bounds themselves are accepted (1 and 500, 00:00 and 23:59)', () => {
    expect(validateEngineDocument(doc({ enabled: false, time: '00:00', max: 1 })).ok).toBe(true);
    expect(validateEngineDocument(doc({ enabled: true, time: '23:59', max: 500 })).ok).toBe(true);
  });

  it('setWinbackRelease moves only its key, in every version; OFF on nothing stored writes nothing; the other keys are kept', () => {
    expect(setWinbackRelease(null, { ...ON, enabled: false }, NOW.getTime(), 'o')).toBeNull();
    const base = setWinbackRules(null, true, NOW.getTime(), 'o');
    const on = setWinbackRelease(base, ON, NOW.getTime(), 'o');
    expect(on?.current.winback).toEqual({ pull: false, rulesOn: true, release: ON });
    expect(on?.previous).toHaveLength(0);
    expect(setWinbackRelease(on, { ...ON, enabled: false }, NOW.getTime(), 'o')?.current.winback?.release).toEqual({ ...ON, enabled: false });
  });

  it('turning the win-back RULES off takes the release off with them (time and amount kept); an old document is unchanged', () => {
    const on = setWinbackRelease(setWinbackRules(null, true, NOW.getTime(), 'o'), ON, NOW.getTime(), 'o');
    expect(setWinbackRules(on, false, NOW.getTime(), 'o')?.current.winback).toEqual({ pull: false, rulesOn: false, release: { ...ON, enabled: false } });
    expect(setWinbackRules(setWinbackRules(null, true, NOW.getTime(), 'o'), false, NOW.getTime(), 'o')?.current.winback).toEqual({ pull: false, rulesOn: false });
  });

  it('describeChange says it in Arabic with the time and amount; no change, no sentence', () => {
    const was = EMPTY_ENGINE_DOCUMENT;
    expect(describeChange(was, doc(ON) as typeof was)).toEqual([expect.stringMatching(/اشتغل.*09:30.*120/)]);
    expect(describeChange(doc(ON) as typeof was, doc({ ...ON, enabled: false }) as typeof was)).toEqual([expect.stringMatching(/انطفى/)]);
    expect(describeChange(doc(ON) as typeof was, doc(ON) as typeof was)).toEqual([]);
  });
});

describe('backlogReleaseOf — the rules acting and the key, fails closed, not cached', () => {
  it('on only with the girls’ flow ON, rulesOn and an enabled release → its time and amount', async () => {
    plant({ pull: false, rulesOn: true, release: ON });
    expect(await backlogReleaseOf('c1', 's1')).toEqual({ time: '09:30', max: 120, order: 'OLDEST' });
  });

  it('NEGATIVE: the key alone is not enough, a disabled key is off, and the default is off', async () => {
    plant({ pull: false, rulesOn: false, release: ON });
    expect(await backlogReleaseOf('c1', 's1')).toBeNull();
    plant({ pull: false, rulesOn: true, release: ON }, 'OLD');
    expect(await backlogReleaseOf('c1', 's1')).toBeNull();
    plant({ pull: false, rulesOn: true, release: { ...ON, enabled: false } });
    expect(await backlogReleaseOf('c1', 's1')).toBeNull();
    plant({ pull: true, rulesOn: true });
    expect(await backlogReleaseOf('c1', 's1')).toBeNull();
    plant();
    expect(await backlogReleaseOf('c1', 's1')).toBeNull();
  });

  it('NEGATIVE: nothing stored, another store, no store, unreadable settings, an unreadable release, a failing read → null, never a throw', async () => {
    store.settings = null;
    expect(await backlogReleaseOf('c1', 's1')).toBeNull();
    plant({ pull: false, rulesOn: true, release: ON });
    expect(await backlogReleaseOf('c1', 's2')).toBeNull();
    expect(await backlogReleaseOf('c1', '')).toBeNull();
    plant({ pull: false, rulesOn: true, release: { enabled: true, time: 'soon', max: 9 } });
    expect(await backlogReleaseOf('c1', 's1')).toBeNull();
    store.settings = '{not json';
    expect(await backlogReleaseOf('c1', 's1')).toBeNull();
    store.throws = true;
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await backlogReleaseOf('c1', 's1')).toBeNull();
    quiet.mockRestore();
  });

  it('the next read sees the OFF press at once', async () => {
    plant({ pull: false, rulesOn: true, release: ON });
    expect(await backlogReleaseOf('c1', 's1')).not.toBeNull();
    plant({ pull: false, rulesOn: true, release: { ...ON, enabled: false } });
    expect(await backlogReleaseOf('c1', 's1')).toBeNull();
  });
});
