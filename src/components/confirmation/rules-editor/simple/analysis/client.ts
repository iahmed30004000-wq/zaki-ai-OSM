import { badAnswerFailure, failureOf, offlineFailure } from '../../data/errors';
import type { Loaded } from '../../data/client';
import type { CompareAnswer, ExperimentsAnswer, HeatmapAnswer, StartExperiment } from './types';

/**
 * THE TYPED CLIENT OF THE ANALYSIS DOORS (RE5c): heatmap · compare · experiments. Reads are GET, never cached; the two writes of an experiment («ابدأ» · «الغي») are POST. Nothing throws: a refusal (the door's own
 * Arabic sentence, a conflict included), an answer of the wrong shape and a network that is down are a `Loaded` with `ok: false` and the sentence for the screen. No money and no customer is asked for.
 */
export const HEATMAP_URL = '/api/settings/confirmation-center/rules-engine/analysis/heatmap';
export const COMPARE_URL = '/api/settings/confirmation-center/rules-engine/analysis/compare';
export const EXPERIMENTS_URL = '/api/settings/confirmation-center/rules-engine/experiments';

type Fetcher = typeof fetch;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

const isHeatmap = (v: unknown): v is HeatmapAnswer =>
  isObject(v) && isObject(v.heatmap) && Array.isArray(v.heatmap.cells) && Array.isArray(v.heatmap.hours) && typeof v.heatmap.ruleAr === 'string' && typeof v.heatmap.pulled === 'number' && typeof v.truncated === 'boolean' &&
  v.heatmap.cells.every((c) => isObject(c) && typeof c.hour === 'number' && typeof c.weekday === 'number' && typeof c.pulled === 'number' && typeof c.sentenceAr === 'string');
const isCompare = (v: unknown): v is CompareAnswer =>
  isObject(v) && isObject(v.comparison) && Array.isArray(v.comparison.rows) && typeof v.comparison.verdictAr === 'string' && typeof v.comparison.status === 'string' && typeof v.truncated === 'boolean';
const isExperiments = (v: unknown): v is ExperimentsAnswer =>
  isObject(v) && typeof v.canEdit === 'boolean' && typeof v.today === 'string' && typeof v.engineEnabled === 'boolean' && Array.isArray(v.rules) && Array.isArray(v.experiments) &&
  v.experiments.every((e) => isObject(e) && typeof e.id === 'string' && typeof e.status === 'string' && isObject(e.verdict) && typeof e.verdict.verdictAr === 'string');
/** `savedAt`: the engine document's new `savedAt` after the write (D-11), for the editor beside the card to take as its own. */
const isDone = (v: unknown): v is { experiment: { id: string }; savedAt?: string } => isObject(v) && isObject(v.experiment) && typeof v.experiment.id === 'string';

async function call<T>(url: string, init: RequestInit, fetcher: Fetcher, isShape: (v: unknown) => v is T): Promise<Loaded<T>> {
  let res: Response;
  try {
    res = await fetcher(url, { cache: 'no-store', ...init });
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

export const readHeatmap = (fetcher: Fetcher = fetch): Promise<Loaded<HeatmapAnswer>> => call(HEATMAP_URL, { method: 'GET' }, fetcher, isHeatmap);

export const readCompare = (kind: 'rule' | 'plan', a: string, b: string, fetcher: Fetcher = fetch): Promise<Loaded<CompareAnswer>> =>
  call(`${COMPARE_URL}?${new URLSearchParams({ kind, a, b }).toString()}`, { method: 'GET' }, fetcher, isCompare);

export const readExperiments = (fetcher: Fetcher = fetch): Promise<Loaded<ExperimentsAnswer>> => call(EXPERIMENTS_URL, { method: 'GET' }, fetcher, isExperiments);

const send = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
/** `savedAt`: the editor's read (D-11) — sent only when there is one, so the door refuses the write when somebody saved since; absent = as before. */
const readAt = (savedAt: string | null | undefined) => (savedAt === undefined ? {} : { savedAt });
export const startExperiment = (ask: StartExperiment, fetcher: Fetcher = fetch, savedAt?: string | null) => call(EXPERIMENTS_URL, send({ action: 'start', ...ask, ...readAt(savedAt) }), fetcher, isDone);
export const cancelExperiment = (id: string, fetcher: Fetcher = fetch, savedAt?: string | null) => call(EXPERIMENTS_URL, send({ action: 'cancel', id, ...readAt(savedAt) }), fetcher, isDone);
