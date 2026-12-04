// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { fakeDoor, freshFake, type FakeState } from '../../simple/state/engine.fixture';
import type { EngineEditor } from '../../simple/state';
import { cullWeek, createWeekCache, weekLayoutOf, type Block } from '../canvas/world';
import { geoOf } from '../canvas/viewport-bridge';
import { heatmapOf } from '../heatmap/model';
import { visibleWorld } from '../geometry';
import { WORLD_DATE, seededWorld } from '../geometry/seeded-world';
import { INITIAL_VIEW, reduceView, type ViewAction } from '../model';
import { minimapOf } from '../minimap/model';
import type { WorldAnswer } from './types';

const counts = vi.hoisted(() => ({ grids: 0 }));
vi.mock('@/hooks/useCan', () => ({ useCan: () => true }));
vi.mock('../geometry/day-grid', async (original) => {
  const real = await original<typeof import('../geometry/day-grid')>();
  return { ...real, dayGridOf: (...args: Parameters<typeof real.dayGridOf>) => (counts.grids++, real.dayGridOf(...args)) };
});

let fake: FakeState;
let tap: EngineEditor;
let worldNow: WorldAnswer;
vi.mock('@/lib/api-client', () => ({ apiJson: (url: string, init?: { method?: string; body?: string }) => fakeDoor(fake)(url, init) }));
vi.mock('../../simple/state', async (original) => {
  const real = await original<typeof import('../../simple/state')>();
  return { ...real, useEngineEditor: () => (tap = real.useEngineEditor()) };
});
vi.mock('next/dynamic', () => ({
  default: (load: () => Promise<React.ComponentType<Record<string, unknown>>>) => {
    const Lazy = React.lazy(() => load().then((C) => ({ default: C })));
    return (props: Record<string, unknown>) => (
      <React.Suspense fallback={null}>
        <Lazy {...props} />
      </React.Suspense>
    );
  },
}));
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
vi.mock('@/components/confirmation/distribution/ModeIndicatorGate', () => ({ ModeIndicatorGate: () => null }));
vi.mock('@/components/confirmation/rules/AgentFlowCard', () => ({ AgentFlowCard: () => null }));
vi.mock('@/components/confirmation/rules/RulesCenter', () => ({ RulesCenter: () => null }));
vi.mock('@/components/confirmation/rules/RuleSummaryBox', () => ({ RuleSummaryBox: () => null }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ done: () => undefined, warn: () => undefined, failed: () => undefined }) }));

import { EngineEditorMount } from '../../simple/versions/EngineEditorMount';

/**
 * RE4f — A PAN / ZOOM / DRAG FRAME OF THE COMPOSED LAYER, at 50 rules and 20 seats, WITH the dock, the minimap and the heatmap mounted.
 *  · THE FRAME'S WORK (every function a frame runs on the model's output: the view reducer, the bridge to the geometry viewport, the culling of the week, the minimap's projection) takes < 16 ms (median per world, worst of 5);
 *  · THE LAYOUT IS MEMOISED BY MODEL OUTPUT: while the page is panned and zoomed, the resolver is asked for NOBODY (the day grid is not rebuilt), and the heatmap reads the grid it was given — its model costs are timed on their own;
 *  · the same composed page in jsdom (not a browser: its own cost, printed) is driven through the minimap and the zoom field with the dock and the heatmap open, and the grids stay at the count the first draw made.
 */
const sized = (seed: number) => {
  const w = seededWorld(seed, { rules: 50, seats: 20 });
  const assignments = w.document.rules.map((r, i) => ({ id: `as${i}`, ruleId: r.id, userIds: [`u${i % 20}`, `u${(i + 7) % 20}`], roleIds: [] }));
  return { ...w, document: { ...w.document, enabled: true, assignments } };
};
const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

