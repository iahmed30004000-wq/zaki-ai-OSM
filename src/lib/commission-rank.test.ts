import { describe, expect, it } from 'vitest';
import { awardRank, rankLabel, rankProblem, splitMinor, type RankCandidate } from './commission-rank';

/** The owner's example: day 12 — روضة 18, سلوى 22, رشا 20 → سلوى takes the prize. */
const day = (...counts: [string, number, number?][]): RankCandidate[] => counts.map(([id, count, at]) => ({ id, count, at: at ?? null }));

describe('the daily ranking', () => {
  it('the first place takes the whole prize; the others take nothing', () => {
    const r = awardRank(day(['rawda', 18], ['salwa', 22], ['rasha', 20]), { top: 1, tie: 'SPLIT', minOrders: 10 });
    expect(r).toEqual([{ id: 'salwa', place: 1, prizes: 1, tied: false }]);
  });

  it('three places pay three people, best first', () => {
    const r = awardRank(day(['a', 5], ['b', 30], ['c', 20], ['d', 12]), { top: 3, tie: 'SPLIT', minOrders: 0 });
    expect(r.map((x) => [x.id, x.place, x.prizes])).toEqual([['b', 1, 1], ['c', 2, 1], ['d', 3, 1]]);
  });

  it('a tie for the only place: SPLIT halves it, ALL pays both whole, EARLIEST pays whoever reached it first', () => {
    const level = day(['salwa', 22, 2000], ['rasha', 22, 1000], ['rawda', 18]);
    expect(awardRank(level, { top: 1, tie: 'SPLIT', minOrders: 10 }).map((x) => [x.id, x.prizes])).toEqual([['rasha', 0.5], ['salwa', 0.5]]);
    expect(awardRank(level, { top: 1, tie: 'ALL', minOrders: 10 }).map((x) => [x.id, x.prizes])).toEqual([['rasha', 1], ['salwa', 1]]);
    expect(awardRank(level, { top: 1, tie: 'EARLIEST', minOrders: 10 }).map((x) => [x.id, x.prizes])).toEqual([['rasha', 1]]);
  });

  it('SPLIT shares the PLACES the tie covers: two tied for 2nd and 3rd of three paid places split two prizes', () => {
    const r = awardRank(day(['a', 30], ['b', 20], ['c', 20], ['d', 10]), { top: 3, tie: 'SPLIT', minOrders: 0 });
    expect(r.map((x) => [x.id, x.place, x.prizes])).toEqual([['a', 1, 1], ['b', 2, 1], ['c', 2, 1]]);
  });

  it('SPLIT over the cut: a tie for 3rd of 3 places among three people splits ONE prize three ways', () => {
    const r = awardRank(day(['a', 30], ['b', 25], ['c', 20], ['d', 20], ['e', 20]), { top: 3, tie: 'SPLIT', minOrders: 0 });
    expect(r.filter((x) => x.place === 3).map((x) => x.prizes)).toEqual([1 / 3, 1 / 3, 1 / 3]);
  });

  it('EARLIEST fills the places left in time order and leaves the later ones out', () => {
    const r = awardRank(day(['a', 20, 300], ['b', 20, 100], ['c', 20, 200]), { top: 2, tie: 'EARLIEST', minOrders: 0 });
    expect(r.map((x) => [x.id, x.place])).toEqual([['b', 1], ['c', 2]]);
  });

  it('nobody under the minimum is ranked, and she does not push anyone down', () => {
    expect(awardRank(day(['a', 9], ['b', 4]), { top: 1, tie: 'SPLIT', minOrders: 10 })).toEqual([]);
    const r = awardRank(day(['a', 9], ['b', 11]), { top: 2, tie: 'SPLIT', minOrders: 10 });
    expect(r.map((x) => [x.id, x.place])).toEqual([['b', 1]]);
  });

  it('a day with nothing counted pays nobody, even with no minimum', () => {
    expect(awardRank(day(['a', 0], ['b', 0]), { top: 3, tie: 'ALL', minOrders: null })).toEqual([]);
  });

  it('is the same however the people come in', () => {
    const people = day(['a', 20, 3], ['b', 20, 1], ['c', 25, 2], ['d', 20, 1]);
    for (const tie of ['SPLIT', 'ALL', 'EARLIEST'] as const) {
      const one = awardRank(people, { top: 2, tie, minOrders: 0 });
      const two = awardRank([...people].reverse(), { top: 2, tie, minOrders: 0 });
      expect(two).toEqual(one);
    }
  });

  it('never pays more prizes than the places it was given (SPLIT) — and says so in the label', () => {
    const r = awardRank(day(['a', 20], ['b', 20], ['c', 20]), { top: 2, tie: 'SPLIT', minOrders: 0 });
    expect(r.reduce((s, x) => s + x.prizes, 0)).toBeCloseTo(2, 10);
    expect(rankLabel(1, true)).toBe('المرتبة 1 (تعادل)');
    expect(rankLabel(2, false)).toBe('المرتبة 2');
  });
});

describe('what a prize rule may say', () => {
  const ok = { metric: 'RANK_PRIZE', period: 'DAILY', type: 'FIXED', value: 50000, appliesToRole: 'CONFIRMATION_AGENT', rankTop: 1, rankMeasure: 'CONFIRMED_COUNT', rankTie: 'SPLIT', minOrders: 10 };
  it('the owner\'s rule is fine', () => expect(rankProblem(ok)).toBeNull());
  it.each([
    ['no places', { rankTop: null }],
    ['zero places', { rankTop: 0 }],
    ['a fraction of a place', { rankTop: 1.5 }],
    ['too many places', { rankTop: 51 }],
    ['an unknown measure', { rankMeasure: 'DELIVERY_RATE' }],
    ['an unknown tie', { rankTie: 'RANDOM' }],
    ['«earliest» on a measure with no time', { rankMeasure: 'SOURCED_COUNT', rankTie: 'EARLIEST' }],
    ['a weekly span', { period: 'WEEKLY' }],
    ['a percentage', { type: 'PERCENT' }],
    ['no amount', { value: 0 }],
    ['bands', { tiers: [{ from: 0, to: null, value: 1 }] }],
    ['one named person', { appliesToUserId: 'u1', appliesToRole: null }],
    ['one product', { productId: 'p1' }],
    ['a delivery-rate gate', { gateMinRate: 70 }],
    ['a negative minimum', { minOrders: -1 }],
  ])('refuses %s', (_why, over) => expect(rankProblem({ ...ok, ...over } as never)).toBeTruthy());
  it('another metric may not carry prize fields', () => {
    expect(rankProblem({ metric: 'CONFIRMED_COUNT', rankTop: 1 })).toBeTruthy();
    expect(rankProblem({ metric: 'CONFIRMED_COUNT' })).toBeNull();
  });
});

describe('a pool shared in minor units', () => {
  it('adds up to the pool exactly', () => {
    expect(splitMinor(5000000, 3)).toEqual([1666667, 1666667, 1666666]);
    expect(splitMinor(10000, 3).reduce((a, b) => a + b, 0)).toBe(10000);
    expect(splitMinor(10, 5)).toEqual([2, 2, 2, 2, 2]);
  });
});
