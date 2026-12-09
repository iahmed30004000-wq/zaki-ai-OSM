import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «تسليم جزئي» ON THE MATCHING CARD (8/12) — ONE OPERATION, AGAINST A DATABASE THAT REMEMBERS.
 *
 * The owner's decisions, each held below: an order still on the road is recorded by the ordinary recorder; an order already «مسلَّم» has
 * its delivery taken back by the ordinary undo (the statement refusal lifted ONLY through this flow) and recorded as a partial one, in
 * ONE transaction; the statement row is locked first and a statement whose MATCHING is closed — before or while this waited — refuses and
 * writes nothing (an approved one whose matching is still open does not, 8/12); the statement's matching runs again; stock is never touched (the units left the shelf once); commission still only
 * ACCRUED is voided, a moved one refuses; the general undo keeps refusing an order a statement names.
 */

const { current } = vi.hoisted(() => ({ current: { world: null as unknown as { onConsume: (orderId: string) => void; rematched: string[] } } }));
vi.mock('./db', () => ({ db: {}, default: {} }));
vi.mock('./stock-consumption', () => ({
  consumeOrderStock: vi.fn(async (_tx: unknown, input: { orderId: string }) => {
    current.world.onConsume(input.orderId);
    return { taken: 0, short: 0, alreadyDone: false, cost: 0 };
  }),
}));
// The matching itself has its own tests; here it only has to be asked, once, for this statement, inside the same transaction.
vi.mock('./settlement', async (orig) => {
  const real = await orig<typeof import('./settlement')>();
  return { ...real, runMatching: vi.fn(async (_tx: unknown, p: { statementId: string }) => void current.world.rematched.push(p.statementId)) };
});

import { recordPartialDelivery } from './partial-delivery';
import { recordShippingMove, shippingMoveColumns } from './shipping-move';
import { appendDeliveryAttempt } from './delivery-attempts';
import { consumeOrderStock } from './stock-consumption';
import { UndoStopped, undoDelivery } from './delivery-undo';
import { MATCHING_PARTIAL_AR, MatchingPartialRefused, partialFromMatching } from './partial-from-matching';
import { SHIPPING_STATUS_AR } from './shipping-workflow';

/* ═════════════════════════ a database that remembers ═════════════════════════ */

type Row = Record<string, any>;
const clone = <T,>(v: T): T => structuredClone(v);

/** Just enough of Prisma's `where`: equality, `null`, `in`, `not`, `lt`, `gt`. Anything else (a relation filter) is ignored, as the fake reads no relations. */
function matches(row: Row, where?: Row): boolean {
  if (!where) return true;
  for (const [k, v] of Object.entries(where)) {
    const have = row[k];
    if (v === null) {
      if (have != null) return false;
    } else if (v && typeof v === 'object' && !(v instanceof Date) && !Array.isArray(v)) {
      if ('in' in v) {
        if (!v.in.includes(have)) return false;
      } else if ('not' in v) {
        if (have === v.not) return false;
      } else if ('notIn' in v) {
        if (v.notIn.includes(have)) return false;
      } else if ('lt' in v) {
        if (!(have < v.lt)) return false;
      } else if ('gt' in v) {
        if (!(have > v.gt)) return false;
      }
    } else if (have !== v) return false;
  }
  return true;
}

function apply(row: Row, data: Row) {
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === 'object' && !(v instanceof Date) && ('increment' in v || 'decrement' in v)) {
      row[k] = (row[k] ?? 0) + (v.increment ?? 0) - (v.decrement ?? 0);
    } else row[k] = v;
  }
}

interface State {
  order: Row;
  items: Row[];
  customer: Row;
  activities: Row[];
  logs: Row[];
  notes: Row[];
  attempts: Row[];
  commission: Row[];
  movements: Row[];
  lines: Row[];
  links: Row[];
  seq: number;
}