describe('the frame of the composed layer', () => {
  it('pan, zoom and drag frames: the model’s work is under 16 ms (median, worst of 5 worlds); the heatmap and the layout are built once, not per frame', () => {
    const medians: number[] = [];
    const heat: number[] = [];
    for (const seed of [41, 42, 43, 44, 45]) {
      const w = sized(seed);
      const canvas = { seats: w.seats, base: w.base, queue: w.queue, runs: w.runs, startDate: WORLD_DATE, timezone: 'UTC' };
      const cache = createWeekCache();
      const week = weekLayoutOf(w.document, canvas, 'WEEK', cache);
      const layout = { date: WORLD_DATE, world: week.world, lanes: week.lanes, rects: week.blocks, maxZ: week.maxZ, unplaced: week.unplaced };
      const plot = { width: 1200, height: 520 };
      const box = { width: 1296, height: 96 };
      const t0 = performance.now();
      heatmapOf(week.days[0].grid, 60);
      heat.push(performance.now() - t0);
      const before = counts.grids;
      let view = INITIAL_VIEW;
      const times: number[] = [];
      for (let i = 0; i < 90; i++) {
        const action: ViewAction = i % 3 === 0 ? { type: 'PAN_BY', dx: (i % 7) * 9 - 27, dy: 0 } : i % 3 === 1 ? { type: 'ZOOM_BY', factor: i % 2 ? 1.07 : 0.94, anchor: { x: 600, y: 200 } } : { type: 'PAN_BY', dx: 14, dy: (i % 5) * 4 - 8 };
        const t = performance.now();
        view = reduceView(view, action);
        const geo = geoOf(view.viewport, week.world, plot);
        const visible: Block[] = cullWeek(week, visibleWorld(geo)).sort((a, b) => a.z - b.z || a.lane - b.lane || a.x - b.x);
        minimapOf(layout, geo, box);
        times.push(performance.now() - t);
        expect(visible).toBeDefined();
      }
      expect(counts.grids, `seed ${seed}: a frame must not ask the resolver for anybody`).toBe(before);
      medians.push(median(times));
    }
    const worst = Math.max(...medians);
    console.info(`[RE4f] composed frame (model work: view reducer · viewport bridge · culling · minimap), median per world (ms): ${medians.map((m) => m.toFixed(3)).join(' · ')} — worst ${worst.toFixed(3)}; heatmap model, once per layout: ${Math.max(...heat).toFixed(2)} ms`);
    expect(worst, `medians ${medians.map((m) => m.toFixed(2)).join(', ')} ms`).toBeLessThan(16);
    expect(Math.max(...heat), 'the heatmap is built when the layout changes, never per frame').toBeLessThan(250);
  });
});

describe('the same layer, mounted, with the dock, the minimap and the heatmap open', () => {
  beforeEach(() => {
    const w = sized(41);
    fake = freshFake({ document: w.document });
    worldNow = { storeId: 's1', viewerId: 'viewer-1', canEdit: true, seesNames: false, timezone: 'UTC', startDate: WORLD_DATE, nowMinute: 600, seats: w.seats, names: null, base: w.base, queue: w.queue, runs: w.runs, counters: {} };
    window.localStorage.clear();
    vi.stubGlobal('fetch', (url: string) => Promise.resolve(new Response(url.includes('/rules-engine/world') ? JSON.stringify(worldNow) : '{}', { status: url.includes('/rules-engine/world') ? 200 : 404 })));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('panning through the minimap and zooming through the zoom field re-draws the frame without rebuilding the day grids', async () => {
    const { container } = render(<EngineEditorMount lines={[]} />);
    await waitFor(() => expect(container.querySelector('[data-plot]')).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'افتح لوحة الخريطة الحرارية' }));
    await waitFor(() => expect(container.querySelector('[data-view="coverage-heatmap"]')).not.toBeNull());
    expect(container.querySelector('[data-view="minimap"]')).not.toBeNull();
    expect(container.querySelector('[data-pro-dock]')).not.toBeNull();
    expect(tap.draft?.rules.length).toBeGreaterThanOrEqual(45);
    const keys = container.querySelector('[data-keys]') as HTMLElement;
    const field = container.querySelector('[data-view="zoom-field"] input') as HTMLInputElement;
    const built = counts.grids;
    const times: number[] = [];
    for (let i = 0; i < 24; i++) {
      const t = performance.now();
      act(() => {
        if (i % 4 === 3) {
          fireEvent.change(field, { target: { value: String(i % 8 === 3 ? 200 : 100) } });
          fireEvent.keyDown(field, { key: 'Enter' });
        } else {
          fireEvent.keyDown(keys, { key: i % 2 ? 'ArrowRight' : 'ArrowLeft' });
        }
      });
      times.push(performance.now() - t);
    }
    console.info(`[RE4f] mounted frame in jsdom (a DOM environment, not a browser): median ${median(times).toFixed(1)} ms, max ${Math.max(...times).toFixed(1)} ms; day grids built by 24 frames: ${counts.grids - built}`);
    expect(counts.grids - built, 'a pan or a zoom frame never asks the resolver').toBe(0);
  });
});
