import { zonedParts, zonedTimeToInstant } from '../../business-calendar';
import { hhmmToMinutes } from '../../work-hours';
import type { CenterAgent } from '../conflicts';
import type { AttemptWho, NoAnswerPlan, PlanAttempt } from '../settings-model';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «THE NEXT ATTEMPT FOR THIS ORDER» — the engine side of the store's saved no-answer plan (the prompt's section 2.6). PURE: no database, no clock, no model.
 *
 * The plan itself (2…7 attempts, saved and validated by `settings-model.ts` / `conflicts.ts`) is read as it is. Attempt 1 is the pull's, by the puller. For every
 * attempt after it this answers WHEN and WHO, and WHY in one Arabic sentence (the «ليش» that sits on each assignment):
 *   · day      — the local day of attempt 1, plus (day − 1);
 *   · when     — `HANDLER_HOUR` her no-answer hour (her seat's own, else the start of her work) · `AFTER` N minutes after the previous attempt · `AT` a fixed hour;
 *   · gap      — an attempt closer than the plan's minimum gap to the previous one moves to previous + gap, the first valid time after it;
 *   · who      — SAME / NEXT / SECOND_NEXT counted from the puller over the agents ON DUTY now (real attendance), in the desk's turn order, wrapping round.
 *                Nobody on duty → nobody is named and the attempt waits for whoever comes on (`agent: null`, said in the why). The offset landing on the puller
 *                herself (one agent alone, or two agents and «two after her») is her, and the why says so — the single-agent fallback.
 *   · the end  — after the last attempt the order CLOSES into «ملغاة سابقاً» (`kind: 'CLOSE'`).
 * ═══════════════════════════════════════════════════════════════════════
 */

export interface PlanOrderFacts {
  /** The plan's attempts that were made, the pull's included: 1 after the first press. */
  attemptsMade: number;
  /** The instant of attempt 1 — day 1 of the plan is its local day. */
  firstAttemptAt: Date;
  /** The instant of the last attempt made. */
  lastAttemptAt: Date;
  /** The agent who pulled the order (attempt 1). */
  pullerId: string;
}

export interface PlanWorld {
  timezone: string;
  /** The store's whole desk in turn order. */
  desk: readonly CenterAgent[];
  /** Who is on duty now, from real attendance (a subset of the desk). */
  onDuty: readonly CenterAgent[];
}

export type NextAttempt =
  | { kind: 'ATTEMPT'; number: number; dueAt: Date; agent: CenterAgent | null; anyAgent: boolean; why: string; movedByGap: boolean }
  | { kind: 'CLOSE'; to: 'PREVIOUSLY_CANCELLED'; why: string };

/** The attempts a plan makes in all: the pull's, and the saved ones. */
export const planAttemptCount = (plan: NoAnswerPlan): number => plan.attempts.length + 1;

const WHO_AR: Record<AttemptWho, string> = {
  SAME: 'نفس الموظفة اللي سحبت',
  NEXT: 'اللي بعد اللي سحبت بالدور',
  SECOND_NEXT: 'اللي بعدها بتنتين',
  ANY: 'أي موظفة',
};

/** On-duty agents ordered from the one after the puller round the desk, the puller (when on duty) last — so offset k is element k − 1, wrapping. */
function ringAfter(puller: string, world: PlanWorld): CenterAgent[] {
  const duty = new Set(world.onDuty.map((a) => a.id));
  const at = world.desk.findIndex((a) => a.id === puller);
  const rotated = at < 0 ? [...world.desk] : [...world.desk.slice(at + 1), ...world.desk.slice(0, at + 1)];
  // On duty but missing from the desk list (full access, no seat): still a person who can take it, after the desk.
  const known = new Set(rotated.map((a) => a.id));
  return [...rotated, ...world.onDuty.filter((a) => !known.has(a.id))].filter((a) => duty.has(a.id));
}

export function agentFor(who: AttemptWho, pullerId: string, world: PlanWorld): { agent: CenterAgent | null; why: string } {
  if (who === 'ANY') return { agent: null, why: WHO_AR.ANY };
  const ring = ringAfter(pullerId, world);
  if (ring.length === 0) return { agent: null, why: 'ما في موظفة على الدوام هلأ — بتنتظر أول وحدة بتبدأ دوامها' };
  if (who === 'SAME') {
    const same = ring.find((a) => a.id === pullerId);
    if (same) return { agent: same, why: WHO_AR.SAME };
    return { agent: ring[0], why: 'اللي سحبت مش على الدوام — أخدتها اللي بعدها بالدور' };
  }
  const offset = who === 'NEXT' ? 1 : 2;
  const agent = ring[(offset - 1) % ring.length];
  const herself = agent.id === pullerId;
  return {
    agent,
    why: herself ? `${WHO_AR[who]} — بس على الدوام ${ring.length === 1 ? 'وحدة بس' : 'عدد قليل'}، فرجعت لنفس اللي سحبت` : WHO_AR[who],
  };
}

const dayStart = (at: Date, timezone: string, plusDays: number, minutes: number): Date => {
  const p = zonedParts(at, timezone);
  // Calendar arithmetic on a UTC cursor over the local date: a month end or a DST shift never moves it.
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + plusDays));
  return zonedTimeToInstant(timezone, d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), Math.floor(minutes / 60), minutes % 60);
};

