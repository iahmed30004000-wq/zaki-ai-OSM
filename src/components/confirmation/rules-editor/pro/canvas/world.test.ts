import { describe, expect, it } from 'vitest';
import { dayGridOf, dayStartOf, hitRect, layoutOf, visibleWorld, fitZoomX } from '../geometry';
import { INITIAL_VIEW, reduceView, type ViewState } from '../model';
import { seededWorld } from '../geometry/seeded-world';
import { CLASH, START, THREE, WORLD, checkerSays, docOf, assign, rule } from './canvas.fixture';
import { NAV_KEYS, keyResult, neighbour, readingOrder } from './keyboard';
import { RAIL_TOOLS } from '../rail/tools';
import { POINTER_HANDLERS, blockAt, clickActions, marqueeRules, reduceGesture, IDLE, wheelViewport, type PointerCtx } from './pointer';
import { geoOf, modelOf } from './viewport-bridge';
import { LEVEL_DAYS, ZOOM_LEVELS, bucketOf, createWeekCache, cullWeek, marksOf, rulesOfSeat, weekLayoutOf } from './world';

const SIZE = { width: 1000, height: 300 };

describe('the week is the geometry laid side by side', () => {
  it('every block is a rectangle of the geometry’s own layout of its day, moved along the axis — same z (the engine’s precedence), same lane, same minutes', () => {
    const week = weekLayoutOf(THREE, WORLD, 'WEEK');
    expect(week.days).toHaveLength(7);
    expect(week.world).toEqual({ w: 7 * 1440, h: 4 * 48 });
    for (const d of week.days) {
      const grid = dayGridOf({ document: THREE, seats: WORLD.seats, base: WORLD.base, date: d.date, dayStartMs: dayStartOf(d.date, 'UTC') });
      const mine = week.blocks.filter((b) => b.day === d.index);
      expect(mine.map((b) => [b.id.slice(`${d.index}|`.length), b.ruleId, b.lane, b.z, b.from, b.to, b.x - d.offset])).toEqual(layoutOf(grid).rects.map((r) => [r.id, r.ruleId, r.lane, r.z, r.from, r.to, r.x]));
    }
    expect(week.blocks.length).toBeGreaterThan(0);
  });

  it('the three zoom levels are one, seven and fourteen days', () => {
    expect(ZOOM_LEVELS.map((l) => weekLayoutOf(THREE, WORLD, l).days.length)).toEqual([1, 7, 14]);
    expect(LEVEL_DAYS).toEqual({ DAY: 1, WEEK: 7, FORTNIGHT: 14 });
  });

  it('a stronger layer is drawn above the weaker on the same seat (z follows the engine’s order, never the order of the rules in the document)', () => {
    const a = weekLayoutOf(THREE, WORLD, 'DAY');
    const b = weekLayoutOf({ ...THREE, rules: [...THREE.rules].reverse(), assignments: [...THREE.assignments].reverse() }, WORLD, 'DAY');
    expect(b.blocks.map((x) => [x.ruleId, x.lane, x.z, x.from, x.to])).toEqual(a.blocks.map((x) => [x.ruleId, x.lane, x.z, x.from, x.to]));
    const u2 = a.blocks.filter((x) => x.lane === 1);
    expect(u2.some((x) => x.z > 0)).toBe(true);
  });

  it('a week cache never gives a different answer from a cold one, and a repeat asks the resolver for nobody', () => {
    const cache = createWeekCache();
    const cold = weekLayoutOf(THREE, WORLD, 'WEEK');
    const warm1 = weekLayoutOf(THREE, WORLD, 'WEEK', cache);
    const warm2 = weekLayoutOf(THREE, WORLD, 'WEEK', cache);
    expect(JSON.stringify(warm1.blocks)).toBe(JSON.stringify(cold.blocks));
    expect(JSON.stringify(warm2.blocks)).toBe(JSON.stringify(cold.blocks));
    expect(cache.days.every((c) => c.stats.hits >= WORLD.seats.length)).toBe(true);
  });

  it('culling a viewport equals the brute-force filter, on a seeded world, for many viewports', () => {
    const w = seededWorld(4401, { rules: 30, seats: 10 });
    const world = { seats: w.seats, base: w.base, startDate: START, timezone: 'UTC' };
    const week = weekLayoutOf(w.document, world, 'WEEK');
    for (let i = 0; i < 40; i++) {
      const view = { x: (i * 997) % 9000, y: (i * 53) % 300, w: 200 + ((i * 331) % 3000), h: 60 + ((i * 17) % 300) };
      const expected = week.blocks.filter((b) => b.x < view.x + view.w && b.x + b.w > view.x && b.y < view.y + view.h && b.y + b.h > view.y).map((b) => b.key).sort();
      expect(cullWeek(week, view).map((b) => b.key).sort(), `view ${i}`).toEqual(expected);
    }
  });

  it('a rule is coloured by the bucket it pulls, ORDER for an ordering rule, and a seat’s rules are the ones she holds by id or by role', () => {
    expect(bucketOf(rule('x'))).toBe('NEW');
    expect(bucketOf(rule('x', {}, undefined, ['NO_ANSWER_DUE']))).toBe('NO_ANSWER_DUE');
    expect(bucketOf(rule('x', { blend: 'ORDER' }))).toBe('ORDER');
    const doc = docOf([rule('a'), rule('b'), rule('c')], [assign('a', ['u1']), assign('b', [], ['role-b'])]);
    expect(rulesOfSeat(doc, WORLD.seats[0]).map((r) => r.id)).toEqual(['a']);
    expect(rulesOfSeat(doc, WORLD.seats[1]).map((r) => r.id)).toEqual(['b']);
    expect(rulesOfSeat(doc, WORLD.seats[2]).map((r) => r.id)).toEqual(['a'].slice(1));
  });
});

