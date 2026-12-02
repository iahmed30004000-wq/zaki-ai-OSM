import { describe, expect, it } from 'vitest';
import { DAY_MINUTES, dayGridOf } from '../../geometry/day-grid';
import { layoutOf } from '../../geometry/layout';
import { rngOf, seededWorld } from '../../geometry/seeded-world';
import { fitViewport, panBy, visibleWorld, zoomAt, type Viewport } from '../../geometry/viewport';
import { dragViewport, miniToWorld, minimapOf, navigateTo, worldToMini } from './projection';

/** RE4b — the minimap: a small copy of the layout, the visible rectangle, and the math of dragging it. */

const SIZE = { width: 900, height: 420 };
const BOX = { width: 220, height: 90 };
const SEEDS = Array.from({ length: 150 }, (_, i) => 4000 + i);
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));

function scene(seed: number) {
  const w = seededWorld(seed);
  const layout = layoutOf(dayGridOf({ document: w.document, seats: w.seats, base: w.base, queue: w.queue, runs: w.runs, date: w.date, dayStartMs: w.dayStartMs }));
  const r = rngOf(seed);
  let vp: Viewport = zoomAt(fitViewport(layout.world, SIZE), 2 + r.next() * 5, 1 + r.next() * 2, { x: r.next() * SIZE.width, y: r.next() * SIZE.height }, layout.world);
  vp = panBy(vp, (r.next() - 0.5) * 800, (r.next() - 0.5) * 200, layout.world);
  return { layout, vp, r };
}

describe('the projection', () => {
  it('draws every layout rectangle, inside the box, in the layout’s order', () => {
    for (const seed of SEEDS) {
      const { layout, vp } = scene(seed);
      const mm = minimapOf(layout, vp, BOX);
      expect(mm.rects.length).toBe(layout.rects.length);
      mm.rects.forEach((m, i) => {
        expect(m.id).toBe(layout.rects[i].id);
        expect(m.x).toBeGreaterThanOrEqual(-1e-9);
        expect(m.y).toBeGreaterThanOrEqual(-1e-9);
        expect(m.x + m.w).toBeLessThanOrEqual(BOX.width + 1e-9);
        expect(m.y + m.h).toBeLessThanOrEqual(BOX.height + 1e-9);
        expect(m.w).toBeGreaterThan(0);
      });
    }
  });
  it('worldToMini and miniToWorld are inverses', () => {
    for (const seed of SEEDS) {
      const { layout, vp, r } = scene(seed);
      const mm = minimapOf(layout, vp, BOX);
      const p = { x: r.next() * layout.world.w, y: r.next() * layout.world.h };
      const back = miniToWorld(mm, worldToMini(mm, p));
      expect(near(back.x, p.x) && near(back.y, p.y), `seed=${seed}`).toBe(true);
      const q = { x: r.next() * BOX.width, y: r.next() * mm.height };
      const again = worldToMini(mm, miniToWorld(mm, q));
      expect(near(again.x, q.x) && near(again.y, q.y)).toBe(true);
    }
  });
  it('the whole world fits the box and nothing is distorted beyond one lane per row cap', () => {
    const { layout, vp } = scene(4001);
    const mm = minimapOf(layout, vp, BOX);
    expect(near(layout.world.w * mm.scaleX, BOX.width)).toBe(true);
    expect(layout.world.h * mm.scaleY).toBeLessThanOrEqual(BOX.height + 1e-9);
    expect(mm.height).toBeCloseTo(layout.world.h * mm.scaleY, 9);
  });
  it('the viewport rectangle is the visible world, cut to the world, and it moves when the view moves', () => {
    for (const seed of SEEDS) {
      const { layout, vp } = scene(seed);
      const mm = minimapOf(layout, vp, BOX);
      const v = visibleWorld(vp);
      const x0 = Math.max(0, v.x);
      const x1 = Math.min(layout.world.w, v.x + v.w);
      expect(near(mm.viewport.x, x0 * mm.scaleX)).toBe(true);
      expect(near(mm.viewport.w, (x1 - x0) * mm.scaleX)).toBe(true);
      expect(mm.viewport.x + mm.viewport.w).toBeLessThanOrEqual(BOX.width + 1e-9);
    }
  });
});

describe('navigating and dragging on the minimap', () => {
  it('a click centres the view on that point (when the world allows it)', () => {
    for (const seed of SEEDS) {
      const { layout, vp } = scene(seed);
      const mm = minimapOf(layout, vp, BOX);
      const target = { x: BOX.width * (0.3 + 0.4 * ((seed % 7) / 7)), y: mm.height / 2 };
      const next = navigateTo(mm, vp, target, layout.world);
      const v = visibleWorld(next);
      const want = miniToWorld(mm, target);
      expect(near(v.x + v.w / 2, want.x, 1e-6), `seed=${seed}`).toBe(true);
      expect(next.zoomX).toBe(vp.zoomX);
      expect(next.zoomY).toBe(vp.zoomY);
    }
  });
  it('a click on the middle of the viewport rectangle changes nothing', () => {
    for (const seed of SEEDS) {
      const { layout, vp } = scene(seed);
      const mm = minimapOf(layout, vp, BOX);
      const middle = { x: mm.viewport.x + mm.viewport.w / 2, y: mm.viewport.y + mm.viewport.h / 2 };
      const v = visibleWorld(vp);
      if (v.x < 0 || v.y < 0 || v.x + v.w > layout.world.w || v.y + v.h > layout.world.h) continue; // cut by the world: its middle is not the view’s
      const next = navigateTo(mm, vp, middle, layout.world);
      expect(near(next.x, vp.x) && near(next.y, vp.y), `seed=${seed}`).toBe(true);
    }
  });
  it('dragging the rectangle by (dx, dy) on the minimap moves it by exactly that, when nothing clamps; dragging back returns', () => {
    let exact = 0;
    for (const seed of SEEDS) {
      const { layout, vp } = scene(seed);
      const mm = minimapOf(layout, vp, BOX);
      const from = { x: mm.viewport.x + mm.viewport.w / 2, y: mm.viewport.y + mm.viewport.h / 2 };
      const to = { x: from.x + 4, y: from.y };
      const moved = dragViewport(mm, vp, from, to, layout.world);
      const mm2 = minimapOf(layout, moved, BOX);
      if (mm2.viewport.x + mm2.viewport.w < BOX.width - 1e-9 && mm.viewport.x > 0) {
        expect(near(mm2.viewport.x - mm.viewport.x, 4, 1e-6), `seed=${seed}`).toBe(true);
        exact++;
        const back = dragViewport(mm2, moved, to, from, layout.world);
        expect(near(back.x, vp.x) && near(back.y, vp.y), `seed=${seed}`).toBe(true);
      }
    }
    expect(exact).toBeGreaterThan(20);
  });
  it('a drag far past the edge stops at the world’s edge', () => {
    const { layout, vp } = scene(4002);
    const mm = minimapOf(layout, vp, BOX);
    const moved = dragViewport(mm, vp, { x: 10, y: 10 }, { x: 10 + 5000, y: 10 + 5000 }, layout.world);
    const v = visibleWorld(moved);
    expect(v.x + v.w).toBeLessThanOrEqual(DAY_MINUTES + 60 + 1e-6);
    expect(v.y + v.h).toBeLessThanOrEqual(layout.world.h + 60 + 1e-6);
  });
});