class World {
  state: State;
  snap: State | null = null;
  /** Every call to something the undo must never touch — and to any write the fake was not told about. */
  forbidden: string[] = [];
  /** The order in which the fake's models were touched. */
  trace: string[] = [];
  hooks: { beforeClaim?: () => void; afterClaim?: () => void; onLock?: () => void } = {};
  /** The courier statements of the store, and how many times the matching ran again. */
  statements: Row[] = [{ id: 'st1', companyId: 'c1', storeId: 's1', status: 'MATCHED', approvedAt: null, matchingClosedAt: null }];
  rematched: string[] = [];
  txCount = 0;
  /** The client the transaction handed out is a DIFFERENT object from the module's: a write that skips it is visible. */
  readonly db = {};

  constructor(over: { order?: Row; items?: Row[]; customer?: Row } = {}) {
    this.state = {
      order: {
        id: 'o1',
        companyId: 'c1',
        storeId: 's1',
        orderNumber: 'ORD-2026-1696',
        merchantRef: 'MR-1696',
        trackingNumber: '100550615867',
        deliveryProviderId: 'p1',
        customerId: 'cu1',
        currency: 'USD',
        shippingStatus: 'OUT_FOR_DELIVERY',
        settlementStatus: 'PENDING_COLLECTION',
        status: 'SHIPPED',
        version: 7,
        collectedAmount: null,
        deliveredAt: null,
        returnedAt: null,
        returnReason: null,
        deliveryFee: 5,
        priceIncludesDelivery: false,
        returnReceipt: null,
        ...over.order,
      },
      items: over.items ?? [
        { id: 'i1', orderId: 'o1', productId: 'p1', productName: 'كريم', quantity: 2, freeQuantity: 0, unitPrice: 10, discountShare: 0, lineTotal: 20, deliveredQty: null, returnedQty: null },
        { id: 'i2', orderId: 'o1', productId: 'p2', productName: 'قطرة', quantity: 1, freeQuantity: 1, unitPrice: 30, discountShare: 0, lineTotal: 30, deliveredQty: null, returnedQty: null },
      ],
      customer: { id: 'cu1', companyId: 'c1', deliveredOrders: 4, cancelledOrders: 1, totalPurchaseValue: 120, ...over.customer },
      activities: [],
      logs: [],
      notes: [],
      attempts: [],
      commission: [],
      movements: [],
      lines: [],
      links: [],
      seq: 0,
    };
    current.world = this;
  }

  /** The stand-in for `consumeOrderStock`: the SALE line the real one writes for a delivered order. */
  onConsume(orderId: string) {
    // the real one asks the ledger first and does nothing twice (`alreadyMoved`)
    if (this.state.movements.some((m) => m.type === 'SALE' && m.referenceId === orderId)) return;
    const units = this.state.items.reduce((n, i) => n + i.quantity + i.freeQuantity, 0);
    this.state.movements.push({ id: `mv${++this.state.seq}`, companyId: 'c1', type: 'SALE', quantity: -units, referenceId: orderId });
  }

  /** A change another request committed meanwhile — kept even if THIS transaction rolls back, as a real commit would be. */
  concurrentChange(fn: (s: State) => void) {
    fn(this.state);
    if (this.snap) fn(this.snap);
  }

  async transaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    this.txCount += 1;
    const snap = clone(this.state);
    this.snap = snap;
    try {
      return await fn(this.tx());
    } catch (e) {
      this.state = snap; // the whole transaction is taken back
      throw e;
    } finally {
      this.snap = null;
    }
  }

  snapshot(): State {
    return clone(this.state);
  }

  tx(): any {
    return makeTx(this);
  }
}

