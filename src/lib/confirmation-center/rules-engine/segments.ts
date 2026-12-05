import type { EngineDeskAgent } from './desk';
import type { EngineDocument, Rule } from './model';
import { BUCKET_KEYS, type BucketKey, type QueueFacts } from './registry';
import { SHIFT_EDGE_MINUTES, momentOf, resolve, type AgentContext, type BaseState, type Resolved, type RuleRun } from './resolve';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE TIME GRID (RE1c; lib only). The checker never walks minutes: it finds the CHANGE POINTS — where a rule, a shift, a forced slot or a one-off starts or stops
 * mattering to one girl — and asks THE resolver once per segment per girl over the 7-day horizon. There is no second copy of the engine's logic here: every answer is
 * `resolve()`'s. Between two change points nothing that the resolver reads can change, so one answer stands for the whole segment.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const HORIZON_DAYS = 7;
const DAY = 1440;

/** A desk girl as the checker needs her: `desk.ts` facts plus the name the page shows (the name comes from the caller, never from code). */
export interface ConflictAgent extends EngineDeskAgent {
  nameAr: string;
}

export interface ConflictDesk {
  timezone: string;
  agents: readonly ConflictAgent[];
}

/** Today's base rules as data, plus what only the base knows: the store's pull pace and the forced slots' edges. */
export interface ConflictBase extends BaseState {
  /** How many orders one girl pulls in an hour — capacity = shift hours × this. Absent = no capacity warning. */
  pullsPerHour?: number;
  /** Minutes of the day where a forced slot (today's forced hours) starts or stops. */
  boundaries?: readonly number[];
  /** The saved no-answer plan's least gap between two attempts (`minGapMinutes`); absent = no plan. «لما يخلص الجاهز» warns when its minimum is shorter. */
  planMinGapMinutes?: number;
}

export interface GridInput {
  document: EngineDocument;
  agents: readonly ConflictAgent[];
  base: ConflictBase;
  queue: QueueFacts;
  runs?: Readonly<Record<string, RuleRun>>;
  instant: Date;
  timezone: string;
}

export interface Segment {
  agentId: string;
  dayIndex: number;
  date: string;
  weekday: number;
  /** Minutes of the day, `[from, to)`. */
  from: number;
  to: number;
  /** She can pull in it: account on, not a rest day, inside her hours. */
  working: boolean;
  resolved: Resolved;
}

export const minutesOf = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
export const addDays = (date: string, days: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Her hours as intervals of one day (a shift through midnight is two). */
export function shiftIntervals(a: Pick<EngineDeskAgent, 'workFrom' | 'workTo'>): [number, number][] {
  if (a.workFrom === a.workTo) return [];
  return a.workFrom < a.workTo ? [[a.workFrom, a.workTo]] : [[a.workFrom, DAY], [0, a.workTo]].filter(([f, t]) => t > f) as [number, number][];
}

export function isWorking(a: EngineDeskAgent, weekday: number, minute: number): boolean {
  return !a.disabled && !a.restDays.includes(weekday) && shiftIntervals(a).some(([f, t]) => minute >= f && minute < t);
}

/** The minutes of the day where a rule's own clock changes (a window's edges, an «at»); a rule with an event has none. */
export function ruleMinutes(rule: Rule): number[] {
  if (rule.when.kind !== 'SCHEDULE') return [];
  const s = rule.when.schedule;
  const out: number[] = [];
  if ('window' in s && s.window) out.push(minutesOf(s.window.from), minutesOf(s.window.to));
  if ('at' in s && s.at) out.push(minutesOf(s.at));
  return out;
}

const assignedRules = (doc: EngineDocument, agent: EngineDeskAgent): Rule[] => {
  const ids = new Set(doc.assignments.filter((a) => a.userIds.includes(agent.id) || a.roleIds.some((r) => agent.jobRoleIds.includes(r))).map((a) => a.ruleId));
  return doc.rules.filter((r) => ids.has(r.id));
};

const ZEROS = Object.fromEntries(BUCKET_KEYS.map((b) => [b, 0])) as Record<BucketKey, number>;
const NULLS = Object.fromEntries(BUCKET_KEYS.map((b) => [b, null])) as Record<BucketKey, null>;

/** A queue with something in «الجديد» — what the checker assumes when it is not told the real one, so «لما يفضى الجديد» does not fire by default. */
export const NEUTRAL_QUEUE: QueueFacts = { count: { ...ZEROS, NEW: 1 }, oldestAgeMinutes: { ...ZEROS } };

function pointsOf(agent: ConflictAgent, rules: readonly Rule[], extra: readonly number[], runs: GridInput['runs'], date: string): number[] {
  const pts = new Set<number>([0, DAY, ...extra]);
  for (const [f, t] of shiftIntervals(agent)) {
    pts.add(f);
    pts.add(t);
  }
  pts.add(agent.workFrom + SHIFT_EDGE_MINUTES);
  pts.add(agent.workTo - SHIFT_EDGE_MINUTES);
  for (const r of rules) {
    for (const m of ruleMinutes(r)) pts.add(m);
    const started = runs?.[r.id]?.startedAtMs;
    if (started !== undefined && r.end?.durationMinutes !== undefined) {
      const end = new Date(started + r.end.durationMinutes * 60_000);
      if (end.toISOString().slice(0, 10) === date) pts.add(end.getUTCHours() * 60 + end.getUTCMinutes());
    }
  }
  return [...pts].filter((p) => p >= 0 && p <= DAY).sort((a, b) => a - b);
}

export function agentContextOf(agent: EngineDeskAgent, working: boolean): AgentContext {
  return {
    id: agent.id,
    roleIds: agent.jobRoleIds,
    workFrom: agent.workFrom,
    workTo: agent.workTo,
    facts: { role: agent.jobRoleIds[0] ?? '', roles: agent.jobRoleIds, inShift: working, inHand: 0, doneToday: { ...ZEROS }, quotaLeft: { ...NULLS } },
    counters: {},
  };
}

/** One girl's day-by-day segments over the horizon, each answered by `resolve()`. */
export function agentSegments(input: GridInput, agent: ConflictAgent): Segment[] {
  const m0 = momentOf(input.instant, input.timezone);
  const rules = assignedRules(input.document, agent);
  const { buckets, filters, caps, stack } = input.base;
  const shape: BaseState = { buckets, filters, caps, stack };
  const out: Segment[] = [];
  // A girl no rule reaches is the base all week: one answer per «working or not», asked once.
  const idle = new Map<boolean, Resolved>();
  for (let d = 0; d < HORIZON_DAYS; d++) {
    const date = addDays(m0.date, d);
    const weekday = (m0.weekday + d) % 7;
    const pts = pointsOf(agent, rules, input.base.boundaries ?? [], input.runs, date);
    for (let i = 0; i + 1 < pts.length; i++) {
      const from = pts[i];
      const to = pts[i + 1];
      if (to <= from) continue;
      const working = isWorking(agent, weekday, from);
      const ctx = agentContextOf(agent, working);
      const moment = { instantMs: input.instant.getTime() + d * 86_400_000 + (from - m0.minute) * 60_000, date, minute: from, weekday };
      const solve = () => resolve({ document: input.document, base: shape, queue: input.queue, runs: input.runs }, ctx, moment);
      const resolved = rules.length > 0 ? solve() : (idle.get(working) ?? (idle.set(working, solve()), idle.get(working) as Resolved));
      out.push({ agentId: agent.id, dayIndex: d, date, weekday, from, to, working, resolved });
    }
  }
  return out;
}

export const evaluateGrid = (input: GridInput): Segment[] => input.agents.flatMap((a) => agentSegments(input, a));
