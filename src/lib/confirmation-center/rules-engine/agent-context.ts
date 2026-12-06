import type { EngineDeskAgent } from './desk';
import type { BucketKey } from './registry';
import { BUCKET_KEYS } from './registry';
import type { AgentContext, Counters, Moment } from './resolve';
import { isWorking } from './segments';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * ONE GIRL AS THE RESOLVER READS HER (extracted from `pull.ts` for MAT-2: the puller and the colleagues a rule watches are built by the SAME function). Pure.
 * Counts, ids and times only — no customer. The optional facts (all her roles, pulls since her last pull from a bucket, her attendance, a forced hour running) are
 * additive: they feed fields nothing used before.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** Her private win-back list in counts and minutes (P3): read only when a rule asks. */
export interface ListFacts {
  open: number;
  untouched: number;
  ageMinutes: number | null;
}

const nulls = (): Record<BucketKey, null> => Object.fromEntries(BUCKET_KEYS.map((b) => [b, null])) as Record<BucketKey, null>;

/** Minutes since her shift began, while she is inside it (a shift through midnight counts across it); null outside. */
export function minutesSinceShiftStart(agent: Pick<EngineDeskAgent, 'workFrom' | 'workTo'>, minute: number): number | null {
  const { workFrom, workTo } = agent;
  const inside = workFrom <= workTo ? minute >= workFrom && minute < workTo : minute >= workFrom || minute < workTo;
  return inside ? (minute - workFrom + 1440) % 1440 : null;
}

export function agentContextFor(
  agent: EngineDeskAgent,
  m: Moment,
  counted: { counters: Record<BucketKey, Counters>; inHand: number },
  extra: { forcedHoursNow: boolean; list?: ListFacts },
): AgentContext {
  const doneToday = Object.fromEntries(BUCKET_KEYS.map((b) => [b, counted.counters[b].doneToday])) as Record<BucketKey, number>;
  const pulledSince = Object.fromEntries(BUCKET_KEYS.map((b) => [b, counted.counters[b].pulledSince ?? 0])) as Record<BucketKey, number>;
  const { attendance } = agent;
  return {
    id: agent.id,
    roleIds: agent.jobRoleIds,
    workFrom: agent.workFrom,
    workTo: agent.workTo,
    nowMs: m.instantMs,
    facts: {
      role: agent.jobRoleIds[0] ?? '',
      roles: agent.jobRoleIds,
      inShift: isWorking(agent, m.weekday, m.minute),
      inHand: counted.inHand,
      doneToday,
      quotaLeft: nulls(),
      pulledSince,
      checkedIn: attendance.checkedIn,
      checkedOut: attendance.checkedOut,
      minutesSinceCheckIn: attendance.firstInAtMs === null ? null : Math.max(0, Math.floor((m.instantMs - attendance.firstInAtMs) / 60_000)),
      minutesSinceShiftStart: minutesSinceShiftStart(agent, m.minute),
      forcedHoursNow: extra.forcedHoursNow,
      ...(extra.list ? { listOpen: extra.list.open, listUntouched: extra.list.untouched, listAgeMinutes: extra.list.ageMinutes } : {}),
    },
    counters: counted.counters,
  };
}