/** The client a transaction hands out: it reads and writes the world, and anything it was not told about is recorded as forbidden. */
function makeTx(w: World): any {
    const touch = (n: string) => w.trace.push(n);
    const strict = (model: string, impl: Record<string, (...a: any[]) => any>) =>
      new Proxy(impl, {
        get: (t, p: string) =>
          t[p] ??
          ((..._a: any[]) => {
            w.forbidden.push(`${model}.${p}`);
            return Promise.resolve(null);
          }),
      });
    const next = (prefix: string) => `${prefix}${++w.state.seq}`;
    const stamp = (row: Row) => ({ createdAt: new Date(Date.UTC(2026, 10, 13, 0, 0, w.state.seq)), ...row });
    const newestFirst = (rows: Row[]) => [...rows].reverse();
    return {
      order: strict('order', {
        async findFirst({ where }: { where: Row }) {
          touch('order.findFirst');
          const o = w.state.order;
          if (!matches(o, where)) return null;
          return { ...clone(o), items: clone(w.state.items), addOns: [], deliveryProvider: { name: 'الباشا' } };
        },
        async update({ data }: { data: Row }) {
          touch('order.update');
          apply(w.state.order, data);
          return clone(w.state.order);
        },
        async updateMany({ where, data }: { where: Row; data: Row }) {
          touch('order.updateMany');
          w.hooks.beforeClaim?.();
          if (!matches(w.state.order, where)) return { count: 0 };
          apply(w.state.order, data);
          w.hooks.afterClaim?.();
          return { count: 1 };
        },
      }),
      orderItem: strict('orderItem', {
        async update({ where, data }: { where: Row; data: Row }) {
          touch('orderItem.update');
          for (const i of w.state.items) if (i.id === where.id) apply(i, data);
          return {};
        },
        async updateMany({ where, data }: { where: Row; data: Row }) {
          touch('orderItem.updateMany');
          let count = 0;
          for (const i of w.state.items) {
            if (i.orderId === where.orderId && where.id.in.includes(i.id)) {
              apply(i, data);
              count += 1;
            }
          }
          return { count };
        },
      }),
      customer: strict('customer', {
        async findFirst({ where }: { where: Row }) {
          touch('customer.findFirst');
          return matches(w.state.customer, where) ? clone(w.state.customer) : null;
        },
        async update({ where, data }: { where: Row; data: Row }) {
          touch('customer.update');
          if (where.id !== w.state.customer.id) throw new Error('no such customer');
          apply(w.state.customer, data);
          return clone(w.state.customer);
        },
        async updateMany({ where, data }: { where: Row; data: Row }) {
          touch('customer.updateMany');
          if (!matches(w.state.customer, where)) return { count: 0 };
          apply(w.state.customer, data);
          return { count: 1 };
        },
      }),
      orderActivity: strict('orderActivity', {
        async create({ data }: { data: Row }) {
          touch('orderActivity.create');
          const row = stamp({ id: next('a'), ...data });
          w.state.activities.push(row);
          return clone(row);
        },
        async findMany({ where }: { where: Row }) {
          touch('orderActivity.findMany');
          return clone(newestFirst(w.state.activities.filter((r) => matches(r, where))));
        },
      }),
      orderStatusLog: strict('orderStatusLog', {
        async create({ data }: { data: Row }) {
          touch('orderStatusLog.create');
          const row = stamp({ id: next('l'), ...data });
          w.state.logs.push(row);
          return clone(row);
        },
        async findMany({ where }: { where: Row }) {
          touch('orderStatusLog.findMany');
          return clone(newestFirst(w.state.logs.filter((r) => matches(r, where))));
        },
      }),
      orderNote: strict('orderNote', {
        async create({ data }: { data: Row }) {
          touch('orderNote.create');
          const row = stamp({ id: next('n'), ...data });
          w.state.notes.push(row);
          return clone(row);
        },
      }),
      deliveryAttempt: strict('deliveryAttempt', {
        async findFirst() {
          touch('deliveryAttempt.findFirst');
          const last = w.state.attempts[w.state.attempts.length - 1];
          return last ? { attemptNumber: last.attemptNumber } : null;
        },
        async create({ data }: { data: Row }) {
          touch('deliveryAttempt.create');
          const row = stamp({ id: next('d'), ...data });
          w.state.attempts.push(row);
          return clone(row);
        },
      }),
      commissionEntry: strict('commissionEntry', {
        async findMany({ where }: { where: Row }) {
          touch('commissionEntry.findMany');
          return clone(
            w.state.commission
              .filter((r) => matches(r, where))
              .map((r) => ({ ...r, reversedBy: w.state.commission.some((x) => x.reversalOfId === r.id) ? { id: 'rev' } : null }))
          );
        },
        async findUnique({ where }: { where: Row }) {
          touch('commissionEntry.findUnique');
          return clone(w.state.commission.find((r) => r.reversalOfId === where.reversalOfId) ?? null);
        },
        async create({ data }: { data: Row }) {
          touch('commissionEntry.create');
          const row = stamp({ id: next('ce'), payoutId: null, ...data });
          w.state.commission.push(row);
          return clone(row);
        },
      }),
      inventoryMovement: strict('inventoryMovement', {
        async findMany({ where }: { where: Row }) {
          touch('inventoryMovement.findMany');
          return clone(w.state.movements.filter((r) => matches(r, where)));
        },
      }),
      statementLine: strict('statementLine', {
        async findMany() {
          touch('statementLine.findMany');
          return clone(w.state.lines);
        },
      }),
      settlementMatch: strict('settlementMatch', {
        async findMany(_a?: unknown) {
          touch('settlementMatch.findMany');
          return clone(w.state.links);
        },
      }),
      // Anything else — a wallet, a financial row, a production batch, an app event's table — is `forbidden`.
      courierStatement: strict('courierStatement', {
        async findFirst({ where }: { where: Row }) {
          touch('courierStatement.findFirst');
          const r = w.statements.find((x) => x.id === where.id && x.companyId === where.companyId && x.storeId === where.storeId);
          return r ? clone(r) : null;
        },
        async findMany({ where }: { where: Row }) {
          touch('courierStatement.findMany');
          return clone(w.statements.filter((x) => where.id.in.includes(x.id)));
        },
      }),
      // The row lock: whoever else holds it (an approval) has finished by the time this returns — `onLock` is that approval landing.
      $queryRaw: async () => {
        touch('statement.lock');
        w.hooks.onLock?.();
        return [];
      },
      walletMovement: strict('walletMovement', {}),
      financialTransaction: strict('financialTransaction', {}),
      productionBatch: strict('productionBatch', {}),
      wallet: strict('wallet', {}),
      orderAddOn: strict('orderAddOn', {}),
    };
}

