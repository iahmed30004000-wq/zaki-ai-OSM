import { db } from '../../db';
import type { EngineDocument, Rule } from './model';
import { LIST_POLICY_LIMITS, triggerOf } from './registry';
import { momentOf, scheduleFits } from './resolve';
import { readEngineNow } from './storage';

/**
 * ═════════════════════════════════════════════════════════════════
 * THE LIST POLICY (P3) — the two numbers of the private win-back list that used to be constants of `winback-private-list.ts`, now the OWNER'S RULE:
 *   · `expireDays`  — what nobody touched leaves a girl's list for the bank after this many days (was 3);
 *   · `idleShifts`  — a list nobody touched for this many full shifts moves to the active girl with the fewest open rows (was one).
 * A rule of «كل فترة» holding the action LIST_POLICY carries them; with no such rule the numbers are the DEFAULT RULE's (the old ones), so a store that never wrote one behaves as before.
 * Pure but for the one reader at the bottom (`listPolicyFor`). The rule's own window (`when`) is honoured; the engine's document must be on (the same switch as every rule).
 * ═════════════════════════════════════════════════════════════════
 */

/** The default rule's numbers — the old constants, in the one place they live. */
export const LIST_POLICY_DEFAULT = { expireDays: 3, idleShifts: 1 } as const;

export interface ListPolicy {
  expireDays: number;
  idleShifts: number;
  /** How often the rule says to look; null = every tick of the job (the default rule). */
  everyMinutes: number | null;
  /** The rule these numbers came from; null = the default. */
  ruleId: string | null;
  /**
   * The rule's own hours do not hold at this moment: the numbers are STILL the owner's (the list screen reads them at any hour), but the job does not act now.
   * Before, outside its hours the answer was the old 3 days / one shift — so the job ran the numbers the owner had replaced.
   */
  notNow?: boolean;
}

const holdsPolicy = (r: Rule): boolean => triggerOf(r) === 'PERIODIC' && r.enabled && !r.locked && r.then.some((a) => a.action === 'LIST_POLICY');

const within = (n: unknown, { min, max }: { min: number; max: number }, fallback: number): number => (typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max ? n : fallback);

export function listPolicyOf(doc: EngineDocument | null, now: Date, timezone: string): ListPolicy {
  const fallback: ListPolicy = { ...LIST_POLICY_DEFAULT, everyMinutes: null, ruleId: null };
  if (!doc || !doc.enabled) return fallback;
  const moment = momentOf(now, timezone);
  // Two enabled rules that say different things are refused by the camera; should one slip through, the lowest id decides, so the answer is still one.
  // The rule is picked by what it holds, not by its hours: its hours say WHEN the job acts (`notNow`), not WHICH numbers are the store's.
  // Several holders (the camera only refuses ones whose numbers differ): one whose hours hold NOW wins, else the lowest id says `notNow`.
  const holders = doc.rules.filter((r) => holdsPolicy(r) && r.when.kind === 'SCHEDULE').sort((a, b) => (a.id < b.id ? -1 : 1));
  const fitsNow = (r: Rule) => r.when.kind === 'SCHEDULE' && scheduleFits(r.when.schedule, moment, r.savedOn);
  const rule = holders.find(fitsNow) ?? holders[0];
  const action = rule?.then.find((a) => a.action === 'LIST_POLICY');
  if (!rule || !action) return fallback;
  return {
    expireDays: within(action.expireDays, LIST_POLICY_LIMITS.expireDays, LIST_POLICY_DEFAULT.expireDays),
    idleShifts: within(action.idleShifts, LIST_POLICY_LIMITS.idleShifts, LIST_POLICY_DEFAULT.idleShifts),
    everyMinutes: rule.everyMinutes ?? null,
    ruleId: rule.id,
    notNow: rule.when.kind === 'SCHEDULE' ? !scheduleFits(rule.when.schedule, moment, rule.savedOn) : false,
  };
}

/** Whether the rule's own cadence says to look at this tick: a job that wakes every `tickMs` looks once per `everyMinutes` (no stored last-run). */
export const policyDue = (policy: Pick<ListPolicy, 'everyMinutes' | 'notNow'>, now: Date, tickMs: number): boolean =>
  !policy.notNow && (policy.everyMinutes === null || now.getTime() % (policy.everyMinutes * 60_000) < tickMs);

/** The store's policy as the job and the list screen read it. An unreadable document is the default (today's numbers), never a guess. */
export async function listPolicyFor(companyId: string, storeId: string, now: Date, timezone: string): Promise<ListPolicy> {
  try {
    const read = await readEngineNow(db, companyId, storeId, now.getTime());
    return listPolicyOf(read.unreadable ? null : read.inForce, now, timezone);
  } catch {
    return listPolicyOf(null, now, timezone);
  }
}
