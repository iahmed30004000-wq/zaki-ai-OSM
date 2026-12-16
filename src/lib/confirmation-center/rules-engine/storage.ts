import type { Prisma } from '@prisma/client';
import type { db } from '../../db';
import { parseVersionedDocument, versionAt, versionedAfterCancel, versionedAfterSave, type VersionedDocument } from '../../versioned-settings';
import { mergePending } from './conflicts';
import { applyChange, applyExperimentChange, type EngineChange, type ExperimentChange, type GuardContext } from './guard';
import { END_REASON_AR, EMPTY_ENGINE_DOCUMENT, validateEngineDocument, type BacklogRelease, type EndReason, type EngineDocument, type Rule } from './model';
import type { EngineConflict } from './conflicts';

type Client = Prisma.TransactionClient | typeof db;

/**
 * ═══════════════════════════════════════════════════════════════════════
 * WHERE THE ENGINE'S DATA LIVES (RE1d; lib only): `Company.settings.rulesEngine = { v: 1, stores: { [storeId]: <versioned document of an EngineDocument> } }`.
 *
 * A TOP-LEVEL KEY OF ITS OWN (PLAN D4), not a field of `confirmationCenter`: that store document is validated strictly, and one foreign key would make the whole
 * store unreadable. Same envelope as every other versioned setting (`versioned-settings.ts`): `current` / `effectiveAt` / `previous` (≤10) — a change with a future
 * `effectiveAt` is pending, the document in force is `previous[0]` until then, and «رجّع» to a version is a NEW version, never a rewind.
 *
 * Every write goes through `guard.applyChange` — an ERROR conflict refuses the change and nothing is written. Writes happen under the company's settings ROW LOCK
 * (the same `SELECT … FOR UPDATE` as `updateCompanySettings`), and they leave EVERY OTHER top-level key of the settings as it was. A value this build cannot read
 * is never written over (`EngineUnreadable`, like `CenterUnreadable`) and reads as OFF.
 *
 * THE ENGINE SWITCH (PLAN D5) is `enabled` inside the document. It is kept in EVERY version, so neither a pending change reaching its moment nor «رجّع» can turn
 * the engine on or off — only `setEngineSwitch` does, at once. The question «is it on?» is `rulesEngineOn` (`engine-switch.ts`).
 *
 * Nothing here knows a customer, a staff name or a clock: the instant is a parameter and `db` is injected.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const RULES_ENGINE_SETTINGS_KEY = 'rulesEngine';

export type EngineStoreDocument = VersionedDocument<EngineDocument>;

export interface StoredEngine {
  doc: EngineStoreDocument | null;
  /** Something is stored for this store and this build cannot read it. */
  unreadable: boolean;
}

