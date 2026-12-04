import type { EngineConflict } from '@/lib/confirmation-center/rules-engine/conflicts';
import type { EngineDeskAgent } from '@/lib/confirmation-center/rules-engine/desk';
import type { EngineDocument, Rule } from '@/lib/confirmation-center/rules-engine/model';
import type { BucketKey, QueueFacts } from '@/lib/confirmation-center/rules-engine/registry';
import type { AgentContext, RuleRun } from '@/lib/confirmation-center/rules-engine/resolve';
import { addDays } from '@/lib/confirmation-center/rules-engine/segments';
import { DAY_MINUTES, createGridCache, dayGridOf, dayStartOf, hitRect, layoutOf, type DayGrid, type GridBase, type GridCache, type Lane, type LayerRect, type Layout, type Rect } from '../geometry';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE CANVAS'S WORLD (RE4c; pure — no React, no DOM). The weekly timeline is the geometry's one-day layout laid side by side: day `i` of the view starts at `i × 1440` on the time axis.
 * There is no second copy of any engine logic here: every rectangle is a rectangle of `pro/geometry`'s `layoutOf(dayGridOf(…))`, moved along the axis; its `z` is the engine's own precedence.
 *
 *   · `CanvasWorld` — what the desk, the base and the clock give (seats are opaque ids; a person is never named here).
 *   · `weekLayoutOf` — the days of the view, each from its own grid cache (a pan, a zoom or a hover asks `resolve` for nobody; an edit re-asks only the seats it reaches).
 *   · `cullWeek` — the blocks a viewport needs, by the geometry's own culling, day by day.
 *   · `marksOf` — which blocks and lanes the checker's conflicts light up.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const ZOOM_LEVELS = ['DAY', 'WEEK', 'FORTNIGHT'] as const;
export type ZoomLevel = (typeof ZOOM_LEVELS)[number];
export const LEVEL_DAYS: Record<ZoomLevel, number> = { DAY: 1, WEEK: 7, FORTNIGHT: 14 };
export const LEVEL_AR: Record<ZoomLevel, string> = { DAY: 'يوم', WEEK: 'أسبوع', FORTNIGHT: 'أسبوعين' };

/** What the desk and the store give the canvas. `startDate` is the first day of the view (`YYYY-MM-DD`, the store's local day). */
export interface CanvasWorld {
  seats: readonly EngineDeskAgent[];
  base: GridBase;
  queue?: QueueFacts;
  runs?: Readonly<Record<string, RuleRun>>;
  counters?: Readonly<Record<string, AgentContext['counters']>>;
  startDate: string;
  timezone: string;
}

/** A layer on the week's axis: the geometry's rectangle, moved by its day. `key` is unique in the view; `x` is on the week's axis. */
export interface Block extends LayerRect {
  key: string;
  day: number;
}

export interface DayLayout {
  index: number;
  date: string;
  offset: number;
  layout: Layout;
  /** The day's grid the layout is made from — the coverage heatmap (RE4e) reads it as it is, so no second answer is asked of the resolver. */
  grid: DayGrid;
}

export interface WeekLayout {
  days: DayLayout[];
  world: { w: number; h: number };
  lanes: Lane[];
  blocks: Block[];
  unplaced: string[];
  maxZ: number;
}

/** One cache per day of the view: the grid cache keeps only the last day it was asked about, so a week needs seven. */
export interface WeekCache {
  days: GridCache[];
}
export const createWeekCache = (): WeekCache => ({ days: [] });

