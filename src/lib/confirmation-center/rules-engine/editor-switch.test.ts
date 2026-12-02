import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RE3a — THE EDITOR SWITCHES (`editor.simple`, `editor.pro`) inside the engine's document: the field, its setter, and the reader (`rulesEditorOn`) that fails closed and is
 * never cached. A document saved before they existed reads as both OFF = the old page.
 */
const store = vi.hoisted(() => ({ settings: null as string | null, throws: false }));
vi.mock('@/lib/db', () => ({
  db: {
    company: {
      findUnique: async () => {
        if (store.throws) throw new Error('boom');
        return { settings: store.settings };
      },
    },
  },
}));

import { EMPTY_ENGINE_DOCUMENT, validateEngineDocument, validateRule, type Rule } from './model';
import { rulesEditorOn } from './engine-switch';
import { engineAt, revertEngine, saveEngine, setEditorSwitch, setEngineSwitch, setWinbackPull, type EngineSaveEnv } from './storage';

const NOW = new Date('2026-12-02T10:00:00Z');
const SAVED = '2026-12-01T00:00:00.000Z';
const versioned = <T,>(current: T) => ({ v: 1, current, effectiveAt: SAVED, savedAt: SAVED, byUserId: null, previous: [] });
const plant = (editor?: unknown) => {
  store.settings = JSON.stringify({ rulesEngine: { v: 1, stores: { s1: versioned({ ...EMPTY_ENGINE_DOCUMENT, ...(editor === undefined ? {} : { editor }) }) } } });
};

beforeEach(() => {
  store.settings = null;
  store.throws = false;
});

describe('the document field', () => {
  it('is optional, each key boolean (Arabic refusal otherwise); an old document reads as OFF', () => {
    const on = { ...EMPTY_ENGINE_DOCUMENT, editor: { simple: true, pro: false } };
    expect(validateEngineDocument(on)).toEqual({ ok: true, value: on });
    expect(validateEngineDocument({ ...EMPTY_ENGINE_DOCUMENT, editor: { pro: true } })).toEqual({ ok: true, value: { ...EMPTY_ENGINE_DOCUMENT, editor: { pro: true } } });
    expect(validateEngineDocument(EMPTY_ENGINE_DOCUMENT)).toEqual({ ok: true, value: EMPTY_ENGINE_DOCUMENT });
    const refused = validateEngineDocument({ ...EMPTY_ENGINE_DOCUMENT, editor: { simple: 'yes' } });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.errorAr).toMatch(/[؀-ۿ]/);
  });

  it('NEGATIVE: a foreign key inside it is refused (strict), so nothing sneaks in beside the two switches', () => {
    expect(validateEngineDocument({ ...EMPTY_ENGINE_DOCUMENT, editor: { simple: true, canvas: true } }).ok).toBe(false);
  });

  it('setEditorSwitch moves only its key, in every version, adds no version; OFF on nothing stored writes nothing', () => {
    expect(setEditorSwitch(null, 'simple', false, NOW.getTime(), 'o')).toBeNull();
    expect(setEditorSwitch(null, 'pro', false, NOW.getTime(), 'o')).toBeNull();
    const fresh = setEditorSwitch(null, 'simple', true, NOW.getTime(), 'o');
    expect(fresh?.current.editor).toEqual({ simple: true });
    expect(fresh?.current.enabled).toBe(false);
    const both = setEditorSwitch(fresh, 'pro', true, NOW.getTime(), 'o');
    expect(both?.current.editor).toEqual({ simple: true, pro: true });
    expect(setEditorSwitch(both, 'simple', false, NOW.getTime(), 'o')?.current.editor).toEqual({ simple: false, pro: true });
    expect(both?.previous).toHaveLength(0);
    // the other switches are neither read nor moved
    const withWinback = setEditorSwitch(setWinbackPull(setEngineSwitch(null, true, NOW.getTime(), 'o'), true, NOW.getTime(), 'o'), 'pro', true, NOW.getTime(), 'o');
    expect(withWinback?.current).toMatchObject({ enabled: true, winback: { pull: true }, editor: { pro: true } });
    expect(setEngineSwitch(withWinback, false, NOW.getTime(), 'o')?.current.editor).toEqual({ pro: true });
    expect(setWinbackPull(withWinback, false, NOW.getTime(), 'o')?.current.editor).toEqual({ pro: true });
  });

  it('is written into EVERY version the store keeps, so «رجّع» can never switch an editor', () => {
    const doc = { v: 1 as const, current: EMPTY_ENGINE_DOCUMENT, effectiveAt: SAVED, savedAt: SAVED, byUserId: null, previous: [{ rule: EMPTY_ENGINE_DOCUMENT, replacedAt: SAVED, byUserId: null }, { rule: { ...EMPTY_ENGINE_DOCUMENT, editor: { simple: false } }, replacedAt: SAVED, byUserId: null }] };
    const out = setEditorSwitch(doc as never, 'simple', true, NOW.getTime(), 'o');
    expect(out?.current.editor).toEqual({ simple: true });
    expect(out?.previous.map((p) => p.rule.editor)).toEqual([{ simple: true }, { simple: true }]);
  });
});

