import { describe, expect, it } from 'vitest';
import type { OrderingStack } from './model';
import { activePieces, compareOrders, lateRetryTurn, type SortContext, type SortFacts } from './sort';

const order = (id: string, over: Partial<SortFacts> = {}): SortFacts => ({ id, createdAtMs: 1_000, createdMinute: 600, ageMinutes: 60, source: null, attempts: 0, promisedInMinutes: null, value: 10, ...over });
const piece = (key: string, on = true, params: Record<string, unknown> = {}) => ({ piece: key as never, on, params });
const stack = (...pieces: ReturnType<typeof piece>[]): OrderingStack => ({ none: false, pieces });
const sorted = (s: OrderingStack | null | undefined, list: SortFacts[], ctx?: SortContext) => [...list].sort((a, b) => compareOrders(s, a, b, ctx)).map((o) => o.id);

const SAMPLE = [
  order('d', { createdAtMs: 4_000 }),
  order('a', { createdAtMs: 1_000 }),
  order('c', { createdAtMs: 1_000 }),
  order('b', { createdAtMs: 2_000 }),
];

describe('the comparator of a stack', () => {
  it('all pieces off, none, or no stack at all == today: createdAt ascending, then id', () => {
    const today = ['a', 'c', 'b', 'd'];
    expect(sorted(stack(piece('NEWEST', false), piece('FRESH_UNDER', false, { minutes: 5 })), SAMPLE)).toEqual(today);
    expect(sorted({ none: true, pieces: [] }, SAMPLE)).toEqual(today);
    expect(sorted(null, SAMPLE)).toEqual(today);
    expect(sorted(stack(), SAMPLE)).toEqual(today);
    expect(activePieces(stack(piece('NEWEST', false)))).toEqual([]);
  });
  it('is a total order: the same orders in any arrangement come out the same', () => {
    const s = stack(piece('NEWEST'));
    const expected = sorted(s, SAMPLE);
    expect(sorted(s, [...SAMPLE].reverse())).toEqual(expected);
    expect(sorted(s, [SAMPLE[2], SAMPLE[0], SAMPLE[3], SAMPLE[1]])).toEqual(expected);
    expect(compareOrders(s, SAMPLE[0], SAMPLE[0])).toBe(0);
    expect(compareOrders(s, order('x'), order('y'))).not.toBe(0);
  });
  it('the top piece wins and the next breaks its ties', () => {
    const list = [order('old-web', { createdAtMs: 1, source: 'web' }), order('new-web', { createdAtMs: 9, source: 'web' }), order('old-app', { createdAtMs: 2, source: 'app' })];
    const rank = piece('SOURCE_RANK', true, { ranking: ['web', 'app'] });
    expect(sorted(stack(rank, piece('NEWEST')), list)).toEqual(['new-web', 'old-web', 'old-app']);
    expect(sorted(stack(piece('NEWEST'), rank), list)).toEqual(['new-web', 'old-app', 'old-web']);
  });
  it('a piece that is off is skipped and keeps its settings (switching it on again needs nothing re-entered)', () => {
    const settings = { ranking: ['web'] };
    const list = [order('a', { createdAtMs: 1, source: 'x' }), order('b', { createdAtMs: 2, source: 'web' })];
    expect(sorted(stack(piece('SOURCE_RANK', false, settings)), list)).toEqual(['a', 'b']);
    expect(sorted(stack(piece('SOURCE_RANK', true, settings)), list)).toEqual(['b', 'a']);
  });
});

