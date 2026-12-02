import { describe, expect, it } from 'vitest';
import { DAY_MINUTES, dayGridOf } from './day-grid';
import { cullRects, hitPoint, hitRect, hitTopmost, type Rect } from './hit';
import { LANE_HEIGHT, layersAt, layoutOf, type LayerRect, type Layout } from './layout';
import { rngOf, seededWorld } from './seeded-world';

/** RE4b — hit-testing is the inverse of the layout, and culling is exactly «the rectangles that touch the view». Brute force is the oracle. */

const SEEDS = Array.from({ length: Number(process.env.GEOMETRY_SEEDS ?? 300) }, (_, i) => 9000 + i);
const layoutOfSeed = (seed: number, size?: { rules: number; seats: number }): Layout => {
  const w = seededWorld(seed, size);
  return layoutOf(dayGridOf({ document: w.document, seats: w.seats, base: w.base, queue: w.queue, runs: w.runs, date: w.date, dayStartMs: w.dayStartMs }));
};

const inside = (r: LayerRect, px: number, py: number): boolean => px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h;
const touches = (r: LayerRect, q: Rect): boolean => r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y;
const idsOf = (xs: readonly LayerRect[]) => xs.map((x) => x.id).sort();

describe('hit-testing a point', () => {
  it('returns exactly the rectangles that contain it, the strongest layer first', () => {
    for (const seed of SEEDS) {
      const layout = layoutOfSeed(seed);
      const r = rngOf(seed);
      for (let n = 0; n < 40; n++) {
        const px = r.next() * DAY_MINUTES;
        const py = r.next() * layout.world.h;
        const want = layout.rects.filter((x) => inside(x, px, py));
        const got = hitPoint(layout, { x: px, y: py });
        expect(idsOf(got), `seed=${seed} (${px}, ${py})`).toEqual(idsOf(want));
        for (let i = 1; i < got.length; i++) expect(got[i - 1].z).toBeGreaterThanOrEqual(got[i].z);
        expect(hitTopmost(layout, { x: px, y: py })?.id).toBe(got[0]?.id);
      }
    }
  });

  it('is the inverse of the layout: the middle of a lane at a minute hits exactly the stack at that minute', () => {
    for (const seed of SEEDS) {
      const layout = layoutOfSeed(seed);
      const r = rngOf(seed ^ 77);
      for (let n = 0; n < 25; n++) {
        const lane = r.int(layout.lanes.length);
        const minute = r.int(DAY_MINUTES);
        const middle = { x: minute + 0.5, y: layout.lanes[lane].y + LANE_HEIGHT / 2 };
        const stack = layersAt(layout, lane, minute);
        expect(hitPoint(layout, middle).map((x) => x.id), `seed=${seed} lane=${lane} minute=${minute}`).toEqual([...stack].reverse().map((x) => x.id));
      }
    }
  });

  it('the centre of every rectangle hits that rectangle', () => {
    for (const seed of SEEDS.slice(0, 80)) {
      const layout = layoutOfSeed(seed);
      for (const x of layout.rects) expect(hitPoint(layout, { x: x.x + x.w / 2, y: x.y + x.h / 2 }).map((h) => h.id)).toContain(x.id);
    }
  });

  it('the left edge is inside, the right edge is not (a minute belongs to the segment that starts on it)', () => {
    const layout = layoutOfSeed(9001);
    const x = layout.rects[0];
    const y = x.y + x.h / 2;
    expect(hitPoint(layout, { x: x.x, y }).map((h) => h.id)).toContain(x.id);
    expect(hitPoint(layout, { x: x.x + x.w, y }).map((h) => h.id)).not.toContain(x.id);
  });

  it('a point outside the world, or between lanes’ rectangles, hits nothing', () => {
    const layout = layoutOfSeed(9002);
    for (const p of [{ x: -1, y: 10 }, { x: DAY_MINUTES + 1, y: 10 }, { x: 10, y: -1 }, { x: 10, y: layout.world.h + 5 }, { x: Number.NaN, y: 3 }]) expect(hitPoint(layout, p)).toEqual([]);
    expect(hitTopmost(layout, { x: -5, y: -5 })).toBeNull();
  });
});

describe('hit-testing and culling by a rectangle', () => {
  it('both return exactly the rectangles that touch it', () => {
    for (const seed of SEEDS) {
      const layout = layoutOfSeed(seed);
      const r = rngOf(seed ^ 5);
      for (let n = 0; n < 20; n++) {
        const q: Rect = { x: r.next() * DAY_MINUTES - 100, y: r.next() * layout.world.h - 20, w: r.next() * 600, h: r.next() * layout.world.h };
        const want = idsOf(layout.rects.filter((x) => touches(x, q)));
        expect(idsOf(hitRect(layout, q)), `seed=${seed}`).toEqual(want);
        expect(idsOf(cullRects(layout, q)), `seed=${seed}`).toEqual(want);
      }
    }
  });
  it('an empty or inverted view culls everything', () => {
    const layout = layoutOfSeed(9003);
    expect(cullRects(layout, { x: 0, y: 0, w: 0, h: 100 })).toEqual([]);
    expect(cullRects(layout, { x: 0, y: 0, w: 100, h: -4 })).toEqual([]);
  });
  it('culling is cheap on a big document: 200 rules over 40 seats, a narrow view keeps a small part', () => {
    const layout = layoutOfSeed(9004, { rules: 200, seats: 40 });
    const view: Rect = { x: 600, y: 4 * LANE_HEIGHT, w: 120, h: 6 * LANE_HEIGHT };
    const kept = cullRects(layout, view);
    expect(layout.rects.length).toBeGreaterThan(300);
    expect(kept.length).toBeLessThan(layout.rects.length / 3);
    expect(idsOf(kept)).toEqual(idsOf(layout.rects.filter((x) => touches(x, view))));
    const times: number[] = [];
    for (let i = 0; i < 9; i++) {
      const t = performance.now();
      for (let k = 0; k < 50; k++) cullRects(layout, { ...view, x: 400 + k * 8 });
      times.push((performance.now() - t) / 50);
    }
    times.sort((a, b) => a - b);
    expect(times[4], `median cull ${times[4].toFixed(3)}ms`).toBeLessThan(2);
  });
});
