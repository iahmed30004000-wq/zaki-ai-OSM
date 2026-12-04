import type { Loaded } from '../../data/client';
import { badAnswerFailure, failureOf, offlineFailure } from '../../data/errors';
import type { WorldAnswer } from './types';

/** THE TYPED CLIENT OF THE WORLD DOOR (RE4f): GET only, never cached, never throws — a refusal, an answer of the wrong shape and a network that is down are a `Loaded` with `ok: false` and the sentence for the screen. */
export const WORLD_URL = '/api/settings/confirmation-center/rules-engine/world';

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isSeat = (s: unknown): boolean => isObject(s) && typeof s.id === 'string' && typeof s.workFrom === 'number' && typeof s.workTo === 'number' && Array.isArray(s.restDays) && Array.isArray(s.jobRoleIds) && Array.isArray(s.shiftsToday) && isObject(s.attendance);

export function isWorld(v: unknown): v is WorldAnswer {
  if (!isObject(v) || typeof v.storeId !== 'string' || typeof v.viewerId !== 'string' || typeof v.canEdit !== 'boolean' || typeof v.timezone !== 'string') return false;
  if (typeof v.startDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v.startDate) || typeof v.nowMinute !== 'number') return false;
  if (!Array.isArray(v.seats) || !v.seats.every(isSeat) || !isObject(v.base) || !Array.isArray(v.base.buckets) || !isObject(v.queue) || !isObject(v.runs) || !isObject(v.counters)) return false;
  return v.names === null || isObject(v.names);
}

export async function readWorld(fetcher: typeof fetch = fetch): Promise<Loaded<WorldAnswer>> {
  let res: Response;
  try {
    res = await fetcher(WORLD_URL, { method: 'GET', cache: 'no-store' });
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
  return isWorld(body) ? { ok: true, data: body } : { ok: false, failure: badAnswerFailure(res.status) };
}
