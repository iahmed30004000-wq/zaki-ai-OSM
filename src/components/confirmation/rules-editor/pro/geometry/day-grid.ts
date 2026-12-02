import { zonedTimeToInstant } from '@/lib/business-calendar';
import type { EngineDeskAgent } from '@/lib/confirmation-center/rules-engine/desk';
import type { EngineDocument, Rule, Selection } from '@/lib/confirmation-center/rules-engine/model';
import { fieldByKey, type QueueFacts } from '@/lib/confirmation-center/rules-engine/registry';
import { SHIFT_EDGE_MINUTES, planRanksOf, precedenceTie, resolve, type AgentContext, type BaseState, type Resolved, type RuleRun } from '@/lib/confirmation-center/rules-engine/resolve';
import { NEUTRAL_QUEUE, agentContextOf, isWorking, ruleMinutes, shiftIntervals } from '@/lib/confirmation-center/rules-engine/segments';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE DAY GRID (RE4b; pure TypeScript — no React, no DOM, nothing reachable from a screen yet).
 *
 * One store-local day, one lane per seat the desk provides. For each lane the day is cut at its CHANGE POINTS (where a shift, a rule's window, an «at», a duration's end, a
 * forced slot or — for a rule that reads the clock — an hour it names starts or stops mattering) and `resolve()` is asked ONCE per segment. There is no second copy of the engine's
 * logic here: the layers of a segment are the `APPLIED` / `REJECTED_EMPTY` lines of `resolve().why`, which the engine writes bottom → top in its own precedence order, so the
 * picture the canvas draws is the truth `resolve` gives. `segments.ts` does the same for the 7-day conflict checker; this is the one-day, memoised form for a frame.
 *
 * Lanes are SEATS (opaque ids; the number is the seat's place in the list). A person is never named: `EngineDeskAgent` has no name, and none is read.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const DAY_MINUTES = 1440;
const HOUR = 60;

export type GridBase = BaseState & {
  /** Minutes of the day where a forced slot (today's forced hours) starts or stops — extra change points. */
  boundaries?: readonly number[];
};

export interface DayInput {
  document: EngineDocument;
  /** The people the desk provides, one lane each, in the order the screen shows. */
  seats: readonly EngineDeskAgent[];
  base: GridBase;
  /** Absent = the checker's neutral queue («الجديد» has something in it). */
  queue?: QueueFacts;
  runs?: Readonly<Record<string, RuleRun>>;
  /** What each seat did today (counters only), for «how much quota is left». Absent = nothing done yet. */
  counters?: Readonly<Record<string, AgentContext['counters']>>;
  /** `YYYY-MM-DD`, the store's local day. */
  date: string;
  /** The instant of that day's local midnight (see `dayStartOf`). A day with a clock change is off by that hour for a duration's end, as `segments.ts` is. */
  dayStartMs: number;
}

/** A rule that is a layer at some minute: bottom → top in the engine's precedence order. `rejected` = it fitted but «يقيّد» would have left no bucket, so the engine kept the state. */
export interface LayerRef {
  ruleId: string;
  rejected: boolean;
}

export interface DaySegment {
  lane: number;
  /** Minutes of the day, `[from, to)`. */
  from: number;
  to: number;
  /** Account on, not a rest day, inside her hours. */
  working: boolean;
  /** `resolve()`'s own answer at `from`; it stands for the whole segment. Shared between seats that cannot differ — read only. */
  resolved: Resolved;
  layers: readonly LayerRef[];
  /** Applied rules that tie with another applied rule on everything but the id (`precedenceTie`) — only the id decides between them. Sorted. */
  tied: readonly string[];
}

export interface DayGrid {
  date: string;
  weekday: number;
  dayStartMs: number;
  seats: readonly EngineDeskAgent[];
  /** `segments[lane]` tile `[0, 1440)` in order. */
  segments: readonly (readonly DaySegment[])[];
  /** Rules no seat on the desk holds (by her id or by one of her roles), sorted by id. */
  unplaced: readonly string[];
}

export const weekdayOf = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay();

/** The instant of local midnight of `date` in `timezone`. */
export function dayStartOf(date: string, timezone: string): number {
  const [year, month, day] = date.split('-').map(Number);
  return zonedTimeToInstant(timezone, year, month, day, 0, 0).getTime();
}

/**
 * Where a condition about the CLOCK can change its answer. «الساعة» is a whole number, so a comparison with the numbers it names (> ≥ < ≤ = ≠ in between) flips only at `v`
 * or `v + 1` o'clock for each number `v` it names — two points per number, not twenty-four. The weekday and the date are constant over a day. A clock field this code does not
 * know is treated as «could change every hour».
 */
function clockPoints(s: Selection | null | undefined, into: Set<number>): void {
  for (const i of s?.items ?? []) {
    if (!('field' in i)) {
      clockPoints(i, into);
      continue;
    }
    if (fieldByKey(i.field)?.noun !== 'TIME' || i.field === 'time.weekday' || i.field === 'time.date') continue;
    const named = (Array.isArray(i.value) ? i.value : [i.value]).filter((v): v is number => typeof v === 'number');
    if (i.field !== 'time.hour' || named.length === 0) for (let h = 1; h < 24; h++) into.add(h * HOUR);
    else for (const v of named) into.add(v * HOUR).add((v + 1) * HOUR);
  }
}

interface Solved {
  resolved: Resolved;
  layers: LayerRef[];
  tied: string[];
}

const readsTheShift = (r: Rule): boolean => r.when.kind === 'EVENT' && (r.when.event === 'SHIFT_START' || r.when.event === 'SHIFT_END');

function pointsOf(seat: EngineDeskAgent, rules: readonly Rule[], boundaries: readonly number[], runs: DayInput['runs'], dayStartMs: number): number[] {
  const pts = new Set<number>([0, DAY_MINUTES, ...boundaries, seat.workFrom, seat.workTo]);
  // «أول الدوام» / «آخر الدوام» are the first and last hour of her shift: those edges only matter to a rule that waits for them
  if (rules.some(readsTheShift)) [seat.workFrom + SHIFT_EDGE_MINUTES, seat.workTo - SHIFT_EDGE_MINUTES].forEach((m) => pts.add(m));
  for (const [f, t] of shiftIntervals(seat)) {
    pts.add(f);
    pts.add(t);
  }
  for (const r of rules) {
    for (const m of ruleMinutes(r)) pts.add(m);
    clockPoints(r.filters, pts);
    clockPoints(r.end?.until, pts);
    const started = runs?.[r.id]?.startedAtMs;
    if (started !== undefined && r.end?.durationMinutes !== undefined) pts.add(Math.ceil((started + r.end.durationMinutes * 60_000 - dayStartMs) / 60_000));
  }
  return [...pts].filter((p) => Number.isInteger(p) && p >= 0 && p <= DAY_MINUTES).sort((a, b) => a - b);
}

type SeatSegments = Omit<DaySegment, 'lane'>[];

/**
 * What a frame remembers between calls: each seat's segments, under a signature of everything that can change her answer (the rules she holds and where they stand in the plans,
 * her hours, her counters, the base, the queue, the runs, the day). An edit to one rule therefore re-asks `resolve` only for the seats that hold it; a pan, a zoom or a hover
 * asks for nobody. Only the seats of the last call are kept. A hit is never different from a cold answer (tested).
 */
export interface GridCache {
  stats: { hits: number; misses: number };
  size(): number;
  entries: Map<string, SeatSegments>;
}
export function createGridCache(): GridCache {
  const cache: GridCache = { stats: { hits: 0, misses: 0 }, size: () => cache.entries.size, entries: new Map() };
  return cache;
}

export function dayGridOf(input: DayInput, cache?: GridCache): DayGrid {
  const { document: doc, seats, base } = input;
  const weekday = weekdayOf(input.date);
  const queue = input.queue ?? NEUTRAL_QUEUE;
  const shape: BaseState = { buckets: base.buckets, filters: base.filters, caps: base.caps, stack: base.stack };
  const boundaries = base.boundaries ?? [];
  const ruleById = new Map(doc.rules.map((r) => [r.id, r]));
  const { planRank, inPlan } = planRanksOf(doc);
  const held = new Set<string>();
  const memo = new Map<string, Solved>();
  const kept = new Map<string, SeatSegments>();
  const everything = cache ? JSON.stringify([input.date, input.dayStartMs, shape, boundaries, queue, doc.enabled]) : '';
  const ruleJson = cache ? new Map(doc.rules.map((r) => [r.id, JSON.stringify(r)])) : null;

  const solve = (document: EngineDocument, ctx: AgentContext, minute: number): Solved => {
    const resolved = resolve({ document, base: shape, queue, runs: input.runs }, ctx, { instantMs: input.dayStartMs + minute * 60_000, date: input.date, minute, weekday });
    const layers = resolved.why.filter((w) => w.code === 'APPLIED' || w.code === 'REJECTED_EMPTY').map((w) => ({ ruleId: w.ruleId, rejected: w.code === 'REJECTED_EMPTY' }));
    const applied = resolved.why.filter((w) => w.code === 'APPLIED').flatMap((w) => ruleById.get(w.ruleId) ?? []);
    const tied = new Set<string>();
    for (let i = 0; i < applied.length; i++) {
      for (let j = i + 1; j < applied.length; j++) {
        if (!precedenceTie(applied[i], planRank.get(applied[i].id) ?? Infinity, applied[j], planRank.get(applied[j].id) ?? Infinity)) continue;
        tied.add(applied[i].id);
        tied.add(applied[j].id);
      }
    }
    return { resolved, layers, tied: [...tied].sort() };
  };

  const segments = seats.map((seat, lane) => {
    const mine = new Set(doc.assignments.filter((a) => a.userIds.includes(seat.id) || a.roleIds.some((r) => seat.jobRoleIds.includes(r))).map((a) => a.ruleId));
    for (const id of mine) held.add(id);
    const rules = doc.rules.filter((r) => mine.has(r.id));
    const counters = input.counters?.[seat.id];
    let signature = '';
    if (cache && ruleJson) {
      const heldSig = rules.map((r) => `${ruleJson.get(r.id)}|${planRank.get(r.id) ?? (inPlan.has(r.id) ? 'x' : '-')}|${JSON.stringify(input.runs?.[r.id] ?? null)}`).sort().join('~');
      signature = `${everything}|${heldSig}|${JSON.stringify([seat.workFrom, seat.workTo, seat.restDays, seat.disabled, seat.jobRoleIds, counters ?? null])}`;
      const hit = cache.entries.get(signature) ?? kept.get(signature);
      if (hit) {
        cache.stats.hits++;
        kept.set(signature, hit);
        return hit.map((s) => ({ ...s, lane }));
      }
      cache.stats.misses++;
    }
    // the resolver reads only the rules a seat holds (any other is never her layer), so it is asked about a document cut down to them: the same answer for a fraction of the work
    const hers: EngineDocument = { ...doc, rules, assignments: doc.assignments.filter((a) => mine.has(a.ruleId)) };
    // what can make two seats answer differently: the rules she holds, her hours (only a rule that waits for the shift reads them), her first role, whether she works, her counters, and the minute
    const hours = rules.some(readsTheShift) ? `${seat.workFrom}-${seat.workTo}` : '';
    // holding no rule, a seat is the base: one answer, whoever she is and whatever the minute
    const who = `${[...mine].sort().join(',')}|${mine.size ? hours : ''}|${mine.size ? (seat.jobRoleIds[0] ?? '') : ''}|${counters ? JSON.stringify(counters) : ''}`;
    const pts = pointsOf(seat, rules, boundaries, input.runs, input.dayStartMs);
    const out: SeatSegments = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const from = pts[i];
      const to = pts[i + 1];
      if (to <= from) continue;
      const working = isWorking(seat, weekday, from);
      const key = `${who}|${working ? 1 : 0}|${mine.size ? from : ''}`;
      let solved = memo.get(key);
      if (!solved) {
        solved = solve(hers, { ...agentContextOf(seat, working), counters: counters ?? {} }, from);
        memo.set(key, solved);
      }
      out.push({ from, to, working, resolved: solved.resolved, layers: solved.layers, tied: solved.tied });
    }
    if (cache) kept.set(signature, out);
    return out.map((s) => ({ ...s, lane }));
  });
  if (cache) cache.entries = kept;

  return { date: input.date, weekday, dayStartMs: input.dayStartMs, seats, segments, unplaced: doc.rules.map((r) => r.id).filter((id) => !held.has(id)).sort() };
}

/** The segment of a lane that holds a minute (clamped into the day). */
export function segmentAt(grid: DayGrid, lane: number, minute: number): DaySegment {
  const segs = grid.segments[lane];
  const m = Math.min(DAY_MINUTES - 1, Math.max(0, Math.floor(minute)));
  let lo = 0;
  let hi = segs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (segs[mid].from <= m) lo = mid;
    else hi = mid - 1;
  }
  return segs[lo];
}
