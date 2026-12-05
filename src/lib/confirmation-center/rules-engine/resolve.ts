import { zonedParts } from '../../business-calendar';
import type { Action, EndReason, EngineDocument, OrderingStack, Pattern, Quota, Rule, Schedule, Selection, Condition } from './model';
import { patternSentence } from './plain-words';
import { anchorOf, cursorOf, dayStartOf, flatten, stepsFrom, type PatternLine, type PatternStep } from './pattern';
import { BLEND_MODE_AR, BUCKET_KEYS, fieldByKey, operatorByKey, type AgentFacts, type BlendMode, type BucketKey, type Facts, type QuotaPeriod, type QueueFacts } from './registry';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE ONE RESOLVER (RE1b; INERT: nothing pulls through it yet).
 *
 *   resolve(state, agent, moment) → { buckets, filters, caps, stack, quotaLeft, pullFrom, exhausted, effects, why }
 *
 * Every layer whose MASK fits this agent at this moment is applied, bottom → top, on a base state — today's base rules, handed in as data (`BaseState`; nothing is
 * imported from the pull). The blend of each layer is the truth table in AGENTS.md. PURE: no clock, no database, no randomness, no mutation of what it was given.
 * The instant is a parameter (`Moment`); the same inputs — in whatever order the rules lie in the document — give the same answer.
 *
 * It decides WHO pulls WHAT, WHEN and HOW MANY. It changes no order. Money and the customer never enter: the facts are the registry's.
 * ═══════════════════════════════════════════════════════════════════════
 */

// ───────────────────────── state ─────────────────────────

export type BucketCaps = Partial<Record<QuotaPeriod, Quota>>;

/** The four things a layer shapes, per bucket. The base state is one of these: today's pull order, forced hours, plan and numbers, as data. */
export interface ShapeState {
  /** The buckets the agent pulls from, in order. */
  buckets: readonly BucketKey[];
  filters: Readonly<Partial<Record<BucketKey, Selection>>>;
  caps: Readonly<Partial<Record<BucketKey, BucketCaps>>>;
  stack: Readonly<Partial<Record<BucketKey, OrderingStack>>>;
  /** RE6 — the repeating pattern that replaced the pull order (the strongest PATTERN layer's), or none. */
  sequence?: { ruleId: string; pattern: Pattern };
}
export type BaseState = ShapeState;

/** One instant, read in the store's own timezone by `momentOf`. The resolver never reads a clock. */
export interface Moment {
  instantMs: number;
  /** `YYYY-MM-DD`, local. */
  date: string;
  /** Minute of the local day, 0–1439. */
  minute: number;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
}

export function momentOf(instant: Date, timezone: string): Moment {
  const p = zonedParts(instant, timezone);
  const two = (n: number) => String(n).padStart(2, '0');
  return { instantMs: instant.getTime(), date: `${p.year}-${two(p.month)}-${two(p.day)}`, minute: p.hour * 60 + p.minute, weekday: p.weekday };
}

/** What she has done in one bucket — counters only, no order inside. */
export interface Counters {
  doneToday: number;
  doneThisHour: number;
  doneThisRun: number;
  inHand: number;
}

export interface AgentContext {
  id: string;
  /** The job roles she holds now. */
  roleIds: readonly string[];
  /** Her working window, minutes of the day (`desk.ts`). */
  workFrom: number;
  workTo: number;
  facts: AgentFacts;
  counters: Readonly<Partial<Record<BucketKey, Counters>>>;
  /** RE6 — today's pulls the patterns dealt, in the order they happened: which rule, which step, when. Where she is in a pattern is read from these and nowhere else. */
  patternLines?: readonly PatternLine[];
  /** RE6 — she is inside a forced hour now: the forced basket wins and a pattern waits. */
  inForcedHour?: boolean;
}

/** How far a rule has got — counted by whoever runs it, handed in. */
export interface RuleRun {
  startedAtMs?: number;
  /** Orders pulled through the rule so far. */
  uses?: number;
  /** The date the rule was saved: what a relative schedule («بكرا») counts from. */
  anchorDate?: string;
}

export interface ResolveState {
  document: EngineDocument;
  base: BaseState;
  queue: QueueFacts;
  runs?: Readonly<Record<string, RuleRun>>;
}

