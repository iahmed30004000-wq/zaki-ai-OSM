import type { EngineConflict } from '@/lib/confirmation-center/rules-engine/conflicts';
import { applyChange, type EngineChange, type GuardState } from '@/lib/confirmation-center/rules-engine/guard';
import { describeChange } from '@/lib/confirmation-center/rules-engine/storage';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE PRO EDITOR'S UNDO / REDO (RE4a; pure TypeScript, nothing reads it yet).
 *
 * One timeline of drafts and a cursor. Every entry is the whole `GuardState` after a step (document + pending), kept by reference — an edit builds a new document
 * that shares every untouched rule with the one before, so a long history costs little.
 *
 *  · EVERY edit goes through the engine's own `applyChange`: a change it refuses is refused here, with its sentence, and the history is the very same object.
 *    Nothing here judges a conflict.
 *  · Undo, redo and a jump to a version are `RESTORE`s through `applyChange` too. A baseline that already carried an old conflict (the guard lets such a state be
 *    repaired) stays reachable: a restore is let through when every conflict it meets was already in the baseline — it can never reach one the guard would refuse.
 *  · Rapid edits of the same field (same rule, same fields, within `COALESCE_WINDOW_MS` of the one before, nothing in between) are ONE step: typing a name is one
 *    undo. Each of them is still judged on its own. An undo, a redo, a jump or a save closes the run.
 *  · The depth is `HISTORY_DEPTH` = 100 steps back; older ones fall off. A new edit clears whatever was left to redo.
 *  · «Saved» is a marker on one entry: dirty ⇔ the present is not that entry. If it falls off the end (or is cleared by a new edit) nothing is clean until the next save.
 *  · The clock is a parameter (`at`, milliseconds): the same input always gives the same history.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const HISTORY_DEPTH = 100;
export const COALESCE_WINDOW_MS = 1000;

export type EntryKind = EngineChange['kind'] | 'BASELINE';
export interface HistoryEntry {
  state: GuardState;
  kind: EntryKind;
  /** What this step did, in Arabic, from the engine's own description of a document change. */
  summaryAr: string;
  coalesceKey: string | null;
  at: number;
}
export interface History {
  entries: readonly HistoryEntry[];
  /** The index of the present in `entries`; what is after it can be redone. */
  cursor: number;
  /** The entry that is on the server; −1 when it can no longer be reached. */
  savedIndex: number;
  depth: number;
  /** The conflicts the baseline came with (their keys): a restore may meet these and no others. */
  inherited: readonly string[];
  /** True right after an edit: only then may the next edit merge into it. */
  open: boolean;
}

export type EditOutcome = { ok: true; history: History; warnings: EngineConflict[] } | { ok: false; history: History; conflicts: EngineConflict[] };
export type TravelOutcome = { ok: true; history: History } | { ok: false; history: History; reason: 'NOTHING' | 'OUT_OF_RANGE' | 'CONFLICT'; conflicts: EngineConflict[] };

const KIND_AR: Record<EntryKind, string> = {
  BASELINE: 'النسخة الأولى',
  SAVE_RULE: 'انحفظت قاعدة',
  EDIT_RULE: 'انعدّلت قاعدة',
  REMOVE_RULE: 'انحذفت قاعدة',
  ASSIGN: 'تغيّر التعيين',
  SWITCH_RULE: 'تبدّل تشغيل قاعدة',
  SWITCH_PLAN: 'تبدّلت الخطة',
  SET_PLAN: 'انعدّلت الخطة',
  REMOVE_PLAN: 'انحذفت خطة',
  RESTORE: 'رجعت نسخة',
};

export const presentOf = (h: History): GuardState => h.entries[h.cursor].state;
export const canUndo = (h: History): boolean => h.cursor > 0;
export const canRedo = (h: History): boolean => h.cursor < h.entries.length - 1;
export const isDirty = (h: History): boolean => h.savedIndex !== h.cursor;

/** The step a change belongs to for merging: the same rule and the same fields. Null for what is never merged (a save, a remove, a switch, a restore). */
export function coalesceKeyOf(change: EngineChange): string | null {
  switch (change.kind) {
    case 'EDIT_RULE':
      return `edit:${change.ruleId}:${Object.keys(change.patch).sort().join(',')}`;
    case 'ASSIGN':
      return `assign:${change.ruleId}`;
    case 'SET_PLAN':
      return `plan:${change.plan.id}`;
    default:
      return null;
  }
}

const sameDraft = (a: GuardState, b: GuardState): boolean => (a.document === b.document && a.pending === b.pending) || JSON.stringify([a.document, a.pending ?? null]) === JSON.stringify([b.document, b.pending ?? null]);
const summaryOf = (before: GuardState, after: GuardState, kind: EntryKind): string => describeChange(before.document, after.document).join('، ') || KIND_AR[kind];

const restoreOf = (to: GuardState) => ({ kind: 'RESTORE', document: to.document, pending: to.pending }) as const;

/** The history of a draft that starts at `baseline` (clean: the baseline is the saved version). */
export function createHistory(baseline: GuardState, options: { depth?: number } = {}): History {
  const depth = Number.isFinite(options.depth) ? Math.max(1, Math.trunc(options.depth as number)) : HISTORY_DEPTH;
  const own = applyChange(baseline, restoreOf(baseline)); // the conflicts the baseline already has, asked of the guard itself
  return {
    entries: [{ state: baseline, kind: 'BASELINE', summaryAr: KIND_AR.BASELINE, coalesceKey: null, at: 0 }],
    cursor: 0,
    savedIndex: 0,
    depth,
    inherited: own.ok ? [] : own.conflicts.map((c) => c.key),
    open: false,
  };
}

