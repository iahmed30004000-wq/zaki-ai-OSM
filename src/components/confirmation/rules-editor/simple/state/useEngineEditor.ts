'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { canRedo, canUndo, createHistory, edit, editMany, isDirty, previewMany, jumpTo as historyJumpTo, presentOf, redo, undo, type History, type TravelOutcome } from '@/components/confirmation/rules-editor/pro/history';
import type { EngineConflict } from '@/lib/confirmation-center/rules-engine/conflicts';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import type { EngineChange } from '@/lib/confirmation-center/rules-engine/guard';
import { checkEngine, conflictsOfRefusal, messageOf, readEngine, revertEngine, saveEngine, savedSinceRefusal } from './door';
import { clientContext } from './context';
import type { EngineAnswer, EngineSnapshot, SaveWhen } from './types';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * `useEngineEditor` — THE ONE CLIENT STATE OF THE NEW EDITOR (RE3c1). The builder (RE3c2), the library (RE3d) and the views (RE3f) read and change the rules only through it.
 *
 *  · It reads the engine's door once (and again on `reload`): the document in force, the waiting change, the kept versions, `enabled`, the next work start, `canEdit`.
 *  · The DRAFT is a `pro/history` history (imported as it is): the baseline is the waiting change when there is one, else what is in force. Every mutation is `apply(change)` →
 *    the history's `edit` → the engine's own `applyChange`; so the draft never holds an error, and undo / redo / jump are conflict-safe too. A refusal is the engine's Arabic sentence.
 *  · Live check: every change of the draft is sent, ~500 ms after it stops, to the door's `check` (same pattern as the old centre); it writes nothing. The server's answer is the one that
 *    counts for the desk-dependent conflicts (see `context.ts`), and «احفظ» waits for it.
 *  · `save(when)` sends the whole draft with the `savedAt` it was read at. A 409 `RULE_CONFLICTS` shows the server's sentences and KEEPS the draft. If somebody saved since this page read
 *    (D-11, option ب), the door writes NOTHING (409 `SAVED_SINCE`): the draft is KEPT and she is told to look at the versions and reload — never «last save wins».
 *    `revertTo` / `cancelPending` act on what is stored, so they are refused while the draft is dirty (they would throw it away), and carry the same `savedAt` (the version numbers are her read's).
 *  · Reads never throw: a failed load is `failed` with the server's words, and `reload()` asks again. A reader without `rules_edit` gets the state with `canEdit=false`, and nothing here writes.
 * ═══════════════════════════════════════════════════════════════════════
 */
export const CHECK_AFTER_MS = 500;
export const SOMEONE_SAVED_FIRST = 'حدا حفظ القواعد بعد ما فتحت الصفحة، فما انحفظ إشي — مسودتك لسا هون ما راحت. راجع النسخ السابقة، وحمّل الصفحة من جديد لتشوف آخر حفظ (التحميل بيمسح المسودة).';
/** «رجّع» / «الغي التعديل المعلّق» after somebody else's save: the version numbers on screen are those of her read, so nothing is done. */
export const VERSIONS_MOVED_AR = 'حدا حفظ القواعد بعد ما فتحت الصفحة، فالنسخ اللي قدامك تغيّرت وما انعمل إشي. حمّل الصفحة من جديد وجرّب.';
export const READ_ONLY_AR = 'بتشوف القواعد وما بتقدر تعدّلها — التعديل بدو صلاحية تعديل القواعد.';
export const DIRTY_FIRST_AR = 'في تعديل ما انحفظ — احفظه أو تراجع عنه أول.';
const LOAD_FAILED_AR = 'تعذّر تحميل قواعد المحرك';
const SAVE_FAILED_AR = 'تعذّر الحفظ';
const STORE_MOVED_AR = 'المتجر تغيّر بنافذة تانية — هالمسودة انقرأت من متجر غير المتجر الحالي، فما انحفظ إشي. حمّل الصفحة من جديد.';

export type Outcome = { ok: true } | { ok: false; sentence: string };
const ok: Outcome = { ok: true };

/** What a save would start from: the waiting change when there is one, else what is in force. */
const baselineOf = (s: EngineSnapshot): EngineDocument => s.pending?.document ?? s.document;
const freshHistory = (s: EngineSnapshot): History => createHistory({ document: baselineOf(s), context: clientContext(new Date()) });
const errorsOf = (list: readonly EngineConflict[]): EngineConflict[] => list.filter((c) => c.severity === 'ERROR');

export type EngineLoad = { status: 'loading' } | { status: 'failed'; message: string } | { status: 'ready' };

export function useEngineEditor() {
  const [load, setLoad] = useState<EngineLoad>({ status: 'loading' });
  const [snapshot, setSnapshot] = useState<EngineSnapshot | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [history, setHistoryState] = useState<History | null>(null);
  const [when, setWhen] = useState<SaveWhen>('NEXT_WORK_START');
  const [checked, setChecked] = useState<{ key: string; conflicts: EngineConflict[] } | null>(null);
  const [checkFailedKey, setCheckFailedKey] = useState<string | null>(null);
  const [refused, setRefused] = useState<{ key: string; conflicts: EngineConflict[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** Counts the saves (and reverts) that went through — what a toast listens to. */
  const [stored, setStored] = useState<{ n: number; kind: 'SAVED' | 'REVERTED' | 'CANCELLED' } | null>(null);
  const historyRef = useRef<History | null>(null);
  const asked = useRef('');
  const reading = useRef(0);
  /** The stored-side reads of `adoptSavedAt` (their own counter: a reload in flight is never dropped by one; every answer taken — a read, a save, a revert — drops one still in flight). */
  const adopting = useRef(0);
  /**
   * After `adoptSavedAt` with a dirty draft and until the stored side is really read again: `savedAt` is the server's, but the versions and the waiting change on screen are one behind.
   * While it is set «رجّع» / «الغي التعديل المعلّق» are refused (they would send the server's `savedAt` with the old version numbers) and «تراجع عن التعديل» reads again first. Cleared only
   * by an answer taken (`take`: a reload or a successful save) or by the adopt read itself.
   */
  const storedBehind = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const setHistory = useCallback((next: History | null) => {
    historyRef.current = next;
    setHistoryState(next);
  }, []);

  const take = useCallback(
    (answer: EngineAnswer) => {
      adopting.current++;
      storedBehind.current = false;
      setSnapshot(answer.rulesEngine);
      if (answer.canEdit !== undefined) setCanEdit(answer.canEdit === true);
      setHistory(freshHistory(answer.rulesEngine));
      setChecked(null);
      setCheckFailedKey(null);
      setRefused(null);
    },
    [setHistory],
  );

  /** One read of the door. Nothing is set before the answer: the first run starts as `loading` already, and `reload` says «loading» itself. */
  const read = useCallback(() => {
    const mine = ++reading.current;
    const current = () => alive.current && mine === reading.current;
    return readEngine().then(
      (answer) => {
        if (!current()) return;
        take(answer);
        setLoad({ status: 'ready' });
      },
      (e: unknown) => {
        if (current()) setLoad({ status: 'failed', message: messageOf(e, LOAD_FAILED_AR) });
      },
    );
  }, [take]);

  const reload = useCallback(() => {
    setLoad({ status: 'loading' });
    return read();
  }, [read]);

  useEffect(() => {
    void read();
  }, [read]);

  const present = history ? presentOf(history) : null;
  const draft: EngineDocument | null = present ? present.document : null;
  const dirty = !!history && isDirty(history);
  const key = draft ? JSON.stringify([draft, when]) : '';

  // The live check: the whole draft, a moment after the typing stops. It never saves.
  useEffect(() => {
    if (!canEdit || !dirty || !draft) return;
    asked.current = key;
    const timer = setTimeout(() => {
      checkEngine(draft, when, snapshot?.storeId)
        .then((a) => {
          if (alive.current && asked.current === key) setChecked({ key, conflicts: a.conflicts });
        })
        .catch(() => {
          if (alive.current && asked.current === key) setCheckFailedKey(key);
        });
    }, CHECK_AFTER_MS);
    return () => clearTimeout(timer);
    // `key` is the draft said as text: the effect runs again exactly when the draft's content (or the moment) moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, canEdit, dirty]);

  const checkFailed = checkFailedKey === key;
  const answered = checked && checked.key === key ? checked : null;
  const stillRefused = refused && refused.key === key ? refused : null;
  const checking = dirty && !answered && !stillRefused && !checkFailed;
  /** The ERRORS in view: unchanged → what is stored contradicts now; changed → the server's word on the draft (or the refusal of the last save). */
  const conflicts: EngineConflict[] = !snapshot ? [] : dirty ? errorsOf(stillRefused?.conflicts ?? answered?.conflicts ?? []) : errorsOf(snapshot.pending?.conflicts ?? snapshot.conflicts);

  const apply = useCallback(
    (change: EngineChange): Outcome => {
      const h = historyRef.current;
      if (!h) return { ok: false, sentence: LOAD_FAILED_AR };
      if (!canEdit) return { ok: false, sentence: READ_ONLY_AR };
      const res = edit(h, change, { at: Date.now() });
      if (!res.ok) return { ok: false, sentence: res.conflicts[0]?.messageAr ?? 'ما انحفظ التغيير' };
      setHistory(res.history);
      setError(null);
      return ok;
    },
    [canEdit, setHistory],
  );

  /** Several changes as ONE step (a multi-select move, a split, a copy): all or none, the first refusal's sentence. */
  const applyMany = useCallback(
    (changes: readonly EngineChange[]): Outcome => {
      const h = historyRef.current;
      if (!h) return { ok: false, sentence: LOAD_FAILED_AR };
      if (!canEdit) return { ok: false, sentence: READ_ONLY_AR };
      const res = editMany(h, changes, { at: Date.now() });
      if (!res.ok) return { ok: false, sentence: res.conflicts[0]?.messageAr ?? 'ما انحفظ التغيير' };
      setHistory(res.history);
      setError(null);
      return ok;
    },
    [canEdit, setHistory],
  );
  /** The sentence `applyMany` would refuse with, or null — the same fold, nothing written (a drop's red target). */
  const preview = useCallback((changes: readonly EngineChange[]): string | null => {
    const h = historyRef.current;
    return h ? previewMany(h, changes) : LOAD_FAILED_AR;
  }, []);

  const travel = useCallback(
    (go: (h: History) => TravelOutcome, nothingAr: string): Outcome => {
      const h = historyRef.current;
      if (!h || !canEdit) return { ok: false, sentence: canEdit ? LOAD_FAILED_AR : READ_ONLY_AR };
      const res = go(h);
      if (!res.ok) return { ok: false, sentence: res.conflicts[0]?.messageAr ?? nothingAr };
      setHistory(res.history);
      setError(null);
      return ok;
    },
    [canEdit, setHistory],
  );
  const undoStep = useCallback(() => travel(undo, 'ما في شي أتراجع عنه'), [travel]);
  const redoStep = useCallback(() => travel(redo, 'ما في شي أعيده'), [travel]);
  const jumpTo = useCallback((index: number) => travel((h) => historyJumpTo(h, index), 'ما في خطوة بهالرقم'), [travel]);

  const discard = useCallback(() => {
    if (storedBehind.current) {
      // The stored side on screen is behind her own experiment: throw the draft away by reading what is stored now.
      setError(null);
      void read();
      return;
    }
    if (snapshot) {
      setHistory(freshHistory(snapshot));
      setChecked(null);
      setCheckFailedKey(null);
      setRefused(null);
      setError(null);
    }
  }, [snapshot, setHistory, read]);

  const save = useCallback(
    async (at: SaveWhen = when): Promise<Outcome> => {
      const h = historyRef.current;
      if (!snapshot || !h || !canEdit) return { ok: false, sentence: canEdit ? LOAD_FAILED_AR : READ_ONLY_AR };
      const document = presentOf(h).document;
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        const fresh = (await readEngine()).rulesEngine;
        // The draft belongs to the store it was READ from: the browser's store is one cookie for every tab (F-08 · A-123).
        if (fresh.storeId !== snapshot.storeId) {
          if (alive.current) {
            setError(STORE_MOVED_AR);
            setBusy(false);
          }
          return { ok: false, sentence: STORE_MOVED_AR };
        }
      } catch {
        // The store is judged again by the door itself (`storeId`, 409 `STORE_MOVED`).
      }
      try {
        // Sent with the `savedAt` this draft was read at: if somebody saved since, the door writes nothing (D-11, option ب).
        const answer = await saveEngine(document, at, snapshot.storeId, snapshot.savedAt);
        if (!alive.current) return ok;
        take(answer);
        setStored((s) => ({ n: (s?.n ?? 0) + 1, kind: 'SAVED' }));
        return ok;
      } catch (e) {
        const said = conflictsOfRefusal(e);
        // Somebody saved after this page read: nothing was written and the draft is NOT replaced by what they saved — it stays hers, with the sentence on the bar and a toast.
        const since = savedSinceRefusal(e);
        const sentence = since ? SOMEONE_SAVED_FIRST : messageOf(e, SAVE_FAILED_AR);
        if (alive.current) {
          if (said) setRefused({ key: JSON.stringify([document, when]), conflicts: said });
          setError(sentence);
          if (since) setNotice(SOMEONE_SAVED_FIRST);
        }
        return { ok: false, sentence };
      } finally {
        if (alive.current) setBusy(false);
      }
    },
    [snapshot, canEdit, when, take],
  );

  const changeStored = useCallback(
    async (version: number | undefined): Promise<Outcome> => {
      if (!canEdit) return { ok: false, sentence: READ_ONLY_AR };
      if (historyRef.current && isDirty(historyRef.current)) {
        setError(DIRTY_FIRST_AR); // said on the bar too: the press must not look like nothing happened
        return { ok: false, sentence: DIRTY_FIRST_AR };
      }
      if (storedBehind.current) {
        // The versions on screen are one behind her own experiment: their numbers would name other documents on the server. Nothing is sent.
        setError(VERSIONS_MOVED_AR);
        return { ok: false, sentence: VERSIONS_MOVED_AR };
      }
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        const answer = await revertEngine(version, snapshot?.storeId, snapshot ? snapshot.savedAt : undefined);
        if (!alive.current) return ok;
        take(answer);
        setStored((s) => ({ n: (s?.n ?? 0) + 1, kind: version === undefined ? 'CANCELLED' : 'REVERTED' }));
        return ok;
      } catch (e) {
        const sentence = savedSinceRefusal(e) ? VERSIONS_MOVED_AR : messageOf(e, SAVE_FAILED_AR);
        if (alive.current) setError(sentence);
        return { ok: false, sentence };
      } finally {
        if (alive.current) setBusy(false);
      }
    },
    [canEdit, take, snapshot],
  );
  const revertTo = useCallback((version: number) => changeStored(version), [changeStored]);

  /**
   * A card beside the editor (the experiment card) wrote a new version AFTER the door proved, under its row lock, that this read was still the stored one: that write is hers, not «somebody
   * saved since». With a clean draft the editor simply reads again (nothing to lose). With a dirty one the draft and its undo history stay as they are, and the STORED side of the snapshot
   * (`savedAt`, the document in force, the waiting change, the kept versions) is read again — so «رجّع N», «الغي التعديل المعلّق» and «تراجع عن التعديل» act on what the server holds now,
   * and «احفظ» keeps what the card wrote (`ownedKept`). `savedAt` moves at once; the rest is taken only when the fresh read is exactly the version the card wrote (somebody else's later save
   * is never taken as hers: her save and revert are then refused by the door, as they should be).
   */
  const adoptSavedAt = useCallback(
    (savedAt: string) => {
      if (!historyRef.current || !isDirty(historyRef.current)) {
        void read();
        return;
      }
      storedBehind.current = true;
      setSnapshot((s) => (s ? { ...s, savedAt } : s));
      const mine = ++adopting.current;
      readEngine().then(
        (answer) => {
          // Dropped when anything was taken since (a reload, a save) or when it is not the version her card wrote.
          if (!alive.current || mine !== adopting.current || answer.rulesEngine.savedAt !== savedAt) return;
          storedBehind.current = false;
          setSnapshot((s) => (s && s.savedAt === savedAt ? answer.rulesEngine : s));
        },
        () => undefined, // failed: the stored side stays marked behind — only a reload or a successful save clears it; the door still judges every write by `savedAt`
      );
    },
    [read],
  );
  const cancelPending = useCallback(() => changeStored(undefined), [changeStored]);

  return {
    load,
    reload,
    snapshot,
    canEdit,
    draft,
    history,
    dirty,
    canUndo: !!history && canUndo(history),
    canRedo: !!history && canRedo(history),
    apply,
    applyMany,
    preview,
    undo: undoStep,
    redo: redoStep,
    jumpTo,
    discard,
    when,
    setWhen,
    conflicts,
    checking,
    checkFailed,
    busy,
    error,
    notice,
    stored,
    save,
    revertTo,
    cancelPending,
    adoptSavedAt,
  };
}

export type EngineEditor = ReturnType<typeof useEngineEditor>;
