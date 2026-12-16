// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { ERROR_CONFLICT, fakeDoor, freshFake, ruleOf, docWith, type FakeState } from './engine.fixture';

let fake: FakeState;
/** When set, the NEXT read is answered as the door stands at the call, but handed back only once `release` is called (one shot) — a slow answer. */
let held: { release: () => void; gate: Promise<void> } | null = null;
vi.mock('@/lib/api-client', () => ({
  apiJson: async (url: string, init?: { method?: string; body?: string }) => {
    const answer = fakeDoor(fake)(url, init);
    if ((init?.method ?? 'GET') !== 'GET' || !held) return answer;
    const { gate } = held;
    held = null;
    const value = await answer;
    await gate;
    return value;
  },
}));
const holdNextRead = () => {
  let release = () => undefined as void;
  const gate = new Promise<void>((r) => (release = r));
  held = { release, gate };
  return release;
};

import { CHECK_AFTER_MS, DIRTY_FIRST_AR, READ_ONLY_AR, SOMEONE_SAVED_FIRST, VERSIONS_MOVED_AR, useEngineEditor } from './useEngineEditor';

/**
 * RE3c1 — `useEngineEditor`, the editor's one client state. Pinned: load (and a failed load that says so and can ask again) · every mutation goes through the engine's guard (a refused change is its
 * sentence and the draft is untouched; the draft never holds an error) · undo / redo / jump · the live check is debounced ~500 ms and never saves · «احفظ» sends the whole draft with its moment ·
 * a 409 keeps the draft and shows the server's sentences · «someone saved first» REFUSES the save and keeps the draft (D-11, option ب) · revert and cancel act on what is stored (and wait for a clean draft) · read-only users get the state, canEdit false.
 */
beforeEach(() => {
  fake = freshFake();
  held = null;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const ready = async () => {
  const hook = renderHook(() => useEngineEditor());
  await waitFor(() => expect(hook.result.current.load.status).toBe('ready'));
  return hook;
};
const settle = async (ms = CHECK_AFTER_MS + 10) => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
};

describe('loading', () => {
  it('reads the door: the document, canEdit, the versions — and the draft starts clean from what is in force', async () => {
    fake = freshFake({ previous: [{ version: 0, document: docWith(), replacedAt: '2026-11-30T08:00:00.000Z', byUserId: null }] });
    const { result } = await ready();
    expect(result.current.snapshot?.document.rules.map((r) => r.id)).toEqual(['r1']);
    expect(result.current.snapshot?.previous).toHaveLength(1);
    expect(result.current.canEdit).toBe(true);
    expect(result.current.dirty).toBe(false);
    expect(result.current.draft?.rules.map((r) => r.id)).toEqual(['r1']);
  });

  it('the draft starts from the waiting change when there is one', async () => {
    fake = freshFake({ pending: { document: docWith('r1', 'r2'), effectiveAt: '2026-12-04T06:00:00.000Z', byUserId: null, conflicts: [] } });
    const { result } = await ready();
    expect(result.current.draft?.rules.map((r) => r.id)).toEqual(['r1', 'r2']);
    expect(result.current.dirty).toBe(false);
  });

  it('NEGATIVE: a failed load never throws — it says so, and reload asks again', async () => {
    fake = freshFake({ failRead: 'السيرفر مشغول' });
    const hook = renderHook(() => useEngineEditor());
    await waitFor(() => expect(hook.result.current.load).toEqual({ status: 'failed', message: 'السيرفر مشغول' }));
    expect(hook.result.current.snapshot).toBeNull();
    fake.failRead = null;
    await act(async () => {
      await hook.result.current.reload();
    });
    expect(hook.result.current.load.status).toBe('ready');
  });
});

describe('the draft (every mutation is the engine\'s own applyChange)', () => {
  it('apply adds one step; undo / redo / jump walk it; discard returns to the stored version', async () => {
    const { result } = await ready();
    let first: unknown;
    act(() => {
      first = result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('r2') });
    });
    expect(first).toEqual({ ok: true });
    expect(result.current.dirty).toBe(true);
    expect(result.current.draft?.rules.map((r) => r.id)).toEqual(['r1', 'r2']);
    expect(result.current.canUndo).toBe(true);
    act(() => void result.current.undo());
    expect(result.current.draft?.rules.map((r) => r.id)).toEqual(['r1']);
    expect(result.current.dirty).toBe(false);
    expect(result.current.canRedo).toBe(true);
    act(() => void result.current.redo());
    expect(result.current.draft?.rules).toHaveLength(2);
    act(() => void result.current.jumpTo(0));
    expect(result.current.draft?.rules).toHaveLength(1);
    act(() => void result.current.redo());
    act(() => result.current.discard());
    expect(result.current.dirty).toBe(false);
    expect(result.current.draft?.rules).toHaveLength(1);
  });

  it('a refused change is the engine\'s sentence and the draft is exactly as it was', async () => {
    const { result } = await ready();
    const before = JSON.stringify(result.current.draft);
    expect(result.current.apply({ kind: 'SWITCH_RULE', ruleId: 'r1', enabled: true }).ok).toBe(true); // no change at all is not a refusal
    const self = result.current.apply({ kind: 'SAVE_RULE', rule: { ...ruleOf('r3'), then: [{ action: 'SWITCH_RULE', ruleId: 'r3', enabled: false }] } });
    expect(self.ok).toBe(false);
    if (!self.ok) expect(self.sentence.length).toBeGreaterThan(0);
    expect(JSON.stringify(result.current.draft)).toBe(before);
    expect(result.current.dirty).toBe(false);
  });

  it('undo with nothing to undo says so in one sentence', async () => {
    const { result } = await ready();
    expect(result.current.undo()).toEqual({ ok: false, sentence: 'ما في شي أتراجع عنه' });
  });
});

