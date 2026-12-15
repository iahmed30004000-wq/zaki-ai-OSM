import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — «سجّل القطع واعتمد رقم الشركة» (the owner, 13/12, matching fix 3 of four)
 *
 *  What must work
 *   1. A line the company calls «partial» beside an order never recorded partial (still on the road) is refused «اعتُمد رقم الشركة»
 *      (`WHY.partialFirst`, unchanged). The card now offers ONE press that records the pieces (a number per line, defaulting to what the
 *      order shipped, gifts included) AND answers «اعتُمد رقم الشركة», with the company's figure beside ours for those pieces.
 *   2. It is the existing doors in ONE transaction: `deliver` with the statement (`partialFromMatching`: the recorder + the matching run
 *      again) and then the answer, written with the resolve door's own building blocks. Any refusal takes the pieces back with it.
 *   3. THE MONEY IS THE COMPANY'S, AS IT IS: the close writes the line's figure (+ its fee) as what was collected — for an order now
 *      PARTIALLY_DELIVERED — and never a computed figure; it promotes nothing to «delivered» and consumes no stock again.
 *   4. The answer needs a written reason and `settlement.review`; a statement whose matching is closed takes nothing.
 *
 *  Money / stock — BEFORE: the answer was refused until a second screen had recorded the pieces; accepted at the close, a partial order
 *  the system held as «on the road» would have been promoted to a FULL delivery and the whole quantity drawn off the shelf.
 *                  AFTER:  one press; the order is «مسلَّم جزئي», the company's figure is its collected amount as written (e.g. 16 + fee 2
 *  = 18), the delivered units are the delivery's, and the pieces that came back re-enter the shelf when the returns desk counts them
 *  (the existing partial-delivery rule — NOT from the card).
 *  Edge cases: the pieces make the two figures agree (the row is clean: nothing to answer) · a gift line (3 = 2 + 1 free) · no reason ·
 *  the matrix still refuses (another door holds the order) · the statement closed.
 *  Blockers: none of the fixed ones that are new — no migration, no new money path, no order creation.
 * ═══════════════════════════════════════════════════════════════════════════
 */

const { consumeOrderStock, markPayableForOrders, primeShadowOrders, proposeShortfalls } = vi.hoisted(() => ({
  consumeOrderStock: vi.fn(async () => undefined),
  markPayableForOrders: vi.fn(async () => undefined),
  primeShadowOrders: vi.fn(async () => undefined),
  proposeShortfalls: vi.fn(async () => ({ charges: [], onCompany: [], stop: null })),
}));
vi.mock('./stock-consumption', () => ({ consumeOrderStock: (...a: unknown[]) => consumeOrderStock(...(a as [])) }));
vi.mock('./commission', () => ({ markPayableForOrders: (...a: unknown[]) => markPayableForOrders(...(a as [])) }));
vi.mock('./erp/shadow', () => ({ primeShadowOrders: (...a: unknown[]) => primeShadowOrders(...(a as [])) }));
vi.mock('./shortfall', () => ({ proposeShortfalls: (...a: unknown[]) => proposeShortfalls(...(a as [])) }));
vi.mock('./notify', () => ({ notify: vi.fn() }));
vi.mock('./db', () => ({ db: {} }));

import { AcceptRefused, acceptCourierAfterPartial } from './accept-after-partial';
import { WHY } from './settlement-decisions';
import { settleStatement, type CloseInput, type CloseRow } from './statement-close';

/* ───────────────────────── the answer, against a small fake world ───────────────────────── */

type World = {
  rows: Record<string, any>[];
  order: { shippingStatus: string; settlementStatus: string } | null;
  claimCount: number;
  writes: [string, any][];
};
const w: World = { rows: [], order: null, claimCount: 1, writes: [] };

const tx = {
  settlementMatch: {
    findMany: vi.fn(async ({ where }: any) => {
      // The answer reads the row of the statement; the decision facts read OTHER rows that hold the order — none here.
      if (where.statementId) return w.rows;
      return [];
    }),
    updateMany: vi.fn(async ({ where, data }: any) => { w.writes.push(['match.update', { where, data }]); return { count: w.claimCount }; }),
  },
  order: {
    findMany: vi.fn(async () => (w.order ? [{ id: 'o1', ...w.order }] : [])),
  },
  orderChangeRequest: { findMany: vi.fn(async () => []) },
  orderNote: { create: vi.fn(async ({ data }: any) => { w.writes.push(['note', data]); return {}; }) },
};

