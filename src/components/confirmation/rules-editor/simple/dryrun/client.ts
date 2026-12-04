import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import { badAnswerFailure, failureOf, offlineFailure } from '../../data/errors';
import type { Loaded } from '../../data/client';
import type { DryRunAnswer } from './types';

/**
 * THE CLIENT OF THE DRY-RUN DOOR (RE5a2). One POST, never cached, never throws: a refusal (the door's own Arabic sentence — a timeout, too many, nothing to compare), an answer of the wrong shape and a network that
 * is down are a `Loaded` with `ok: false` and the sentence for the screen. The draft is sent as it is; it is NOT saved by this call.
 */
export const DRY_RUN_URL = '/api/settings/confirmation-center/rules-engine/dry-run';
type Fetcher = typeof fetch;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function isSide(v: unknown): boolean {
  return isObject(v) && isObject(v.pulled) && isObject(v.dry) && isObject(v.uncoveredHours) && isObject(v.wait);
}

export function isDryRunAnswer(v: unknown): v is DryRunAnswer {
  if (!isObject(v) || typeof v.day !== 'string' || !Array.isArray(v.limitsAr)) return false;
  if (v.empty === true) return typeof v.emptyAr === 'string';
  return (
    v.empty === false && typeof v.differs === 'boolean' && typeof v.orders === 'number' && Array.isArray(v.sentencesAr) && Array.isArray(v.headlines) && Array.isArray(v.seats) && isSide(v.a) && isSide(v.b) &&
    Array.isArray(v.hours) && v.hours.every((h) => isObject(h) && typeof h.hour === 'number' && isObject(h.a) && isObject(h.b))
  );
}

/** Yesterday under the document in force and under `draft` (or, with `null`, under the waiting change). */
export async function runDryRun(draft: EngineDocument | null, fetcher: Fetcher = fetch): Promise<Loaded<DryRunAnswer>> {
  let res: Response;
  try {
    res = await fetcher(DRY_RUN_URL, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ day: 'YESTERDAY', ...(draft ? { draft } : {}) }) });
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
  return isDryRunAnswer(body) ? { ok: true, data: body } : { ok: false, failure: badAnswerFailure(res.status) };
}
