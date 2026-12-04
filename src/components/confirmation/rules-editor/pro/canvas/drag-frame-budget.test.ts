import { describe, expect, it } from 'vitest';
import type { EngineChange, GuardContext } from '@/lib/confirmation-center/rules-engine/guard';
import type { Rule } from '@/lib/confirmation-center/rules-engine/model';
import { fitViewport } from '../geometry';
import { WORLD_DATE, seededWorld, type World } from '../geometry/seeded-world';
import { createHistory, previewMany } from '../history';
import { IDLE, blockAt, reduceGesture, type Gesture, type PointerCtx } from './pointer';
import { createWeekCache, weekLayoutOf, type Block } from './world';
import { geoOf } from './viewport-bridge';

/**
 * RE4c2 — THE DRAG FRAME. One pointer-move of a drag in hand (the gesture's reducer: snap, ghost, drop line, and the engine's verdict on the snapped target) under 16 ms at 50 rules and 20 seats
 * (the engine's own benchmark shape, as RE4b's frame budget): the median of the frames that land on a NEW snapped target, and the worst of five worlds. A frame NEVER waits for the engine: a target the engine has not judged is drawn at once and judged right after the frame
 * (`DragView.pending` → `Canvas` asks, then redraws); one it has judged is read from the surface's per-draft memo. The engine's verdict (~15 ms at this size, its own cost) is timed separately and bounded. The week layout comes from the grid cache (`createWeekCache`), never re-resolved by a drag.
 * The measured numbers are printed.
 */
function world(seed: number): World {
  const w = seededWorld(seed, { rules: 50, seats: 20 });
  const assignments = w.document.rules.map((r, i) => ({ id: `as${i}`, ruleId: r.id, userIds: [`u${i % 20}`, `u${(i + 7) % 20}`], roleIds: [] }));
  return { ...w, document: { ...w.document, enabled: true, assignments } };
}

const windowed = (r: Rule | undefined): boolean => !!r && !r.locked && r.when.kind === 'SCHEDULE' && (r.when.schedule.kind === 'RECURRING' || r.when.schedule.kind === 'RANGE') && !!r.when.schedule.window && r.when.schedule.window.to > r.when.schedule.window.from;
const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

describe('a drag frame at 50 rules and 20 seats', () => {
  it('takes under 16 ms (median over frames that each land on a new target, worst of 5 worlds), and a frame on the same target is far cheaper', () => {
    const medians: number[] = [];
    const warmMedians: number[] = [];
    const verdictMedians: number[] = [];
    for (const seed of [31, 32, 33, 34, 35]) {
      const w = world(seed);
      const canvas = { seats: w.seats, base: w.base, queue: w.queue, runs: w.runs, startDate: WORLD_DATE, timezone: 'UTC' };
      const cache = createWeekCache();
      const week = weekLayoutOf(w.document, canvas, 'WEEK', cache);
      const plot = { width: 1200, height: 520 };
      const geo = geoOf({ x: 0, y: 0, zoom: 1 }, week.world, plot);
      const context: GuardContext = { desk: { timezone: 'UTC', agents: w.seats.map((s, i) => ({ ...s, nameAr: `موظفة تجريبية ${i + 1}` })) }, base: { ...w.base, pullsPerHour: 10 }, instant: new Date(`${WORLD_DATE}T09:00:00Z`) };
      const h = createHistory({ document: w.document, context });
      const memo = new Map<string, string | null>();
      const judge = (changes: readonly EngineChange[]) => {
        const k = JSON.stringify(changes);
        if (!memo.has(k)) memo.set(k, previewMany(h, changes));
        return memo.get(k) ?? null;
      };
      const rules = new Map(w.document.rules.map((r) => [r.id, r]));
      const centre = (b: Block) => ({ x: (b.x + b.w / 2 - geo.x) * geo.zoomX, y: (b.y + b.h / 2 - geo.y) * geo.zoomY });
      const block = week.blocks.find((b) => b.w * geo.zoomX > 30 && windowed(rules.get(b.ruleId)) && blockAt(week, geo, centre(b))?.key === b.key);
      expect(block, `seed ${seed}`).toBeDefined();
      if (!block) continue;
      const ctx: PointerCtx = { week, geo, selection: [], canEdit: true, edit: { rules, document: w.document, judge, peek: (changes) => memo.get(JSON.stringify(changes)) } };
      const start = centre(block);
      let g: Gesture = reduceGesture('move', IDLE, { type: 'down', p: start, shift: false, alt: false }, ctx).gesture;
      expect(g.kind).toBe('DRAG');
      const times: number[] = [];
      const verdicts: number[] = [];
      for (let i = 1; i <= 60; i++) {
        const t = performance.now();
        const res = reduceGesture('move', g, { type: 'move', p: { x: start.x + ((i * 11) % 41 - 20) * 1.5, y: start.y + (i % 5) * 48 }, shift: false, alt: false }, ctx);
        times.push(performance.now() - t);
        g = res.gesture;
        expect(res.drag, `seed ${seed} frame ${i}`).toBeDefined();
        // What the surface does right after the frame: ask the engine about a target it has not judged yet.
        if (res.drag?.pending) {
          const asked = performance.now();
          judge(res.drag.pending);
          verdicts.push(performance.now() - asked);
        }
      }
      const warm: number[] = [];
      for (let i = 1; i <= 60; i++) {
        const t = performance.now();
        reduceGesture('move', g, { type: 'move', p: { x: start.x + 20, y: start.y + 48 }, shift: false, alt: false }, ctx);
        warm.push(performance.now() - t);
      }
      expect(memo.size, `seed ${seed}: the engine was asked for new targets`).toBeGreaterThan(8);
      medians.push(median(times));
      verdictMedians.push(median(verdicts));
      warmMedians.push(median(warm));
      expect(fitViewport(week.world, plot).zoomX).toBeGreaterThan(0);
    }
    const worst = Math.max(...medians);
    console.info(`[RE4c2] drag frame, median per world (ms): ${medians.map((m) => m.toFixed(3)).join(' · ')} — worst ${worst.toFixed(3)}; same-target frame: ${Math.max(...warmMedians).toFixed(3)} ms; the engine's verdict on a new target, asked right after the frame (median per world): ${verdictMedians.map((m) => m.toFixed(1)).join(' · ')} ms`);
    expect(worst, `medians ${medians.map((m) => m.toFixed(2)).join(', ')} ms`).toBeLessThan(16);
    expect(Math.max(...verdictMedians), 'the engine’s verdict is asked after the frame, not in it — but it must stay interactive').toBeLessThan(250);
    expect(Math.max(...warmMedians)).toBeLessThan(4);
  });
});