describe('the live check', () => {
  it('asks the door ~500 ms after the draft stops moving, with the whole draft and its moment, and saves nothing', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { result } = await ready();
    fake.check = [ERROR_CONFLICT];
    act(() => void result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('r2') }));
    expect(result.current.checking).toBe(true);
    expect(fake.calls.filter((c) => c.method === 'POST')).toHaveLength(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHECK_AFTER_MS + 20);
    });
    await waitFor(() => expect(result.current.checking).toBe(false));
    const posts = fake.calls.filter((c) => c.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(posts[0].body).toMatchObject({ action: 'check', change: { kind: 'RESTORE' }, when: 'NEXT_WORK_START' });
    expect(fake.calls.some((c) => c.method === 'PUT')).toBe(false);
    expect(result.current.conflicts.map((c) => c.code)).toEqual(['COVERAGE_GAP']);
  });

  it('only ERRORs are counted (a warning is not a conflict)', async () => {
    const { result } = await ready();
    fake.check = [{ ...ERROR_CONFLICT, severity: 'WARN' }];
    act(() => void result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('r2') }));
    await settle();
    expect(result.current.conflicts).toEqual([]);
    expect(result.current.checking).toBe(false);
  });

  it('a check that did not come leaves it unanswered, not clean', async () => {
    const { result } = await ready();
    act(() => void result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('r2') }));
    fake.canEdit = false; // the door now refuses the check
    await settle();
    expect(result.current.checkFailed).toBe(true);
  });
});

