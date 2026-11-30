import { AiCapReached } from '../ai-spend';
import { AiEndpointMissing, AiNotConfigured, AiNotLocal, aiChat } from '../ai-provider';
import type { AiPayload, RawDecision } from './ai-payload';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE ONE PLACE THAT ASKS THE DISTRIBUTION MODEL — AND IT WRITES NOTHING.
 *
 * It is handed a payload that `ai-payload.ts` already built (numbers, fixed words, ids of this request) and gives back what the model said, read strictly, or one
 * word for why there is no answer. No database, no log of the payload or of the answer. `ai-proposal-only.test.ts` sweeps this file.
 *
 * The provider, the model, the key, the wording and the daily / monthly ceiling are the OMS's own AI settings («إعدادات الذكاء», the assistant «موزّع الطلبات»);
 * nothing here reads the environment.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** The assistant's job: its routing, its wording and its row on the AI settings screen. */
export const DISTRIBUTION_JOB = 'distribution';
export const AI_TIMEOUT_MS = 25_000;
/** More decisions than orders asked about is not an answer. */
const MAX_DECISIONS = 100;
const MAX_ANSWER_CHARS = 60_000;

export const AI_FAILURE_AR = {
  NOT_CONFIGURED: 'ما في مزوّد ذكاء مضبوط بإعدادات الذكاء',
  CAP_REACHED: 'وصل سقف استعمال الذكاء (اليومي أو الشهري)',
  TIMEOUT: 'الذكاء تأخّر بالرد',
  PROVIDER_ERROR: 'ما قدرنا نوصل لمزوّد الذكاء',
  BAD_ANSWER: 'جواب الذكاء مش مفهوم',
} as const;
export type AiFailureCode = keyof typeof AI_FAILURE_AR;

export type AiAnswer = { ok: true; decisions: RawDecision[] } | { ok: false; code: AiFailureCode };

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const word = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max ? v : null);

/** One decision, whole or not at all. A discount that is there but unreadable spoils its decision: it is never read as «no discount». */
function decisionOf(raw: unknown): RawDecision | null {
  if (!isObject(raw)) return null;
  const order = word(raw.order, 16);
  const agent = word(raw.agent, 16);
  if (!order || !agent) return null;
  const at = raw.at === null || raw.at === undefined || raw.at === '' ? null : (word(raw.at, 8) ?? '?');
  let discount: RawDecision['discount'] = null;
  if (raw.discount !== null && raw.discount !== undefined) {
    if (!isObject(raw.discount)) return null;
    const offer = word(raw.discount.offer, 16);
    const kind = word(raw.discount.kind, 16);
    const value = raw.discount.value;
    if (!offer || !kind || typeof value !== 'number' || !Number.isFinite(value)) return null;
    discount = { offer, kind, value };
  }
  return { order, agent, at, discount, reason: typeof raw.reason === 'string' ? raw.reason.slice(0, 600) : '' };
}

/** `{ "decisions": [ … ] }`, with or without a code fence around it. Null = not an answer. */
export function parseAiAnswer(text: string): RawDecision[] | null {
  if (typeof text !== 'string' || text.length > MAX_ANSWER_CHARS) return null;
  const bare = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let parsed: unknown;
  try {
    parsed = JSON.parse(bare);
  } catch {
    return null;
  }
  if (!isObject(parsed) || !Array.isArray(parsed.decisions) || parsed.decisions.length > MAX_DECISIONS) return null;
  const decisions = parsed.decisions.map(decisionOf).filter((d): d is RawDecision => d !== null);
  // A list in which nothing could be read is not «the AI chose nothing».
  return parsed.decisions.length > 0 && decisions.length === 0 ? null : decisions;
}

function failureOf(error: unknown): AiFailureCode {
  if (error instanceof AiNotConfigured || error instanceof AiEndpointMissing || error instanceof AiNotLocal) return 'NOT_CONFIGURED';
  if (error instanceof AiCapReached) return 'CAP_REACHED';
  if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) return 'TIMEOUT';
  return 'PROVIDER_ERROR';
}

/** Ask once. Never throws: any failure is a code, and the caller falls back to the rules. */
export async function askDistributionModel(companyId: string, payload: AiPayload, timeoutMs: number = AI_TIMEOUT_MS): Promise<AiAnswer> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // `aiChat` aborts its own request at `timeoutMs`; the race is for whatever it waits on around the request.
    const slow = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), timeoutMs + 5_000);
    });
    const text = await Promise.race([
      aiChat({ companyId, job: DISTRIBUTION_JOB, user: JSON.stringify(payload), json: true, timeoutMs }),
      slow,
    ]);
    const decisions = parseAiAnswer(text);
    return decisions ? { ok: true, decisions } : { ok: false, code: 'BAD_ANSWER' };
  } catch (error) {
    const code = failureOf(error);
    // The class of the failure only.
    console.warn('[confirmation/ai] no answer, the rules keep distributing:', code);
    return { ok: false, code };
  } finally {
    clearTimeout(timer);
  }
}