export function weekLayoutOf(document: EngineDocument, world: CanvasWorld, level: ZoomLevel, cache?: WeekCache): WeekLayout {
  const count = LEVEL_DAYS[level];
  const days: DayLayout[] = [];
  for (let i = 0; i < count; i++) {
    const date = addDays(world.startDate, i);
    const dayCache = cache ? (cache.days[i] ??= createGridCache()) : undefined;
    const grid = dayGridOf({ document, seats: world.seats, base: world.base, queue: world.queue, runs: world.runs, counters: world.counters, date, dayStartMs: dayStartOf(date, world.timezone) }, dayCache);
    days.push({ index: i, date, offset: i * DAY_MINUTES, layout: layoutOf(grid), grid });
  }
  const first = days[0].layout;
  // A rule held both by name and by role is two layers of the SAME rule on the same seat at the same minute — one block on the canvas (a React key must be unique, and so must a block).
  const seen = new Set<string>();
  const blocks = days
    .flatMap((d) => d.layout.rects.map((r): Block => ({ ...r, key: `${d.index}|${r.id}`, day: d.index, x: r.x + d.offset })))
    .filter((b) => !seen.has(b.key) && !!seen.add(b.key));
  const unplaced = [...new Set(days.flatMap((d) => d.layout.unplaced))].sort();
  return { days, world: { w: count * DAY_MINUTES, h: first.world.h }, lanes: first.lanes, blocks, unplaced, maxZ: Math.max(0, ...days.map((d) => d.layout.maxZ)) };
}

/** The blocks that touch a world rectangle of the week's axis (the geometry's culling, once per day the rectangle reaches). */
export function cullWeek(week: WeekLayout, view: Rect): Block[] {
  const out: Block[] = [];
  for (const d of week.days) {
    if (view.x + view.w <= d.offset || view.x >= d.offset + DAY_MINUTES) continue;
    for (const r of hitRect(d.layout, { ...view, x: view.x - d.offset })) out.push({ ...r, key: `${d.index}|${r.id}`, day: d.index, x: r.x + d.offset });
  }
  return out;
}

/** The rules a seat holds by name or by role — for the lane's own list (the phone) and the «who holds what» of a block. */
export function rulesOfSeat(document: EngineDocument, seat: EngineDeskAgent): Rule[] {
  const mine = new Set(document.assignments.filter((a) => a.userIds.includes(seat.id) || a.roleIds.some((r) => seat.jobRoleIds.includes(r))).map((a) => a.ruleId));
  return document.rules.filter((r) => mine.has(r.id));
}

/** The bucket a rule is coloured by: the first one it pulls; `ORDER` for a rule that only orders; `NONE` for a rule that pulls nothing. */
export type BucketColour = BucketKey | 'ORDER' | 'NONE';
export function bucketOf(rule: Rule): BucketColour {
  if (rule.blend === 'ORDER') return 'ORDER';
  const pull = rule.then.find((a) => a.action === 'PULL');
  const first = (pull?.buckets as BucketKey[] | undefined)?.[0];
  return first ?? 'NONE';
}

export type Mark = 'ERROR' | 'WARN';
export interface Marks {
  /** `block.key` → the conflicts that light it. */
  blocks: Map<string, EngineConflict[]>;
  /** `seat id` → the conflicts that name her (or that sit on the desk with one of her blocks lit). */
  lanes: Map<string, EngineConflict[]>;
  /** The rules a coverage gap names. */
  gaps: Set<string>;
}
const GAP_CODES: ReadonlySet<string> = new Set(['COVERAGE_GAP', 'BUCKET_UNPULLED']);

/** A conflict lights the blocks of the rules it names, on the lanes it names (all the lanes that hold the rule when it names none). Nothing is guessed in time: the checker names rules and girls, not minutes. */
export function marksOf(conflicts: readonly EngineConflict[], week: WeekLayout): Marks {
  const marks: Marks = { blocks: new Map(), lanes: new Map(), gaps: new Set() };
  const push = (m: Map<string, EngineConflict[]>, k: string, c: EngineConflict) => m.set(k, [...(m.get(k) ?? []), c]);
  for (const c of conflicts) {
    if (GAP_CODES.has(c.code)) for (const id of c.ruleIds) marks.gaps.add(id);
    const rules = new Set(c.ruleIds);
    const seats = new Set(c.agentIds);
    for (const b of week.blocks) {
      if (!rules.has(b.ruleId)) continue;
      const seat = week.lanes[b.lane].seatId;
      if (seats.size > 0 && !seats.has(seat)) continue;
      push(marks.blocks, b.key, c);
      if (!(marks.lanes.get(seat) ?? []).includes(c)) push(marks.lanes, seat, c);
    }
  }
  return marks;
}

export const worstOf = (cs: readonly EngineConflict[] | undefined): Mark | null => (!cs || cs.length === 0 ? null : cs.some((c) => c.severity === 'ERROR') ? 'ERROR' : 'WARN');