describe('saving', () => {
  it('sends the whole draft with the chosen moment, then the saved version is the new clean baseline', async () => {
    const { result } = await ready();
    act(() => void result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('r2') }));
    await settle();
    let out: unknown;
    await act(async () => {
      out = await result.current.save('NOW');
    });
    expect(out).toEqual({ ok: true });
    const put = fake.calls.find((c) => c.method === 'PUT');
    expect(put?.body).toMatchObject({ when: 'NOW', change: { kind: 'RESTORE' } });
    expect((put?.body as { change: { document: { rules: unknown[] } } }).change.document.rules).toHaveLength(2);
    expect(result.current.dirty).toBe(false);
    expect(result.current.snapshot?.document.rules).toHaveLength(2);
    expect(result.current.snapshot?.previous).toHaveLength(1);
    expect(result.current.stored).toEqual({ n: 1, kind: 'SAVED' });
    expect(result.current.notice).toBeNull();
  });

  it('«من بداية الدوام الجاي»: the change waits, and the draft is that waiting change', async () => {
    const { result } = await ready();
    act(() => void result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('r2') }));
    await act(async () => void (await result.current.save('NEXT_WORK_START')));
    expect(result.current.snapshot?.pending?.document.rules).toHaveLength(2);
    expect(result.current.snapshot?.document.rules).toHaveLength(1);
    expect(result.current.dirty).toBe(false);
  });

  it('409 RULE_CONFLICTS: the server\'s sentences are shown and the draft is KEPT', async () => {
    const { result } = await ready();
    act(() => void result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('r2') }));
    await settle();
    fake.refuseSave = [ERROR_CONFLICT];
    let out: { ok: boolean } | undefined;
    await act(async () => {
      out = await result.current.save('NOW');
    });
    expect(out?.ok).toBe(false);
    expect(result.current.error).toContain('في تعارض');
    expect(result.current.conflicts.map((c) => c.messageAr)).toEqual([ERROR_CONFLICT.messageAr]);
    expect(result.current.dirty).toBe(true);
    expect(result.current.draft?.rules).toHaveLength(2);
    expect(result.current.busy).toBe(false);
  });

  it('someone saved first (D-11, option ب): nothing is written, the draft is KEPT, and she is told to look at the versions and reload', async () => {
    const { result } = await ready();
    act(() => void result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('r2') }));
    fake.savedAt = '2026-12-02T10:00:00.000Z'; // another person saved since this page read
    const theirs = fake.document;
    let out: { ok: boolean; sentence?: string } | undefined;
    await act(async () => {
      out = await result.current.save('NOW');
    });
    // The save carried the savedAt this page read, and the door refused it.
    expect(fake.calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ storeId: 's1', savedAt: '2026-12-01T08:00:00.000Z' });
    expect(out).toEqual({ ok: false, sentence: SOMEONE_SAVED_FIRST });
    expect(fake.document).toBe(theirs); // nothing written over the other person's save
    expect(result.current.error).toBe(SOMEONE_SAVED_FIRST);
    expect(result.current.notice).toBe(SOMEONE_SAVED_FIRST);
    expect(result.current.stored).toBeNull(); // no «انحفظ» toast
    // Her draft is hers still: dirty, with the rule she added, and the snapshot is the one she read.
    expect(result.current.dirty).toBe(true);
    expect(result.current.draft?.rules.map((r) => r.id)).toEqual(['r1', 'r2']);
    expect(result.current.snapshot?.savedAt).toBe('2026-12-01T08:00:00.000Z');
    expect(result.current.busy).toBe(false);
  });

  it('nobody saved since: the save carries the savedAt it read and goes through; the next save carries the new one', async () => {
    const { result } = await ready();
    act(() => void result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('r2') }));
    await act(async () => void (await result.current.save('NOW')));
    expect(result.current.error).toBeNull();
    expect(result.current.dirty).toBe(false);
    expect(result.current.snapshot?.savedAt).toBe('2026-12-03T09:00:00.000Z');
    act(() => void result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('r3') }));
    await act(async () => void (await result.current.save('NOW')));
    expect(result.current.error).toBeNull();
    expect(fake.calls.filter((c) => c.method === 'PUT').map((c) => (c.body as { savedAt?: unknown }).savedAt)).toEqual(['2026-12-01T08:00:00.000Z', '2026-12-03T09:00:00.000Z']);
  });
});

