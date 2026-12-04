import { describe, expect, it } from 'vitest';
import { WORLD_DATE, seededWorld } from '../geometry/seeded-world';
import { createWeekCache, cullWeek, weekLayoutOf } from './world';

const canvasOf = (w: ReturnType<typeof seededWorld>) => ({ seats: w.seats, base: w.base, queue: w.queue, runs: w.runs, startDate: WORLD_DATE, timezone: 'UTC' });

describe('every block key of a week is unique and stable', () => {
  it('300 seeded worlds: keys distinct, equal across two calls, culled blocks keep them', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const w = seededWorld(seed, { rules: 12, seats: 4 });
      const a = weekLayoutOf(w.document, canvasOf(w), 'WEEK', createWeekCache());
      const b = weekLayoutOf(w.document, canvasOf(w), 'WEEK');
      const keys = a.blocks.map((x) => x.key);
      expect(new Set(keys).size, `seed=${seed} duplicate key`).toBe(keys.length);
      expect(new Set(a.blocks.map((x) => x.id)).size, `seed=${seed} duplicate id`).toBe(keys.length);
      expect(b.blocks.map((x) => x.key), `seed=${seed} unstable`).toEqual(keys);
      const culled = cullWeek(a, { x: 0, y: 0, w: a.world.w, h: a.world.h }).map((x) => x.key);
      expect(new Set(culled).size, `seed=${seed} culled duplicate`).toBe(culled.length);
      for (const k of culled) expect(keys, `seed=${seed}`).toContain(k);
    }
  });
});