describe('each piece', () => {
  it('OLDEST / NEWEST', () => {
    expect(sorted(stack(piece('OLDEST')), SAMPLE)).toEqual(['a', 'c', 'b', 'd']);
    expect(sorted(stack(piece('NEWEST')), SAMPLE)).toEqual(['d', 'b', 'a', 'c']);
  });
  it('SOURCE_RANK: the owner’s order; an unranked source, or none, goes last; an excluded source is out of the ranking but stays in the settings', () => {
    const rank = piece('SOURCE_RANK', true, { ranking: ['b', 'a', 'x'], excluded: ['x'] });
    const list = [order('1', { source: 'zzz' }), order('2', { source: 'a' }), order('3', { source: 'b' }), order('4', { source: null }), order('5', { source: 'x' })];
    expect(sorted(stack(rank), list)).toEqual(['3', '2', '1', '4', '5']);
    expect(rank.params.excluded).toEqual(['x']);
  });
  it('TIME_WINDOW: orders made in the window first, also one that runs through midnight', () => {
    const list = [order('day', { createdAtMs: 1, createdMinute: 600 }), order('night', { createdAtMs: 2, createdMinute: 60 })];
    expect(sorted(stack(piece('TIME_WINDOW', true, { from: '22:00', to: '06:00' })), list)).toEqual(['night', 'day']);
    expect(sorted(stack(piece('TIME_WINDOW', true, { from: '09:00', to: '12:00' })), list)).toEqual(['day', 'night']);
  });
  it('FRESH_UNDER: the orders the one fresh definition calls fresh first (its old minutes have no effect)', () => {
    const list = [order('old', { createdAtMs: 1, ageMinutes: 90, fresh: false }), order('fresh', { createdAtMs: 2, ageMinutes: 5, fresh: true })];
    expect(sorted(stack(piece('FRESH_UNDER', true)), list)).toEqual(['fresh', 'old']);
    expect(sorted(stack(piece('FRESH_UNDER', true, { minutes: 1 })), list)).toEqual(['fresh', 'old']);
  });
  it('PROMISED_TIME: the soonest promise first, an order with none last', () => {
    const list = [order('none', { createdAtMs: 1 }), order('late', { createdAtMs: 2, promisedInMinutes: 50 }), order('due', { createdAtMs: 3, promisedInMinutes: -5 })];
    expect(sorted(stack(piece('PROMISED_TIME')), list)).toEqual(['due', 'late', 'none']);
  });
  it('VALUE_RANGE_FIRST: the first range first, then the next, then the rest — read as the order’s own number, never converted', () => {
    const list = [order('big', { createdAtMs: 1, value: 80 }), order('mid', { createdAtMs: 2, value: 28 }), order('low', { createdAtMs: 3, value: 5 }), order('small', { createdAtMs: 4, value: 12 })];
    expect(sorted(stack(piece('VALUE_RANGE_FIRST', true, { ranges: [{ from: 21, to: 35 }, { from: 10, to: 20 }] })), list)).toEqual(['mid', 'small', 'big', 'low']);
    expect(sorted(stack(piece('VALUE_RANGE_FIRST', false, { ranges: [{ from: 21, to: 35 }] })), list)).toEqual(['big', 'mid', 'low', 'small']);
  });
  it('LATE_RETRY_SHARE: on a retry’s turn the retries go first, on the others the fresh ones do', () => {
    const list = [order('fresh', { createdAtMs: 1 }), order('retry', { createdAtMs: 2, attempts: 2 })];
    const s = stack(piece('LATE_RETRY_SHARE', true, { percent: 20 }));
    expect(sorted(s, list, { lateRetryTurn: true })).toEqual(['retry', 'fresh']);
    expect(sorted(s, list, { lateRetryTurn: false })).toEqual(['fresh', 'retry']);
  });
  it('lateRetryTurn spreads the share evenly: 20% is every fifth pull, 0% never, 100% always', () => {
    const turns = (percent: number) => Array.from({ length: 10 }, (_, n) => lateRetryTurn(percent, n));
    expect(turns(20).filter(Boolean)).toHaveLength(2);
    expect(turns(20)[4]).toBe(true);
    expect(turns(0).some(Boolean)).toBe(false);
    expect(turns(100).every(Boolean)).toBe(true);
  });
});
