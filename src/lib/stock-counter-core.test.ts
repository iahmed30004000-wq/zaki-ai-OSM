import { describe, expect, it } from 'vitest';
import { COUNTER_OPS, MAX_FIGURE, next, replay, type CounterFigures, type CounterOp, type CounterStep } from './stock-counter-core';

/** «الكل = متاح + محجوز + مشحون» */
const counterTotal = (r: CounterFigures) => r.available + r.reserved + r.shipped;
const row = (available: number, reserved = 0, shipped = 0): CounterFigures => ({ available, reserved, shipped });

/** One case per op and per refusal: [name, from, step, expected after | refusal code]. */
const CASES: [string, CounterFigures, CounterStep, CounterFigures | string][] = [
  ['RECEIPT adds to available', row(3, 1, 2), { op: 'RECEIPT', qty: 4 }, row(7, 1, 2)],
  ['ISSUE takes from available', row(5), { op: 'ISSUE', qty: 5 }, row(0)],
  ['ISSUE of more than available is refused', row(4, 9, 9), { op: 'ISSUE', qty: 5 }, 'NOT_ENOUGH_AVAILABLE'],
  ['CORRECT adds a positive diff', row(2), { op: 'CORRECT', qty: 3 }, row(5)],
  ['CORRECT takes a negative diff', row(5, 1, 1), { op: 'CORRECT', qty: -5 }, row(0, 1, 1)],
  ['CORRECT negative beyond available is refused', row(2), { op: 'CORRECT', qty: -3 }, 'NOT_ENOUGH_AVAILABLE'],
  ['CORRECT of zero is refused', row(2), { op: 'CORRECT', qty: 0 }, 'BAD_QTY'],
  ['RESERVE moves available to reserved', row(5), { op: 'RESERVE', qty: 2 }, row(3, 2)],
  ['RESERVE of the last unit works', row(1), { op: 'RESERVE', qty: 1 }, row(0, 1)],
  ['RESERVE beyond available is refused', row(1), { op: 'RESERVE', qty: 2 }, 'NOT_ENOUGH_AVAILABLE'],
  ['RESERVE beyond available is allowed where the country allows negative stock', row(1), { op: 'RESERVE', qty: 3, allowNegative: true }, row(-2, 3)],
  ['RELEASE gives reserved back', row(3, 2), { op: 'RELEASE', qty: 2 }, row(5, 0)],
  ['RELEASE of more than reserved is refused', row(3, 1), { op: 'RELEASE', qty: 2 }, 'RESERVED_TOO_LOW'],
  ['SHIP moves reserved to shipped', row(0, 2), { op: 'SHIP', qty: 2 }, row(0, 0, 2)],
  ['SHIP of more than reserved is refused', row(9, 1), { op: 'SHIP', qty: 2 }, 'RESERVED_TOO_LOW'],
  ['UNSHIP moves shipped back to reserved', row(0, 0, 2), { op: 'UNSHIP', qty: 1 }, row(0, 1, 1)],
  ['UNSHIP of more than shipped is refused', row(0, 0, 1), { op: 'UNSHIP', qty: 2 }, 'SHIPPED_TOO_LOW'],
  ['DELIVER takes from shipped', row(1, 1, 3), { op: 'DELIVER', qty: 3 }, row(1, 1, 0)],
  ['DELIVER of a parcel with no waybill falls back to reserved', row(1, 2, 0), { op: 'DELIVER', qty: 2 }, row(1, 0, 0)],
  ['DELIVER falls back to available last', row(5, 1, 1), { op: 'DELIVER', qty: 4 }, row(3, 0, 0)],
  ['RETURN_SOUND (FROM) takes the parcel off shipped', row(0, 0, 2), { op: 'RETURN_SOUND', qty: 2 }, row(0)],
  ['RETURN_SOUND (TO) puts it on the receiving row', row(1), { op: 'RETURN_SOUND', qty: 2, side: 'TO' }, row(3)],
  ['RETURN_SOUND (FROM) of more than shipped is refused', row(0, 0, 1), { op: 'RETURN_SOUND', qty: 2 }, 'SHIPPED_TOO_LOW'],
  ['RETURN_LOST takes shipped, adds nothing anywhere', row(4, 1, 2), { op: 'RETURN_LOST', qty: 2 }, row(4, 1, 0)],
  ['RETURN_LOST of more than shipped is refused', row(4, 1, 1), { op: 'RETURN_LOST', qty: 2 }, 'SHIPPED_TOO_LOW'],
  ['a quantity of zero is refused', row(5), { op: 'RECEIPT', qty: 0 }, 'BAD_QTY'],
  ['a negative quantity is refused for every op but CORRECT', row(5), { op: 'RECEIPT', qty: -1 }, 'BAD_QTY'],
  ['a fraction is refused', row(5), { op: 'RECEIPT', qty: 1.5 }, 'BAD_QTY'],
  ['a number beyond the figure limit is refused', row(5), { op: 'RECEIPT', qty: MAX_FIGURE + 1 }, 'BAD_QTY'],
  ['a row cannot be pushed past the limit', row(MAX_FIGURE), { op: 'RECEIPT', qty: 1 }, 'BAD_QTY'],
  ['an unknown op is refused', row(5), { op: 'NOPE' as CounterOp, qty: 1 }, 'BAD_QTY'],
];