describe('her own experiment beside the draft (D-11)', () => {
  it('with an unsaved draft: the card\'s new savedAt is taken as hers, the draft stays, and her next «احفظ» is accepted', async () => {
    const { result } = await ready();
    act(() => void result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('r2') }));
    fake.savedAt = '2026-12-02T10:00:00.000Z'; // the experiments door wrote a new version for HER card, after proving her read was current
    act(() => result.current.adoptSavedAt('2026-12-02T10:00:00.000Z'));
    expect(result.current.dirty).toBe(true);
    expect(result.current.draft?.rules.map((r) => r.id)).toEqual(['r1', 'r2']);
    let out: { ok: boolean } | undefined;
    await act(async () => {
      out = await result.current.save('NOW');
    });
    expect(out).toEqual({ ok: true });
    expect(result.current.error).toBeNull();
    expect(fake.calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ savedAt: '2026-12-02T10:00:00.000Z' });
  });

  /** What the experiments door does to the store: a new version, the experiment's day rule in it, a new savedAt. */
  const experimentWrites = () => {
    fake.previous = [{ version: 0, document: fake.document, replacedAt: '2026-12-02T10:00:00.000Z', byUserId: null }, ...fake.previous.map((p, i) => ({ ...p, version: i + 1 }))];
    fake.document = docWith('r1', 'exp-a');
    fake.savedAt = '2026-12-02T10:00:00.000Z';
  };
  const withOneVersion = () => freshFake({ previous: [{ version: 0, document: docWith(), replacedAt: '2026-11-30T08:00:00.000Z', byUserId: null }] });

  it('with an unsaved draft: the stored side is read again (versions, document) while the draft and its undo stay — undo to clean, then «رجّع» brings back the version she clicked', async () => {
    fake = withOneVersion();
    const { result } = await ready();
    act(() => void result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('r2') }));
    experimentWrites();
    act(() => result.current.adoptSavedAt('2026-12-02T10:00:00.000Z'));
    await waitFor(() => expect(result.current.snapshot?.previous).toHaveLength(2));
    expect(result.current.snapshot?.document.rules.map((r) => r.id)).toEqual(['r1', 'exp-a']);
    expect(result.current.draft?.rules.map((r) => r.id)).toEqual(['r1', 'r2']); // her draft untouched
    act(() => void result.current.undo());
    expect(result.current.dirty).toBe(false);
    const clicked = result.current.snapshot!.previous[0].document;
    let out: { ok: boolean } | undefined;
    await act(async () => {
      out = await result.current.revertTo(0);
    });
    expect(out).toEqual({ ok: true });
    expect(fake.document).toEqual(clicked);
  });

  it('with an unsaved draft: «تراجع عن التعديل» after the adopt shows what the server holds now', async () => {
    fake = withOneVersion();
    const { result } = await ready();
    act(() => void result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('r2') }));
    experimentWrites();
    act(() => result.current.adoptSavedAt('2026-12-02T10:00:00.000Z'));
    await waitFor(() => expect(result.current.snapshot?.document.rules.map((r) => r.id)).toEqual(['r1', 'exp-a']));
    act(() => result.current.discard());
    expect(result.current.dirty).toBe(false);
    expect(result.current.draft?.rules.map((r) => r.id)).toEqual(['r1', 'exp-a']);
  });

  it('NEGATIVE: the read after the adopt fails — undo to clean, then «رجّع» is refused in words and nothing is sent to the door', async () => {
    fake = withOneVersion();
    const { result } = await ready();
    act(() => void result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('r2') }));
    experimentWrites();
    fake.failRead = 'السيرفر مشغول';
    act(() => result.current.adoptSavedAt('2026-12-02T10:00:00.000Z'));
    await settle(30);
    fake.failRead = null;
    act(() => void result.current.undo());
    expect(result.current.dirty).toBe(false);
    let out: { ok: boolean; sentence?: string } | undefined;
    await act(async () => {
      out = await result.current.revertTo(0);
    });
    expect(out).toEqual({ ok: false, sentence: VERSIONS_MOVED_AR });
    expect(result.current.error).toBe(VERSIONS_MOVED_AR);
    expect(fake.calls.some((c) => (c.body as { action?: string } | null)?.action === 'revert')).toBe(false);
    // «تراجع عن التعديل» then reads what is stored, and the versions are hers again.
    await act(async () => void result.current.discard());
    await waitFor(() => expect(result.current.snapshot?.previous).toHaveLength(2));
    await act(async () => void (await result.current.revertTo(0)));
    expect(result.current.error).toBeNull();
  });

  it('NEGATIVE: «رجّع» pressed before the read after the adopt lands is refused too', async () => {
    fake = withOneVersion();
    const { result } = await ready();
    act(() => void result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('r2') }));
    experimentWrites();
    const release = holdNextRead();
    act(() => result.current.adoptSavedAt('2026-12-02T10:00:00.000Z'));
    act(() => void result.current.undo());
    let out: { ok: boolean; sentence?: string } | undefined;
    await act(async () => {
      out = await result.current.revertTo(0);
    });
    expect(out).toEqual({ ok: false, sentence: VERSIONS_MOVED_AR });
    expect(fake.calls.some((c) => (c.body as { action?: string } | null)?.action === 'revert')).toBe(false);
    release();
  });

  it('the read after the adopt lands only after her «احفظ»: it is dropped, the snapshot keeps the save\'s savedAt, and «رجّع» works again', async () => {
    fake = withOneVersion();
    const { result } = await ready();
    act(() => void result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('r2') }));
    experimentWrites();
    const release = holdNextRead();
    act(() => result.current.adoptSavedAt('2026-12-02T10:00:00.000Z'));
    await act(async () => void (await result.current.save('NOW')));
    expect(result.current.snapshot?.savedAt).toBe('2026-12-03T09:00:00.000Z');
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(result.current.snapshot?.savedAt).toBe('2026-12-03T09:00:00.000Z');
    expect(result.current.snapshot?.document.rules.map((r) => r.id)).toEqual(['r1', 'r2']);
    await act(async () => void (await result.current.revertTo(0)));
    expect(result.current.error).toBeNull();
  });

  it('NEGATIVE: somebody else saved after her experiment — the fresh read is not taken as hers, and her save is refused', async () => {
    const { result } = await ready();
    act(() => void result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('r2') }));
    experimentWrites();
    fake.savedAt = '2026-12-02T10:30:00.000Z'; // another person's save landed before the editor read again
    act(() => result.current.adoptSavedAt('2026-12-02T10:00:00.000Z'));
    await settle(50);
    expect(result.current.snapshot?.savedAt).toBe('2026-12-02T10:00:00.000Z');
    await act(async () => void (await result.current.save('NOW')));
    expect(result.current.error).toBe(SOMEONE_SAVED_FIRST);
    expect(result.current.dirty).toBe(true);
  });

  it('with a clean draft: the editor reads the door again (nothing to lose)', async () => {
    const { result } = await ready();
    fake.savedAt = '2026-12-02T10:00:00.000Z';
    fake.document = docWith('r1', 'exp-x');
    await act(async () => {
      result.current.adoptSavedAt('2026-12-02T10:00:00.000Z');
    });
    await waitFor(() => expect(result.current.snapshot?.document.rules.map((r) => r.id)).toEqual(['r1', 'exp-x']));
    expect(result.current.snapshot?.savedAt).toBe('2026-12-02T10:00:00.000Z');
  });
});