const row = (o: Record<string, any> = {}) => ({
  id: 'm-new', result: 'MISMATCHED', resolution: null, appliedAt: null, expectedAmount: 20, statementAmount: 16, difference: 4,
  statementLine: { status: 'تم توصيلها بشكل جزئي' },
  statement: { reference: 'SY1-2026-1062', matchingClosedAt: null },
  ...o,
});
const ask = (o: Partial<Parameters<typeof acceptCourierAfterPartial>[1]> = {}) =>
  acceptCourierAfterPartial(tx as never, { companyId: 'c1', storeId: 's1', userId: 'u1', statementId: 'st1', orderId: 'o1', note: 'الشركة سلّمت قطعتين من ثلاثة', minorUnit: 2, ...o });

beforeEach(() => {
  vi.clearAllMocks();
  w.rows = [row()];
  w.order = { shippingStatus: 'PARTIALLY_DELIVERED', settlementStatus: 'PENDING_COLLECTION' };
  w.claimCount = 1;
  w.writes = [];
});

describe('the answer after the pieces — the company\'s figure beside ours', () => {
  it('reads the REBUILT row, asks the matrix of it, and writes the answer and the order note', async () => {
    const done = await ask();
    expect(done).toMatchObject({ kind: 'ACCEPTED', matchId: 'm-new', companyFigure: 16, ourFigure: 20, audit: { explanation: expect.any(String), statement: 'SY1-2026-1062', gap: -4 } });
    const upd = w.writes.find(([k]) => k === 'match.update')![1];
    expect(upd.data).toMatchObject({ resolution: 'ACCEPTED_COURIER', resolutionKind: null, resolvedById: 'u1' });
    // the conditional write: open statement, row not applied, still unanswered
    expect(upd.where).toMatchObject({ id: 'm-new', appliedAt: null, resolution: null, statement: { matchingClosedAt: null } });
    expect(w.writes.find(([k]) => k === 'note')![1].body).toContain('اعتُمد رقم الشركة');
  });

  it('the pieces made the figures agree: the row is clean, nothing is answered, nothing is written', async () => {
    w.rows = [row({ result: 'MATCHED', expectedAmount: 16, difference: 0 })];
    expect(await ask()).toEqual({ kind: 'MATCHED_BY_ITSELF', companyFigure: 16, ourFigure: 16 });
    expect(w.writes).toEqual([]);
  });

  it('needs a written reason, before any read', async () => {
    await expect(ask({ note: '..' })).rejects.toMatchObject({ code: 'EXPLANATION_REQUIRED', status: 400 });
    expect(tx.settlementMatch.findMany).not.toHaveBeenCalled();
  });

  it('refuses when the matrix still does: an order still on the road with the company saying partial is NOT accepted without the pieces', async () => {
    w.order = { shippingStatus: 'SHIPPED', settlementStatus: 'PENDING_COLLECTION' };
    await expect(ask()).rejects.toMatchObject({ code: 'DECISION_NOT_ALLOWED', message: WHY.partialFirst });
    expect(w.writes).toEqual([]);
  });

  it('refuses a row already answered, applied, or lost to a concurrent press', async () => {
    w.rows = [row({ resolution: 'OURS_STANDS' })];
    await expect(ask()).rejects.toMatchObject({ code: 'ALREADY_ANSWERED' });
    w.rows = [row({ appliedAt: new Date() })];
    await expect(ask()).rejects.toMatchObject({ code: 'APPLIED' });
    w.rows = [row()];
    w.claimCount = 0;
    await expect(ask()).rejects.toMatchObject({ code: 'CHANGED', status: 409 });
    expect(tx.orderNote.create).not.toHaveBeenCalled();
  });

  it('no line for the order on the statement → refused, nothing written', async () => {
    w.rows = [];
    await expect(ask()).rejects.toBeInstanceOf(AcceptRefused);
  });
});

/* ───────────────────────── the close: the company's figure, as it is ───────────────────────── */

