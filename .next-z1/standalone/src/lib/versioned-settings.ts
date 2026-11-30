/**
 * A SETTING WITH A START MOMENT AND A WAY BACK — the document «أرقام القاعدة» has used since request Q3a, lifted out of `confirmation-rule-settings.ts` so the
 * per-store confirmation-centre settings use the same one instead of a second copy. Pure: no database, no clock.
 *
 *   { v: 1, current, effectiveAt, savedAt, byUserId, previous: [{ rule, replacedAt, byUserId }] }
 *
 * `current` is the last value saved and `effectiveAt` the moment it starts; BEFORE that moment the value in force is `previous[0].rule` (a «pending» change), after
 * it `current`. At most `KEEP_VERSIONS` previous versions are kept. `base` is what is in force when nothing was ever saved — and what the first save keeps as the
 * oldest version, so «رجّع» can always go back to it. The field is called `rule` in every document, the stored ones included.
 */

export interface PreviousOf<T> {
  rule: T;
  replacedAt: string;
  byUserId: string | null;
}

export interface VersionedDocument<T> {
  v: 1;
  current: T;
  effectiveAt: string;
  savedAt: string;
  byUserId: string | null;
  previous: PreviousOf<T>[];
}

/** How many previous versions a document keeps. */
export const KEEP_VERSIONS = 10;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isMoment = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(new Date(v).getTime());
const isAuthor = (v: unknown): v is string | null => v === null || typeof v === 'string';

/** A stored value as a document — or null when it is not EXACTLY a valid one (a single bad version makes the whole value unreadable: nothing is half-read). */
export function parseVersionedDocument<T>(raw: unknown, read: (value: unknown) => T | null): VersionedDocument<T> | null {
  if (!isObject(raw) || raw.v !== 1 || !isMoment(raw.effectiveAt) || !isMoment(raw.savedAt) || !isAuthor(raw.byUserId)) return null;
  const current = read(raw.current);
  if (current === null || !Array.isArray(raw.previous) || raw.previous.length > KEEP_VERSIONS) return null;
  const previous: PreviousOf<T>[] = [];
  for (const p of raw.previous) {
    if (!isObject(p) || !isMoment(p.replacedAt) || !isAuthor(p.byUserId)) return null;
    const rule = read(p.rule);
    if (rule === null) return null;
    previous.push({ rule, replacedAt: p.replacedAt, byUserId: p.byUserId });
  }
  return { v: 1, current, effectiveAt: raw.effectiveAt, savedAt: raw.savedAt, byUserId: raw.byUserId, previous };
}

/** The value in force at `nowMs`, and the pending change if one waits for its moment. No document = `base`, nothing pending. */
export function versionAt<T>(doc: VersionedDocument<T> | null, nowMs: number, base: T): { rule: T; pending: { rule: T; effectiveAt: string; byUserId: string | null } | null } {
  if (!doc) return { rule: base, pending: null };
  if (nowMs >= new Date(doc.effectiveAt).getTime()) return { rule: doc.current, pending: null };
  return { rule: doc.previous[0]?.rule ?? base, pending: { rule: doc.current, effectiveAt: doc.effectiveAt, byUserId: doc.byUserId } };
}

/**
 * THE DOCUMENT AFTER A SAVE of `rule` from `effectiveAt` by `byUserId`, decided at `nowMs` on the document as it is stored at that moment (the door calls it under
 * the row lock). A pending change is replaced; a value in force becomes the newest previous version; the one past `KEEP_VERSIONS` drops off.
 */
export function versionedAfterSave<T>(
  doc: VersionedDocument<T> | null,
  change: { rule: T; effectiveAt: Date; byUserId: string | null },
  nowMs: number,
  base: T
): VersionedDocument<T> {
  const effectiveAt = change.effectiveAt.toISOString();
  let previous: PreviousOf<T>[];
  if (!doc) {
    previous = [{ rule: base, replacedAt: effectiveAt, byUserId: null }];
  } else if (nowMs < new Date(doc.effectiveAt).getTime()) {
    previous = doc.previous.map((p, i) => (i === 0 ? { ...p, replacedAt: effectiveAt } : p));
  } else {
    previous = [{ rule: doc.current, replacedAt: effectiveAt, byUserId: doc.byUserId }, ...doc.previous].slice(0, KEEP_VERSIONS);
  }
  return { v: 1, current: change.rule, effectiveAt, savedAt: new Date(nowMs).toISOString(), byUserId: change.byUserId, previous };
}

/** THE DOCUMENT AFTER «إلغاء التعديل المعلّق»: the value in force stays, from now on, and the pending one is gone. Null when nothing is pending. */
export function versionedAfterCancel<T>(doc: VersionedDocument<T> | null, nowMs: number, base: T): VersionedDocument<T> | null {
  if (!doc || nowMs >= new Date(doc.effectiveAt).getTime()) return null;
  const [inForce, ...older] = doc.previous;
  const now = new Date(nowMs).toISOString();
  return { v: 1, current: inForce?.rule ?? base, effectiveAt: now, savedAt: now, byUserId: inForce?.byUserId ?? null, previous: older };
}
