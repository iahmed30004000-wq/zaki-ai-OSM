import { dayGridOf, type DayGrid } from './geometry/day-grid';
import { layoutOf, type Layout } from './geometry/layout';
import { seededWorld, type World } from './geometry/seeded-world';

/** TEST SUPPORT for the RE4e pieces (no screen reads it): a seeded world as the day grid and layout the components are given. Fixtures are opaque seats («موظفة N»), no names. */
export const gridOfWorld = (w: World): DayGrid => dayGridOf({ document: w.document, seats: w.seats, base: w.base, queue: w.queue, runs: w.runs, date: w.date, dayStartMs: w.dayStartMs });
export const worldFor = (seed: number, size?: { rules: number; seats: number }): { world: World; grid: DayGrid; layout: Layout } => {
  const world = seededWorld(seed, size);
  const grid = gridOfWorld(world);
  return { world, grid, layout: layoutOf(grid) };
};
/** The first seed ≥ `from` whose day has at least one coverage gap (the screens and tests that need to see one). */
export function seedWithGap(from = 1): number {
  for (let s = from; s < from + 2000; s++) {
    const { grid } = worldFor(s);
    if (grid.segments.some((segs) => segs.some((x) => x.working)) && heatGapsOf(grid)) return s;
  }
  throw new Error('no seed with a gap');
}
import { heatmapOf } from './heatmap/model';
const heatGapsOf = (grid: DayGrid): boolean => heatmapOf(grid, 60).gaps.length > 0;