const SCOPE = { companyId: 'c1', storeId: 's1' };
const USER = { id: 'u1', role: 'SUPER_ADMIN' };
const word = (s: string) => (SHIPPING_STATUS_AR as Record<string, string>)[s] ?? s;

/** A line of the OPEN statement that names the order (the card's line) — the shape the undo's naming read also expects. */
const lineOf = (over: Row = {}): Row => ({
  statementId: 'st1',
  merchantRef: 'MR-1696',
  barcode: null,
  amount: 7.5,
  collected: 10,
  fee: 2.5,
  status: 'تم التوصيل',
  statement: { reference: 'S-1', status: 'MATCHED', approvedAt: null, deliveryProviderId: 'p1' },
  matches: [],
  ...over,
});

async function recordAtTheDoor(w: World, lines: { itemId: string; deliveredQty: number }[]) {
  return w.transaction((tx) => recordPartialDelivery(tx, { companyId: 'c1', storeId: 's1', orderId: 'o1', lines, minorUnit: 2, userId: 'u1', note: null }));
}
async function recordThroughTheShippingRoute(w: World, to: 'DELIVERED', from = 'OUT_FOR_DELIVERY') {
  return w.transaction(async (tx) => {
    const moved = await tx.order.updateMany({
      where: { id: 'o1', companyId: 'c1', version: w.state.order.version },
      data: { ...shippingMoveColumns(to, new Date()), version: { increment: 1 } },
    });
    expect(moved.count).toBe(1);
    await consumeOrderStock(tx, { orderId: 'o1', companyId: 'c1', userId: 'u1' });
    await appendDeliveryAttempt(tx, { orderId: 'o1', companyId: 'c1', result: to, note: null, deliveryProviderId: 'p1', userId: 'u1' });
    await recordShippingMove(tx, {
      companyId: 'c1', orderId: 'o1', from, to,
      user: { id: 'u1', name: 'المالك', role: 'SUPER_ADMIN' }, logNote: null, typedNote: null, provider: 'p1',
    });
  });
}
const allTaken = (w: World) => w.state.items.map((i) => ({ itemId: i.id, deliveredQty: i.quantity + i.freeQuantity }));
/** Two of the three units of the first line taken, nothing of the second: a partial delivery. */
const partOf = (w: World) => [
  { itemId: w.state.items[0].id, deliveredQty: 1 },
  { itemId: w.state.items[1].id, deliveredQty: 0 },
];

