import type { EngineDeskAgent } from '@/lib/confirmation-center/rules-engine/desk';
import type { EngineDocument, Quota, Rule } from '@/lib/confirmation-center/rules-engine/model';
import type { BucketKey, QueueFacts, QuotaPeriod } from '@/lib/confirmation-center/rules-engine/registry';
import type { AgentContext, Resolved, RuleRun } from '@/lib/confirmation-center/rules-engine/resolve';
import { shiftIntervals } from '@/lib/confirmation-center/rules-engine/segments';
import type { WonBy } from '@/lib/confirmation-center/rules-engine/views';
import { dayGridOf, segmentAt, type GridBase, type DaySegment } from '../../pro/geometry/day-grid';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «جدول اليوم (بالمحرك)» — THE BUILDER (RE3f; pure). It holds NO logic of the engine: the day is cut and answered by the pro editor's day grid (`pro/geometry/day-grid.ts`, read only —
 * the same machinery as the canvas), which asks `resolve()` once per segment per seat, with the change points of the rules' own clocks. Every cell IS `resolve()`'s answer for that seat
 * at the start of its row; this file only lays the answers on one set of time rows, finds the stretches nobody covers, and says which rules won.
 *
 * Ids, minutes, bucket keys, rule names and numbers — no customer field. A girl's name is given by the caller and only when the viewer may read it.
 * ═══════════════════════════════════════════════════════════════════════
 */
export type { WonBy };
export type CellCaps = Partial<Record<BucketKey, Partial<Record<QuotaPeriod, Quota>>>>;

/** One seat in one time row: what the resolver answered for her there. */
export interface DayCell {
  /** She can pull in it: account on, not a rest day, inside her hours. */
  working: boolean;
  /** The buckets she pulls from, in order. */
  buckets: BucketKey[];
  pullFrom: BucketKey | null;
  /** What is left per bucket, in numbers; `null` = no limit. */
  quotaLeft: Partial<Record<BucketKey, number | null>>;
  caps: CellCaps;
  /** The rules that won, in the order the resolver applied them (the last has the last word). */
  wonBy: WonBy[];
  whyAr: string[];
}

export interface DayRow {
  from: number;
  to: number;
}

export interface DaySeat {
  id: string;
  /** Her place in the turn order, from 1. */
  turn: number;
  /** Only when the viewer may read names (`users.view`); otherwise `null` and the screen says «الموظفة رقم N». */
  nameAr: string | null;
  /** One cell per row of the table, in the same order. */
  cells: DayCell[];
}

export interface DayTable {
  day: string;
  rows: DayRow[];
  seats: DaySeat[];
  /** The stretches inside the store's hours where nobody on the desk can pull. */
  gaps: DayRow[];
}

export interface DayTableInput {
  document: EngineDocument;
  /** The desk, in turn order. */
  seats: readonly EngineDeskAgent[];
  /** Her name by id — `null` when the viewer may not read names (then no name is in the answer). */
  names: ReadonlyMap<string, string> | null;
  base: GridBase;
  queue?: QueueFacts;
  runs?: Readonly<Record<string, RuleRun>>;
  /** What each seat did today (counters only) — for «quota left». Absent = nothing done yet (another day than today). */
  counters?: Readonly<Record<string, AgentContext['counters']>>;
  /** `YYYY-MM-DD`, the store's local day, and the instant of its local midnight. */
  day: string;
  dayStartMs: number;
  /** The store's working window, minutes of the day. */
  storeHours: { from: number; to: number };
}

const DAY = 1440;
const APPLIED = 'APPLIED';

export const wonByOf = (resolved: Resolved, rules: ReadonlyMap<string, Rule>): WonBy[] =>
  resolved.why.filter((w) => w.code === APPLIED).map((w) => ({ ruleId: w.ruleId, nameAr: rules.get(w.ruleId)?.nameAr ?? '', oneOff: rules.get(w.ruleId)?.oneOff === true }));

const cellOf = (segment: DaySegment, rules: ReadonlyMap<string, Rule>): DayCell => {
  const { resolved } = segment;
  // The applied layers keep the resolver's order (bottom → top); the rest are said in a fixed order so the same world always reads the same.
  const applied = resolved.why.filter((w) => w.code === APPLIED).map((w) => w.textAr);
  const others = resolved.why.filter((w) => w.code !== APPLIED).map((w) => w.textAr).sort();
  return {
    working: segment.working,
    buckets: [...resolved.buckets],
    pullFrom: resolved.pullFrom,
    quotaLeft: { ...resolved.quotaLeft },
    caps: Object.fromEntries(Object.entries(resolved.caps).map(([bucket, caps]) => [bucket, { ...caps }])) as CellCaps,
    wonBy: wonByOf(resolved, rules),
    whyAr: [...applied, ...others],
  };
};

const merge = (rows: readonly DayRow[]): DayRow[] => {
  const out: DayRow[] = [];
  for (const row of rows) {
    const last = out[out.length - 1];
    if (last && last.to === row.from) last.to = row.to;
    else out.push({ ...row });
  }
  return out;
};

/** The day's table: the resolver's answer for every seat in every stretch of the day. Pure. */
export function buildDayTable(input: DayTableInput): DayTable {
  const rules = new Map(input.document.rules.map((r) => [r.id, r]));
  const grid = dayGridOf({ document: input.document, seats: input.seats, base: input.base, queue: input.queue, runs: input.runs, counters: input.counters, date: input.day, dayStartMs: input.dayStartMs });
  const store = shiftIntervals({ workFrom: input.storeHours.from, workTo: input.storeHours.to });
  const points = new Set<number>([0, DAY]);
  for (const lane of grid.segments) for (const s of lane) points.add(s.from).add(s.to);
  for (const [from, to] of store) points.add(from).add(to);
  const edges = [...points].sort((a, b) => a - b);
  const rows: DayRow[] = edges.slice(0, -1).map((from, i) => ({ from, to: edges[i + 1] }));
  const seats: DaySeat[] = input.seats.map((seat, lane) => ({
    id: seat.id,
    turn: lane + 1,
    nameAr: input.names?.get(seat.id) ?? null,
    // A row lies inside exactly one of her segments (every segment edge is among the row edges), so its cell is that segment's answer.
    cells: rows.map((row) => cellOf(segmentAt(grid, lane, row.from), rules)),
  }));
  const gaps = merge(rows.filter((row, i) => store.some(([f, t]) => row.from >= f && row.from < t) && !seats.some((s) => s.cells[i].working)));
  return { day: input.day, rows, seats, gaps };
}