describe('the red regions are the checker’s own conflicts', () => {
  it('the real checker refuses two overlapping one-offs of one seat — those two blocks on that seat’s lane light up, nobody else', () => {
    const conflicts = checkerSays(CLASH);
    expect(conflicts.map((c) => c.code)).toEqual(['ONE_OFFS_OVERLAP']);
    const week = weekLayoutOf(CLASH, WORLD, 'WEEK');
    const marks = marksOf(conflicts, week);
    const lit = week.blocks.filter((b) => marks.blocks.has(b.key));
    expect(lit.length).toBeGreaterThan(0);
    expect(new Set(lit.map((b) => b.ruleId))).toEqual(new Set(conflicts[0].ruleIds));
    expect(new Set(lit.map((b) => week.lanes[b.lane].seatId))).toEqual(new Set(conflicts[0].agentIds));
    expect([...marks.lanes.keys()]).toEqual(conflicts[0].agentIds);
    expect(marks.blocks.get(lit[0].key)?.[0].messageAr).toBe(conflicts[0].messageAr);
  });

  it('no conflicts, nothing lit', () => {
    const marks = marksOf(checkerSays(THREE), weekLayoutOf(THREE, WORLD, 'WEEK'));
    expect(marks.blocks.size + marks.lanes.size + marks.gaps.size).toBe(0);
  });
});

describe('the bridge between the model’s viewport and the geometry’s', () => {
  const world = { w: 7 * 1440, h: 192 };
  it('the model’s start (zoom 1) is «ملاءمة»: the whole week on the width, exactly (RL-A: no margin left empty — the old fit left 120 minutes of margin out)', () => {
    const geo = geoOf(INITIAL_VIEW.viewport, world, SIZE);
    expect(geo.zoomX).toBeCloseTo(fitZoomX(world, SIZE), 9);
    expect(geo.zoomX).toBeCloseTo(SIZE.width / world.w, 9);
    expect(visibleWorld(geo).w).toBeCloseTo(world.w, 6);
  });
  it('a zoom under 100 % never draws the week smaller than the canvas (the model allows 25 %; the picture is clamped to «ملاءمة»)', () => {
    expect(geoOf({ x: 0, y: 0, zoom: 0.25 }, world, SIZE).zoomX).toBeCloseTo(fitZoomX(world, SIZE), 9);
  });
  it('geometry → model → geometry gives back the same view', () => {
    const geo = geoOf({ x: -300, y: -10, zoom: 3 }, world, SIZE);
    const back = geoOf(modelOf(geo, world, SIZE), world, SIZE);
    expect(back.x).toBeCloseTo(geo.x, 6);
    expect(back.y).toBeCloseTo(geo.y, 6);
    expect(back.zoomX).toBeCloseTo(geo.zoomX, 9);
  });
});