type Order = { id: string; shippingStatus: string; collectedAmount: number | null };
const writes: [string, any][] = [];
let orders: Order[] = [];
const closeTx = {
  order: {
    updateMany: vi.fn(async ({ where }: any) => ({ count: where.id.in.length })),
    findMany: vi.fn(async ({ where }: any) => {
      const ids: string[] = where.id.in;
      const mine = orders.filter((o) => ids.includes(o.id));
      if (where.shippingStatus?.in?.includes('SHIPPED')) return mine.filter((o) => where.shippingStatus.in.includes(o.shippingStatus)).map((o) => ({ id: o.id, orderNumber: o.id, customerId: 'cu' }));
      if (where.shippingStatus?.in?.includes('RETURNED')) return [];
      if (where.collectedAmount === null) return mine.filter((o) => o.collectedAmount === null).map((o) => ({ id: o.id }));
      throw new Error('the fake does not know this order read');
    }),
    update: vi.fn(async ({ where, data }: any) => { writes.push(['order.update', { id: where.id, data }]); return {}; }),
  },
  orderActivity: { create: vi.fn(async ({ data }: any) => { writes.push(['activity', { action: data.action, metadata: JSON.parse(data.metadata) }]); return {}; }) },
  customer: { update: vi.fn() },
};
const closeRow = (o: Partial<CloseRow> & { orderId: string }): CloseRow => ({
  id: `m-${o.orderId}`, result: 'MISMATCHED', resolution: 'ACCEPTED_COURIER', resolutionNote: 'الشركة سلّمت قطعتين من ثلاثة',
  resolvedById: 'u1', statementAmount: 16, statementFee: 2, expectedAmount: 20, expectedFee: 2,
  order: { orderNumber: `ORD-${o.orderId}`, settlementMatches: [] }, ...o,
});
const close = (matches: CloseRow[]) =>
  settleStatement(closeTx as never, {
    companyId: 'c1', storeId: 's1', userId: 'u1', minorUnit: 2, matches,
    statement: { id: 'st1', reference: 'SY1-2026-1062', currencyCode: 'USD', createdAt: new Date('2026-12-01'), periodTo: new Date('2026-12-10') },
  } as CloseInput);

describe('3 — the close writes the company\'s figure as collected, as it is, on the partial order', () => {
  beforeEach(() => { writes.length = 0; orders = []; });

  it('PARTIALLY_DELIVERED, accepted at 16 + fee 2: collected is 18 — the line, not a computed figure; no promotion, no stock', async () => {
    orders = [{ id: 'o1', shippingStatus: 'PARTIALLY_DELIVERED', collectedAmount: null }];
    const res = await close([closeRow({ orderId: 'o1' })]);
    expect(res.settledCount).toBe(1);
    expect(res.deliveredCount).toBe(0);
    expect(writes.filter(([k]) => k === 'order.update')).toEqual([['order.update', { id: 'o1', data: { collectedAmount: 18, version: { increment: 1 } } }]]);
    expect(consumeOrderStock).not.toHaveBeenCalled();
  });

  it('and a parcel still on the road that was accepted WITHOUT the pieces would have been promoted whole — the reason the matrix refuses it', async () => {
    orders = [{ id: 'o1', shippingStatus: 'SHIPPED', collectedAmount: null }];
    const res = await close([closeRow({ orderId: 'o1' })]);
    expect(res.deliveredCount).toBe(1);
    expect(consumeOrderStock).toHaveBeenCalledTimes(1);
  });
});

describe('the press is one door (source)', () => {
  const route = readFileSync('src/app/api/ops/tracking/deliver/route.ts', 'utf8');
  it('the deliver door runs the answer inside the statement transaction, after the matching, and needs settlement.review', () => {
    const at = (s: string) => route.indexOf(s);
    expect(at('acceptCourierFigure')).toBeGreaterThan(0);
    expect(at("requirePermission('settlement.review')")).toBeGreaterThan(0);
    // the answer comes after the recorder + matching and inside the same $transaction callback
    expect(at('await partialFromMatching(tx')).toBeLessThan(at('await acceptCourierAfterPartial(tx'));
    expect(route).toContain('e instanceof AcceptRefused');
    // permission first, before anything is written
    expect(at("requirePermission('settlement.review')")).toBeLessThan(at('db\n            .$transaction'));
  });
  it('the preview carries the net figure from the server', () => {
    expect(route).toContain('net: roundMinor(money.collected - money.fee');
  });
  it('a reason too short is refused by the door BEFORE anything is recorded, and the answer leaves its own audit row', () => {
    expect(route).toContain('explanationOf(n) !== null');
    expect(route).toContain("action: 'SETTLEMENT_DIFFERENCE_RESOLVED'");
  });
});
