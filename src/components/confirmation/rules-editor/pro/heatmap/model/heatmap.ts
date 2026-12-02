import type { BucketKey } from '@/lib/confirmation-center/rules-engine/registry';
import { DAY_MINUTES, type DayGrid } from '../../geometry/day-grid';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE HEATMAP MODEL (RE4b; pure): the day as a grid of (seat lane × minute bucket) cells, each one `resolve()`'s own answer — read from the day grid, which asks the resolver
 * once per change-point segment and keeps no second copy of its logic. A cell is its FIRST minute; `steady` says nothing changes inside the cell, so the answer holds for every
 * minute of it. Engine nouns and opaque ids only: the lane is the seat's index, rules are ids, buckets are the engine's keys.
 *
 *   · which bucket she pulls (`pullFrom`: the first with quota left), the quota left on it (`null` = no limit; when every quota is spent, on her first bucket — 0), what is
 *     exhausted, and whether she can pull «الجديد» now (`pullsNew`: it is one of her buckets and its quota is not 0);
 *   · a seat that is not working in the minute pulls nothing (`working: false`, `pullFrom: null`) — the layers that are scheduled are still listed;
 *   · per column: how many work, how many of them can pull «الجديد», and a GAP when someone works and nobody can;
 *   · conflicts: `refused` = rules whose «يقيّد» the coverage guard refused; `tied` = applied rules that tie on everything but the id (`precedenceTie`).
 * ═══════════════════════════════════════════════════════════════════════
 */

export interface HeatCell {
  lane: number;
  col: number;
  /** Minutes of the day, `[from, to)`. */
  from: number;
  to: number;
  working: boolean;
  pullFrom: BucketKey | null;
  buckets: readonly BucketKey[];
  quotaLeft: number | null;
  exhausted: readonly BucketKey[];
  pullsNew: boolean;
  steady: boolean;
  /** Rules that are layers here, bottom → top, refused ones included. */
  layerIds: readonly string[];
  refused: readonly string[];
  tied: readonly string[];
}

export interface HeatColumn {
  col: number;
  from: number;
  to: number;
  working: number;
  pullingNew: number;
  gap: boolean;
}

/** A run of minutes where somebody works and nobody can pull «الجديد». */
export interface HeatGap {
  from: number;
  to: number;
}

export interface Heatmap {
  date: string;
  bucketMinutes: number;
  cols: number;
  /** Lane-major: `cells[lane * cols + col]`. */
  cells: HeatCell[];
  columns: HeatColumn[];
  gaps: HeatGap[];
}

export function heatmapOf(grid: DayGrid, bucketMinutes: number): Heatmap {
  if (!Number.isInteger(bucketMinutes) || bucketMinutes <= 0 || DAY_MINUTES % bucketMinutes !== 0) throw new RangeError(`a heatmap bucket must be a whole number of minutes that divides the day, got ${bucketMinutes}`);
  const cols = DAY_MINUTES / bucketMinutes;
  const cells: HeatCell[] = [];
  for (const [lane, segs] of grid.segments.entries()) {
    let at = 0;
    for (let col = 0; col < cols; col++) {
      const from = col * bucketMinutes;
      const to = from + bucketMinutes;
      while (segs[at].to <= from) at++;
      const s = segs[at];
      const r = s.resolved;
      const on = s.working;
      const buckets = on ? r.buckets : [];
      cells.push({
        lane,
        col,
        from,
        to,
        working: on,
        pullFrom: on ? r.pullFrom : null,
        buckets,
        quotaLeft: buckets.length > 0 ? (r.quotaLeft[r.pullFrom ?? buckets[0]] ?? null) : null,
        exhausted: on ? r.exhausted : [],
        pullsNew: buckets.includes('NEW') && r.quotaLeft.NEW !== 0,
        steady: s.to >= to,
        layerIds: s.layers.map((l) => l.ruleId),
        refused: s.layers.filter((l) => l.rejected).map((l) => l.ruleId),
        tied: s.tied,
      });
    }
  }
  const columns: HeatColumn[] = [];
  const gaps: HeatGap[] = [];
  for (let col = 0; col < cols; col++) {
    let working = 0;
    let pullingNew = 0;
    for (let lane = 0; lane < grid.segments.length; lane++) {
      const c = cells[lane * cols + col];
      if (c.working) working++;
      if (c.pullsNew) pullingNew++;
    }
    const from = col * bucketMinutes;
    const gap = working > 0 && pullingNew === 0;
    columns.push({ col, from, to: from + bucketMinutes, working, pullingNew, gap });
    const last = gaps[gaps.length - 1];
    if (gap && last && last.to === from) last.to = from + bucketMinutes;
    else if (gap) gaps.push({ from, to: from + bucketMinutes });
  }
  return { date: grid.date, bucketMinutes, cols, cells, columns, gaps };
}
