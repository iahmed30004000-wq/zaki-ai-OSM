import { badAnswerFailure, failureOf, offlineFailure } from '../../data/errors';
import type { Loaded } from '../../data/client';
import { FIGURE_KEYS } from '@/lib/confirmation-center/rules-engine/performance/types';
import type { PerformanceAnswer, RuleListAnswer } from './types';

/**
 * THE TYPED CLIENT OF THE PERFORMANCE DOOR (RE5b). GET only, never cached, never throws: a refusal, an answer of the wrong shape and a network that is down are a `Loaded` with `ok: false` and
 * the sentence for the screen. No money and no customer is asked for, and none exists in the answer's shape.
 */
export const PERFORMANCE_URL = '/api/settings/confirmation-center/rules-engine/performance';

type Fetcher = typeof fetch;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isLife = (r: unknown): boolean => isObject(r) && typeof r.ruleId === 'string' && typeof r.nameAr === 'string' && typeof r.everActive === 'boolean' && typeof r.activeNow === 'boolean' && typeof r.ended === 'boolean';
const isFigure = (f: unknown): boolean =>
  isObject(f) && typeof f.key === 'string' && (FIGURE_KEYS as readonly string[]).includes(f.key) && typeof f.labelAr === 'string' && typeof f.ruleAr === 'string' && (f.value === null || typeof f.value === 'number');

const isList = (v: unknown): v is RuleListAnswer => isObject(v) && typeof v.storeId === 'string' && Array.isArray(v.rules) && v.rules.every(isLife);
const isPerformance = (v: unknown): v is PerformanceAnswer => {
  if (!isObject(v) || !isLife(v) || typeof v.storeId !== 'string' || typeof v.truncated !== 'boolean' || typeof v.namesHidden !== 'boolean' || !Array.isArray(v.windows)) return false;
  if (v.metrics === null) return true;
  return isObject(v.metrics) && Array.isArray(v.metrics.figures) && v.metrics.figures.every(isFigure) && isObject(v.metrics.breakdowns) && typeof v.metrics.pulled === 'number';
};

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

/** Which rules the panel may speak about (was each ever active). */
export const readPerformanceRules = (fetcher: Fetcher = fetch): Promise<Loaded<RuleListAnswer>> => load(PERFORMANCE_URL, fetcher, isList);

/** One rule's figures. `from`/`to` (ISO) are optional: the door defaults to «since it first was active». */
export const readRulePerformance = (ruleId: string, range: { from?: string; to?: string } = {}, fetcher: Fetcher = fetch): Promise<Loaded<PerformanceAnswer>> => {
  const q = new URLSearchParams({ ruleId });
  if (range.from) q.set('from', range.from);
  if (range.to) q.set('to', range.to);
  return load(`${PERFORMANCE_URL}?${q.toString()}`, fetcher, isPerformance);
};