/** Her no-answer hour, else the start of her work — in minutes of the store's day. */
const handlerHour = (a: CenterAgent): number => a.noAnswerHour ?? a.workFrom;

function timeOf(step: PlanAttempt, facts: PlanOrderFacts, handler: CenterAgent | null, fallback: CenterAgent, timezone: string): { at: Date; words: string } {
  const planDay = step.day - 1;
  const when = step.when;
  if (when.kind === 'AT') {
    return { at: dayStart(facts.firstAttemptAt, timezone, planDay, hhmmToMinutes(when.time) ?? 0), words: `الساعة ${when.time}` };
  }
  if (when.kind === 'AFTER') {
    // After N minutes from the previous; never before the start of the plan's day for it.
    const after = new Date(facts.lastAttemptAt.getTime() + when.minutes * 60_000);
    const floor = dayStart(facts.firstAttemptAt, timezone, planDay, 0);
    return { at: after.getTime() >= floor.getTime() ? after : floor, words: `بعد ${when.minutes} دقيقة من اللي قبلها` };
  }
  const who = handler ?? fallback;
  return { at: dayStart(facts.firstAttemptAt, timezone, planDay, handlerHour(who)), words: 'بساعة «لا رد» الإلها' };
}

/**
 * The attempt that comes after `facts.attemptsMade`, or the close when the plan is finished.
 * `puller` is the one who pulled (her hours are the fallback when nobody is on duty to name).
 */
export function nextAttemptFor(plan: NoAnswerPlan, facts: PlanOrderFacts, world: PlanWorld, puller: CenterAgent): NextAttempt {
  if (facts.attemptsMade >= planAttemptCount(plan)) {
    return { kind: 'CLOSE', to: 'PREVIOUSLY_CANCELLED', why: `خلصت ${planAttemptCount(plan)} محاولات بلا رد — بيتسكّر الطلب وبيروح على «ملغاة سابقاً»` };
  }
  const step = plan.attempts[Math.max(0, facts.attemptsMade - 1)];
  const number = facts.attemptsMade + 1;
  const { agent, why: whoWhy } = agentFor(step.who, facts.pullerId, world);
  const { at, words } = timeOf(step, facts, agent, puller, world.timezone);
  const earliest = new Date(facts.lastAttemptAt.getTime() + plan.minGapMinutes * 60_000);
  const movedByGap = at.getTime() < earliest.getTime();
  return {
    kind: 'ATTEMPT',
    number,
    dueAt: movedByGap ? earliest : at,
    agent,
    anyAgent: step.who === 'ANY',
    movedByGap,
    why: `المحاولة ${number}: ${words}، ${whoWhy}${movedByGap ? ` — تأخرت لحد الفاصل الأدنى (${plan.minGapMinutes} دقيقة) من المحاولة اللي قبلها` : ''}`,
  };
}
