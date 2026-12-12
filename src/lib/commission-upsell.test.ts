import { describe, expect, it, vi } from 'vitest';

/**
 * أب سيل (UPSELL_UNITS) AND «لكل قطعة / لكل طلب مسلّم».
 *
 * The owner's cases, as numbers: a line comes with 1 piece and the girl raises it to 3 →
 *   delivered ........................ 2 pieces hers (500 each = 1,000 · or one order = 500)
 *   raised to 3 and later lowered to 2 .. 1 piece hers
 *   the order comes back ............. 0 (only a delivered order counts)
 *   the line came with 3 from the page .. 0 (the page sold them)
 * The journeys below go through the REAL stamping (`stampLine`, what the edit door writes) and the REAL readers (`measure`) over a small in-memory world, so a change to
 * either side shows here.
 */
import { carryStamp, stampLine, upsellUnits, type StoredForStamp } from './line-upsell';
import { measure } from './commission-metrics';
import { earnedBy } from './commission-rules';

type Line = { id: string; orderId: string; productId: string; quantity: number; entryQuantity: number | null; raisedById: string | null; addedById: string | null; addedStage: string; deliveredQty: number | null };

/** What the edit door does to one kept line when the stored quantity becomes `quantity`. */
const edit = (line: Line, quantity: number, by: string): Line => {
  const stored: StoredForStamp = { productId: line.productId, quantity: line.quantity, addedStage: line.addedStage, entryQuantity: line.entryQuantity, raisedById: line.raisedById };
  return { ...line, quantity, ...stampLine(stored, { productId: line.productId, quantity }, by) };
};
const line = (over: Partial<Line> = {}): Line => ({ id: 'l1', orderId: 'o1', productId: 'p1', quantity: 1, entryQuantity: null, raisedById: null, addedById: null, addedStage: 'INTAKE', deliveredQty: null, ...over });

/** A tiny database: `delivered` is the set of orders the delivered-in-span read returns; the line read applies the four conditions the metric asks. */
function world(lines: Line[], deliveredOrderIds: string[]) {
  return {
    order: { findMany: vi.fn(async ({ where }: { where?: Record<string, any> } = {}) => deliveredOrderIds.filter((id) => (where?.id?.in ? where.id.in.includes(id) : true)).map((id) => ({ id, totalAmount: 5000, deliveryFee: 0 }))) },
    orderItem: {
      findMany: vi.fn(async ({ where }: { where: Record<string, any> }) =>
        lines
          // the cross-sell asks by a list of delivered orders; the upsell asks by the line's own order relation (person first)
          .filter((l) => (where.orderId?.in ? where.orderId.in.includes(l.orderId) : where.order ? deliveredOrderIds.includes(l.orderId) : true))
          .filter((l) => (where.addedById ? l.addedById === where.addedById : true))
          .filter((l) => (where.addedStage?.not ? l.addedStage !== where.addedStage.not : true))
          .filter((l) => (where.raisedById ? l.raisedById === where.raisedById : true))
          .filter((l) => (where.entryQuantity?.not === null ? l.entryQuantity !== null : true))
          .map((l) => ({ orderId: l.orderId, quantity: l.quantity, entryQuantity: l.entryQuantity, deliveredQty: l.deliveredQty }))
      ),
    },
  } as never;
}
const scope = { companyId: 'c', storeId: 's', userId: 'A', start: new Date('2026-12-12'), end: new Date('2026-12-13') };
const units = async (lines: Line[], delivered: string[], countBy: 'UNIT' | 'ORDER' = 'UNIT', userId = 'A') =>
  (await measure(world(lines, delivered), 'UPSELL_UNITS', { ...scope, userId, countBy })).count;

