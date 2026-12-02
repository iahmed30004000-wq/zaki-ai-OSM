import { describe, expect, it } from 'vitest';
import { heatmapOf } from '../heatmap/model/heatmap';
import { createGridCache, dayGridOf } from './day-grid';
import { layoutOf } from './layout';
import { seededWorld, type World } from './seeded-world';

/**
 * RE4b — the budget: one full frame (the day grid — `resolve()` once per change-point segment — the layout AND the heatmap) under 16 ms at 50 rules and 20 agents: the median of
 * 21 runs after a warm-up, the worst of five different worlds, so no single lucky world carries it. A frame is what the screen redraws after an owner's edit: the grid keeps
 * each seat's answer (`createGridCache`) and re-asks `resolve` only for the seats the edit reaches; a pan, a zoom or a hover asks for nobody. The COLD frame (every seat asked) is
 * measured too, with its own, looser bound. 16 ms is the product's bound (one 60 Hz frame); the measured medians are
 * printed in the failure message.
 *
 * «50 rules / 20 agents» is the engine's own benchmark shape (`conflicts.test.ts`): each rule held by two agents, so an agent holds about five. A second, deliberately heavy
 * world — an agent holds ~18 rules, clock conditions, shifts through midnight — has a looser bound (a quarter of a second is not a frame, but a quadratic slip would show).
 */

const frameOf = (w: World) => () => {
  const grid = dayGridOf({ document: w.document, seats: w.seats, base: w.base, queue: w.queue, runs: w.runs, date: w.date, dayStartMs: w.dayStartMs });
  return [layoutOf(grid), heatmapOf(grid, 15)] as const;
};

function medianMs(frame: () => ReturnType<ReturnType<typeof frameOf>>, runs: number, check: (f: ReturnType<ReturnType<typeof frameOf>>) => void): number {
  for (let i = 0; i < 4; i++) frame();
  const times: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t = performance.now();
    const f = frame();
    times.push(performance.now() - t);
    check(f);
  }
  times.sort((a, b) => a - b);
  return times[Math.floor(runs / 2)];
}

/** The engine's own benchmark shape: rule i is held by two agents. */
function enginesOwnShape(seed: number): World {
  const w = seededWorld(seed, { rules: 50, seats: 20 });
  expect(w.document.rules.length).toBeGreaterThanOrEqual(40);
  expect(w.seats.length).toBe(20);
  const assignments = w.document.rules.map((r, i) => ({ id: `as${i}`, ruleId: r.id, userIds: [`u${i % 20}`, `u${(i + 7) % 20}`], roleIds: [] }));
  return { ...w, document: { ...w.document, enabled: true, assignments } };
}

describe('a full frame at 50 rules and 20 agents', () => {
  it('a frame while editing — the day grid re-asked only for the seats the edit reaches, then the layout AND the heatmap — takes under 16 ms (median of 21 edits, worst of 5 worlds)', () => {
    const medians = [21, 22, 23, 24, 25].map((seed) => {
      const w = enginesOwnShape(seed);
      const cache = createGridCache();
      const frame = (doc: World['document']) => {
        const grid = dayGridOf({ document: doc, seats: w.seats, base: w.base, queue: w.queue, runs: w.runs, date: w.date, dayStartMs: w.dayStartMs }, cache);
        return [layoutOf(grid), heatmapOf(grid, 15)] as const;
      };
      frame(w.document); // first paint (cold); the edits below are what the owner does next
      const times: number[] = [];
      for (let i = 0; i < 25; i++) {
        const at = i % w.document.rules.length;
        const doc = { ...w.document, rules: w.document.rules.map((r, j) => (j === at ? { ...r, limits: { ...r.limits, perDay: 5 + i } } : r)) };
        const t = performance.now();
        const [layout, heat] = frame(doc);
        times.push(performance.now() - t);
        expect(layout.rects.length).toBeGreaterThan(0);
        expect(heat.cells.length).toBe(20 * 96);
      }
      // the first four edits warm the JIT and are kept out of the median
      const rest = times.slice(4).sort((a, b) => a - b);
      return rest[Math.floor(rest.length / 2)];
    });
    expect(Math.max(...medians), `medians (ms): ${medians.map((m) => m.toFixed(2)).join(', ')}`).toBeLessThan(16);
  });

  it('a cold frame (first paint, a new day — every seat asked) takes under 60 ms in the engine’s own shape', () => {
    const medians = [21, 22, 23, 24, 25].map((seed) => medianMs(frameOf(enginesOwnShape(seed)), 15, ([layout]) => expect(layout.rects.length).toBeGreaterThan(0)));
    expect(Math.max(...medians), `medians (ms): ${medians.map((m) => m.toFixed(2)).join(', ')}`).toBeLessThan(60);
  });

  it('a deliberately heavy world (every agent holds ~18 rules) still takes under 100 ms cold', () => {
    const medians = [11, 12, 13].map((seed) => medianMs(frameOf(seededWorld(seed, { rules: 50, seats: 20 })), 9, ([layout]) => expect(layout.rects.length).toBeGreaterThan(0)));
    expect(Math.max(...medians), `medians (ms): ${medians.map((m) => m.toFixed(2)).join(', ')}`).toBeLessThan(100);
  });
});