export class EngineUnreadable extends Error {
  constructor() {
    super('rules engine: the stored value is not readable by this build');
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

const readDocument = (value: unknown): EngineDocument | null => {
  const checked = validateEngineDocument(value);
  return checked.ok ? checked.value : null;
};

/** The stored value of the whole key → one store's document. */
export function engineStoreOf(raw: unknown, storeId: string): StoredEngine {
  if (raw === undefined || raw === null) return { doc: null, unreadable: false };
  if (!isObject(raw) || raw.v !== 1 || !isObject(raw.stores)) return { doc: null, unreadable: true };
  if (!Object.prototype.hasOwnProperty.call(raw.stores, storeId)) return { doc: null, unreadable: false };
  const doc = parseVersionedDocument(raw.stores[storeId], readDocument);
  return { doc, unreadable: doc === null };
}

/** The document in force at `nowMs` and the one waiting for its moment. Nothing stored = the empty document: OFF, no rules. */
export function engineAt(doc: EngineStoreDocument | null, nowMs: number): { inForce: EngineDocument; pending: { document: EngineDocument; effectiveAt: string; byUserId: string | null } | null } {
  const at = versionAt(doc, nowMs, EMPTY_ENGINE_DOCUMENT);
  return { inForce: at.rule, pending: at.pending && { document: at.pending.rule, effectiveAt: at.pending.effectiveAt, byUserId: at.pending.byUserId } };
}

/**
 * THE DOCUMENT WITH ITS SWITCH SET — at once, in EVERY version it keeps. Not a rules save: no version is added. A store with nothing stored gets a document only to
 * be turned on, and none to be turned off.
 */
export function setEngineSwitch(doc: EngineStoreDocument | null, enabled: boolean, nowMs: number, byUserId: string | null): EngineStoreDocument | null {
  if (!doc) {
    if (!enabled) return null;
    const now = new Date(nowMs).toISOString();
    return { v: 1, current: { ...EMPTY_ENGINE_DOCUMENT, enabled: true }, effectiveAt: now, savedAt: now, byUserId, previous: [] };
  }
  const set = (d: EngineDocument): EngineDocument => ({ ...d, enabled });
  return { ...doc, current: set(doc.current), previous: doc.previous.map((p) => ({ ...p, rule: set(p.rule) })) };
}

/**
 * THE NEW EDITOR'S SWITCH SET (RE3a) — the same way: at once, in every version, no version added; moves only `editor.enabled`. A screen switch: nothing else in the document moves. A
 * store with nothing stored gets a document only to be turned on, and none to be turned off.
 */
export function setEditorSwitch(doc: EngineStoreDocument | null, enabled: boolean, nowMs: number, byUserId: string | null): EngineStoreDocument | null {
  if (!doc) {
    if (!enabled) return null;
    const now = new Date(nowMs).toISOString();
    return { v: 1, current: { ...EMPTY_ENGINE_DOCUMENT, editor: { enabled: true } }, effectiveAt: now, savedAt: now, byUserId, previous: [] };
  }
  const set = (d: EngineDocument): EngineDocument => ({ ...d, editor: { enabled } });
  return { ...doc, current: set(doc.current), previous: doc.previous.map((p) => ({ ...p, rule: set(p.rule) })) };
}

/**
 * THE WIN-BACK PULL SWITCH SET — the same way: at once, in every version, no version added (RE2b). Independent of the engine's own `enabled`. A store with nothing
 * stored gets a document only to be turned on, and none to be turned off.
 */
export function setWinbackPull(doc: EngineStoreDocument | null, pull: boolean, nowMs: number, byUserId: string | null): EngineStoreDocument | null {
  if (!doc) {
    if (!pull) return null;
    const now = new Date(nowMs).toISOString();
    return { v: 1, current: { ...EMPTY_ENGINE_DOCUMENT, winback: { pull: true } }, effectiveAt: now, savedAt: now, byUserId, previous: [] };
  }
  const set = (d: EngineDocument): EngineDocument => ({ ...d, winback: { ...d.winback, pull } });
  return { ...doc, current: set(doc.current), previous: doc.previous.map((p) => ({ ...p, rule: set(p.rule) })) };
}

/**
 * THE WIN-BACK RULES SWITCH SET (RE2c) — the same way: at once, in every version, no version added; moves only `winback.rulesOn` (`pull` is kept as it is, and is OFF
 * for a store that had none). A store with nothing stored gets a document only to be turned on, and none to be turned off.
 */
export function setWinbackRules(doc: EngineStoreDocument | null, rulesOn: boolean, nowMs: number, byUserId: string | null): EngineStoreDocument | null {
  if (!doc) {
    if (!rulesOn) return null;
    const now = new Date(nowMs).toISOString();
    return { v: 1, current: { ...EMPTY_ENGINE_DOCUMENT, winback: { pull: false, rulesOn: true } }, effectiveAt: now, savedAt: now, byUserId, previous: [] };
  }
  // Turning the rules OFF takes the shared pool (which needs them) OFF with them — no dormant switch that wakes up when the rules come back.
  const set = (d: EngineDocument): EngineDocument => ({
    ...d,
    winback: {
      ...d.winback,
      pull: d.winback?.pull ?? false,
      rulesOn,
      ...(!rulesOn && d.winback?.sharedPool !== undefined ? { sharedPool: false } : {}),
      // The backlog release (RE2e) needs the rules too: no dormant switch that wakes up with them. Its time and amount stay stored.
      ...(!rulesOn && d.winback?.release ? { release: { ...d.winback.release, enabled: false } } : {}),
    },
  });
  return { ...doc, current: set(doc.current), previous: doc.previous.map((p) => ({ ...p, rule: set(p.rule) })) };
}

/**
 * THE SHARED-POOL SWITCH SET (RE2d) — the same way: at once, in every version, no version added; moves only `winback.sharedPool` (`pull` and `rulesOn` are kept as they
 * are). A store with nothing stored gets a document only to be turned on, and none to be turned off.
 */
export function setWinbackSharedPool(doc: EngineStoreDocument | null, sharedPool: boolean, nowMs: number, byUserId: string | null): EngineStoreDocument | null {
  if (!doc) {
    if (!sharedPool) return null;
    const now = new Date(nowMs).toISOString();
    return { v: 1, current: { ...EMPTY_ENGINE_DOCUMENT, winback: { pull: false, sharedPool: true } }, effectiveAt: now, savedAt: now, byUserId, previous: [] };
  }
  const set = (d: EngineDocument): EngineDocument => ({ ...d, winback: { ...d.winback, pull: d.winback?.pull ?? false, sharedPool } });
  return { ...doc, current: set(doc.current), previous: doc.previous.map((p) => ({ ...p, rule: set(p.rule) })) };
}

/**
 * THE BACKLOG-RELEASE SETTING SET (RE2e) — the same way: at once, in every version, no version added; moves only `winback.release` (the other keys are kept). OFF keeps the stored
 * time and amount (`{ enabled: false }` flips one flag); ON brings both. A store with nothing stored gets a document only to be turned on.
 */
export function setWinbackRelease(doc: EngineStoreDocument | null, release: BacklogRelease, nowMs: number, byUserId: string | null): EngineStoreDocument | null {
  if (!doc) {
    if (!release.enabled) return null;
    const now = new Date(nowMs).toISOString();
    return { v: 1, current: { ...EMPTY_ENGINE_DOCUMENT, winback: { pull: false, release } }, effectiveAt: now, savedAt: now, byUserId, previous: [] };
  }
  const set = (d: EngineDocument): EngineDocument => ({ ...d, winback: { ...d.winback, pull: d.winback?.pull ?? false, release } });
  return { ...doc, current: set(doc.current), previous: doc.previous.map((p) => ({ ...p, rule: set(p.rule) })) };
}

// ───────────────────────── reading ─────────────────────────

async function readSettingsOf(client: Client, companyId: string): Promise<Record<string, unknown> | null> {
  const company = await client.company.findUnique({ where: { id: companyId }, select: { settings: true } });
  try {
    const parsed: unknown = company?.settings ? JSON.parse(company.settings) : {};
    return isObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function readEngineDocument(client: Client, companyId: string, storeId: string): Promise<StoredEngine> {
  const all = await readSettingsOf(client, companyId);
  if (!all) return { doc: null, unreadable: true };
  return engineStoreOf(all[RULES_ENGINE_SETTINGS_KEY], storeId);
}

/** What a reader acts on: the document in force now, and OFF when anything is unreadable. */
export async function readEngineNow(client: Client, companyId: string, storeId: string, nowMs: number): Promise<ReturnType<typeof engineAt> & { unreadable: boolean }> {
  const { doc, unreadable } = await readEngineDocument(client, companyId, storeId);
  return unreadable ? { inForce: EMPTY_ENGINE_DOCUMENT, pending: null, unreadable } : { ...engineAt(doc, nowMs), unreadable };
}

// ───────────────────────── writing, under the row lock ─────────────────────────

/** One store's change on the stored value of the whole key — the one rule both writers below go through. */
function changedKey(raw: unknown, storeId: string, next: (stored: EngineStoreDocument | null) => EngineStoreDocument | null): { written: boolean; raw: unknown } {
  const current = engineStoreOf(raw, storeId);
  if (current.unreadable) throw new EngineUnreadable();
  const out = next(current.doc);
  if (!out) return { written: false, raw };
  const stores = isObject(raw) && isObject(raw.stores) ? raw.stores : {};
  return { written: true, raw: { v: 1, stores: { ...stores, [storeId]: out } } };
}

/**
 * Change one store's document INSIDE THE CALLER'S TRANSACTION, after taking the company's settings row lock. `next` gets the document AS STORED NOW and answers the
 * new one, or null to write nothing. Throws `EngineUnreadable` rather than write over a value (or a settings text) it cannot read. Every other top-level key is
 * written back exactly as it was read.
 */
export async function changeStoreEngineIn(
  tx: Prisma.TransactionClient,
  companyId: string,
  storeId: string,
  next: (stored: EngineStoreDocument | null) => EngineStoreDocument | null
): Promise<{ written: boolean; doc: EngineStoreDocument | null }> {
  const rows = await tx.$queryRaw<{ settings: string | null }[]>`
    SELECT "settings" FROM "companies" WHERE "id" = ${companyId} FOR UPDATE`;
  let all: Record<string, unknown> = {};
  try {
    const parsed: unknown = rows[0]?.settings ? JSON.parse(rows[0].settings) : {};
    if (!isObject(parsed)) throw new EngineUnreadable();
    all = parsed;
  } catch {
    throw new EngineUnreadable();
  }
  const out = changedKey(all[RULES_ENGINE_SETTINGS_KEY], storeId, next);
  if (out.written) {
    all[RULES_ENGINE_SETTINGS_KEY] = out.raw;
    await tx.company.update({ where: { id: companyId }, data: { settings: JSON.stringify(all) } });
  }
  return { written: out.written, doc: engineStoreOf(out.raw, storeId).doc };
}

/** The same, in a transaction of its own — or in the caller's when `client` already is one. */
export function changeStoreEngine(
  client: Client,
  companyId: string,
  storeId: string,
  next: (stored: EngineStoreDocument | null) => EngineStoreDocument | null
): Promise<{ written: boolean; doc: EngineStoreDocument | null }> {
  if ('$transaction' in client) return client.$transaction((tx) => changeStoreEngineIn(tx, companyId, storeId, next));
  return changeStoreEngineIn(client, companyId, storeId, next);
}

// ───────────────────────── save, revert ─────────────────────────

/** «هلق», or «من بداية الدوام الجاي» (the caller, which knows the country's window, says when that is). */
export type EngineWhen = 'NOW' | 'NEXT_WORK_START';

export interface EngineScope {
  companyId: string;
  storeId: string;
}
export interface EngineSaveEnv {
  now: Date;
  /** The start of the next work window of the store's country. Not after `now` = the same as «هلق». */
  nextWorkStart: Date;
  byUserId: string | null;
  /** The desk and the base the guard judges against; the instant is set here, per save. */
  context: Omit<GuardContext, 'instant'>;
}

export type EngineSaveResult =
  | { ok: true; doc: EngineStoreDocument; effectiveAt: string; warnings: EngineConflict[] }
  | { ok: false; reason: 'CONFLICT'; conflicts: EngineConflict[] }
  | { ok: false; reason: 'NO_SUCH_VERSION' }
  | { ok: false; reason: 'SAVED_SINCE' };

/**
 * WHAT THE EDITOR READ (D-11, option ب · F-15 · A-034): the `savedAt` of the stored document when the page opened (`null` = nothing was stored then). A save or a revert that
 * carries it is REFUSED — nothing written — when somebody saved the rules after that read; one that does not carry it (`undefined`) is judged as before, last save wins.
 */
export type EngineRead = { savedAt: string | null } | undefined;

/**
 * Did somebody save the rules since `read`? `savedAt` moves with every rules save, revert, cancel and experiment (`versionedAfterSave` / `versionedAfterCancel`) and never with a
 * switch or an end written in place. A store read with NOTHING stored stays «not saved since» while the stored document has no `previous`: a switch made it (so flipping a switch
 * beside an open editor never refuses her save), or a first save was made pending and then cancelled — which leaves the empty document again, so nothing of anybody's is lost.
 * Every other save leaves at least one `previous`.
 */
export function savedSince(stored: EngineStoreDocument | null, read: EngineRead): boolean {
  if (read === undefined) return false;
  if (!stored) return read.savedAt !== null;
  if (read.savedAt === null) return stored.previous.length > 0;
  return stored.savedAt !== read.savedAt;
}

const effectiveOf = (when: EngineWhen, env: EngineSaveEnv): Date => (when === 'NEXT_WORK_START' && env.nextWorkStart.getTime() > env.now.getTime() ? env.nextWorkStart : env.now);

/**
 * Save a change from `when`. The change is made on the LATEST version (the pending one when there is one, so two edits stack) and judged by `applyChange` AT THE
 * MOMENT IT WILL BE IN FORCE — a pending document is judged as it will stand then, a «هلق» one now. An ERROR refuses it and nothing is written. The switch stays
 * as the store has it. A saved change replaces a waiting one; the version in force becomes the newest of `previous`.
 */
export async function saveEngine(client: Client, scope: EngineScope, change: EngineChange, when: EngineWhen, env: EngineSaveEnv, read?: EngineRead): Promise<EngineSaveResult> {
  return writeEngine(client, scope, env, when, read, (latest, instant) => {
    const result = applyChange({ document: latest, context: { ...env.context, instant } }, ownedKept(lifeKept(change, latest, instant), latest));
    return result.ok ? { ok: true, document: mergePending(result.state), warnings: result.warnings } : { ok: false, conflicts: result.conflicts };
  });
}

/**
 * «رجّع»: with no `version` and a change waiting — cancel the waiting change (the version in force stays, from now on; never refused). Otherwise restore `previous[version]`
 * (0 = the newest) as a NEW version from `when`; the restored document must be clean altogether, or it is refused.
 */
export async function revertEngine(client: Client, scope: EngineScope, request: { version?: number; when: EngineWhen; confirmProtected?: boolean }, env: EngineSaveEnv, read?: EngineRead): Promise<EngineSaveResult> {
  const nowMs = env.now.getTime();
  if (request.version === undefined) {
    const cancelled: { doc: EngineStoreDocument | null; since: boolean } = { doc: null, since: false };
    await changeStoreEngine(client, scope.companyId, scope.storeId, (stored) => {
      // The version numbers and the waiting change she sees are those of her read: after somebody else's save they name other documents.
      if (savedSince(stored, read)) {
        cancelled.since = true;
        return null;
      }
      return (cancelled.doc = versionedAfterCancel(stored, nowMs, EMPTY_ENGINE_DOCUMENT));
    });
    if (cancelled.since) return { ok: false, reason: 'SAVED_SINCE' };
    if (cancelled.doc) return { ok: true, doc: cancelled.doc, effectiveAt: cancelled.doc.effectiveAt, warnings: [] };
  }
  return writeEngine(client, scope, env, request.when, read, (latest, instant, stored) => {
    const target = stored?.previous[request.version ?? 0];
    if (!target) return { ok: false, missing: true };
    const restored: EngineChange = { kind: 'RESTORE', document: { ...target.rule, enabled: latest.enabled }, ...(request.confirmProtected && { confirmProtected: true }) };
    const result = applyChange({ document: latest, context: { ...env.context, instant } }, ownedKept(restored, latest));
    return result.ok ? { ok: true, document: mergePending(result.state), warnings: result.warnings } : { ok: false, conflicts: result.conflicts };
  });
}

/**
 * WHAT A SAVE OF THE WHOLE DRAFT DOES NOT OWN (F-15 · A-032 · A-033 · A-034). The editor's draft was read once, when the page opened; «احفظ» sends all of it back as a `RESTORE`.
 * Three things in the document are written by other doors and never by that save, so they are carried from the version this save is made on, exactly as `enabled` is:
 *  · the win-back switches and settings (`winback`) and the editor's switch (`editor`) — only the switch doors move them (`confirmation.mode_switch`, an audit row of their own);
 *  · the experiments' records, the dated rules each one generated and those rules' assignments — only the experiments door writes them.
 * A draft that was read before a switch was flipped or an experiment started or cancelled therefore cannot put it back. Every other part of the draft is hers and goes through as sent.
 * One function for the save, the revert and the check, so «افحص» judges the document «احفظ» will write.
 */
export function ownedKept(change: EngineChange, latest: EngineDocument): EngineChange {
  if (change.kind !== 'RESTORE') return change;
  const draft = change.document;
  const rest: EngineDocument = { ...draft };
  delete rest.winback;
  delete rest.editor;
  delete rest.experiments;
  const arms = (list: EngineDocument['experiments']): string[] => (list ?? []).flatMap((x) => [...x.armRuleIds.a, ...x.armRuleIds.b]);
  // Only the STORED experiments say which rules are generated: a draft's own claim about an experiment never takes an ordinary rule out of the document.
  const generated = new Set(arms(latest.experiments));
  const document: EngineDocument = {
    ...rest,
    rules: [...draft.rules.filter((r) => !generated.has(r.id)), ...latest.rules.filter((r) => generated.has(r.id))],
    assignments: [...draft.assignments.filter((a) => !generated.has(a.ruleId)), ...latest.assignments.filter((a) => generated.has(a.ruleId))],
    ...(latest.winback === undefined ? {} : { winback: latest.winback }),
    ...(latest.editor === undefined ? {} : { editor: latest.editor }),
    ...(latest.experiments === undefined ? {} : { experiments: latest.experiments }),
  };
  return { ...change, document };
}

/**
 * A saved one-off keeps its life (RE2f): the instant it came into force is stamped on it the first time (a duration counts from it), and a re-save by the editor, which
 * does not carry those fields, neither restarts its clock nor revives one that ended — only «استعمليها تاني» makes a fresh rule.
 */
function lifeKept(change: EngineChange, latest: EngineDocument, instant: Date): EngineChange {
  const keep = (rule: Rule): Rule => {
    if (!rule.oneOff) return rule;
    const was = latest.rules.find((r) => r.id === rule.id);
    const carried = was?.oneOff ? { startedAt: was.startedAt, endedAt: was.endedAt, endReason: was.endReason } : {};
    const kept: Rule = { ...rule, startedAt: rule.startedAt ?? carried.startedAt ?? instant.toISOString() };
    if (rule.endedAt === undefined && carried.endedAt !== undefined) Object.assign(kept, { endedAt: carried.endedAt, endReason: carried.endReason });
    return kept;
  };
  // The editor saves its whole draft as a `RESTORE`: a one-off authored there is stamped the same way a `SAVE_RULE` one is.
  if (change.kind === 'RESTORE') return { ...change, document: { ...change.document, rules: change.document.rules.map(keep) } };
  return change.kind === 'SAVE_RULE' ? { ...change, rule: keep(change.rule) } : change;
}

type Judged = { ok: true; document: EngineDocument; warnings: EngineConflict[] } | { ok: false; conflicts: EngineConflict[] } | { ok: false; missing: true };

async function writeEngine(
  client: Client,
  scope: EngineScope,
  env: EngineSaveEnv,
  when: EngineWhen,
  read: EngineRead,
  judge: (latest: EngineDocument, instant: Date, stored: EngineStoreDocument | null) => Judged
): Promise<EngineSaveResult> {
  const effective = effectiveOf(when, env);
  const box: { outcome: EngineSaveResult | null } = { outcome: null };
  await changeStoreEngine(client, scope.companyId, scope.storeId, (stored) => {
    // Under the row lock, on the document as stored NOW: a draft read before somebody else's save is refused, never written over theirs.
    if (savedSince(stored, read)) {
      box.outcome = { ok: false, reason: 'SAVED_SINCE' };
      return null;
    }
    const latest = stored?.current ?? EMPTY_ENGINE_DOCUMENT;
    const judged = judge(latest, effective, stored);
    if (!judged.ok) {
      box.outcome = 'missing' in judged ? { ok: false, reason: 'NO_SUCH_VERSION' } : { ok: false, reason: 'CONFLICT', conflicts: judged.conflicts };
      return null;
    }
    const doc = versionedAfterSave(stored, { rule: { ...judged.document, enabled: latest.enabled }, effectiveAt: effective, byUserId: env.byUserId }, env.now.getTime(), EMPTY_ENGINE_DOCUMENT);
    box.outcome = { ok: true, doc, effectiveAt: doc.effectiveAt, warnings: judged.warnings };
    return doc;
  });
  return box.outcome ?? { ok: false, reason: 'NO_SUCH_VERSION' };
}

// ───────────────────────── experiments (RE5c) ─────────────────────────

/**
 * Start or cancel an experiment: ONE judgement for the record and all its generated rules (all in, or none), from now — the generated rules are dated, so «now» is always right. A new version, like any save.
 * `read` as in `saveEngine` (D-11): the editor's card sends the `savedAt` its page read, so the experiment is refused under the row lock when somebody saved since — and on success the editor takes
 * the new `savedAt` as its own, because nothing else landed in between.
 */
export async function saveExperiment(client: Client, scope: EngineScope, change: ExperimentChange, env: EngineSaveEnv, read?: EngineRead): Promise<EngineSaveResult> {
  return writeEngine(client, scope, env, 'NOW', read, (latest, instant) => {
    const result = applyExperimentChange({ document: latest, context: { ...env.context, instant } }, change);
    return result.ok ? { ok: true, document: mergePending(result.state), warnings: result.warnings } : { ok: false, conflicts: result.conflicts };
  });
}

export interface ExperimentEnded {
  experimentId: string;
  nameAr: string;
}
export type ExperimentEndsResult = { ended: ExperimentEnded[]; before: EngineDocument | null; after: EngineDocument | null; refused: EngineConflict[] };

const experimentsEndedIn = (doc: EngineDocument, ids: ReadonlySet<string>, endedAt: string): EngineDocument =>
  doc.experiments === undefined ? doc : { ...doc, experiments: doc.experiments.map((e) => (e.status === 'RUNNING' && ids.has(e.id) ? { ...e, status: 'ENDED' as const, endedAt } : e)) };

/**
 * MARK EXPERIMENTS ENDED (RE5c) — the ends job's write, the way `endOneOffs` writes a one-off's end: under the company's row lock the document in force is read again (a second caller finds
 * it already ENDED and writes nothing), each end is judged by the guard, and the status is written in place into EVERY version — no version added. Only the RECORD changes: the generated dated
 * rules ended by themselves, at their last day, and the pull never needed this to go back to the base.
 */
export async function endExperiments(client: Client, scope: EngineScope, ids: readonly string[], env: { now: Date; context: Omit<GuardContext, 'instant'> }): Promise<ExperimentEndsResult> {
  const result: ExperimentEndsResult = { ended: [], before: null, after: null, refused: [] };
  const endedAt = env.now.toISOString();
  await changeStoreEngine(client, scope.companyId, scope.storeId, (stored) => {
    if (!stored) return null;
    const inForce = engineAt(stored, env.now.getTime()).inForce;
    const marks = new Set<string>();
    for (const experiment of inForce.experiments ?? []) {
      if (experiment.status !== 'RUNNING' || !ids.includes(experiment.id)) continue;
      const judged = applyExperimentChange({ document: inForce, context: { ...env.context, instant: env.now } }, { kind: 'STOP_EXPERIMENT', experimentId: experiment.id, status: 'ENDED', at: endedAt });
      if (!judged.ok) {
        result.refused.push(...judged.conflicts);
        continue;
      }
      marks.add(experiment.id);
      result.ended.push({ experimentId: experiment.id, nameAr: experiment.nameAr });
    }
    if (marks.size === 0) return null;
    result.before = inForce;
    const next: EngineStoreDocument = { ...stored, current: experimentsEndedIn(stored.current, marks, endedAt), previous: stored.previous.map((p) => ({ ...p, rule: experimentsEndedIn(p.rule, marks, endedAt) })) };
    result.after = engineAt(next, env.now.getTime()).inForce;
    return next;
  });
  return result;
}

// ───────────────────────── ending a one-off ─────────────────────────

export interface OneOffEnd {
  ruleId: string;
  reason: EndReason;
}
export interface OneOffEnded {
  ruleId: string;
  nameAr: string;
  reason: EndReason;
}
export type OneOffEndsResult = { ended: OneOffEnded[]; before: EngineDocument | null; after: EngineDocument | null; refused: EngineConflict[] };

/** The same rule in every version the store keeps: a one-off that ended is ended in its history too, so «رجّع» can never bring it back to life. */
function endedIn(doc: EngineDocument, ends: ReadonlyMap<string, EndReason>, endedAt: string): EngineDocument {
  return { ...doc, rules: doc.rules.map((r) => (r.oneOff && r.endedAt === undefined && ends.has(r.id) ? { ...r, endedAt, endReason: ends.get(r.id) } : r)) };
}

/**
 * PERSIST THE END of one-offs (RE2f): the ends job's tick and «خلّصها هلق» both come here. Under the company's settings row lock the document IN FORCE is read again
 * (so a second caller finds the rule already ended and writes nothing), every end is judged by `applyChange` as an `EDIT_RULE` — ending returns the base, so the
 * checker must never refuse it; a refusal comes back in `refused` and that rule is left alone — and the flag is written in place into EVERY version of the store's
 * document. No version is added (an end is a fact about the rule, not an edit of it), the engine switch and every other key stay as they were.
 */
export async function endOneOffs(client: Client, scope: EngineScope, ends: readonly OneOffEnd[], env: { now: Date; context: Omit<GuardContext, 'instant'> }): Promise<OneOffEndsResult> {
  const result: OneOffEndsResult = { ended: [], before: null, after: null, refused: [] };
  const endedAt = env.now.toISOString();
  await changeStoreEngine(client, scope.companyId, scope.storeId, (stored) => {
    if (!stored) return null;
    const inForce = engineAt(stored, env.now.getTime()).inForce;
    const marks = new Map<string, EndReason>();
    for (const end of ends) {
      const rule = inForce.rules.find((r) => r.id === end.ruleId);
      if (!rule || !rule.oneOff || rule.endedAt !== undefined) continue;
      const judged = applyChange({ document: inForce, context: { ...env.context, instant: env.now } }, { kind: 'EDIT_RULE', ruleId: rule.id, patch: { endedAt, endReason: end.reason } });
      if (!judged.ok) {
        result.refused.push(...judged.conflicts);
        continue;
      }
      marks.set(rule.id, end.reason);
      result.ended.push({ ruleId: rule.id, nameAr: rule.nameAr, reason: end.reason });
    }
    if (marks.size === 0) return null;
    result.before = inForce;
    const next: EngineStoreDocument = { ...stored, current: endedIn(stored.current, marks, endedAt), previous: stored.previous.map((p) => ({ ...p, rule: endedIn(p.rule, marks, endedAt) })) };
    result.after = engineAt(next, env.now.getTime()).inForce;
    return next;
  });
  return result;
}

// ───────────────────────── audit lines ─────────────────────────

const countAr = (n: number, one: string, two: string, many: string): string => (n === 1 ? one : n === 2 ? two : `${n} ${many}`);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const plain = (r: Rule): Rule => ({ ...r, nameAr: '', enabled: true, locked: false, startedAt: undefined, endedAt: undefined, endReason: undefined });

/** What happened to a one-off's life between two versions of it — one sentence, or none. */
function lifeSentence(prior: Rule, r: Rule): string | null {
  if (prior.endedAt === undefined && r.endedAt !== undefined) return `انتهت القاعدة العابرة «${r.nameAr}»: ${END_REASON_AR[r.endReason ?? 'MANUAL']}`;
  if (prior.oneOff && !r.oneOff) return `صارت القاعدة «${r.nameAr}» دايمة`;
  if (prior.oneOff && r.oneOff && prior.endedAt === undefined && !same(prior.end, r.end) && same({ ...prior, end: null, limits: {} }, { ...r, end: null, limits: {} })) return `اتمدّدت القاعدة العابرة «${r.nameAr}»`;
  return null;
}

/**
 * WHAT CHANGED, in Arabic sentences, for the audit line the rules door writes. Pure. It names rules by their own names and people by COUNT only: a rule holds no
 * person, and nothing of a customer exists in the document to name.
 */
export function describeChange(before: EngineDocument | null, after: EngineDocument): string[] {
  const was = before ?? EMPTY_ENGINE_DOCUMENT;
  const out: string[] = [];
  if (was.enabled !== after.enabled) out.push(after.enabled ? 'اشتغل المحرك الجديد' : 'انطفى المحرك الجديد');
  const old = new Map(was.rules.map((r) => [r.id, r]));
  const now = new Map(after.rules.map((r) => [r.id, r]));
  // An experiment's generated dated rules are told as ONE line about the experiment, not as a rule each.
  const generated = new Set((after.experiments ?? []).flatMap((e) => [...e.armRuleIds.a, ...e.armRuleIds.b]));
  const oldExperiments = new Map((was.experiments ?? []).map((e) => [e.id, e]));
  for (const e of after.experiments ?? []) {
    const prior = oldExperiments.get(e.id);
    if (!prior) out.push(`بدأت التجربة «${e.nameAr}»: ${e.days} يوم من ${e.startDate}، بالتناوب بين قاعدتين`);
    else if (prior.status !== e.status) out.push(e.status === 'CANCELLED' ? `انلغت التجربة «${e.nameAr}» وانطفت قواعدها` : `انتهت التجربة «${e.nameAr}»`);
  }
  for (const r of after.rules) {
    if (generated.has(r.id)) continue;
    const prior = old.get(r.id);
    if (!prior) out.push(`انضافت القاعدة «${r.nameAr}»${r.oneOff ? ' (عابرة)' : ''}`);
    else if (!same(prior, r)) {
      if (prior.nameAr !== r.nameAr) out.push(`انغيّر اسم القاعدة «${prior.nameAr}» لـ«${r.nameAr}»`);
      if (prior.enabled !== r.enabled) out.push(`${r.enabled ? 'اشتغلت' : 'انطفت'} القاعدة «${r.nameAr}»`);
      if (prior.locked !== r.locked) out.push(`${r.locked ? 'انقفلت' : 'انفتحت'} القاعدة «${r.nameAr}»`);
      const life = lifeSentence(prior, r);
      if (life) out.push(life);
      else if (!same(plain(prior), plain(r))) out.push(`انعدّلت القاعدة «${r.nameAr}»`);
    }
  }
  for (const r of was.rules) if (!now.has(r.id)) out.push(`انحذفت القاعدة «${r.nameAr}»`);
  const people = (d: EngineDocument, ruleId: string): string => {
    const a = d.assignments.find((x) => x.ruleId === ruleId);
    return JSON.stringify([a?.userIds ?? [], a?.roleIds ?? []]);
  };
  for (const r of after.rules) {
    if (!old.has(r.id) || people(was, r.id) === people(after, r.id)) continue;
    const a = after.assignments.find((x) => x.ruleId === r.id);
    const users = a?.userIds.length ?? 0;
    const roles = a?.roleIds.length ?? 0;
    out.push(`تغيّر تعيين القاعدة «${r.nameAr}»: ${countAr(users, 'موظفة وحدة', 'موظفتين', 'موظفات')} و${countAr(roles, 'دور واحد', 'دورين', 'أدوار')}`);
  }
  const oldPlans = new Map(was.plans.map((p) => [p.id, p]));
  for (const p of after.plans) {
    const prior = oldPlans.get(p.id);
    if (!prior) out.push(`انضافت الخطة «${p.nameAr}»`);
    else if (prior.enabled !== p.enabled) out.push(`${p.enabled ? 'اشتغلت' : 'انطفت'} الخطة «${p.nameAr}»`);
    else if (!same(prior.ruleIds, p.ruleIds)) out.push(`انغيّر ترتيب أو محتوى الخطة «${p.nameAr}»`);
  }
  const kept = new Set(after.plans.map((p) => p.id));
  for (const p of was.plans) if (!kept.has(p.id)) out.push(`انحذفت الخطة «${p.nameAr}»`);
  const rel = (d: EngineDocument) => d.winback?.release;
  if (!same(rel(was), rel(after))) {
    const r = rel(after);
    out.push(r ? `${r.enabled ? 'اشتغل' : 'انطفى'} نزول المتراكم تلقائي: الساعة ${r.time}، لحد ${r.max} طلب باليوم، ${r.order === 'NEWEST' ? 'الأحدث أول' : 'الأقدم أول'}` : 'انشال نزول المتراكم تلقائي');
  }
  return out;
}
