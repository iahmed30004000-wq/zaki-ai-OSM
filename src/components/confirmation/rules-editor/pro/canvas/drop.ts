import { addDays } from "@/lib/confirmation-center/rules-engine/segments";
import type { EngineChange } from "@/lib/confirmation-center/rules-engine/guard";
import type {
  Rule,
  Schedule,
  Window,
} from "@/lib/confirmation-center/rules-engine/model";
import {
  DAY_MINUTES,
  LANE_HEIGHT,
  rectToScreen,
  screenToWorld,
  snapMinute,
  visibleWorld,
  type Point,
  type Rect,
  type Viewport as GeoViewport,
} from "../geometry";
import type { DropPayload } from "../drop/bridge";
import {
  REFUSALS,
  STEP,
  assignmentOf,
  hhmm,
  type EditCtx,
  type Plan,
} from "./edit";
import { spanText, weekdayOfDate } from "./text";
import type { WeekLayout } from "./world";

/**
 * THE DROP ONTO THE CANVAS (RL-B1; pure). A saved rule dropped on a seat's row is ASSIGNED to that seat (its own hours stay); a template's rule dropped at a time is MADE there — its window is the dropped time and
 * the rule's own length (a rule with no hours of its own stays all-day) — and assigned to the seat. Nothing here judges: the changes go to the editor's `preview` / `applyMany` (the engine's `applyChange`, the same check the simple editor's drop asks), and a refusal
 * is that ONE sentence.
 */

export interface DropTarget {
  lane: number;
  day: number;
  /** Minute of that day, snapped. */
  minute: number;
}

export const DROP_REFUSALS = {
  ALREADY: "هالموظفة معيّنة على هالقاعدة أصلاً.",
  OUTSIDE: "اسحبي القاعدة فوق صف موظفة على اللوحة.",
} as const;

/** The length a template's rule takes when it has no window of its own. */
export const DEFAULT_DROP_MINUTES = 120;

const clamp = (m: number, max = DAY_MINUTES - 1): number =>
  Math.max(0, Math.min(max, m));
const laneOf = (week: WeekLayout, wy: number): number =>
  Math.max(0, Math.min(week.lanes.length - 1, Math.floor(wy / LANE_HEIGHT)));
const dayOf = (week: WeekLayout, wx: number): number =>
  Math.max(0, Math.min(week.days.length - 1, Math.floor(wx / DAY_MINUTES)));

/** The seat, day and time under a point of the plot (screen pixels from its top-left); null when the point is off the plot. */
export function dropTargetAt(
  week: WeekLayout,
  geo: GeoViewport,
  plot: { width: number; height: number },
  p: Point,
): DropTarget | null {
  if (
    week.lanes.length === 0 ||
    p.x < 0 ||
    p.y < 0 ||
    p.x > plot.width ||
    p.y > plot.height
  )
    return null;
  const w = screenToWorld(geo, p);
  if (
    w.y < 0 ||
    w.y >= week.lanes.length * LANE_HEIGHT ||
    w.x < 0 ||
    w.x >= week.world.w
  )
    return null;
  const day = dayOf(week, w.x);
  return {
    lane: laneOf(week, w.y),
    day,
    minute: clamp(snapMinute(w.x - week.days[day].offset, STEP)),
  };
}

/** The keyboard's drop: the chosen seat, at the time a quarter of the way into what the view shows. */
export function dropTargetOnLane(
  week: WeekLayout,
  geo: GeoViewport,
  lane: number,
): DropTarget {
  const vis = visibleWorld(geo);
  const x = Math.max(0, Math.min(week.world.w - 1, vis.x + vis.w / 4));
  const day = dayOf(week, x);
  return {
    lane: Math.max(0, Math.min(week.lanes.length - 1, lane)),
    day,
    minute: clamp(snapMinute(x - week.days[day].offset, STEP)),
  };
}

const minutesOf = (t: string): number =>
  Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

function windowOf(s: Schedule): Window | undefined {
  return s.kind === "ONCE" ? undefined : s.window;
}

/** The length a rule's own window has (its «once» has none): else the default. */
export function lengthOf(rule: Rule): number {
  if (rule.when.kind !== "SCHEDULE") return DEFAULT_DROP_MINUTES;
  const w = windowOf(rule.when.schedule);
  const len = w ? minutesOf(w.to) - minutesOf(w.from) : 0;
  return len > 0 ? len : DEFAULT_DROP_MINUTES;
}