/** One edit: through the guard, then merged into the step before it or added as a new one. */
export function edit(h: History, change: EngineChange, options: { at: number; coalesce?: string | false }): EditOutcome {
  const present = presentOf(h);
  const res = applyChange(present, change);
  if (!res.ok) return { ok: false, history: h, conflicts: res.conflicts };
  const next = res.state;
  if (sameDraft(present, next)) return { ok: true, history: h, warnings: res.warnings };

  const key = options.coalesce === false ? null : typeof options.coalesce === 'string' ? options.coalesce : coalesceKeyOf(change);
  const last = h.entries[h.cursor];
  const merges = key !== null && h.open && h.cursor === h.entries.length - 1 && h.cursor !== h.savedIndex && last.coalesceKey === key && options.at >= last.at && options.at - last.at <= COALESCE_WINDOW_MS;
  if (merges) {
    const merged: HistoryEntry = { ...last, state: next, at: options.at, summaryAr: summaryOf(h.entries[h.cursor - 1].state, next, last.kind) };
    return { ok: true, history: { ...h, entries: [...h.entries.slice(0, h.cursor), merged], open: true }, warnings: res.warnings };
  }

  const added: HistoryEntry = { state: next, kind: change.kind, summaryAr: summaryOf(present, next, change.kind), coalesceKey: key, at: options.at };
  const kept = [...h.entries.slice(0, h.cursor + 1), added];
  const dropped = Math.max(0, kept.length - (h.depth + 1));
  const saved = h.savedIndex > h.cursor ? -1 : h.savedIndex - dropped; // a saved version that was in the redo stack is gone; one that fell off the front too
  const entries = kept.slice(dropped);
  return { ok: true, history: { ...h, entries, cursor: entries.length - 1, savedIndex: saved < 0 ? -1 : saved, open: true }, warnings: res.warnings };
}

/**
 * SEVERAL CHANGES, ONE STEP (RE4c2). A multi-select move, a split (a new rule and the shortened old one) or a copy is one undo. The changes run in order, each through `applyChange` on what the one before produced;
 * the first the guard refuses refuses the whole batch with its sentence, and the history is the very same object. `preview` is the same fold without the commit — so a drop's red target and its verdict can never differ.
 */
export type BatchOutcome = { ok: true; state: GuardState; warnings: EngineConflict[] } | { ok: false; conflicts: EngineConflict[] };
export function foldChanges(start: GuardState, changes: readonly EngineChange[]): BatchOutcome {
  let state = start;
  let warnings: EngineConflict[] = [];
  for (const change of changes) {
    const res = applyChange(state, change);
    if (!res.ok) return res;
    state = res.state;
    warnings = res.warnings;
  }
  return { ok: true, state, warnings };
}
export const previewMany = (h: History, changes: readonly EngineChange[]): string | null => {
  const res = foldChanges(presentOf(h), changes);
  return res.ok ? null : (res.conflicts[0]?.messageAr ?? 'ما انحفظ التغيير');
};
export function editMany(h: History, changes: readonly EngineChange[], options: { at: number }): EditOutcome {
  if (changes.length === 1) return edit(h, changes[0], { ...options, coalesce: false });
  const present = presentOf(h);
  const res = foldChanges(present, changes);
  if (!res.ok) return { ok: false, history: h, conflicts: res.conflicts };
  if (sameDraft(present, res.state)) return { ok: true, history: h, warnings: res.warnings };
  const kind = changes[0]?.kind ?? 'EDIT_RULE';
  const added: HistoryEntry = { state: res.state, kind, summaryAr: summaryOf(present, res.state, kind), coalesceKey: null, at: options.at };
  const kept = [...h.entries.slice(0, h.cursor + 1), added];
  const dropped = Math.max(0, kept.length - (h.depth + 1));
  const saved = h.savedIndex > h.cursor ? -1 : h.savedIndex - dropped;
  const entries = kept.slice(dropped);
  return { ok: true, history: { ...h, entries, cursor: entries.length - 1, savedIndex: saved < 0 ? -1 : saved, open: true }, warnings: res.warnings };
}

function travel(h: History, target: number): TravelOutcome {
  if (target === h.cursor) return { ok: true, history: h };
  const to = h.entries[target].state;
  const res = applyChange(presentOf(h), restoreOf(to));
  if (!res.ok && !res.conflicts.every((c) => h.inherited.includes(c.key))) return { ok: false, history: h, reason: 'CONFLICT', conflicts: res.conflicts };
  return { ok: true, history: { ...h, cursor: target, open: false } };
}

const nothing = (h: History): TravelOutcome => ({ ok: false, history: h, reason: 'NOTHING', conflicts: [] });
export const undo = (h: History): TravelOutcome => (canUndo(h) ? travel(h, h.cursor - 1) : nothing(h));
export const redo = (h: History): TravelOutcome => (canRedo(h) ? travel(h, h.cursor + 1) : nothing(h));
export const jumpTo = (h: History, index: number): TravelOutcome => (Number.isInteger(index) && index >= 0 && index < h.entries.length ? travel(h, index) : { ok: false, history: h, reason: 'OUT_OF_RANGE', conflicts: [] });

/** The present is now the saved version (the save went through). */
export const markSaved = (h: History): History => ({ ...h, savedIndex: h.cursor, open: false });

/** For the «versions» list: every step, oldest first. */
export function versionsOf(h: History): { index: number; kind: EntryKind; summaryAr: string; at: number; isPresent: boolean; isSaved: boolean }[] {
  return h.entries.map((e, index) => ({ index, kind: e.kind, summaryAr: e.summaryAr, at: e.at, isPresent: index === h.cursor, isSaved: index === h.savedIndex }));
}