export interface Why {
  ruleId: string;
  code: 'APPLIED' | 'PATTERN_TURN' | 'PATTERN_DONE' | 'ENDED' | 'REJECTED_EMPTY' | 'SWITCHED_ON' | 'SWITCHED_OFF' | 'PLAN_SWITCHED';
  textAr: string;
}

export interface Effect {
  ruleId: string;
  action: Action;
}

export interface Resolved extends ShapeState {
  /** What is left of her quota per bucket; `null` = no limit. */
  quotaLeft: Partial<Record<BucketKey, number | null>>;
  /** The first bucket with quota left — where she pulls now; `null` when every bucket's quota is spent. */
  pullFrom: BucketKey | null;
  /** The buckets whose quota is reached; she moves on to the next one. */
  exhausted: BucketKey[];
  /** The actions that shape nothing here (list, move, postpone, notify, switch plan), for the one that carries them out. */
  effects: Effect[];
  why: Why[];
  /** RE6 — the pattern's turn now: the baskets to try in order, each with its step's filter; null = no pattern in force (none, ran its rounds, or she is in a forced hour). */
  pattern: PatternPlan | null;
}

export interface PatternPlan {
  ruleId: string;
  steps: PatternStep[];
  /** The step she is on and how many orders she has had from it. */
  position: { step: number; used: number };
}

// ───────────────────────── selections ─────────────────────────

function test(condition: Condition, facts: Facts): boolean {
  const field = fieldByKey(condition.field);
  const operator = operatorByKey(condition.operator);
  return !!field && !!operator && operator.test(field.read(facts), condition.value);
}

const isCondition = (item: Condition | Selection): item is Condition => 'field' in item;

/** A selection against the facts, in full (an order field with no order is empty, so it does not match). */
export function matches(selection: Selection, facts: Facts): boolean {
  const results = selection.items.map((i) => (isCondition(i) ? test(i, facts) : matches(i, facts)));
  return selection.op === 'AND' ? results.every(Boolean) : results.some(Boolean);
}

/**
 * Decides every condition that is about the AGENT, the QUEUE or the TIME now, and keeps those about the ORDER: `false` = the layer does not fit her, `true` =
 * it fits and filters nothing, a selection = it fits and these are the order filters.
 */
function residual(selection: Selection, facts: Facts): boolean | Selection {
  const kept: (Condition | Selection)[] = [];
  for (const item of selection.items) {
    let value: boolean | Condition | Selection;
    if (isCondition(item)) value = fieldByKey(item.field)?.noun === 'ORDER' ? item : test(item, facts);
    else value = residual(item, facts);
    if (typeof value === 'boolean') {
      if (selection.op === 'AND' && !value) return false;
      if (selection.op === 'OR' && value) return true;
    } else kept.push(value);
  }
  return kept.length === 0 ? selection.op === 'AND' : { op: selection.op, items: kept };
}

const leaves = (s: Selection | null): number => (s ? s.items.reduce((n, i) => n + (isCondition(i) ? 1 : leaves(i)), 0) : 0);

// ───────────────────────── when ─────────────────────────