const accrued = (over: Row = {}): Row => ({
  id: 'ce1', companyId: 'c1', orderId: 'o1', userId: 'ag1', role: 'CONFIRMATION_AGENT', ruleId: 'r1', amount: 2.1,
  currencyCode: 'USD', status: 'ACCRUED', periodMonth: '2026-11', payoutId: null, reversalOfId: null, ...over,
});

function press(w: World, over: { mayUndo?: boolean; statementId?: string; lines?: { itemId: string; deliveredQty: number }[] } = {}) {
  return w.transaction((tx) =>
    partialFromMatching(tx, {
      scope: SCOPE,
      user: USER,
      statementId: over.statementId ?? 'st1',
      orderId: 'o1',
      lines: over.lines ?? partOf(w),
      minorUnit: 2,
      note: null,
      courierWord: null,
      mayUndo: over.mayUndo ?? true,
      shippingWord: word,
    })
  );
}
async function refusedBy(w: World, over: Parameters<typeof press>[1] = {}): Promise<MatchingPartialRefused> {
  try {
    await press(w, over);
  } catch (e) {
    if (e instanceof MatchingPartialRefused) return e;
    throw e;
  }
  throw new Error('the press was not refused');
}
/** Whole world, compared before and after: «a refusal writes nothing». */
const withoutTrace = (w: World) => JSON.stringify(w.state);

let w: World;
beforeEach(() => {
  w = new World();
  w.state.lines = [lineOf()];
});

describe('an order still on the road', () => {
  it('is recorded as a partial delivery by the ordinary recorder, and the statement’s matching runs again', async () => {
    const done = await press(w);
    expect(done.undone).toBe(false);
    expect(done.outcome.status).toBe('PARTIALLY_DELIVERED');
    expect(w.state.order.shippingStatus).toBe('PARTIALLY_DELIVERED');
    expect(w.state.items.map((i) => i.deliveredQty)).toEqual([1, 0]);
    expect(w.rematched).toEqual(['st1']);
    expect(w.state.activities.map((a) => a.action)).toContain('PARTIAL_DELIVERY_RECORDED');
    expect(w.state.activities.map((a) => a.action)).not.toContain('DELIVERY_UNDONE');
    expect(w.forbidden).toEqual([]);
  });
  it('an order in another state (a partial one already) is refused, in words, and writes nothing', async () => {
    w.state.order.shippingStatus = 'PARTIALLY_DELIVERED';
    const before = withoutTrace(w);
    const stop = await refusedBy(w);
    expect(stop.code).toBe('WRONG_STATE');
    expect(stop.message).toBe(MATCHING_PARTIAL_AR.wrongState(word('PARTIALLY_DELIVERED')));
    expect(withoutTrace(w)).toBe(before);
    expect(w.rematched).toEqual([]);
  });
});