describe('what one line is worth (pure)', () => {
  it.each([
    [{ quantity: 3, entryQuantity: 1, deliveredQty: null }, 2],
    [{ quantity: 2, entryQuantity: 1, deliveredQty: null }, 1],
    [{ quantity: 3, entryQuantity: 3, deliveredQty: null }, 0],
    [{ quantity: 1, entryQuantity: 3, deliveredQty: null }, 0], // lowered below the entry: never negative
    [{ quantity: 3, entryQuantity: null, deliveredQty: null }, 0], // written before this existed
    [{ quantity: 3, entryQuantity: 1, deliveredQty: 2 }, 1], // the customer took 2 of 3
    [{ quantity: 3, entryQuantity: 1, deliveredQty: 0 }, 0], // took none of it
    [{ quantity: 3, entryQuantity: 1, deliveredQty: 4 }, 2], // a gift is not a paid piece
  ])('%j → %i', (l, n) => expect(upsellUnits(l)).toBe(n));
});

describe('what the edit door writes on a kept line', () => {
  it('the first edit stamps the quantity the line came with and the girl who raised it', () => {
    expect(edit(line({ quantity: 1 }), 3, 'A')).toMatchObject({ quantity: 3, entryQuantity: 1, raisedById: 'A' });
  });
  it('a lowering keeps who raised it, and the entry quantity is carried untouched', () => {
    const raised = edit(line({ quantity: 1 }), 3, 'A');
    expect(edit(raised, 2, 'B')).toMatchObject({ quantity: 2, entryQuantity: 1, raisedById: 'A' });
  });
  it('whoever raises it next is the one it is credited to', () => {
    const raised = edit(line({ quantity: 1 }), 3, 'A');
    expect(edit(raised, 4, 'B')).toMatchObject({ entryQuantity: 1, raisedById: 'B' });
  });
  it('an edit that does not move the quantity (a price) leaves nobody credited', () => {
    expect(edit(line({ quantity: 3 }), 3, 'A')).toMatchObject({ entryQuantity: 3, raisedById: null });
  });
  it('a line a girl added herself, or moved to another product, has no entry quantity — that is not an upsell', () => {
    expect(edit(line({ addedStage: 'EDIT', quantity: 1 }), 3, 'A')).toMatchObject({ entryQuantity: null, raisedById: null });
    const stored: StoredForStamp = { productId: 'p1', quantity: 1, addedStage: 'INTAKE', entryQuantity: null, raisedById: null };
    expect(stampLine(stored, { productId: 'p2', quantity: 3 }, 'A')).toEqual({ entryQuantity: null, raisedById: null });
    expect(stampLine(undefined, { productId: 'p1', quantity: 3 }, 'A')).toEqual({ entryQuantity: null, raisedById: null });
  });
});

describe('a direct lines save (no approved request) keeps what a girl earned', () => {
  const stored = { productId: 'p1', quantity: 3, entryQuantity: 1, raisedById: 'A' };
  it('the same or a lower quantity carries both columns, so a later save by somebody else does not wipe her pieces', () => {
    expect(carryStamp(stored, { productId: 'p1', quantity: 3 })).toEqual({ entryQuantity: 1, raisedById: 'A' });
    expect(carryStamp(stored, { productId: 'p1', quantity: 2 })).toEqual({ entryQuantity: 1, raisedById: 'A' });
  });
  it('a raise in a direct save credits nobody (the rewritten line is the editor\'s for the cross-sell — never paid twice), another product or a line with no entry carries nothing', () => {
    expect(carryStamp(stored, { productId: 'p1', quantity: 4 })).toEqual({ entryQuantity: null, raisedById: null });
    expect(carryStamp(stored, { productId: 'p2', quantity: 3 })).toEqual({ entryQuantity: null, raisedById: null });
    expect(carryStamp({ ...stored, entryQuantity: null }, { productId: 'p1', quantity: 3 })).toEqual({ entryQuantity: null, raisedById: null });
    expect(carryStamp(undefined, { productId: 'p1', quantity: 3 })).toEqual({ entryQuantity: null, raisedById: null });
  });
});