describe('the pointer layer', () => {
  const week = weekLayoutOf(THREE, WORLD, 'DAY');
  const geo = geoOf(INITIAL_VIEW.viewport, week.world, { width: 960, height: 200 });
  const ctx = (selection: PointerCtx['selection'] = []): PointerCtx => ({ week, geo, selection, canEdit: true });
  const centre = (key: string) => {
    const b = week.blocks.find((x) => x.ruleId === key)!;
    return { x: (b.x + b.w / 2 - geo.x) * geo.zoomX, y: (b.y + b.h / 2 - geo.y) * geo.zoomY, b };
  };

  it('select: a press on a block selects its rule; shift toggles; a press on nothing clears', () => {
    const p = centre('r1');
    expect(blockAt(week, geo, p)?.ruleId).toBe('r1');
    expect(reduceGesture('select', IDLE, { type: 'down', p, shift: false, alt: false }, ctx()).actions).toEqual([{ type: 'SELECT', item: { kind: 'RULE', id: 'r1' }, mode: 'REPLACE' }]);
    expect(reduceGesture('select', IDLE, { type: 'down', p, shift: true, alt: false }, ctx()).actions).toEqual([{ type: 'SELECT', item: { kind: 'RULE', id: 'r1' }, mode: 'TOGGLE' }]);
    const empty = { x: 2, y: 190 };
    const down = reduceGesture('select', IDLE, { type: 'down', p: empty, shift: false, alt: false }, ctx());
    expect(down.gesture.kind).toBe('MARQUEE');
    expect(reduceGesture('select', down.gesture, { type: 'up', p: empty, shift: false, alt: false }, ctx()).actions).toEqual([{ type: 'CLEAR_SELECTION' }]);
    expect(clickActions(null, true)).toEqual([]);
  });

  it('select: a drag on an empty spot is a marquee — it selects exactly the rules whose blocks it touches (the geometry’s culling)', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 960, y: 200 };
    const down = reduceGesture('select', IDLE, { type: 'down', p: a, shift: false, alt: false }, ctx());
    const move = reduceGesture('select', down.gesture, { type: 'move', p: b, shift: false, alt: false }, ctx());
    expect(move.marquee).toEqual({ x: 0, y: 0, w: 960, h: 200 });
    const up = reduceGesture('select', move.gesture, { type: 'up', p: b, shift: false, alt: false }, ctx());
    const expected = [...new Set(week.blocks.map((x) => x.ruleId))];
    expect(up.actions).toEqual([{ type: 'SELECT_SET', items: expected.map((id) => ({ kind: 'RULE', id })) }]);
    expect(marqueeRules(week, geo, { x: 0, y: 0, w: 960, h: 200 }).sort()).toEqual([...expected].sort());
    expect(marqueeRules(week, geo, { x: 0, y: 190, w: 5, h: 5 })).toEqual([]);
  });

  it('hand: a drag pans by exactly the pixels moved (unless the edge stops it) and writes a viewport; zoom: a click zooms in around the point, Alt out', () => {
    const zoomed = geoOf({ x: -400, y: 0, zoom: 4 }, week.world, { width: 960, height: 200 });
    const hctx = { ...ctx(), geo: zoomed };
    const down = reduceGesture('hand', IDLE, { type: 'down', p: { x: 100, y: 50 }, shift: false, alt: false }, hctx);
    const move = reduceGesture('hand', down.gesture, { type: 'move', p: { x: 130, y: 50 }, shift: false, alt: false }, hctx);
    expect(move.viewport!.x).toBeCloseTo(zoomed.x - 30 / zoomed.zoomX, 6);
    expect(reduceGesture('hand', move.gesture, { type: 'up', p: { x: 130, y: 50 }, shift: false, alt: false }, hctx).gesture).toEqual(IDLE);
    const at = { x: 480, y: 50 };
    const inn = reduceGesture('zoom', IDLE, { type: 'down', p: at, shift: false, alt: false }, hctx).viewport!;
    expect(inn.zoomX).toBeGreaterThan(zoomed.zoomX);
    const worldPointBefore = at.x / zoomed.zoomX + zoomed.x;
    expect(at.x / inn.zoomX + inn.x).toBeCloseTo(worldPointBefore, 6);
    expect(reduceGesture('zoom', IDLE, { type: 'down', p: at, shift: false, alt: true }, hctx).viewport!.zoomX).toBeLessThan(zoomed.zoomX);
  });

  it('every wired tool has a handler, and the editing tools do nothing without the editor’s doors (no `edit`) or for a reader', () => {
    for (const t of RAIL_TOOLS.filter((x) => x.wired)) expect(POINTER_HANDLERS[t.id], t.id).toBeTypeOf('function');
    for (const tool of ['cut', 'stamp'] as const) expect(reduceGesture(tool, IDLE, { type: 'down', p: centre('r1'), shift: false, alt: false }, ctx())).toEqual({ gesture: IDLE, actions: [] });
  });

  it('the wheel pans; ctrl+wheel (a pinch too) zooms around the pointer', () => {
    const g = geoOf({ x: -400, y: 0, zoom: 4 }, week.world, { width: 960, height: 200 });
    expect(wheelViewport(g, week, { dx: 0, dy: 30, zoom: false, at: { x: 0, y: 0 } }).zoomX).toBe(g.zoomX);
    expect(wheelViewport(g, week, { dx: 0, dy: -120, zoom: true, at: { x: 100, y: 10 } }).zoomX).toBeGreaterThan(g.zoomX);
  });
});