/** The rule with its hours put at `from` (its own length): the weekly kinds take the dropped weekday, a «once» takes the dropped date. */
function placed(rule: Rule, t: DropTarget, week: WeekLayout): Rule | string {
  if (rule.when.kind !== 'SCHEDULE') return REFUSALS.EVENT;
  const s = rule.when.schedule;
  const date = week.days[t.day].date;
  const own = windowOf(s);
  // «الأسبوع الجاي» / «بكرا» are written the way the engine can place them: a real date range from the store's today (the drop is dated here, in the week on screen — the door's own relative schedule counts from the day it is saved (RE5a)).
  if (s.kind === 'RELATIVE') {
    const today = week.days[0].date;
    const len = lengthOf(rule);
    const from = clamp(Math.min(t.minute, DAY_MINUTES - 1 - len));
    const window: Window = { from: hhmm(from), to: hhmm(clamp(from + len)) };
    const first = s.unit === 'DAY' ? addDays(today, s.offset) : addDays(today, 7 * s.offset - weekdayOfDate(today));
    return { ...rule, when: { kind: 'SCHEDULE', schedule: { kind: 'RANGE', from: first, to: s.unit === 'DAY' ? first : addDays(first, 6), weekdays: [], window } } };
  }
  // A rule with no hours of its own (all day: «طلبات الليل أول») keeps that — the drop only says whose it is. A «once» always takes the dropped date and time.
  if (!own && s.kind !== 'ONCE') return rule;
  const len = lengthOf(rule);
  const from = clamp(Math.min(t.minute, DAY_MINUTES - 1 - len));
  const window: Window = { from: hhmm(from), to: hhmm(clamp(from + len)) };
  const next: Schedule = s.kind === 'ONCE' ? { ...s, date, at: window.from } : { ...s, weekdays: [weekdayOfDate(date)], window };
  return { ...rule, when: { kind: 'SCHEDULE', schedule: next } };
}

export function planDrop(
  ctx: EditCtx,
  payload: DropPayload,
  t: DropTarget,
): Plan {
  const seat = ctx.week.lanes[t.lane];
  if (!seat) return { ok: false, sentence: DROP_REFUSALS.OUTSIDE };
  if (payload.kind === "RULE") {
    if (!ctx.rules.get(payload.ruleId))
      return { ok: false, sentence: REFUSALS.NO_RULE };
    const a = assignmentOf(ctx.document, payload.ruleId);
    if (a?.userIds.includes(seat.seatId))
      return { ok: false, sentence: DROP_REFUSALS.ALREADY };
    return {
      ok: true,
      changes: [
        {
          kind: "ASSIGN",
          ruleId: payload.ruleId,
          userIds: [...(a?.userIds ?? []), seat.seatId],
          roleIds: [...(a?.roleIds ?? [])],
        },
      ],
    };
  }
  const taken = new Set(ctx.document.rules.map((r) => r.id));
  let id = payload.rule.id;
  for (let n = 2; taken.has(id); n++) id = `${payload.rule.id}-${n}`;
  const rule = placed({ ...payload.rule, id }, t, ctx.week);
  if (typeof rule === "string") return { ok: false, sentence: rule };
  const changes: EngineChange[] = [
    {
      kind: "SAVE_RULE",
      rule,
      assignment: { userIds: [seat.seatId], roleIds: [] },
    },
  ];
  return { ok: true, changes };
}

/** What the drag shows for a drop: the seat's row, a line at the time, the window the rule would take (a saved rule: its own hours on that day, when it has them). */
export function dropGhost(
  ctx: EditCtx,
  payload: DropPayload,
  t: DropTarget,
  geo: GeoViewport,
): { ghost: Rect; label: string } {
  const rule =
    payload.kind === "RULE" ? ctx.rules.get(payload.ruleId) : payload.rule;
  const own =
    payload.kind === "RULE" && rule?.when.kind === "SCHEDULE"
      ? windowOf(rule.when.schedule)
      : undefined;
  const len = rule ? lengthOf(rule) : DEFAULT_DROP_MINUTES;
  const from = own
    ? minutesOf(own.from)
    : clamp(Math.min(t.minute, DAY_MINUTES - 1 - len));
  const to = own ? minutesOf(own.to) : from + len;
  const day = ctx.week.days[t.day];
  const world: Rect = {
    x: day.offset + from,
    y: t.lane * LANE_HEIGHT + 4,
    w: Math.max(0, to - from),
    h: LANE_HEIGHT - 8,
  };
  return {
    ghost: rectToScreen(geo, world),
    label:
      `${rule?.nameAr ?? ""} ${own || payload.kind === "TEMPLATE" ? spanText(from, to) : ""}`.trim(),
  };
}