describe('the owner\'s cases, measured', () => {
  it('1 → 3, delivered: two pieces are hers', async () => {
    const l = edit(line(), 3, 'A');
    expect(await units([l], ['o1'])).toBe(2);
    expect(await units([l], ['o1'], 'ORDER')).toBe(1); // «لكل طلب مسلَّم»: once for the order
  });
  it('1 → 3 → 2: one piece is hers', async () => {
    const l = edit(edit(line(), 3, 'A'), 2, 'B');
    expect(await units([l], ['o1'])).toBe(1);
  });
  it('the order comes back (not delivered in the span): nothing', async () => {
    const l = edit(line(), 3, 'A');
    expect(await units([l], [])).toBe(0);
  });
  it('it came with 3 from the page: nothing — and the same line edited at its own quantity: nothing', async () => {
    expect(await units([line({ quantity: 3 })], ['o1'])).toBe(0);
    expect(await units([edit(line({ quantity: 3 }), 3, 'A')], ['o1'])).toBe(0);
  });
  it('lowered to its entry quantity: nothing counts, even for an order — «once per order» needs a piece', async () => {
    const l = edit(edit(line(), 3, 'A'), 1, 'A');
    expect(await units([l], ['o1'], 'ORDER')).toBe(0);
  });
  it('another girl\'s raise is not hers; an old line with no entry quantity is nobody\'s', async () => {
    const l = edit(line(), 3, 'B');
    expect(await units([l], ['o1'], 'UNIT', 'A')).toBe(0);
    expect(await units([line({ quantity: 3, raisedById: 'A' })], ['o1'])).toBe(0);
  });
  it('a partly delivered order counts only what reached the customer (took 2 of 3 → one piece)', async () => {
    const l = { ...edit(line(), 3, 'A'), deliveredQty: 2 };
    expect(await units([l], ['o1'])).toBe(1);
  });
  it('two orders, three pieces: «per piece» 3, «per delivered order» 2', async () => {
    const a = edit(line(), 3, 'A'); // 2 pieces
    const b = edit(line({ id: 'l2', orderId: 'o2' }), 2, 'A'); // 1 piece
    expect(await units([a, b], ['o1', 'o2'])).toBe(3);
    expect(await units([a, b], ['o1', 'o2'], 'ORDER')).toBe(2);
  });
});

describe('the cross-sell counts the same two ways, and «per piece» is what it always did', () => {
  const added = (over: Partial<Line> = {}) => line({ id: 'x', addedById: 'A', addedStage: 'EDIT', quantity: 2, ...over });
  const cross = async (lines: Line[], countBy?: 'UNIT' | 'ORDER') => (await measure(world(lines, ['o1', 'o2']), 'CROSS_SELL_UNITS', { ...scope, countBy })).count;
  it('no choice and UNIT: every added piece (today)', async () => {
    const lines = [added(), added({ id: 'y', orderId: 'o2', quantity: 3 })];
    expect(await cross(lines)).toBe(5);
    expect(await cross(lines, 'UNIT')).toBe(5);
  });
  it('ORDER: once per delivered order that has an added piece', async () => {
    const lines = [added(), added({ id: 'z', quantity: 4 }), added({ id: 'y', orderId: 'o2', quantity: 3 })];
    expect(await cross(lines, 'ORDER')).toBe(2);
  });
});

describe('the money: the amount is the rule\'s own', () => {
  const pay = (count: number) => earnedBy({ type: 'PER_ORDER', value: 500, tiers: null, count, minorUnit: 0 }).amount;
  it('2 pieces × 500 = 1,000 per piece; one delivered order = 500 once', async () => {
    const l = edit(line(), 3, 'A');
    expect(pay(await units([l], ['o1']))).toBe(1000);
    expect(pay(await units([l], ['o1'], 'ORDER'))).toBe(500);
    expect(pay(await units([edit(edit(line(), 3, 'A'), 2, 'B')], ['o1']))).toBe(500);
    expect(pay(await units([edit(line(), 3, 'A')], []))).toBe(0);
  });
});
