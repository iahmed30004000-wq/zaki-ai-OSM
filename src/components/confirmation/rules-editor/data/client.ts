import { badAnswerFailure, failureOf, offlineFailure, type Failure } from './errors';
import type { FieldOptions, LibraryAnswer, OptionsAnswer } from './types';

/**
 * THE TYPED CLIENT OF THE EDITOR'S TWO READ DOORS (RE3b). Reads only: no body, no write verb, never cached. It never throws — a door that does not answer, a refusal, an answer
 * of the wrong shape and a network that is down are all a `Loaded` with `ok: false` and a `Failure` whose sentence is ready for the screen (`errors.ts`).
 */
export type Loaded<T> = { ok: true; data: T } | { ok: false; failure: Failure };

export const LIBRARY_URL = '/api/confirmation/rules-editor/library';
export const OPTIONS_URL = '/api/confirmation/rules-editor/options';

type Fetcher = typeof fetch;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === 'string';
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const allObjects = (v: unknown): v is Record<string, unknown>[] => Array.isArray(v) && v.every(isObject);

function isLibrary(v: unknown): v is LibraryAnswer {
  if (!isObject(v) || !isString(v.storeId)) return false;
  const { engine, editor, access } = v;
  if (!isObject(engine) || !isBool(engine.enabled) || !(engine.pending === null || (isObject(engine.pending) && isString(engine.pending.effectiveAt)))) return false;
  if (!isObject(editor) || !isBool(editor.simple) || !isBool(editor.pro)) return false;
  if (!isObject(access) || !isBool(access.canEdit) || !isBool(access.readOnly) || !isBool(access.canReadPeople)) return false;
  if (!allObjects(v.rules) || !v.rules.every((r) => isString(r.id) && isString(r.nameAr))) return false;
  if (!allObjects(v.plans) || !v.plans.every((p) => isString(p.id) && Array.isArray(p.ruleIds))) return false;
  return (
    allObjects(v.assignments) &&
    v.assignments.every(
      (a) =>
        isString(a.id) &&
        isString(a.ruleId) &&
        Array.isArray(a.roleIds) &&
        Array.isArray(a.people) &&
        a.people.every((p) => isObject(p) && isString(p.id) && (p.seat === null || typeof p.seat === 'number'))
    )
  );
}

function isOptions(v: unknown): v is OptionsAnswer {
  if (!isObject(v) || !isString(v.storeId) || !allObjects(v.fields)) return false;
  return v.fields.every((f) => isString(f.key) && isString(f.labelAr) && (f.source === 'FIXED' || f.source === 'LIVE') && Array.isArray(f.options) && f.options.every((o) => isObject(o) && isString(o.value) && isString(o.labelAr)));
}

async function load<T>(url: string, fetcher: Fetcher, isShape: (v: unknown) => v is T): Promise<Loaded<T>> {
  let res: Response;
  try {
    res = await fetcher(url, { method: 'GET', cache: 'no-store' });
  } catch {
    return { ok: false, failure: offlineFailure() };
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) return { ok: false, failure: failureOf(res.status, body) };
  return isShape(body) ? { ok: true, data: body } : { ok: false, failure: badAnswerFailure(res.status) };
}

/** The rules library of this store: named rules, plans, assignments — people as opaque ids and seat numbers. */
export const readLibrary = (fetcher: Fetcher = fetch): Promise<Loaded<LibraryAnswer>> => load(LIBRARY_URL, fetcher, isLibrary);

/** The live values of the wired fields that have a list (sources, products, offers, governorates, roles, fixed lists). */
export const readOptions = (fetcher: Fetcher = fetch): Promise<Loaded<OptionsAnswer>> => load(OPTIONS_URL, fetcher, isOptions);

/** The list of one field, or `undefined` when the door did not list it (it is not wired, or has no list). */
export const optionsOf = (answer: OptionsAnswer, key: string): FieldOptions | undefined => answer.fields.find((f) => f.key === key);
