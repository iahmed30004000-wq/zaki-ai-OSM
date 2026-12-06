import { AiCapReached } from '../../../ai-spend';
import { AiEndpointMissing, AiNotConfigured, AiNotLocal, aiChat } from '../../../ai-provider';
import { applyChange, type GuardContext } from '../guard';
import type { EngineConflict } from '../conflicts';
import type { EngineDocument } from '../model';
import { DryRunStopped, dryRun, headlineAr, type DryWorld } from '../dryrun';
import { parseRulesAnswer, type Suggestion } from './answer';
import type { RulesPayload } from './payload';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE RULE-WRITING MODEL, ASKED ONCE — AND NOTHING IS SAVED (P5b).
 *
 *   askRulesModel(companyId, payload)      → the model's answer read strictly, or one word for why there is none
 *   judgeSuggestions(doc, list, context)   → each suggestion put through the GUARD as a save it WOULD be (`applyChange`, written nowhere): an ERROR drops it, warnings travel with it
 *   dryRunSuggestions(world, doc, judged)  → «جرّب على أمس»: yesterday replayed under the document in force and under the document with the suggestion
 *
 * The model proposes; the owner presses «احفظ» in the editor, which saves through the ordinary door like a rule he wrote. This file imports no writer of the engine's store, writes no row and keeps no
 * log of the payload or of the answer (`the-ai-rule-suggestions-write-nothing.test.ts` reads the source). The provider, the model, the key, the wording and the ceiling are the OMS's own AI settings
 * («إعدادات الذكاء», the assistant «كاتب القواعد») — the same model as the others, on numbers that carry nothing of a customer.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const RULES_JOB = 'rules';
export const RULES_TIMEOUT_MS = 25_000;

export const RULES_FAILURE_AR = {
  NOT_CONFIGURED: 'ما في مزوّد ذكاء مضبوط بإعدادات الذكاء',
  CAP_REACHED: 'وصل سقف استعمال الذكاء (اليومي أو الشهري)',
  TIMEOUT: 'الذكاء تأخّر بالرد',
  PROVIDER_ERROR: 'ما قدرنا نوصل لمزوّد الذكاء',
  BAD_ANSWER: 'جواب الذكاء مش مفهوم',
} as const;
export type RulesFailureCode = keyof typeof RULES_FAILURE_AR;

export type RulesAnswer = { ok: true; suggestions: Suggestion[]; dropped: number } | { ok: false; code: RulesFailureCode };

function failureOf(error: unknown): RulesFailureCode {
  if (error instanceof AiNotConfigured || error instanceof AiEndpointMissing || error instanceof AiNotLocal) return 'NOT_CONFIGURED';
  if (error instanceof AiCapReached) return 'CAP_REACHED';
  if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) return 'TIMEOUT';
  return 'PROVIDER_ERROR';
}

/** Ask once. Never throws: a failure is a code, and the owner keeps writing rules by hand. `stamp` makes the suggestions' ids (a parameter, so the answer is the same function of its inputs). */
export async function askRulesModel(companyId: string, payload: RulesPayload, stamp: string, max: number, timeoutMs: number = RULES_TIMEOUT_MS): Promise<RulesAnswer> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const slow = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), timeoutMs + 5_000);
    });
    const answer = await Promise.race([aiChat({ companyId, job: RULES_JOB, user: JSON.stringify(payload), json: true, timeoutMs }), slow]);
    const read = parseRulesAnswer(answer, stamp, max);
    return read ? { ok: true, ...read } : { ok: false, code: 'BAD_ANSWER' };
  } catch (error) {
    const code = failureOf(error);
    // The class of the failure only.
    console.warn('[confirmation/ai-rules] no answer:', code);
    return { ok: false, code };
  } finally {
    clearTimeout(timer);
  }
}

export interface JudgedSuggestion extends Suggestion {
  /** The document as it would stand if the suggestion were saved (judged, not written). */
  after: EngineDocument;
  warnings: EngineConflict[];
}

/**
 * Each suggestion as a save the guard would take, on top of the document in force, for everyone on the desk (the suggestion names nobody — the owner chooses who in the editor, and the camera here judges the widest
 * case). A suggestion the guard refuses is dropped and counted; the rest carry the camera's warnings.
 */
export function judgeSuggestions(doc: EngineDocument, list: readonly Suggestion[], context: GuardContext, everyone: readonly string[]): { judged: JudgedSuggestion[]; refused: number } {
  const judged: JudgedSuggestion[] = [];
  let refused = 0;
  for (const s of list) {
    const result = applyChange({ document: doc, context }, { kind: 'SAVE_RULE', rule: s.rule, assignment: { userIds: [...everyone], roleIds: [] } });
    if (!result.ok) {
      refused++;
      continue;
    }
    judged.push({ ...s, after: result.state.document, warnings: result.warnings });
  }
  return { judged, refused };
}

export interface DryRunOfSuggestion {
  differs: boolean;
  pulled: number;
  smallSample: boolean;
  sentencesAr: string[];
}

/** «جرّب على أمس» per suggestion, within one shared time budget: a suggestion the budget did not reach answers null — never a guess. */
export function dryRunSuggestions(world: DryWorld, doc: EngineDocument, judged: readonly JudgedSuggestion[], nameOf: (agentId: string) => string, shouldStop: () => boolean): (DryRunOfSuggestion | null)[] {
  return judged.map((j) => {
    try {
      const result = dryRun(world, doc, j.after, undefined, shouldStop);
      return { differs: result.differs, pulled: result.pulls, smallSample: result.smallSample, sentencesAr: result.headlines.map((h) => headlineAr(h, nameOf)) };
    } catch (error) {
      if (error instanceof DryRunStopped) return null;
      throw error;
    }
  });
}
