import { describe, expect, it } from 'vitest';
import { DAY_MINUTES } from './day-grid';
import { LANE_HEIGHT } from './layout';
import { rngOf } from './seeded-world';
import { SNAP_STEPS, snapMinute, snapSpan, snapStepFor } from './snap';
import { clampViewport, fitViewport, panBy, rectToScreen, screenToWorld, visibleWorld, worldToScreen, zoomAt, zoomLimits, type Viewport } from './viewport';

/** RE4b — pan/zoom transforms and snapping, as properties over seeded inputs. */

const SIZE = { width: 900, height: 420 };
const worldOf = (lanes: number) => ({ w: DAY_MINUTES, h: lanes * LANE_HEIGHT });
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));
const SEEDS = Array.from({ length: 200 }, (_, i) => 300 + i);

describe('the transform between the world and the screen', () => {
  it('screenToWorld inverts worldToScreen for any viewport', () => {
    for (const seed of SEEDS) {
      const r = rngOf(seed);
      const vp: Viewport = { x: r.next() * 900 - 100, y: r.next() * 200 - 50, zoomX: 0.2 + r.next() * 30, zoomY: 0.3 + r.next() * 6, ...SIZE };
      const p = { x: r.next() * DAY_MINUTES, y: r.next() * 600 };
      const back = screenToWorld(vp, worldToScreen(vp, p));
      expect(near(back.x, p.x) && near(back.y, p.y), `seed=${seed}`).toBe(true);
      const rect = { x: p.x, y: p.y, w: 40, h: 12 };
      const s = rectToScreen(vp, rect);
      expect(near(s.w, rect.w * vp.zoomX)).toBe(true);
      expect(near(s.h, rect.h * vp.zoomY)).toBe(true);
    }
  });
  it('the visible world is the screen corners mapped back', () => {
    const vp: Viewport = { x: 120, y: 30, zoomX: 2, zoomY: 3, ...SIZE };
    expect(visibleWorld(vp)).toEqual({ x: 120, y: 30, w: 450, h: 140 });
  });
});

describe('fit, pan and zoom', () => {
  it('fit shows the whole world', () => {
    for (const lanes of [1, 3, 20, 60]) {
      const vp = fitViewport(worldOf(lanes), SIZE);
      const v = visibleWorld(vp);
      expect(v.x).toBeLessThanOrEqual(0);
      expect(v.y).toBeLessThanOrEqual(0);
      expect(v.x + v.w).toBeGreaterThanOrEqual(DAY_MINUTES);
      expect(v.y + v.h).toBeGreaterThanOrEqual(lanes * LANE_HEIGHT);
    }
  });
  it('pan never leaves the world (beyond the margin), however far it is dragged', () => {
    for (const seed of SEEDS) {
      const r = rngOf(seed);
      const world = worldOf(1 + r.int(30));
      let vp = zoomAt(fitViewport(world, SIZE), 1 + r.next() * 6, 1 + r.next() * 3, { x: r.next() * SIZE.width, y: r.next() * SIZE.height }, world);
      for (let n = 0; n < 6; n++) {
        vp = panBy(vp, (r.next() - 0.5) * 6000, (r.next() - 0.5) * 6000, world);
        const v = visibleWorld(vp);
        const lim = clampViewport(vp, world);
        expect(lim).toEqual(vp); // already inside: clamping again changes nothing
        expect(v.x + v.w <= world.w + 60 + 1e-6 || v.w > world.w, `seed=${seed}`).toBe(true);
        expect(v.x >= -60 - 1e-6 || v.w > world.w, `seed=${seed}`).toBe(true);
      }
    }
  });
  it('pan by (dx, dy) moves the picture by exactly (dx, dy) when nothing clamps', () => {
    const world = worldOf(20);
    const vp = zoomAt(fitViewport(world, SIZE), 4, 2, { x: 450, y: 210 }, world);
    const centre = visibleWorld(vp);
    const start = { x: centre.x + centre.w / 2, y: centre.y + centre.h / 2 };
    const moved = panBy(vp, 25, -14, world);
    const a = worldToScreen(vp, start);
    const b = worldToScreen(moved, start);
    expect(near(b.x - a.x, 25)).toBe(true);
    expect(near(b.y - a.y, -14)).toBe(true);
  });
  it('zooming in keeps the point under the cursor where it was', () => {
    for (const seed of SEEDS) {
      const r = rngOf(seed);
      const world = worldOf(2 + r.int(30));
      const start = zoomAt(fitViewport(world, SIZE), 1 + r.next() * 3, 1 + r.next(), { x: 450, y: 210 }, world);
      const anchor = { x: r.next() * SIZE.width, y: r.next() * SIZE.height };
      const before = screenToWorld(start, anchor);
      const next = zoomAt(start, 1 + r.next() * 1.5, 1 + r.next(), anchor, world);
      const after = screenToWorld(next, anchor);
      expect(near(after.x, before.x, 1e-6) && near(after.y, before.y, 1e-6), `seed=${seed}`).toBe(true);
    }
  });
  it('zoom stays between the limits however hard it is pushed', () => {
    const world = worldOf(12);
    const lim = zoomLimits(world, SIZE);
    let vp = fitViewport(world, SIZE);
    for (let n = 0; n < 60; n++) vp = zoomAt(vp, 1.5, 1.5, { x: 100, y: 100 }, world);
    expect(vp.zoomX).toBeCloseTo(lim.maxX, 9);
    expect(vp.zoomY).toBeCloseTo(lim.maxY, 9);
    for (let n = 0; n < 120; n++) vp = zoomAt(vp, 0.5, 0.5, { x: 100, y: 100 }, world);
    expect(vp.zoomX).toBeCloseTo(lim.minX, 9);
    expect(vp.zoomY).toBeCloseTo(lim.minY, 9);
  });
});