describe('next — one case per op and per refusal', () => {
  it.each(CASES)('%s', (_name, from, step, want) => {
    const r = next(from, step);
    if (typeof want === 'string') {
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.code).toBe(want);
        expect(r.row).toEqual(from); // a refusal changes nothing
      }
    } else {
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.row).toEqual(want);
        // the delta is exactly what moved
        expect({ available: from.available + r.delta.available, reserved: from.reserved + r.delta.reserved, shipped: from.shipped + r.delta.shipped }).toEqual(want);
      }
    }
  });

  it('flags a DELIVER that had to fall back, and only that', () => {
    expect(next(row(0, 0, 2), { op: 'DELIVER', qty: 2 })).toMatchObject({ ok: true, review: false });
    expect(next(row(0, 2, 0), { op: 'DELIVER', qty: 2 })).toMatchObject({ ok: true, review: true });
    expect(next(row(2, 0, 0), { op: 'DELIVER', qty: 2 })).toMatchObject({ ok: true, review: true });
  });

  it('every op is covered by a case, so a new op cannot be added without one', () => {
    const covered = new Set(CASES.map((c) => c[2].op));
    for (const op of COUNTER_OPS) expect(covered.has(op)).toBe(true);
  });
});

describe('the totals of the owner: الكل = متاح + محجوز + مشحون', () => {
  const MOVES: [CounterOp, number][] = [
    ['RESERVE', 0],
    ['RELEASE', 0],
    ['SHIP', 0],
    ['UNSHIP', 0],
  ];
  it.each(MOVES)('%s moves units between the three figures and never changes the total', (op) => {
    const from = row(6, 4, 5);
    const r = next(from, { op, qty: 3 });
    expect(r.ok).toBe(true);
    if (r.ok) expect(counterTotal(r.row)).toBe(counterTotal(from));
  });
  it('only RECEIPT, ISSUE, CORRECT, DELIVER, RETURN_* change the total (units arrive or leave)', () => {
    const from = row(6, 4, 5);
    expect(counterTotal((next(from, { op: 'RECEIPT', qty: 2 }) as { row: CounterFigures }).row)).toBe(counterTotal(from) + 2);
    expect(counterTotal((next(from, { op: 'ISSUE', qty: 2 }) as { row: CounterFigures }).row)).toBe(counterTotal(from) - 2);
    expect(counterTotal((next(from, { op: 'DELIVER', qty: 2 }) as { row: CounterFigures }).row)).toBe(counterTotal(from) - 2);
  });
});

/** A small deterministic generator (mulberry32): the same seed, the same sequence, so a failure can be replayed. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('property: random sequences of ops', () => {
  it('reserved and shipped are never negative, a refusal changes nothing, and the row is the sum of the deltas that were accepted', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rand = rng(seed);
      const allowNegative = rand() < 0.3;
      let current: CounterFigures = row(0);
      let summed: CounterFigures = row(0);
      let forced = false; // a DELIVER that had to fall back is a fact that already happened: it may leave `available` below zero, and says so (`review`)
      for (let i = 0; i < 60; i++) {
        const op = COUNTER_OPS[Math.floor(rand() * COUNTER_OPS.length)];
        const qty = op === 'CORRECT' ? Math.floor(rand() * 11) - 5 : 1 + Math.floor(rand() * 5);
        const side = op === 'RETURN_SOUND' && rand() < 0.5 ? 'TO' : 'FROM';
        const r = next(current, { op, qty, side, allowNegative });
        if (r.ok) {
          summed = { available: summed.available + r.delta.available, reserved: summed.reserved + r.delta.reserved, shipped: summed.shipped + r.delta.shipped };
          current = r.row;
          forced = forced || r.review;
        } else {
          expect(r.row).toEqual(current);
        }
        expect(current.reserved).toBeGreaterThanOrEqual(0);
        expect(current.shipped).toBeGreaterThanOrEqual(0);
        if (!allowNegative && !forced) expect(current.available).toBeGreaterThanOrEqual(0);
        expect(current).toEqual(summed); // the row IS the sum of its events
      }
    }
  });

  it('replay gives the same row as stepping one by one, and stops at the first refusal', () => {
    const steps: CounterStep[] = [{ op: 'RECEIPT', qty: 5 }, { op: 'RESERVE', qty: 2 }, { op: 'SHIP', qty: 2 }, { op: 'DELIVER', qty: 2 }];
    expect(replay(row(0), steps)).toMatchObject({ ok: true, row: row(3), delta: row(3), review: false });
    expect(replay(row(0), [...steps, { op: 'ISSUE', qty: 9 }])).toMatchObject({ ok: false, code: 'NOT_ENOUGH_AVAILABLE' });
  });
});
