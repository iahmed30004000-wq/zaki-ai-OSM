import { DAY_MINUTES, type DayGrid } from './day-grid';
import type { Rect } from './types';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE CANVAS LAYOUT (RE4b; pure). A time axis × lanes:
 *
 *   x = minutes of the store's local day (0–1440) · y = lane units, `LANE_HEIGHT` per lane · one LANE PER SEAT, in the order the desk gave them (the lane carries the opaque seat
 *   id and its number — never a name).
 *
 * Each rule layer is a rectangle: the maximal run of day-grid segments in which that rule is a layer of that seat at that height of the stack. `z` is the layer's place in the
 * stack at that moment — 0 = the lowest the engine applies, the highest = the one with the last word — i.e. the order of `resolve().why`, which IS the engine's precedence order.
 * A higher layer is drawn nested inside the one below it (inset by `step` on each side), so the lane's middle line crosses every layer and the strongest sits innermost.
 * `rejected` marks a layer that fitted but was refused by the coverage guard.
 *
 * Deterministic: the same grid gives the same layout, byte for byte, and the order of the rules in the document changes nothing. Rectangles come out sorted by lane, start,
 * z, rule id.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const LANE_HEIGHT = 48;
const LANE_PAD = 3;
const MIN_LAYER_HEIGHT = 10;
const MAX_STEP = 4;

export interface LayerRect extends Rect {
  /** Stable identity: lane, rule, start, z. */
  id: string;
  ruleId: string;
  lane: number;
  /** Minutes of the day, `[from, to)`; `x = from`, `w = to - from`. */
  from: number;
  to: number;
  z: number;
  rejected: boolean;
}

export interface Lane {
  index: number;
  /** The seat's opaque id. */
  seatId: string;
  /** Her place in the list, from 1 — what the screen may call her when it must not name her. */
  seatNo: number;
  y: number;
  h: number;
  /** Where she works today, merged `[from, to)` minutes; empty on a rest day or a switched-off account. */
  working: [number, number][];
  disabled: boolean;
}

export interface Layout {
  date: string;
  world: { w: number; h: number };
  lanes: Lane[];
  rects: LayerRect[];
  /** The highest stack height anywhere (0 = no layer at all). */
  maxZ: number;
  /** Rules no seat on the desk holds. */
  unplaced: string[];
}

export function compareRects(a: LayerRect, b: LayerRect): number {
  return a.lane - b.lane || a.from - b.from || a.z - b.z || (a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0);
}

export function layoutOf(grid: DayGrid): Layout {
  const lanes: Lane[] = [];
  const runs: Omit<LayerRect, 'x' | 'y' | 'w' | 'h'>[] = [];
  let maxZ = 0;
  for (const [lane, segs] of grid.segments.entries()) {
    const seat = grid.seats[lane];
    const working: [number, number][] = [];
    let open = new Map<string, (typeof runs)[number]>();
    const nth = new Map<string, number>(); // runs opened so far per (rule, layer): the segment index inside the key
    for (const s of segs) {
      if (s.working) {
        const last = working[working.length - 1];
        if (last && last[1] === s.from) last[1] = s.to;
        else working.push([s.from, s.to]);
      }
      const next = new Map<string, (typeof runs)[number]>();
      s.layers.forEach((l, z) => {
        const key = `${l.ruleId}|${z}|${l.rejected ? 1 : 0}`;
        let run = open.get(key);
        if (run) run.to = s.to;
        else {
          const slot = `${l.ruleId}|${z}`;
          const n = nth.get(slot) ?? 0;
          nth.set(slot, n + 1);
          run = { id: `${seat.id}|${l.ruleId}|${z}|${n}`, ruleId: l.ruleId, lane, from: s.from, to: s.to, z, rejected: l.rejected };
          runs.push(run);
        }
        next.set(key, run);
        maxZ = Math.max(maxZ, z);
      });
      open = next;
    }
    lanes.push({ index: lane, seatId: seat.id, seatNo: lane + 1, y: lane * LANE_HEIGHT, h: LANE_HEIGHT, working, disabled: seat.disabled });
  }
  const step = maxZ === 0 ? 0 : Math.min(MAX_STEP, (LANE_HEIGHT - 2 * LANE_PAD - MIN_LAYER_HEIGHT) / (2 * maxZ));
  const rects: LayerRect[] = runs
    .map((r) => ({ ...r, x: r.from, w: r.to - r.from, y: r.lane * LANE_HEIGHT + LANE_PAD + r.z * step, h: LANE_HEIGHT - 2 * LANE_PAD - 2 * r.z * step }))
    .sort(compareRects);
  return { date: grid.date, world: { w: DAY_MINUTES, h: lanes.length * LANE_HEIGHT }, lanes, rects, maxZ, unplaced: [...grid.unplaced] };
}

// ───────────────────────── per-lane index (built once per layout, never stored in it) ─────────────────────────

export interface LaneIndex {
  /** Each lane's rectangles in layout order (by start), and the running maximum of their ends — so a scan back from a point stops as soon as nothing earlier can reach it. */
  byLane: LayerRect[][];
  maxTo: number[][];
}

const indexes = new WeakMap<Layout, LaneIndex>();
export function laneIndexOf(layout: Layout): LaneIndex {
  let idx = indexes.get(layout);
  if (!idx) {
    const byLane: LayerRect[][] = layout.lanes.map(() => []);
    for (const r of layout.rects) byLane[r.lane].push(r);
    idx = { byLane, maxTo: byLane.map((rs) => rs.reduce<number[]>((acc, r, i) => (acc.push(Math.max(r.to, i ? acc[i - 1] : 0)), acc), [])) };
    indexes.set(layout, idx);
  }
  return idx;
}

/**
 * The rectangles of one lane that overlap the minutes `(left, right)`: `to > left` and `from < right` (or `from <= right` when `closed`, for a single point).
 * Binary search for the last start, then a scan back that stops at the running maximum.
 */
export function laneRectsIn(idx: LaneIndex, lane: number, left: number, right: number, closed = false): LayerRect[] {
  const rs = idx.byLane[lane];
  if (!rs) return [];
  let lo = 0;
  let hi = rs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (closed ? rs[mid].from <= right : rs[mid].from < right) lo = mid + 1;
    else hi = mid;
  }
  const out: LayerRect[] = [];
  for (let i = lo - 1; i >= 0 && idx.maxTo[lane][i] > left; i--) if (rs[i].to > left) out.push(rs[i]);
  return out.reverse();
}

/** The stack at a minute of a lane, bottom → top (z = 0, 1, …): what `resolve` says applies there. */
export function layersAt(layout: Layout, lane: number, minute: number): LayerRect[] {
  return laneRectsIn(laneIndexOf(layout), lane, minute, minute, true).sort((a, b) => a.z - b.z);
}
