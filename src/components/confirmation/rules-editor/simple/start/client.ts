import { badAnswerFailure, failureOf, offlineFailure } from '../../data/errors';
import type { Loaded } from '../../data/client';
import type { DefaultsAnswer, InstallAnswer, SuggestAnswer } from './types';

/**
 * THE CLIENT OF THE THREE DOORS BEHIND «ابدأ بسرعة» (P6b-1): the defaults' GET and POST and «اقترح عليّ». Never cached, never throws: a refusal (the door's own Arabic sentence), an answer of the wrong shape
 * and a network that is down are a `Loaded` with `ok: false` and the sentence for the screen. Only the POSTs write — and the suggestion door writes nothing at all (the owner's «احفظ» does).
 */
const DEFAULTS_URL = '/api/settings/confirmation-center/rules-engine/defaults';
const SUGGEST_URL = '/api/settings/confirmation-center/rules-engine/ai-suggest';
type Fetcher = typeof fetch;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function isDefaultsAnswer(v: unknown): v is DefaultsAnswer {
  return isObject(v) && isObject(v.defaults) && Array.isArray(v.defaults.rules) && v.defaults.rules.every((r) => isObject(r) && typeof r.id === 'string' && typeof r.nameAr === 'string') && typeof v.canInstall === 'boolean' && typeof v.isDefault === 'boolean' && typeof v.canEdit === 'boolean';
}
function isInstallAnswer(v: unknown): v is InstallAnswer {
  return isObject(v) && (v.installed === true ? typeof v.rules === 'number' : v.installed === false && v.reason === 'HAS_RULES' && typeof v.errorAr === 'string');
}
function isSuggestAnswer(v: unknown): v is SuggestAnswer {
  if (!isObject(v) || !Array.isArray(v.suggestions)) return false;
  if (v.aiFailure !== null && v.aiFailure !== undefined) return isObject(v.aiFailure) && typeof v.aiFailure.messageAr === 'string';
  return v.suggestions.every((s) => isObject(s) && isObject(s.rule) && typeof (s.rule as Record<string, unknown>).id === 'string' && typeof s.reasonAr === 'string' && Array.isArray(s.warnings));
}

async function call<T>(url: string, method: 'GET' | 'POST', fetcher: Fetcher, isShape: (v: unknown) => v is T): Promise<Loaded<T>> {
  let res: Response;
  try {
    res = await fetcher(url, { method, cache: 'no-store' });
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

export const readDefaults = (fetcher: Fetcher = fetch): Promise<Loaded<DefaultsAnswer>> => call(DEFAULTS_URL, 'GET', fetcher, isDefaultsAnswer);
export const installDefaults = (fetcher: Fetcher = fetch): Promise<Loaded<InstallAnswer>> => call(DEFAULTS_URL, 'POST', fetcher, isInstallAnswer);
export const askSuggestions = (fetcher: Fetcher = fetch): Promise<Loaded<SuggestAnswer>> => call(SUGGEST_URL, 'POST', fetcher, isSuggestAnswer);
