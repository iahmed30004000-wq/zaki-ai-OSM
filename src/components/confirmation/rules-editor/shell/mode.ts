import type { WorkspaceStorage } from '../pro/workspaces/model';

/**
 * THE EDITOR'S MODE «بسيط ⇄ محترف», PER USER (RE3a, RE4f; pure) — the browser's own preference, like the pro workspaces beside it (`pro/workspaces/model`, whose `WorkspaceStorage`
 * is the storage this takes: the screen passes `localStorage`). One string under one key; no database, no server. Reading never throws and never trusts.
 *
 * WHAT OPENS (RE4f, A8: simple first, pro on demand — the owner's decision): the STORED CHOICE ALWAYS WINS. With none stored, a viewer who may edit the rules (`rules_edit`) opens in «محترف» (once the pro
 * editor is wired) and everyone else — a supervisor who only reads — opens «بسيط». A stored `pro` for a viewer who may not edit is kept: it is the same screen, read-only (no edit affordance anywhere);
 * what is not allowed is a mode this build cannot enter, so `pro` while the pro editor is not wired reads as `simple`. A storage that refuses (full, private mode) reads `simple`: nothing is known of her
 * choice, and the safe screen is the one that never changes anything by a stray drag.
 */
export type EditorMode = 'simple' | 'pro';
/** `NONE`: nothing valid is stored (first visit, or a value this build does not know). `FAILED`: the storage refused. */
export type StoredMode = EditorMode | 'NONE' | 'FAILED';

export const EDITOR_MODE_STORAGE_KEY = 'zaki.rulesEditor.mode';
export const EDITOR_MODE_AR: Record<EditorMode, string> = { simple: 'بسيط', pro: 'محترف' };

export function storedEditorMode(storage: WorkspaceStorage, proWired: boolean): StoredMode {
  try {
    const value = storage.getItem(EDITOR_MODE_STORAGE_KEY);
    if (value === 'pro') return proWired ? 'pro' : 'simple';
    return value === 'simple' ? 'simple' : 'NONE';
  } catch {
    return 'FAILED';
  }
}

/** What opens when she has not chosen: «محترف» for a viewer who is known to edit, once wired; «بسيط» for everyone else, while it is not yet known, and ON A PHONE (the canvas is a desk tool — a phone opens the plain page; her stored choice still wins). */
export const defaultEditorMode = (canEdit: boolean | null, proWired: boolean, phone = false): EditorMode => (proWired && canEdit === true && !phone ? 'pro' : 'simple');

/** The mode a stored value and the viewer's rights make. */
export const modeOf = (stored: StoredMode, canEdit: boolean | null, proWired: boolean, phone = false): EditorMode => (stored === 'FAILED' ? 'simple' : stored === 'NONE' ? defaultEditorMode(canEdit, proWired, phone) : stored === 'pro' && !proWired ? 'simple' : stored);

export const readEditorMode = (storage: WorkspaceStorage, proWired: boolean, canEdit: boolean | null = null): EditorMode => modeOf(storedEditorMode(storage, proWired), canEdit, proWired);

/** False when the storage refused (full, private mode): the choice is simply not remembered. `pro` is never written while it is not wired. */
export function writeEditorMode(storage: WorkspaceStorage, mode: EditorMode, proWired: boolean): boolean {
  try {
    storage.setItem(EDITOR_MODE_STORAGE_KEY, proWired ? mode : 'simple');
    return true;
  } catch {
    return false;
  }
}
