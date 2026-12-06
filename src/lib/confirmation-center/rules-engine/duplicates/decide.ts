import type { EngineDocument, Rule } from '../model';
import { DUPLICATE_VERDICTS, triggerOf, type DuplicateVerdict, type Facts, type OrderFacts, type TwinFacts } from '../registry';
import type { Moment } from '../resolve';
import { alertsOf, evaluateTrigger } from '../triggers';
import { planOf, type DuplicatePlan } from './plan';
import { situationOf, type OrderShape } from './shape';

/**
 * ═════════════════════════════════════════════════════════════════
 * THE DUPLICATES DECISION (P4). Pure: the same document and the same orders give the same answer.
 *
 *   1. `windowHoursOf` — how far back twins are looked for: the owner's DUPLICATE_WINDOW rule, absent = the same store-day (the caller reads the twins with it);
 *   2. `decideDuplicates` — the twins are known: their situation becomes codes (`situationOf`), the rules «لما يدخل طلب» that speak of twins are read by `evaluateTrigger` (the same
 *      function, the same conditions and the same registry as every other rule), the strongest verdict makes the plan (`planOf`), and the ALERTs that fired are handed back.
 *
 * A rule is a duplicates rule when it holds a verdict or the window, or its conditions ask about the twins. Any other «لما يدخل طلب» rule is not read here: this door carries the
 * duplicates section, not every intake rule. Nothing here knows a case: which situation gets which verdict is the owner's data.
 * ═════════════════════════════════════════════════════════════════
 */

/**
 * The doors whose plan is NEVER carried out, and why — a property of the door, not a business number. The file import brings dated history from the old system: its orders carry their own
 * (old) date, are already confirmed and shipped, and nobody can be called about them, so a cancel there would erase history the sheet is the only record of. It enters the same function
 * for the same alert, on the order's own date, and the writer (P7) must skip every plan whose `executable` is false.
 */
export const ALERT_ONLY_DOORS: Readonly<Record<string, string>> = {
  FILE_IMPORT: 'استيراد ملف: طلبات قديمة بتاريخها الأصلي، مؤكدة ومشحونة أصلاً — بتنبّه ولا بتلغي',
};

type Filters = NonNullable<Rule['filters']>;
export const readsTwin = (s: Filters | null): boolean => s !== null && s.items.some((i) => ('items' in i ? readsTwin(i as Filters) : String((i as { field: string }).field).startsWith('intake.twin.')));

export const isDuplicatesRule = (r: Rule): boolean =>
  triggerOf(r) === 'INTAKE' && (r.then.some((a) => a.action === 'DUPLICATE' || a.action === 'DUPLICATE_WINDOW') || readsTwin(r.filters));

const duplicatesOnly = (doc: EngineDocument): EngineDocument => ({ ...doc, rules: doc.rules.filter(isDuplicatesRule) });

/** The window in hours the owner's rule gives; null = the same store-day. The strongest rule that fires has the last word (the camera refuses two that disagree). */
export function windowHoursOf(doc: EngineDocument, facts: Facts, moment: Moment): number | null {
  const { outcomes } = evaluateTrigger(duplicatesOnly(doc), 'INTAKE', { facts, moment });
  const hours = outcomes.find((o) => o.action.action === 'DUPLICATE_WINDOW')?.action.hours;
  return typeof hours === 'number' ? hours : null;
}

export interface DuplicateDecision {
  door: string;
  facts: TwinFacts;
  /** The rules that fired, strongest first. */
  ruleIds: string[];
  verdict: DuplicateVerdict | null;
  plan: DuplicatePlan | null;
  /** False for a door the writer must not carry the plan out for (`ALERT_ONLY_DOORS`). */
  executable: boolean;
  alerts: { text: string; userIds: string[] }[];
}

export interface DecideInput {
  door: string;
  neo: OrderShape;
  twins: readonly OrderShape[];
  /** The new order's own facts, as the pull reads them (codes, counts, times — no customer). */
  order: OrderFacts;
  moment: Moment;
  peopleOfRoles: (roleIds: readonly string[]) => readonly string[];
}

/** Null when the order has no twin or no duplicates rule fired. */
export function decideDuplicates(doc: EngineDocument, input: DecideInput): DuplicateDecision | null {
  const twin = situationOf(input.neo, input.twins);
  if (!twin) return null;
  const { outcomes, why } = evaluateTrigger(duplicatesOnly(doc), 'INTAKE', { facts: { intake: { door: input.door, twin }, order: input.order }, moment: input.moment });
  const ruleIds = why.filter((w) => w.code === 'FIRED').map((w) => w.ruleId);
  const word = outcomes.find((o) => o.action.action === 'DUPLICATE')?.action.verdict;
  const verdict = DUPLICATE_VERDICTS.find((v) => v === word) ?? null;
  const alerts = alertsOf(outcomes, input.peopleOfRoles);
  if (!verdict && alerts.length === 0) return null;
  return {
    door: input.door,
    facts: twin,
    ruleIds,
    verdict,
    plan: verdict ? planOf(verdict, input.neo, input.twins) : null,
    executable: !(input.door in ALERT_ONLY_DOORS),
    alerts,
  };
}
