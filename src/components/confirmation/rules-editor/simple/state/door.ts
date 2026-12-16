import { apiJson } from '@/lib/api-client';
import type { EngineConflict } from '@/lib/confirmation-center/rules-engine/conflicts';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import type { OneOffEdit } from '@/lib/confirmation-center/rules-engine/oneoff';
import type { CheckAnswer, EngineAnswer, SaveWhen } from './types';

/**
 * THE CLIENT OF THE ENGINE'S DOOR (RE3c1) — four calls, each a plain `apiJson`. The editor's draft is always a WHOLE document, so a save and a check are a `RESTORE` of it: the server judges it
 * (`applyChange`) against the real desk, and nothing here judges anything.
 */
export const ENGINE_DOOR = '/api/settings/confirmation-center/rules-engine';

const send = (body: unknown, method: 'PUT' | 'POST') => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const readEngine = (): Promise<EngineAnswer> => apiJson<EngineAnswer>(ENGINE_DOOR);
/**
 * `storeId`: the store the draft was READ from (the snapshot's). Sent with every write and check so the door can refuse when the browser's store is another now (F-08 · A-123, 409 `STORE_MOVED`); absent = today.
 */
/**
 * `savedAt`: the `savedAt` of the snapshot the draft was READ from (`null` = nothing was stored). Sent with a save and a revert so the door refuses — 409 `SAVED_SINCE`, nothing written —
 * when somebody saved the rules since (D-11, option ب); absent = last save wins, as before.
 */
const readAt = (savedAt: string | null | undefined) => (savedAt === undefined ? {} : { savedAt });

export const checkEngine = (document: EngineDocument, when: SaveWhen, storeId?: string): Promise<CheckAnswer> => apiJson<CheckAnswer>(ENGINE_DOOR, send({ ...(storeId ? { storeId } : {}), action: 'check', change: { kind: 'RESTORE', document }, when }, 'POST'));
export const saveEngine = (document: EngineDocument, when: SaveWhen, storeId?: string, savedAt?: string | null): Promise<EngineAnswer> =>
  apiJson<EngineAnswer>(ENGINE_DOOR, send({ ...(storeId ? { storeId } : {}), change: { kind: 'RESTORE', document }, when, ...readAt(savedAt) }, 'PUT'));
/** The one-off's buttons (RE2f): «مدّدها» · «خلّصها هلق» · «خليها دايمة» · «استعمليها تاني» — typed edits of the same PUT, acting at once on what is stored (so never with an unsaved draft). A refusal throws the door's own sentence. */
export const pressOneOff = (edit: OneOffEdit, storeId?: string): Promise<EngineAnswer> => apiJson<EngineAnswer>(ENGINE_DOOR, send({ ...(storeId ? { storeId } : {}), change: edit }, 'PUT'));
/** No `version`: cancel the pending change. A `version`: bring that version back as a NEW one (the engine's own switch is never moved by it). */
export const revertEngine = (version?: number, storeId?: string, savedAt?: string | null): Promise<EngineAnswer> =>
  apiJson<EngineAnswer>(ENGINE_DOOR, send({ ...(storeId ? { storeId } : {}), action: 'revert', ...(version === undefined ? {} : { version }), when: 'NOW', ...readAt(savedAt) }, 'POST'));

/** The conflicts a refusal carried (the door's 409 `RULE_CONFLICTS`), when it did. */
export function conflictsOfRefusal(error: unknown): EngineConflict[] | null {
  const list = (error as { data?: { conflicts?: unknown } } | null)?.data?.conflicts;
  return Array.isArray(list) ? (list as EngineConflict[]) : null;
}
/** The door said somebody saved the rules after this page read them (409 `SAVED_SINCE`): nothing was written. */
export const savedSinceRefusal = (error: unknown): boolean => (error as { data?: { code?: unknown } } | null)?.data?.code === 'SAVED_SINCE';
export const messageOf = (error: unknown, fallback: string): string => (error instanceof Error && error.message ? error.message : fallback);