describe('a saved rule and a revert leave the editor switches as the store has them', () => {
  const rule: Rule = { id: 'r1', nameAr: 'قاعدة', enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '10:00', to: '12:00' } } }, filters: null, then: [{ action: 'PULL', buckets: ['NEW', 'NO_ANSWER_DUE'] }], limits: { perDay: 5 }, end: null, oneOff: false };
  const memoryClient = (initial: string) => {
    const row = { settings: initial as string | null };
    const tx = {
      $queryRaw: async () => [{ settings: row.settings }],
      company: {
        findUnique: async () => ({ settings: row.settings }),
        update: async ({ data }: { data: { settings: string } }) => {
          row.settings = data.settings;
        },
      },
    };
    return { row, client: { ...tx, $transaction: async <T,>(fn: (t: typeof tx) => Promise<T>) => fn(tx) } as unknown as Parameters<typeof saveEngine>[0] };
  };
  const env: EngineSaveEnv = { now: NOW, nextWorkStart: new Date('2026-12-03T07:00:00Z'), byUserId: 'owner', context: { desk: { timezone: 'UTC', agents: [{ id: 'a1', nameAr: 'موظفة 1', workFrom: 540, workTo: 1020, restDays: [], restToday: false, disabled: false, jobRoleIds: [], shiftsToday: [], attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null } }] }, base: { buckets: ['NEW', 'NO_ANSWER_DUE'], filters: {}, caps: {}, stack: {}, pullsPerHour: 12 } } };
  const editorOf = (settings: string | null) => (JSON.parse(settings ?? '{}') as { rulesEngine: { stores: { s1: { current: { editor?: unknown }; previous: { rule: { editor?: unknown } }[] } } } }).rulesEngine.stores.s1;

  it('saving a rule keeps `editor`; so does «رجّع»', async () => {
    expect(validateRule(rule).ok).toBe(true);
    plant({ simple: true, pro: true });
    const { row, client } = memoryClient(store.settings!);
    const saved = await saveEngine(client, { companyId: 'c1', storeId: 's1' }, { kind: 'SAVE_RULE', rule, assignment: { userIds: ['a1'], roleIds: [] } }, 'NOW', env);
    expect(saved.ok, JSON.stringify(saved)).toBe(true);
    expect(editorOf(row.settings).current.editor).toEqual({ simple: true, pro: true });
    const reverted = await revertEngine(client, { companyId: 'c1', storeId: 's1' }, { version: 0, when: 'NOW' }, env);
    expect(reverted.ok).toBe(true);
    expect(editorOf(row.settings).current.editor).toEqual({ simple: true, pro: true });
  });
});

describe('rulesEditorOn — fails closed, not cached', () => {
  it('reads each key on its own', async () => {
    plant({ simple: true });
    expect(await rulesEditorOn('c1', 's1')).toEqual({ simple: true, pro: false });
    plant({ pro: true });
    expect(await rulesEditorOn('c1', 's1')).toEqual({ simple: false, pro: true });
    plant({ simple: true, pro: true });
    expect(await rulesEditorOn('c1', 's1')).toEqual({ simple: true, pro: true });
  });

  it('NEGATIVE: the default is OFF — nothing stored, a document from before the switches, the empty field', async () => {
    store.settings = null;
    expect(await rulesEditorOn('c1', 's1')).toEqual({ simple: false, pro: false });
    plant();
    expect(await rulesEditorOn('c1', 's1')).toEqual({ simple: false, pro: false });
    plant({});
    expect(await rulesEditorOn('c1', 's1')).toEqual({ simple: false, pro: false });
    plant({ simple: false, pro: false });
    expect(await rulesEditorOn('c1', 's1')).toEqual({ simple: false, pro: false });
  });

  it('NEGATIVE: another store, no store, no company, unreadable settings or value, a failing read → OFF, never a throw', async () => {
    plant({ simple: true, pro: true });
    expect(await rulesEditorOn('c1', 's2')).toEqual({ simple: false, pro: false });
    expect(await rulesEditorOn('c1', '')).toEqual({ simple: false, pro: false });
    expect(await rulesEditorOn('', 's1')).toEqual({ simple: false, pro: false });
    store.settings = '{not json';
    expect(await rulesEditorOn('c1', 's1')).toEqual({ simple: false, pro: false });
    store.settings = JSON.stringify({ rulesEngine: { v: 1, stores: { s1: versioned({ ...EMPTY_ENGINE_DOCUMENT, editor: { simple: 'yes' } }) } } });
    expect(await rulesEditorOn('c1', 's1')).toEqual({ simple: false, pro: false });
    plant({ simple: true });
    store.throws = true;
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await rulesEditorOn('c1', 's1')).toEqual({ simple: false, pro: false });
    expect(quiet).toHaveBeenCalledTimes(1);
    expect(String(quiet.mock.calls[0])).not.toContain('boom');
    quiet.mockRestore();
  });

  it('a pending document is not in force: only the version in force counts, and the next read sees an OFF press at once', async () => {
    const future = '2099-01-01T00:00:00.000Z';
    store.settings = JSON.stringify({
      rulesEngine: { v: 1, stores: { s1: { v: 1, current: { ...EMPTY_ENGINE_DOCUMENT, editor: { pro: true } }, effectiveAt: future, savedAt: SAVED, byUserId: null, previous: [{ rule: { ...EMPTY_ENGINE_DOCUMENT, editor: { simple: true } }, replacedAt: SAVED, byUserId: null }] } } },
    });
    expect(engineAt(JSON.parse(store.settings).rulesEngine.stores.s1, Date.now()).inForce.editor).toEqual({ simple: true });
    expect(await rulesEditorOn('c1', 's1')).toEqual({ simple: true, pro: false });
    plant({ simple: false });
    expect(await rulesEditorOn('c1', 's1')).toEqual({ simple: false, pro: false });
  });
});
