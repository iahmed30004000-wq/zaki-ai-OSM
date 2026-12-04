import { describe, expect, it } from 'vitest';
import { MIN_DAY_PX, fitZoomX } from '../geometry';
import { INITIAL_VIEW } from '../model';
import { GUTTER } from './Canvas';
import { WORLD, THREE } from './canvas.fixture';
import { TICK_BOX, boxesOf, intersects, rulerOf, tickStepOf } from './ruler';
import { geoOf } from './viewport-bridge';
import { weekLayoutOf, type ZoomLevel } from './world';

/**
 * RL-A — A2: «ملاءمة» fills the canvas and the canvas header never overlaps, at any viewport from 1280 to 1920. The canvas's width is what the frame leaves of the window: the window minus the side menu
 * (`SHELL_NAV`), the frame's padding, the tool rail and the dock (a fifth of the editor between 16 and 22 rem — the CSS's own clamp); the plot is that minus the lane-name gutter. Everything below is
 * the pure layout the canvas draws from: the same functions, no browser.
 */
const SHELL_NAV = 240;
const FRAME_PADDING = 32;
const RAIL = 56;
const GAPS = 16;
const dockOf = (editor: number): number => Math.min(352, Math.max(256, 0.22 * editor));
const plotWidthOf = (viewport: number): number => {
  const editor = viewport - SHELL_NAV - FRAME_PADDING;
  return editor - RAIL - dockOf(editor) - GAPS - GUTTER;
};
const VIEWPORTS = [1280, 1536, 1920] as const;
const LEVELS: ZoomLevel[] = ['DAY', 'WEEK', 'FORTNIGHT'];

describe('«ملاءمة» fills the canvas (or scrolls INSIDE it, columns never under 100 px)', () => {
  for (const vw of VIEWPORTS) {
    for (const level of LEVELS) {
      it(`${vw}px window · ${level}: the picture is at least the plot's width, every day ≥ 100 px`, () => {
        const week = weekLayoutOf(THREE, WORLD, level);
        const plot = { width: plotWidthOf(vw), height: 300 };
        const geo = geoOf(INITIAL_VIEW.viewport, week.world, plot);
        const drawn = week.world.w * geo.zoomX;
        const dayPx = 1440 * geo.zoomX;
        expect(dayPx).toBeGreaterThanOrEqual(MIN_DAY_PX - 1e-9);
        // fits ≥ 95 % of the width — or is wider than it and scrolls inside the canvas (never the page)
        expect(Math.min(drawn, plot.width) / plot.width).toBeGreaterThanOrEqual(0.95);
        if (dayPx > MIN_DAY_PX + 1e-6) expect(drawn).toBeCloseTo(plot.width, 6);
        else expect(drawn).toBeGreaterThanOrEqual(plot.width - 1e-6);
        expect(fitZoomX(week.world, plot)).toBeCloseTo(geo.zoomX, 12);
      });
    }
  }
  it('the window width really is measured: the same week on a wider canvas is drawn wider (no fixed pixel world)', () => {
    const week = weekLayoutOf(THREE, WORLD, 'WEEK');
    const a = geoOf(INITIAL_VIEW.viewport, week.world, { width: 900, height: 300 }).zoomX;
    const b = geoOf(INITIAL_VIEW.viewport, week.world, { width: 1400, height: 300 }).zoomX;
    expect(b).toBeGreaterThan(a);
  });
});

describe('the canvas header: no two label boxes intersect — day labels, hour ticks — at any viewport, level and pan', () => {
  for (const vw of VIEWPORTS) {
    for (const level of LEVELS) {
      it(`${vw}px window · ${level}`, () => {
        const week = weekLayoutOf(THREE, WORLD, level);
        const plot = { width: plotWidthOf(vw), height: 300 };
        for (const zoom of [1, 1.7, 3, 4]) {
          for (const x of [0, -300, 777, 1440 * 2.5]) {
            const geo = geoOf({ x: -x, y: 0, zoom }, week.world, plot);
            const ruler = rulerOf(week.days, geo.x, geo.zoomX, plot.width);
            const boxes = boxesOf(ruler);
            expect(ruler.days.length).toBeGreaterThan(0);
            for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(intersects(boxes[i], boxes[j]), `${i} vs ${j} @${zoom}/${x}`).toBe(false);
            // a day label sits inside its column
            for (const d of ruler.days) {
              expect(d.box.left).toBeGreaterThanOrEqual(d.left);
              expect(d.box.right).toBeLessThanOrEqual(d.left + d.width);
            }
          }
        }
      });
    }
  }
  it('ticks are skipped until they fit: only noon on a 100 px day, none on a narrower one, hours only when an hour is 46 px apart', () => {
    expect(tickStepOf(100 / 1440)).toBe(720);
    expect(tickStepOf(60 / 1440)).toBeNull();
    expect(tickStepOf(46 / 60)).toBe(60);
    expect(tickStepOf(46 / 360)).toBe(360);
    expect(tickStepOf(46 / 720)).toBe(720);
    const days = weekLayoutOf(THREE, WORLD, 'WEEK').days;
    expect(rulerOf(days, 0, 100 / 1440, 700).ticks.map((t) => t.text)).toEqual(Array(7).fill('12:00'));
    expect(rulerOf(days, 0, 60 / 1440, 700).ticks).toHaveLength(0);
    const wide = rulerOf(days, 0, 162 / 1440, 1132);
    expect(wide.step).toBe(720);
    expect(wide.ticks.every((t, i, all) => i === 0 || t.left - all[i - 1].left >= TICK_BOX || t.box.top !== all[i - 1].box.top)).toBe(true);
  });
});