const minutesOf = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const inWindow = (minute: number, from: string, to: string): boolean => {
  const f = minutesOf(from);
  const t = minutesOf(to);
  return f <= t ? minute >= f && minute < t : minute >= f || minute < t;
};
const addDays = (date: string, days: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const weekdayOf = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay();

/** `at` = from that time on; `window` = between; both = both. */
const timeFits = (minute: number, window?: { from: string; to: string }, at?: string): boolean => (!window || inWindow(minute, window.from, window.to)) && (!at || minute >= minutesOf(at));
const dayFits = (weekdays: number[] | undefined, weekday: number): boolean => !weekdays || weekdays.length === 0 || weekdays.includes(weekday);

/** An empty weekday list means every day. A relative schedule with no saved date cannot be placed, so it never fits. */
function scheduleFits(s: Schedule, m: Moment, anchor: string | undefined): boolean {
  switch (s.kind) {
    case 'ONCE':
      return m.date === s.date && timeFits(m.minute, undefined, s.at);
    case 'RECURRING':
      return dayFits(s.weekdays, m.weekday) && timeFits(m.minute, s.window);
    case 'RANGE':
      return m.date >= s.from && m.date <= s.to && dayFits(s.weekdays, m.weekday) && timeFits(m.minute, s.window);
    case 'RELATIVE': {
      if (!anchor) return false;
      const target = s.unit === 'DAY' ? anchor : addDays(anchor, -weekdayOf(anchor));
      const start = addDays(target, s.unit === 'DAY' ? s.offset : s.offset * 7);
      const fits = s.unit === 'DAY' ? m.date === start : m.date >= start && m.date < addDays(start, 7);
      return fits && timeFits(m.minute, s.window, s.at);
    }
  }
}

const factsOf = (state: ResolveState, agent: AgentContext, m: Moment): Facts => ({ agent: agent.facts, queue: state.queue, time: { hour: Math.floor(m.minute / 60), weekday: m.weekday, date: m.date } });

/** The first and last hour of her shift are «أول الدوام» and «آخر الدوام». */
export const SHIFT_EDGE_MINUTES = 60;

function eventFires(key: string, threshold: number | undefined, agent: AgentContext, queue: QueueFacts, m: Moment): boolean {
  switch (key) {
    case 'NEW_EMPTY':
      return queue.count.NEW === 0;
    case 'AGENT_DONE_QUOTA': {
      const left = Object.values(agent.facts.quotaLeft).filter((v): v is number => v !== null);
      return left.length > 0 && left.every((v) => v === 0);
    }
    case 'QUEUE_OVER':
      return threshold !== undefined && BUCKET_KEYS.reduce((n, b) => n + queue.count[b], 0) > threshold;
    case 'SHIFT_START':
      return m.minute >= agent.workFrom && m.minute < agent.workFrom + SHIFT_EDGE_MINUTES;
    case 'SHIFT_END':
      return m.minute >= agent.workTo - SHIFT_EDGE_MINUTES && m.minute < agent.workTo;
    default:
      return false;
  }
}

/**
 * Has the rule finished? By a date (the whole day it names still counts), a duration from when it started, a count of pulls, or a condition becoming true. When it
 * has, the layer is simply skipped and the base shows through by itself.
 */
export function endReasonOf(rule: Rule, run: RuleRun | undefined, facts: Facts, m: Moment): EndReason | null {
  // An end that was PERSISTED (the ends job, or «خلّصها هلق») is final: whatever the counts say later, it stays ended.
  if (rule.endedAt !== undefined) return rule.endReason ?? 'MANUAL';
  const uses = run?.uses ?? 0;
  if (rule.limits.count !== undefined && uses >= rule.limits.count) return 'COUNT';
  const end = rule.end;
  if (!end) return null;
  if (end.at !== undefined && m.date > end.at) return 'AT';
  if (end.durationMinutes !== undefined && run?.startedAtMs !== undefined && m.instantMs - run.startedAtMs >= end.durationMinutes * 60_000) return 'DURATION';
  if (end.count !== undefined && uses >= end.count) return 'COUNT';
  return end.until !== undefined && matches(end.until, facts) ? 'UNTIL' : null;
}

export const isEnded = (rule: Rule, run: RuleRun | undefined, facts: Facts, m: Moment): boolean => endReasonOf(rule, run, facts, m) !== null;

/** A rule that is not a one-off is PERMANENT; a one-off is RUNNING until it ends and ENDED after (`ENDED` also when its end is only due and not yet persisted). */
export type OneOffStatus = 'RUNNING' | 'ENDED' | 'PERMANENT';
export function oneOffStatus(rule: Rule, run: RuleRun | undefined, facts: Facts, m: Moment): OneOffStatus {
  if (!rule.oneOff) return 'PERMANENT';
  return isEnded(rule, run, facts, m) ? 'ENDED' : 'RUNNING';
}

// ───────────────────────── layers ─────────────────────────

/** What one rule says, gathered from its actions and limits — `L` of the truth table. `buckets` is null when the rule names none (no PULL). */
interface Shape {
  buckets: BucketKey[] | null;
  filter: Selection | null;
  caps: Partial<Record<BucketKey, BucketCaps>>;
  capsAll: BucketCaps;
  stack: Partial<Record<BucketKey, OrderingStack>>;
  pattern: Pattern | null;
  effects: Action[];
}

const LIMIT_PERIODS: readonly (readonly [keyof Rule['limits'], QuotaPeriod])[] = [
  ['perRun', 'RUN'],
  ['perHour', 'HOUR'],
  ['perDay', 'DAY'],
  ['perAgent', 'AGENT'],
  ['handAtOnce', 'IN_HAND'],
];

const EMPTY_STACK: OrderingStack = { none: false, pieces: [] };

function shapeOf(rule: Rule, filter: Selection | null): Shape {
  const shape: Shape = { buckets: null, filter, caps: {}, capsAll: {}, stack: {}, pattern: null, effects: [] };
  for (const [key, period] of LIMIT_PERIODS) {
    const q = rule.limits[key];
    if (q !== undefined) shape.capsAll[period] = q as Quota;
  }
  for (const [bucket, q] of Object.entries(rule.limits.perBucket ?? {}) as [BucketKey, Quota][]) shape.caps[bucket] = { ...shape.caps[bucket], DAY: q };
  for (const action of rule.then) {
    if (action.action === 'PULL') {
      for (const b of action.buckets as BucketKey[]) {
        if (!shape.buckets) shape.buckets = [];
        if (!shape.buckets.includes(b)) shape.buckets.push(b);
        if (action.stack) shape.stack[b] = action.stack as OrderingStack;
      }
    } else if (action.action === 'PATTERN') {
      shape.pattern = action.pattern as Pattern;
    } else if (action.action === 'QUOTA') {
      const per = action.per as QuotaPeriod;
      if (action.bucket) shape.caps[action.bucket as BucketKey] = { ...shape.caps[action.bucket as BucketKey], [per]: action.limit as Quota };
      else shape.capsAll[per] = action.limit as Quota;
    } else if (action.action !== 'SWITCH_RULE' && action.action !== 'SWITCH_PLAN') shape.effects.push(action);
  }
  return shape;
}

/** Caps of one bucket that a rule means: its general limits, then its own for that bucket. */
const capsFor = (shape: Shape, bucket: BucketKey): BucketCaps => ({ ...shape.capsAll, ...shape.caps[bucket] });

const PERIODS: readonly QuotaPeriod[] = ['RUN', 'HOUR', 'DAY', 'AGENT', 'IN_HAND'];

/** «بلا حد» beats everything when adding; when restricting it gives way to any number. */
function mergeCaps(mode: 'ADD' | 'RESTRICT' | 'REPLACE', s: BucketCaps | undefined, l: BucketCaps): BucketCaps {
  const out: BucketCaps = { ...s };
  for (const p of PERIODS) {
    const lv = l[p];
    if (lv === undefined) continue;
    const sv = s?.[p];
    if (mode === 'REPLACE') out[p] = lv;
    else if (mode === 'ADD') {
      if (sv === undefined) continue; // no cap there = no limit, and no limit wins
      out[p] = sv === 'UNLIMITED' || lv === 'UNLIMITED' ? 'UNLIMITED' : sv + lv;
    } else if (sv === undefined || sv === 'UNLIMITED') out[p] = lv;
    else if (lv !== 'UNLIMITED') out[p] = Math.min(sv, lv);
  }
  return out;
}

const both = (a: Selection | undefined, b: Selection | null): Selection | undefined => (a && b ? { op: 'AND', items: [a, b] } : (a ?? b ?? undefined));

/**
 * The truth table (AGENTS.md): how one layer `L` is blended into the state `S`. Returns null when the layer cannot be applied — a «يقيّد» that would leave no
 * bucket at all is refused (a coverage gap), and the state stays as it was.
 */
function blend(S: ShapeState, L: Shape, mode: BlendMode, ruleId: string): ShapeState | null {
  const buckets = [...S.buckets];
  const filters: Partial<Record<BucketKey, Selection>> = { ...S.filters };
  const caps: Partial<Record<BucketKey, BucketCaps>> = { ...S.caps };
  const stack: Partial<Record<BucketKey, OrderingStack>> = { ...S.stack };
  const named = L.buckets;
  // RE6: a pattern is the pull's ORDER, so only a REPLACE sets it or takes it away (a REPLACE that names buckets without a pattern of its own brings today's order back).
  const sequence = mode === 'REPLACE' && (L.pattern || named) ? (L.pattern ? { ruleId, pattern: L.pattern } : undefined) : S.sequence;
  const putCaps = (b: BucketKey, v: BucketCaps): void => {
    if (Object.keys(v).length > 0 || S.caps[b] !== undefined) caps[b] = v;
    else delete caps[b];
  };
  const set = <T>(into: Partial<Record<BucketKey, T>>, b: BucketKey, v: T | undefined): void => {
    if (v === undefined) delete into[b];
    else into[b] = v;
  };

  if (mode === 'REPLACE') {
    if (named) buckets.splice(0, buckets.length, ...named);
    for (const b of named ?? buckets) {
      if (named || L.filter) set(filters, b, L.filter ?? undefined);
      if (named) set(stack, b, L.stack[b] ?? EMPTY_STACK);
      putCaps(b, named ? capsFor(L, b) : mergeCaps('REPLACE', S.caps[b], capsFor(L, b)));
    }
  } else if (mode === 'ADD') {
    for (const b of named ?? []) {
      if (S.buckets.includes(b)) continue;
      buckets.push(b);
      set(filters, b, L.filter ?? undefined);
      putCaps(b, capsFor(L, b));
      set(stack, b, L.stack[b]);
    }
    for (const b of named ?? S.buckets) if (S.buckets.includes(b)) putCaps(b, mergeCaps('ADD', S.caps[b], capsFor(L, b)));
  } else if (mode === 'RESTRICT') {
    if (named) buckets.splice(0, buckets.length, ...S.buckets.filter((b) => named.includes(b)));
    if (buckets.length === 0) return null;
    for (const b of buckets) {
      set(filters, b, both(S.filters[b], L.filter));
      putCaps(b, mergeCaps('RESTRICT', S.caps[b], capsFor(L, b)));
    }
  } else {
    // ORDER: the pieces L names come first; the ones it does not name stay after them, in their own order. «بلا» clears.
    for (const b of named ?? []) {
      const next = L.stack[b];
      if (!S.buckets.includes(b) || !next) continue;
      if (next.none) stack[b] = next;
      else {
        const have = new Set(next.pieces.map((p) => p.piece));
        stack[b] = { none: false, pieces: [...next.pieces, ...(S.stack[b]?.pieces ?? []).filter((p) => !have.has(p.piece))] };
      }
    }
  }
  const keep = new Set(buckets);
  for (const into of [filters, caps, stack] as Partial<Record<BucketKey, unknown>>[]) for (const b of Object.keys(into) as BucketKey[]) if (!keep.has(b)) delete into[b];
  return { buckets, filters, caps, stack, ...(sequence && { sequence }) };
}

// ───────────────────────── precedence ─────────────────────────

interface Layer {
  rule: Rule;
  /** Where the rule stands in the plan that holds it: earlier = stronger; a rule in no plan comes after the planned ones. */
  planRank: number;
  shape: Shape;
}

const num = (a: number, b: number): number => (a < b ? -1 : a > b ? 1 : 0);
const startsOn = (r: Rule): string => (r.when.kind === 'SCHEDULE' && (r.when.schedule.kind === 'ONCE' ? r.when.schedule.date : r.when.schedule.kind === 'RANGE' ? r.when.schedule.from : '')) || '';

/**
 * The `better` chain of the special rules, read upwards. A one-off is above everything inside its scope; then the level (every engine layer is named — a person or
 * a role — so it is the top level, 3, and base rules sit below), the plan order, more conditions, the later start, and last the smaller id. `<0` = `a` is applied
 * first (weaker). The rule has no creation time, so the id is what ends a tie.
 */
function weaker(a: Layer, b: Layer): number {
  return (
    num(Number(a.rule.oneOff), Number(b.rule.oneOff)) ||
    num(b.planRank, a.planRank) ||
    num(leaves(a.rule.filters), leaves(b.rule.filters)) ||
    (startsOn(a.rule) < startsOn(b.rule) ? -1 : startsOn(a.rule) > startsOn(b.rule) ? 1 : 0) ||
    (a.rule.id > b.rule.id ? -1 : a.rule.id < b.rule.id ? 1 : 0)
  );
}

/** Where each rule stands in the enabled plans that list it (earlier = stronger), and which rules any plan lists at all. */
export function planRanksOf(doc: EngineDocument): { planRank: Map<string, number>; inPlan: Set<string> } {
  const planRank = new Map<string, number>();
  const inPlan = new Set<string>();
  for (const plan of doc.plans) {
    for (const [i, id] of plan.ruleIds.entries()) {
      inPlan.add(id);
      if (plan.enabled) planRank.set(id, Math.min(planRank.get(id) ?? Infinity, i));
    }
  }
  return { planRank, inPlan };
}

/** Two layers tie on everything but the id: the same kind, the same place in the plan, as many conditions, the same start. Only the id would then decide who wins. */
export function precedenceTie(a: Rule, rankA: number, b: Rule, rankB: number): boolean {
  return a.oneOff === b.oneOff && rankA === rankB && leaves(a.filters) === leaves(b.filters) && startsOn(a) === startsOn(b);
}

// ───────────────────────── quota ─────────────────────────

const ZERO: Counters = { doneToday: 0, doneThisHour: 0, doneThisRun: 0, inHand: 0 };

function usage(period: QuotaPeriod, bucket: BucketKey, agent: AgentContext): number {
  const c = agent.counters[bucket] ?? ZERO;
  switch (period) {
    case 'RUN':
      return c.doneThisRun;
    case 'HOUR':
      return c.doneThisHour;
    case 'DAY':
      return c.doneToday;
    case 'IN_HAND':
      return c.inHand;
    case 'AGENT':
      return BUCKET_KEYS.reduce((n, b) => n + (agent.counters[b]?.doneToday ?? 0), 0);
  }
}

/** The periods of a bucket's quota that are used up for her now — what closes the bucket (RE2a3: the pull names them to her). */
export function spentPeriods(caps: BucketCaps | undefined, bucket: BucketKey, agent: AgentContext): QuotaPeriod[] {
  return (Object.entries(caps ?? {}) as [QuotaPeriod, Quota][]).filter(([period, cap]) => cap !== 'UNLIMITED' && usage(period, bucket, agent) >= cap).map(([period]) => period);
}

function quotaLeftOf(state: ShapeState, agent: AgentContext): Partial<Record<BucketKey, number | null>> {
  const out: Partial<Record<BucketKey, number | null>> = {};
  for (const b of state.buckets) {
    let left: number | null = null;
    for (const [period, cap] of Object.entries(state.caps[b] ?? {}) as [QuotaPeriod, Quota][]) {
      if (cap === 'UNLIMITED') continue;
      const remaining = Math.max(0, cap - usage(period, b, agent));
      left = left === null ? remaining : Math.min(left, remaining);
    }
    out[b] = left;
  }
  return out;
}

// ───────────────────────── resolve ─────────────────────────

/** Whether the rule fits this agent and this moment — everything of the mask except «is it switched on». */
function fits(rule: Rule, ctx: { state: ResolveState; agent: AgentContext; m: Moment; facts: Facts; assigned: Set<string>; skip: boolean }): boolean {
  const { state, agent, m, facts, assigned } = ctx;
  if (rule.locked || !assigned.has(rule.id) || (ctx.skip && readsQuota(rule))) return false;
  const run = state.runs?.[rule.id];
  const when = rule.when;
  const timely = when.kind === 'SCHEDULE' ? scheduleFits(when.schedule, m, run?.anchorDate ?? rule.savedOn) : eventFires(when.event, when.threshold, agent, state.queue, m);
  return timely && !isEnded(rule, run, facts, m);
}

/** A rule whose mask reads what is left of her quota: a condition on `agent.quotaLeft.*`, or the event «لما بنت تخلّص حصتها». */
export function readsQuota(rule: Rule): boolean {
  const known = readsQuotaOf.get(rule);
  if (known !== undefined) return known;
  const reads = (rule.when.kind === 'EVENT' && rule.when.event === 'AGENT_DONE_QUOTA') || (rule.filters !== null || rule.end !== null ? JSON.stringify([rule.filters, rule.end]).includes('"agent.quotaLeft.') : false);
  readsQuotaOf.set(rule, reads);
  return reads;
}
/** A rule is read many times (every cell of the grid asks the resolver): its answer is kept per rule object, which is never mutated. */
const readsQuotaOf = new WeakMap<Rule, boolean>();

/**
 * What is left of her quota in every bucket as a FACT: a figure the caller already knows and handed in is the caller's (the pull hands none: it asks the resolver);
 * else what the layers say; else — the state does not pull from the bucket, or has no cap on it — «no limit» (null).
 */
const quotaFacts = (left: Partial<Record<BucketKey, number | null>>, given: AgentFacts['quotaLeft']): AgentFacts['quotaLeft'] =>
  Object.fromEntries(BUCKET_KEYS.map((b) => [b, given[b] ?? left[b] ?? null])) as AgentFacts['quotaLeft'];

/**
 * THE ONE RESOLVER. What is left of her quota is itself an answer of the resolver, so a rule that READS it («لما تخلّص حصتها», `agent.quotaLeft.*`) cannot be one of the
 * layers that make it. The answer is therefore taken in two passes with the SAME computation (`quotaLeftOf`): first without the rules that read the quota, then —
 * with that quota as the fact — with all of them. No rule reads a quota it shaped; with no rule that reads it there is one pass, exactly as before.
 */
export function resolve(state: ResolveState, agent: AgentContext, m: Moment): Resolved {
  if (!state.document.rules.some(readsQuota)) return resolveOnce(state, agent, m, false);
  const first = resolveOnce(state, agent, m, true);
  return resolveOnce(state, { ...agent, facts: { ...agent.facts, quotaLeft: quotaFacts(first.quotaLeft, agent.facts.quotaLeft) } }, m, false);
}

/**
 * RE6 — the pattern's turn: the machine of `pattern.ts` over today's pulls the pattern dealt, then the baskets to try. A step's conditions about her, the queue or the time
 * are decided now (a step that does not fit is passed over); the ones about the order stay as that step's filter.
 */
function planOf(sequence: NonNullable<ShapeState['sequence']>, buckets: readonly BucketKey[], agent: AgentContext, state: ResolveState, m: Moment, facts: Facts): PatternPlan | null {
  const steps = flatten(sequence.pattern);
  const dayStartMs = dayStartOf(m.instantMs, m.minute);
  const rule = state.document.rules.find((r) => r.id === sequence.ruleId);
  const anchor = anchorOf(dayStartMs, m.date, state.runs?.[sequence.ruleId]?.anchorDate ?? rule?.savedOn);
  const cursor = cursorOf({
    steps,
    ...(sequence.pattern.times !== undefined && { times: sequence.pattern.times }),
    lines: (agent.patternLines ?? []).filter((l) => l.rule === sequence.ruleId),
    nowMs: m.instantMs,
    dayStartMs,
    ...(anchor !== undefined && { anchorMs: anchor }),
    holds: (length) => (length.kind === 'UNTIL' ? matches(length.until, facts) : length.kind === 'EVENT' ? eventFires(length.event, length.threshold, agent, state.queue, m) : false),
  });
  if (!cursor) return null;
  const tries = stepsFrom(steps, cursor.step, buckets, (filter) => {
    if (!filter) return undefined;
    const rest = residual(filter, facts);
    return rest === false ? null : rest === true ? undefined : rest;
  });
  return { ruleId: sequence.ruleId, steps: tries, position: { step: cursor.step, used: cursor.used } };
}

function resolveOnce(state: ResolveState, agent: AgentContext, m: Moment, skip: boolean): Resolved {
  const doc = state.document;
  const why: Why[] = [];
  const effects: Effect[] = [];
  let current: ShapeState = structuredClone(state.base);

  if (doc.enabled && doc.rules.length > 0) {
    const facts = factsOf(state, agent, m);
    const assigned = new Set(
      doc.assignments.filter((a) => a.userIds.includes(agent.id) || a.roleIds.some((r) => agent.roleIds.includes(r))).map((a) => a.ruleId)
    );
    const first = planRanksOf(doc);
    const ctx = { state, agent, m, facts, assigned, skip };
    const plannedBy = (ranks: ReturnType<typeof planRanksOf>) => (r: Rule): boolean => !ranks.inPlan.has(r.id) || ranks.planRank.has(r.id);

    // «شغّل/طفّي قاعدة»: the switches of the layers that fit now, the strongest last word, decide which rules count — once, so they cannot chain into a loop.
    const switches = new Map<string, boolean>();
    const firstPass: Layer[] = doc.rules
      .filter((r) => r.enabled && plannedBy(first)(r) && fits(r, ctx))
      .map((rule) => ({ rule, planRank: first.planRank.get(rule.id) ?? Infinity, shape: shapeOf(rule, null) }))
      .sort(weaker);
    let switchedPlan: string | null = null;
    for (const l of firstPass) {
      for (const a of l.rule.then) {
        if (a.action === 'SWITCH_RULE') switches.set(String(a.ruleId), a.on === true);
        else if (a.action === 'SWITCH_PLAN' && doc.plans.some((p) => p.id === String(a.planId))) switchedPlan = String(a.planId);
      }
    }
    // «بدّل الخطة» (RE5b): the same reading — the strongest layer that fits has the last word, once, for this answer only. That plan counts as the enabled one and the
    // others as off; nothing is saved, so when the layer stops fitting the saved plan is back.
    const { planRank, inPlan } = switchedPlan === null ? first : planRanksOf({ ...doc, plans: doc.plans.map((p) => ({ ...p, enabled: p.id === switchedPlan })) });
    const planned = plannedBy({ planRank, inPlan });
    if (switchedPlan !== null) why.push({ ruleId: switchedPlan, code: 'PLAN_SWITCHED', textAr: 'اتبدّلت الخطة بقاعدة ثانية' });
    for (const [id, on] of switches) why.push({ ruleId: id, code: on ? 'SWITCHED_ON' : 'SWITCHED_OFF', textAr: on ? 'اتشغّلت بقاعدة ثانية' : 'اتطفّت بقاعدة ثانية' });

    const layers: Layer[] = [];
    for (const rule of doc.rules) {
      if (!(switches.get(rule.id) ?? rule.enabled) || !planned(rule) || !fits(rule, ctx)) continue;
      const rest = rule.filters ? residual(rule.filters, facts) : true;
      if (rest === false) continue;
      layers.push({ rule, planRank: planRank.get(rule.id) ?? Infinity, shape: shapeOf(rule, rest === true ? null : rest) });
    }
    layers.sort(weaker);

    for (const layer of layers) {
      const next = blend(current, layer.shape, layer.rule.blend, layer.rule.id);
      const label = `«${layer.rule.nameAr}» (${BLEND_MODE_AR[layer.rule.blend]})`;
      if (!next) {
        why.push({ ruleId: layer.rule.id, code: 'REJECTED_EMPTY', textAr: `${label} ما انطبقت: كانت بتخلّي ما في سلة تسحب منها` });
        continue;
      }
      current = next;
      why.push({ ruleId: layer.rule.id, code: 'APPLIED', textAr: `${label} انطبقت` });
      for (const action of layer.shape.effects) effects.push({ ruleId: layer.rule.id, action });
    }
    // The rules that have ended and would otherwise have fitted: said once, so «افحص موظفة» can tell why the base is back.
    for (const rule of doc.rules) {
      if (rule.enabled && !rule.locked && assigned.has(rule.id) && isEnded(rule, state.runs?.[rule.id], facts, m)) why.push({ ruleId: rule.id, code: 'ENDED', textAr: `«${rule.nameAr}» انتهت — رجع الأساس` });
    }
  }

  const { sequence, ...shaped } = current;
  const pattern = sequence && !agent.inForcedHour ? planOf(sequence, current.buckets, agent, state, m, factsOf(state, agent, m)) : null;
  // RE6: said once, in the one sentence of `patternSentence`, so «افحص موظفة» and the dry run tell where she stands in the pattern.
  if (sequence) {
    if (agent.inForcedHour) why.push({ ruleId: sequence.ruleId, code: 'PATTERN_DONE', textAr: `النمط (${patternSentence(sequence.pattern)}) واقف لأنها جوّا ساعة إجبار — الإجبار بيفوز` });
    else if (!pattern) why.push({ ruleId: sequence.ruleId, code: 'PATTERN_DONE', textAr: `النمط (${patternSentence(sequence.pattern)}) خلّص دوراته — رجع الأساس` });
    else why.push({ ruleId: sequence.ruleId, code: 'PATTERN_TURN', textAr: `النمط (${patternSentence(sequence.pattern)}): هلق دورها بالخطوة ${pattern.position.step + 1}${pattern.position.used > 0 ? ` (خدت منها ${pattern.position.used})` : ''}` });
  }
  const quotaLeft = quotaLeftOf(current, agent);
  const exhausted = current.buckets.filter((b) => quotaLeft[b] === 0);
  return { ...shaped, quotaLeft, pullFrom: current.buckets.find((b) => quotaLeft[b] !== 0) ?? null, exhausted, effects, why, pattern };
}