describe('an order the system already marks DELIVERED', () => {
  it('through the tracking door: undone then recorded partial, in ONE transaction; stock untouched; the customer counted once', async () => {
    await recordAtTheDoor(w, allTaken(w));
    expect(w.state.order.shippingStatus).toBe('DELIVERED');
    const saleBefore = clone(w.state.movements);
    const customerBefore = w.state.customer.deliveredOrders; // 4 + 1 from the full delivery
    const tx0 = w.txCount;

    const done = await press(w);

    expect(w.txCount - tx0).toBe(1); // one transaction for the undo AND the recording
    expect(done.undone).toBe(true);
    expect(w.state.order.shippingStatus).toBe('PARTIALLY_DELIVERED');
    expect(w.state.order.deliveredAt).not.toBeNull();
    expect(w.state.items.map((i) => [i.deliveredQty, i.returnedQty])).toEqual([[1, 1], [0, 2]]);
    const actions = w.state.activities.map((a) => a.action);
    expect(actions).toContain('DELIVERY_UNDONE');
    expect(actions.filter((a) => a === 'PARTIAL_DELIVERY_RECORDED')).toHaveLength(2); // the first full one, then this partial one
    expect(w.state.customer.deliveredOrders).toBe(customerBefore); // -1 by the undo, +1 by the partial: never twice
    expect(w.state.movements).toEqual(saleBefore); // the units left the shelf once; the refused ones come back at the returns desk
    expect(w.rematched).toEqual(['st1']);
    expect(w.forbidden).toEqual([]); // no wallet, no financial row, no batch
  });
  it('delivered through the order’s own door with the settlement COLLECTED: it goes back to «awaiting collection» and the order ends partial', async () => {
    await recordThroughTheShippingRoute(w, 'DELIVERED');
    expect(w.state.order.settlementStatus).toBe('COLLECTED');
    await press(w);
    expect(w.state.order.shippingStatus).toBe('PARTIALLY_DELIVERED');
    expect(w.state.order.settlementStatus).toBe('PENDING_COLLECTION');
    expect(w.state.movements).toHaveLength(1);
  });
  it('a commission still ACCRUED is voided (a partial delivery earns none); the original stays', async () => {
    await recordAtTheDoor(w, allTaken(w));
    w.state.commission.push(accrued());
    const done = await press(w);
    expect(done.voided).toBe(1);
    expect(w.state.commission).toHaveLength(2);
    expect(w.state.commission.find((c) => c.reversalOfId === 'ce1')).toBeTruthy();
  });
  it('a commission already PAYABLE refuses, and the whole world is as it was', async () => {
    await recordAtTheDoor(w, allTaken(w));
    w.state.commission.push(accrued({ status: 'PAYABLE' }));
    const before = withoutTrace(w);
    const stop = await refusedBy(w);
    expect(stop.code).toBe('COMMISSION_MOVED');
    expect(withoutTrace(w)).toBe(before);
    expect(w.rematched).toEqual([]);
  });
  it('without the undo key it is refused (403) and nothing is written', async () => {
    await recordAtTheDoor(w, allTaken(w));
    const before = withoutTrace(w);
    const stop = await refusedBy(w, { mayUndo: false });
    expect(stop.status).toBe(403);
    expect(stop.code).toBe('UNDO_FORBIDDEN');
    expect(withoutTrace(w)).toBe(before);
  });
  it('money already recorded on the order refuses (the undo’s own rule), nothing written', async () => {
    await recordAtTheDoor(w, allTaken(w));
    w.state.order.collectedAmount = 17.5;
    const before = withoutTrace(w);
    expect((await refusedBy(w)).code).toBe('MONEY_RECORDED');
    expect(withoutTrace(w)).toBe(before);
  });
});

