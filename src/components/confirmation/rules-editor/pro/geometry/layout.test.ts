import { describe, expect, it } from 'vitest';
import { resolve, type Resolved } from '@/lib/confirmation-center/rules-engine/resolve';
import { agentContextOf, isWorking } from '@/lib/confirmation-center/rules-engine/segments';
import { DAY_MINUTES, dayGridOf, segmentAt, weekdayOf, type DayInput } from './day-grid';
import { LANE_HEIGHT, layersAt, layoutOf } from './layout';
import { reversed, rngOf, seededWorld, type World } from './seeded-world';

/**
 * RE4b — the canvas layout. The picture must be the same truth `resolve` gives: for every (lane, minute) the stack of layers the layout draws is the stack of layers
 * `resolve().why` names, bottom to top, and nothing else. Seeded (a failure prints its seed; replay with GEOMETRY_SEEDS).
 */

const SEEDS = Array.from({ length: Number(process.env.GEOMETRY_SEEDS ?? 300) }, (_, i) => 7000 + i);
const EXHAUSTIVE = SEEDS.slice(0, 14);

const input = (w: World): DayInput => ({ document: w.document, seats: w.seats, base: w.base, queue: w.queue, runs: w.runs, date: w.date, dayStartMs: w.dayStartMs });
const layoutFor = (w: World) => layoutOf(dayGridOf(input(w)));

/** The direct answer of the one resolver at a minute — what the layout must agree with. */
function direct(w: World, lane: number, minute: number): { resolved: Resolved; working: boolean } {
  const seat = w.seats[lane];
  const weekday = weekdayOf(w.date);
  const working = isWorking(seat, weekday, minute);
  const base = { buckets: w.base.buckets, filters: w.base.filters, caps: w.base.caps, stack: w.base.stack };
  const resolved = resolve({ document: w.document, base, queue: w.queue, runs: w.runs }, agentContextOf(seat, working), { instantMs: w.dayStartMs + minute * 60_000, date: w.date, minute, weekday });
  return { resolved, working };
}
const layerIdsOf = (r: Resolved) => r.why.filter((x) => x.code === 'APPLIED' || x.code === 'REJECTED_EMPTY').map((x) => `${x.ruleId}${x.code === 'REJECTED_EMPTY' ? '!' : ''}`);

describe('the layout draws what resolve says, minute by minute', () => {
  it('on every sampled (lane, minute) the stack is resolve()’s layers in resolve()’s order', () => {
    const bad: string[] = [];
    for (const seed of SEEDS) {
      const w = seededWorld(seed);
      const layout = layoutFor(w);
      const r = rngOf(seed ^ 0x51ed);
      const grid = dayGridOf(input(w));
      const samples: [number, number][] = [];
      for (let n = 0; n < 30; n++) samples.push([r.int(w.seats.length), r.int(DAY_MINUTES)]);
      // every change point and the minute before it: where a layer would be wrong if a point were missed
      for (const [lane, segs] of grid.segments.entries()) for (const s of segs) samples.push([lane, s.from], [lane, Math.max(0, s.from - 1)]);
      for (const [lane, minute] of samples) {
        const want = layerIdsOf(direct(w, lane, minute).resolved);
        const got = layersAt(layout, lane, minute).map((x) => `${x.ruleId}${x.rejected ? '!' : ''}`);
        if (JSON.stringify(want) !== JSON.stringify(got)) bad.push(`seed=${seed} lane=${lane} minute=${minute} want=${want} got=${got}`);
        const zs = layersAt(layout, lane, minute).map((x) => x.z);
        if (JSON.stringify(zs) !== JSON.stringify(zs.map((_, i) => i))) bad.push(`seed=${seed} lane=${lane} minute=${minute} z is not 0..n-1: ${zs}`);
      }
    }
    expect(bad.slice(0, 6).join('\n')).toBe('');
  });

  it('EVERY minute of every lane agrees, on a few worlds (no change point is missed — hourly clocks, duration ends, shifts through midnight)', () => {
    const bad: string[] = [];
    for (const seed of EXHAUSTIVE) {
      const w = seededWorld(seed);
      const layout = layoutFor(w);
      for (let lane = 0; lane < w.seats.length; lane++) {
        for (let minute = 0; minute < DAY_MINUTES; minute++) {
          const want = layerIdsOf(direct(w, lane, minute).resolved);
          const got = layersAt(layout, lane, minute).map((x) => `${x.ruleId}${x.rejected ? '!' : ''}`);
          if (JSON.stringify(want) !== JSON.stringify(got)) {
            bad.push(`seed=${seed} lane=${lane} minute=${minute} want=${want} got=${got}`);
            break;
          }
        }
      }
    }
    expect(bad.slice(0, 6).join('\n')).toBe('');
  });

  it('a lane’s working intervals are exactly the minutes the desk says she works', () => {
    for (const seed of SEEDS.slice(0, 80)) {
      const w = seededWorld(seed);
      const layout = layoutFor(w);
      const r = rngOf(seed);
      for (let n = 0; n < 40; n++) {
        const lane = r.int(w.seats.length);
        const minute = r.int(DAY_MINUTES);
        const inside = layout.lanes[lane].working.some(([f, t]) => minute >= f && minute < t);
        expect(inside, `seed=${seed} lane=${lane} minute=${minute}`).toBe(isWorking(w.seats[lane], weekdayOf(w.date), minute));
      }
    }
  });

  it('the segments of a lane tile the day: no gap, no overlap', () => {
    for (const seed of SEEDS.slice(0, 80)) {
      const grid = dayGridOf(input(seededWorld(seed)));
      for (const segs of grid.segments) {
        expect(segs[0].from).toBe(0);
        expect(segs[segs.length - 1].to).toBe(DAY_MINUTES);
        for (let i = 1; i < segs.length; i++) expect(segs[i].from, `seed=${seed}`).toBe(segs[i - 1].to);
        for (const s of segs) expect(segmentAt(grid, s.lane, s.from)).toBe(s);
      }
    }
  });
});

