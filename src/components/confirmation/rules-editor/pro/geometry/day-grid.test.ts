import { describe, expect, it } from 'vitest';
import { createGridCache, dayGridOf, dayStartOf, type DayInput } from './day-grid';
import { rngOf, seededWorld, type World } from './seeded-world';

/** RE4b — the per-seat cache of the day grid: a frame after an edit re-asks `resolve` only for the seats the edit can reach, and the answer is never different from a cold one. */

const SEEDS = Array.from({ length: 120 }, (_, i) => 12000 + i);
const input = (w: World): DayInput => ({ document: w.document, seats: w.seats, base: w.base, queue: w.queue, runs: w.runs, date: w.date, dayStartMs: w.dayStartMs });
const shown = (g: ReturnType<typeof dayGridOf>) => JSON.stringify(g);

describe('the grid cache', () => {
  it('a cached grid is byte for byte the cold grid — first call, repeat call, and after random edits', () => {
    for (const seed of SEEDS) {
      const w = seededWorld(seed);
      const cache = createGridCache();
      expect(shown(dayGridOf(input(w), cache)), `seed=${seed} first`).toBe(shown(dayGridOf(input(w))));
      expect(shown(dayGridOf(input(w), cache)), `seed=${seed} repeat`).toBe(shown(dayGridOf(input(w))));
      const r = rngOf(seed);
      for (let n = 0; n < 4 && w.document.rules.length > 0; n++) {
        const i = r.int(w.document.rules.length);
        const rule = w.document.rules[i];
        const edited = r.pick([
          { ...rule, enabled: !rule.enabled },
          { ...rule, locked: !rule.locked },
          { ...rule, limits: { ...rule.limits, perDay: r.pick([0, 7, 99]) } },
          { ...rule, then: [{ action: 'PULL', buckets: r.subset(['NEW', 'RETURNS', 'NO_ANSWER_DUE'] as const, 1) }] },
        ]);
        const doc = { ...w.document, rules: w.document.rules.map((x, j) => (j === i ? edited : x)), assignments: r.chance(0.3) ? w.document.assignments.slice(1) : w.document.assignments };
        const next = { ...w, document: doc };
        expect(shown(dayGridOf(input(next), cache)), `seed=${seed} edit ${n}`).toBe(shown(dayGridOf(input(next))));
      }
    }
  });

  it('changing the date, the queue, the base or one seat’s hours is never answered from a stale entry', () => {
    const w = seededWorld(12005);
    const cache = createGridCache();
    dayGridOf(input(w), cache);
    const variants: World[] = [
      { ...w, date: '2026-12-02', dayStartMs: w.dayStartMs + 86_400_000 },
      { ...w, queue: { count: { ...w.queue.count, NEW: 0 }, oldestAgeMinutes: w.queue.oldestAgeMinutes } },
      { ...w, base: { ...w.base, buckets: ['NO_ANSWER_DUE', 'NEW'] } },
      { ...w, seats: w.seats.map((s, i) => (i === 0 ? { ...s, workFrom: 300, workTo: 600 } : s)) },
      { ...w, runs: { ...w.runs, r0: { startedAtMs: w.dayStartMs + 3_600_000 } } },
    ];
    for (const v of variants) expect(shown(dayGridOf(input(v), cache))).toBe(shown(dayGridOf(input(v))));
  });

  it('an edit to one rule re-asks the resolver only for the seats that hold it; a repeat asks for nobody', () => {
    const w = seededWorld(12010, { rules: 50, seats: 20 });
    const assignments = w.document.rules.map((r, i) => ({ id: `as${i}`, ruleId: r.id, userIds: [`u${i % 20}`, `u${(i + 7) % 20}`], roleIds: [] as string[] }));
    const base = { ...w, document: { ...w.document, enabled: true, assignments } };
    const cache = createGridCache();
    dayGridOf(input(base), cache);
    expect(cache.stats.misses).toBe(20);
    dayGridOf(input(base), cache);
    expect(cache.stats).toEqual({ hits: 20, misses: 20 });
    const rule = base.document.rules[3];
    const edited = { ...base, document: { ...base.document, rules: base.document.rules.map((x) => (x === rule ? { ...x, limits: { ...x.limits, perDay: 3 } } : x)) } };
    dayGridOf(input(edited), cache);
    expect(cache.stats.misses - 20).toBe(2); // rule 3 is held by u3 and u10
    expect(cache.stats.hits - 20).toBe(18);
  });

  it('the cache holds no more than the seats of the last call', () => {
    const cache = createGridCache();
    for (const seed of SEEDS.slice(0, 30)) dayGridOf(input(seededWorld(seed)), cache);
    expect(cache.size()).toBeLessThanOrEqual(8);
  });
});

describe('the day starts at local midnight', () => {
  it('reads the store’s timezone: Damascus (UTC+3 in winter) midnight is 21:00 UTC the evening before', () => {
    expect(new Date(dayStartOf('2026-12-01', 'Asia/Damascus')).toISOString()).toBe('2026-11-30T21:00:00.000Z');
    expect(new Date(dayStartOf('2026-12-01', 'UTC')).toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });
});