describe('versions', () => {
  const withVersions = () =>
    freshFake({ document: docWith('r1', 'r2'), previous: [{ version: 0, document: docWith('r1'), replacedAt: '2026-12-02T08:00:00.000Z', byUserId: null }] });

  it('revertTo brings a version back as a NEW one and the switch is not part of it', async () => {
    fake = withVersions();
    const { result } = await ready();
    await act(async () => void (await result.current.revertTo(0)));
    expect(result.current.snapshot?.document.rules.map((r) => r.id)).toEqual(['r1']);
    expect(result.current.snapshot?.previous).toHaveLength(2);
    expect(result.current.snapshot?.enabled).toBe(true);
    expect(fake.calls.find((c) => c.body && (c.body as { action?: string }).action === 'revert')?.body).toEqual({ storeId: 's1', action: 'revert', version: 0, when: 'NOW', savedAt: '2026-12-01T08:00:00.000Z' });
    expect(result.current.stored).toEqual({ n: 1, kind: 'REVERTED' });
  });

  it('somebody saved since this page read: «رجّع» is refused (the version numbers are her read\'s) and says so', async () => {
    fake = withVersions();
    const { result } = await ready();
    fake.savedAt = '2026-12-02T10:00:00.000Z';
    const theirs = fake.document;
    let out: { ok: boolean; sentence?: string } | undefined;
    await act(async () => {
      out = await result.current.revertTo(0);
    });
    expect(out).toEqual({ ok: false, sentence: VERSIONS_MOVED_AR });
    expect(result.current.error).toBe(VERSIONS_MOVED_AR);
    expect(fake.document).toBe(theirs);
  });

  it('cancelPending removes the waiting change', async () => {
    fake = freshFake({ pending: { document: docWith('r1', 'r2'), effectiveAt: '2026-12-04T06:00:00.000Z', byUserId: null, conflicts: [] } });
    const { result } = await ready();
    await act(async () => void (await result.current.cancelPending()));
    expect(result.current.snapshot?.pending).toBeNull();
    expect(result.current.stored?.kind).toBe('CANCELLED');
  });

  it('NEGATIVE: with an unsaved draft, revert is refused (it would throw the draft away) and nothing is sent', async () => {
    fake = withVersions();
    const { result } = await ready();
    act(() => void result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('r3') }));
    const out = await result.current.revertTo(0);
    expect(out).toEqual({ ok: false, sentence: DIRTY_FIRST_AR });
    expect(fake.calls.some((c) => (c.body as { action?: string } | null)?.action === 'revert')).toBe(false);
    expect(result.current.draft?.rules).toHaveLength(3);
  });

  it('a version that is gone says so and changes nothing', async () => {
    const { result } = await ready();
    const out = await result.current.revertTo(7);
    expect(out.ok).toBe(false);
    expect(result.current.snapshot?.document.rules).toHaveLength(1);
  });
});

describe('a reader without rules_edit', () => {
  it('gets the state with canEdit=false; every write is refused in words and nothing is sent', async () => {
    fake = freshFake({ canEdit: false, previous: [{ version: 0, document: docWith(), replacedAt: '2026-11-30T08:00:00.000Z', byUserId: null }] });
    const { result } = await ready();
    expect(result.current.canEdit).toBe(false);
    expect(result.current.snapshot?.document.rules).toHaveLength(1);
    expect(result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('r2') })).toEqual({ ok: false, sentence: READ_ONLY_AR });
    expect(result.current.undo()).toEqual({ ok: false, sentence: READ_ONLY_AR });
    expect(await result.current.save('NOW')).toEqual({ ok: false, sentence: READ_ONLY_AR });
    expect(await result.current.revertTo(0)).toEqual({ ok: false, sentence: READ_ONLY_AR });
    expect(await result.current.cancelPending()).toEqual({ ok: false, sentence: READ_ONLY_AR });
    expect(fake.calls.map((c) => c.method)).toEqual(['GET']);
    expect(result.current.dirty).toBe(false);
  });
});
