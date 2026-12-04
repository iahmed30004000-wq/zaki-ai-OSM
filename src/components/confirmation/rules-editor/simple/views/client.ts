import { badAnswerFailure, failureOf, offlineFailure } from '../../data/errors';
import type { Loaded } from '../../data/client';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import type { CheckDoorAnswer, DayTableAnswer } from './types';

/**
 * THE TYPED CLIENT OF THE ENGINE'S TWO READ-SIDE DOORS (RE3f). GET only, never cached, never throws: a refusal, an answer of the wrong shape and a network that is down are a `Loaded` with
 * `ok: false` and the sentence for the screen (`data/errors.ts`).
 */
export const DAY_TABLE_URL = '/api/settings/confirmation-center/rules-engine/day-table';
export const CHECK_URL = '/api/settings/confirmation-center/rules-engine/check';

type Fetcher = typeof fetch;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isCell = (c: unknown): boolean => isObject(c) && typeof c.working === 'boolean' && Array.isArray(c.buckets) && isObject(c.quotaLeft) && Array.isArray(c.wonBy) && Array.isArray(c.whyAr);

function isDayTable(v: unknown): v is DayTableAnswer {
  if (!isObject(v) || typeof v.storeId !== 'string' || typeof v.day !== 'string' || !isObject(v.engine) || typeof v.engine.enabled !== 'boolean') return false;
  if (!Array.isArray(v.rows) || !Array.isArray(v.gaps) || !Array.isArray(v.seats)) return false;
  return v.seats.every((s) => isObject(s) && typeof s.id === 'string' && typeof s.turn === 'number' && Array.isArray(s.cells) && s.cells.length === (v.rows as unknown[]).length && s.cells.every(isCell));
}

const isCheck = (v: unknown): v is CheckDoorAnswer =>
  isObject(v) && typeof v.agentId === 'string' && typeof v.sentenceAr === 'string' && Array.isArray(v.stops) && Array.isArray(v.buckets) && Array.isArray(v.decidedBy) && Array.isArray(v.notes);

async function load<T>(url: string, fetcher: Fetcher, isShape: (v: unknown) => v is T, post?: unknown): Promise<Loaded<T>> {
  let res: Response;
  try {
    res = await fetcher(url, post === undefined ? { method: 'GET', cache: 'no-store' } : { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(post) });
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

/** The day's table by the engine (today when `day` is left out). `pending`: the pending document instead of the one in force. */
export const readDayTable = (opts: { day?: string; pending?: boolean } = {}, fetcher: Fetcher = fetch): Promise<Loaded<DayTableAnswer>> => {
  const q = new URLSearchParams();
  if (opts.day) q.set('day', opts.day);
  if (opts.pending) q.set('pending', '1');
  const qs = q.toString();
  return load(qs ? `${DAY_TABLE_URL}?${qs}` : DAY_TABLE_URL, fetcher, isDayTable);
};

/** The table of a document the editor holds and has NOT saved (the live preview): a POST that writes nothing. */
export const readDayTablePreview = (draft: EngineDocument, fetcher: Fetcher = fetch): Promise<Loaded<DayTableAnswer>> => load(DAY_TABLE_URL, fetcher, isDayTable, { draft });

/** What she would pull now under the engine. */
export const readCheck = (agentId: string, fetcher: Fetcher = fetch): Promise<Loaded<CheckDoorAnswer>> => load(`${CHECK_URL}?agentId=${encodeURIComponent(agentId)}`, fetcher, isCheck);