describe('the keyboard', () => {
  const week = weekLayoutOf(THREE, WORLD, 'DAY');
  const order = readingOrder(week.blocks);
  it('→ goes to the next block of the lane, ← back, Home/End to the ends; ↓ and ↑ change lane; the ends stay put', () => {
    const first = order[0];
    const next = neighbour(week, first, 'ArrowRight')!;
    expect(next.lane === first.lane ? order.indexOf(next) : order.indexOf(first)).toBe(next.lane === first.lane ? 1 : 0);
    expect(neighbour(week, next, 'ArrowLeft')!.key).toBe(first.key);
    expect(neighbour(week, first, 'ArrowLeft')!.key).toBe(first.key);
    const down = neighbour(week, first, 'ArrowDown')!;
    expect(down.lane).toBeGreaterThan(first.lane);
    expect(neighbour(week, down, 'ArrowUp')!.lane).toBe(first.lane);
    expect(neighbour(week, first, 'Home')!.key).toBe(first.key);
    expect(neighbour(week, first, 'End')!.lane).toBe(first.lane);
    expect(neighbour(week, null, 'ArrowRight')!.key).toBe(order[0].key);
    expect(NAV_KEYS).toContain('Home');
  });
  it('Esc clears, + and − zoom, anything else is not ours', () => {
    expect(keyResult(week, null, 'Escape')).toEqual({ kind: 'ACTION', action: { type: 'CLEAR_SELECTION' } });
    expect(keyResult(week, null, '+')).toMatchObject({ kind: 'ZOOM' });
    expect((keyResult(week, null, '-') as { factor: number }).factor).toBeLessThan(1);
    expect(keyResult(week, null, 'q')).toEqual({ kind: 'NONE' });
  });
  it('the model’s own reducers are what the actions feed: select + toggle + clear', () => {
    let v: ViewState = INITIAL_VIEW;
    for (const a of [...clickActions({ ruleId: 'r1' }, false), ...clickActions({ ruleId: 'r2' }, true)]) v = reduceView(v, a);
    expect(v.selection.map((i) => i.id)).toEqual(['r1', 'r2']);
    for (const a of clickActions({ ruleId: 'r1' }, true)) v = reduceView(v, a);
    expect(v.selection.map((i) => i.id)).toEqual(['r2']);
    for (const a of clickActions(null, false)) v = reduceView(v, a);
    expect(v.selection).toEqual([]);
  });
});

describe('a frame (the canvas’s layout step) at 50 rules and 20 seats', () => {
  it('takes under 16 ms: an edit re-asks only the seats it reaches, a pan/zoom/hover asks nobody (median of 21, worst of 3 worlds)', () => {
    const medians = [31, 32, 33].map((seed) => {
      const w = seededWorld(seed, { rules: 50, seats: 20 });
      const assignments = w.document.rules.map((r, i) => ({ id: `as${i}`, ruleId: r.id, userIds: [`u${i % 20}`, `u${(i + 7) % 20}`], roleIds: [] }));
      const document = { ...w.document, enabled: true, assignments };
      const world = { seats: w.seats, base: w.base, startDate: START, timezone: 'UTC' };
      const cache = createWeekCache();
      const first = weekLayoutOf(document, world, 'DAY', cache);
      const view = { x: 0, y: 0, w: 1440, h: 300 };
      const times: number[] = [];
      for (let i = 0; i < 21; i++) {
        const doc = { ...document, rules: document.rules.map((r, j) => (j === i % document.rules.length ? { ...r, limits: { ...r.limits, perDay: 5 + i } } : r)) };
        const t = performance.now();
        const week = weekLayoutOf(doc, world, 'DAY', cache);
        cullWeek(week, view);
        hitRect(week.days[0].layout, view);
        times.push(performance.now() - t);
      }
      expect(first.blocks.length).toBeGreaterThan(0);
      times.sort((a, b) => a - b);
      return times[10];
    });
    expect(Math.max(...medians), `medians ${medians.map((m) => m.toFixed(2)).join(' / ')} ms`).toBeLessThan(16);
  });
});

describe('one block per rule, seat and minute (RE4f)', () => {
  it('a rule held by name AND by role on one seat is ONE block — keys are unique', async () => {
    const { THREE, WORLD, assign, docOf } = await import('./canvas.fixture');
    const doubled = docOf(THREE.rules, [assign('r1', ['u1'], ['role-a']), ...THREE.assignments.filter((a) => a.ruleId !== 'r1')]);
    const keys = weekLayoutOf(doubled, WORLD, 'WEEK').blocks.map((b) => b.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