describe('the statement', () => {
  it('APPROVED with the matching still open (8/12): the press goes through — order status and collected amount only; NO wallet, no receipt, no movement is touched', async () => {
    await recordAtTheDoor(w, allTaken(w));
    w.statements[0].approvedAt = new Date();
    w.statements[0].status = 'APPROVED';
    const done = await press(w);
    expect(done.undone).toBe(true);
    expect(w.state.order.shippingStatus).toBe('PARTIALLY_DELIVERED');
    expect(w.rematched).toEqual(['st1']);
    // The wallet models are `strict` in the fake: any read or write of them lands here. None did.
    expect(w.forbidden).toEqual([]);
    expect(w.forbidden.filter((f) => /wallet|receipt|movement/i.test(f))).toEqual([]);
    // The statement row itself is not written by this door (no approval stamp moved, no status written back).
    expect(w.statements[0].status).toBe('APPROVED');
    expect(w.statements[0].matchingClosedAt).toBeNull();
  });
  it('its matching closed: refused the same way', async () => {
    w.statements[0].matchingClosedAt = new Date();
    expect((await refusedBy(w)).code).toBe('STATEMENT_CLOSED');
  });
  it('the matching CLOSES MID-OPERATION (the close lands while this waited for the row lock): refused, nothing written', async () => {
    await recordAtTheDoor(w, allTaken(w));
    const before = withoutTrace(w);
    w.hooks.onLock = () => {
      w.statements[0].matchingClosedAt = new Date();
    };
    expect((await refusedBy(w)).code).toBe('STATEMENT_CLOSED');
    expect(withoutTrace(w)).toBe(before);
  });
  it('the row is locked BEFORE anything is read or written', async () => {
    await press(w);
    expect(w.trace[0]).toBe('statement.lock');
  });
  it('another statement that names the order has its matching closed: refused (one only approved is not)', async () => {
    w.statements.push({ id: 'st2', companyId: 'c1', storeId: 's1', status: 'APPROVED', approvedAt: new Date(), matchingClosedAt: new Date() });
    w.state.lines = [lineOf(), lineOf({ statementId: 'st2' })];
    expect((await refusedBy(w)).code).toBe('OTHER_STATEMENT_CLOSED');
  });
  it('a statement that does not name the order is refused', async () => {
    w.state.lines = [];
    expect((await refusedBy(w)).code).toBe('NOT_ON_THIS_STATEMENT');
  });
  it('a statement of another store is not found', async () => {
    w.statements[0].storeId = 's2';
    expect((await refusedBy(w)).code).toBe('STATEMENT_NOT_FOUND');
  });
});

describe('the general «تراجع عن التسليم» keeps its refusal', () => {
  it('an order a statement names is still refused by the plain undo (no flag), as before', async () => {
    await recordAtTheDoor(w, allTaken(w));
    w.state.lines = [lineOf()];
    const facts = await (await import('./delivery-undo')).readUndoFacts(w.tx(), SCOPE, 'o1');
    const measure = (await import('./delivery-undo')).measureUndo(facts!);
    expect(measure.allowed).toBe(false);
    expect(measure.refusal?.code).toBe('ON_A_STATEMENT');
    await expect(
      w.transaction((tx) => undoDelivery(tx, { scope: SCOPE, user: USER, orderId: 'o1', reason: 'انسجّل تسليمو بالغلط — الشركة بتقول إرجاع', fingerprint: 'x'.repeat(24) }))
    ).rejects.toBeInstanceOf(UndoStopped);
  });
  it('the flag is set only by the matching card’s operation', async () => {
    const { readFileSync, readdirSync, statSync } = await import('node:fs');
    const { join } = await import('node:path');
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const n of readdirSync(dir)) {
        const p = join(dir, n);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(n) && !/\.test\./.test(n) && readFileSync(p, 'utf8').includes('viaOpenStatement: true')) hits.push(p.split('src/')[1]);
      }
    };
    walk(join(process.cwd(), 'src'));
    expect(hits).toEqual(['lib/partial-from-matching.ts']);
  });
});