describe('the layout is deterministic and does not care how the document is ordered', () => {
  it('the same input twice is the same layout, byte for byte', () => {
    for (const seed of SEEDS.slice(0, 120)) {
      const w = seededWorld(seed);
      expect(JSON.stringify(layoutFor(w))).toBe(JSON.stringify(layoutFor(w)));
    }
  });
  it('reversing the rules, assignments and plans changes nothing', () => {
    for (const seed of SEEDS) {
      const w = seededWorld(seed);
      expect(JSON.stringify(layoutFor(reversed(w))), `seed=${seed}`).toBe(JSON.stringify(layoutFor(w)));
    }
  });
  it('the input is never mutated', () => {
    const w = seededWorld(7001);
    const before = JSON.stringify(w);
    layoutFor(w);
    expect(JSON.stringify(w)).toBe(before);
  });
  it('the seeded worlds really differ, and really have layers (the properties above are not vacuous)', () => {
    const counts = SEEDS.map((s) => layoutFor(seededWorld(s)).rects.length);
    expect(counts.filter((n) => n > 0).length).toBeGreaterThan(SEEDS.length * 0.7);
    expect(Math.max(...counts)).toBeGreaterThan(8);
    expect(SEEDS.some((s) => layoutFor(seededWorld(s)).rects.some((x) => x.rejected))).toBe(true);
    expect(SEEDS.some((s) => layoutFor(seededWorld(s)).unplaced.length > 0)).toBe(true);
  });
});

describe('the geometry of the rectangles', () => {
  it('every rectangle sits in its lane, on the time axis, nested inside the layer below it', () => {
    for (const seed of SEEDS) {
      const layout = layoutFor(seededWorld(seed));
      expect(layout.world).toEqual({ w: DAY_MINUTES, h: layout.lanes.length * LANE_HEIGHT });
      const ids = new Set<string>();
      for (const x of layout.rects) {
        expect(ids.has(x.id), `seed=${seed} duplicate ${x.id}`).toBe(false);
        ids.add(x.id);
        const lane = layout.lanes[x.lane];
        expect(x.x).toBe(x.from);
        expect(x.w).toBe(x.to - x.from);
        expect(x.w).toBeGreaterThan(0);
        expect(x.from).toBeGreaterThanOrEqual(0);
        expect(x.to).toBeLessThanOrEqual(DAY_MINUTES);
        expect(x.y).toBeGreaterThanOrEqual(lane.y);
        expect(x.y + x.h).toBeLessThanOrEqual(lane.y + lane.h);
        expect(x.h).toBeGreaterThan(0);
        expect(Number.isFinite(x.y + x.h)).toBe(true);
      }
      // at any minute the layers nest: each one above is inside the one below
      const r = rngOf(seed);
      for (let n = 0; n < 20; n++) {
        const stack = layersAt(layout, r.int(layout.lanes.length), r.int(DAY_MINUTES));
        for (let i = 1; i < stack.length; i++) {
          expect(stack[i].y).toBeGreaterThanOrEqual(stack[i - 1].y);
          expect(stack[i].y + stack[i].h).toBeLessThanOrEqual(stack[i - 1].y + stack[i - 1].h);
        }
      }
    }
  });
  it('rectangles come out in one fixed order: lane, then start, then height in the stack, then rule', () => {
    for (const seed of SEEDS.slice(0, 60)) {
      const rs = layoutFor(seededWorld(seed)).rects;
      for (let i = 1; i < rs.length; i++) {
        const a = rs[i - 1];
        const b = rs[i];
        const order = a.lane - b.lane || a.from - b.from || a.z - b.z || (a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0);
        expect(order, `seed=${seed}`).toBeLessThanOrEqual(0);
      }
    }
  });
  it('lanes are opaque: the seat id and a number, nothing else about the person', () => {
    const w = seededWorld(7002);
    const layout = layoutFor(w);
    layout.lanes.forEach((l, i) => {
      expect(l.index).toBe(i);
      expect(l.seatId).toBe(w.seats[i].id);
      expect(l.seatNo).toBe(i + 1);
      expect(Object.keys(l).sort()).toEqual(['disabled', 'h', 'index', 'seatId', 'seatNo', 'working', 'y']);
    });
  });
  it('a rule nobody on the desk holds is reported as unplaced, in a fixed order', () => {
    const w = seededWorld(7003);
    const doc = { ...w.document, assignments: [] };
    const layout = layoutFor({ ...w, document: doc });
    expect(layout.rects).toEqual([]);
    expect(layout.unplaced).toEqual(w.document.rules.map((r) => r.id).sort());
  });
});