describe('snapping to a grid of minutes', () => {
  it('lands on a multiple of the step, within half a step, inside the day', () => {
    for (const seed of SEEDS) {
      const r = rngOf(seed);
      const step = r.pick(SNAP_STEPS);
      const m = r.next() * 1700 - 100;
      const s = snapMinute(m, step);
      expect(s % step === 0 || s === DAY_MINUTES).toBe(true);
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(DAY_MINUTES);
      if (m >= 0 && m <= DAY_MINUTES) expect(Math.abs(s - m)).toBeLessThanOrEqual(step / 2 + 1e-9);
      expect(snapMinute(s, step)).toBe(s); // idempotent
      expect(snapMinute(m + 1, step)).toBeGreaterThanOrEqual(s); // monotone
    }
  });
  it('floor never goes up and ceil never goes down', () => {
    for (const seed of SEEDS) {
      const r = rngOf(seed);
      const step = r.pick(SNAP_STEPS);
      const m = r.next() * DAY_MINUTES;
      expect(snapMinute(m, step, 'floor')).toBeLessThanOrEqual(m);
      expect(snapMinute(m, step, 'ceil')).toBeGreaterThanOrEqual(m);
    }
  });
  it('a span snaps both ends, keeps at least one step, and stays in the day', () => {
    for (const seed of SEEDS) {
      const r = rngOf(seed);
      const step = r.pick(SNAP_STEPS);
      const a = r.next() * DAY_MINUTES;
      const b = r.next() * DAY_MINUTES;
      const [from, to] = snapSpan(a, b, step);
      expect(from).toBeLessThan(to);
      expect(to - from).toBeGreaterThanOrEqual(step);
      expect(from).toBeGreaterThanOrEqual(0);
      expect(to).toBeLessThanOrEqual(DAY_MINUTES);
    }
  });
  it('the step follows the zoom: a finer grid only when a step is wide enough to grab', () => {
    expect(snapStepFor(0.5)).toBe(30);
    expect(snapStepFor(8)).toBe(1);
    for (const px of [0.05, 0.3, 1, 2, 5, 20]) {
      const step = snapStepFor(px);
      expect(SNAP_STEPS).toContain(step);
      expect(step * px).toBeGreaterThanOrEqual(Math.min(8, SNAP_STEPS[SNAP_STEPS.length - 1] * px));
    }
  });
});
