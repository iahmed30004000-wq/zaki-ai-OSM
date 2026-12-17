/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * AU-F19-9 — EVERY DOOR THAT RECORDS A PARCEL TAKES THE ORDER'S ROW FIRST.
 *
 * F-19 (A-052) locked the order on the single door's plain path. The matching card's «تسليم جزئي» (`partialFromMatching`, the
 * single door's `viaStatement`) called the recorder with the STATEMENT locked and the order not: a press there and one from the bulk
 * door («استلم المحدد», `deliver-many.ts`, `FOR UPDATE` on the order) both read «not recorded» and both wrote — the customer's counter
 * twice, two knocks, two PARTIAL_DELIVERY_RECORDED rows.
 *
 * Held here, against the REAL `partialFromMatching`, `forceMatchingOutcome`, `deliverMany` and `recordPartialDelivery`:
 *
 *   · the statement path takes the order's row (`FOR NO KEY UPDATE`, this company and store) AFTER the statement's and BEFORE the order
 *     is read or written; the force path takes it (it always did, `matching-force.ts`) before recording;
 *   · a press on the card and the bulk door's press on the same parcel, together, in either order: ONE delivery is recorded;
 *   · every file that calls the recorder takes the order's row before the call (a new door that does not fails here).
 *
 * THE LITTLE DATABASE is honest to PostgreSQL READ COMMITTED for this purpose: a plain read never waits and sees what is there now; a
 * `SELECT … FOR [NO KEY] UPDATE` (`$queryRaw`) waits for the transaction that holds that row and keeps it until its own transaction ends
 * (a transaction that already holds the row takes it again at once). A write's own implicit row lock is NOT modelled: in PostgreSQL the
 * second writer would wait and then write anyway — the recorder's update names only the id — so the outcome is the same.
 */

const { current } = vi.hoisted(() => ({ current: { matched: [] as string[] } }));
vi.mock('./db', () => ({ db: {}, default: {} }));
vi.mock('./stock-consumption', () => ({ consumeOrderStock: vi.fn(async () => ({ taken: 0, short: 0, alreadyDone: false, cost: 0 })) }));
// The matching has its own tests; here it is only asked.
vi.mock('./settlement', async (orig) => {
  const real = await orig<typeof import('./settlement')>();
  return { ...real, runMatching: vi.fn(async (_tx: unknown, p: { statementId: string }) => void current.matched.push(p.statementId)) };
});

import { MatchingPartialRefused, partialFromMatching } from './partial-from-matching';
import { forceMatchingOutcome } from './matching-force';
import { deliverMany } from './parcel-tracking/deliver-many';
import { COURIER_SAID } from './couriers/courier-said';
import { wordLine } from './couriers/courier-said-lines.fixture';
import { repoFile, stripComments } from './guard-source';

const NOW = new Date('2026-12-16T12:00:00.000Z');
const ORDER = 'o-1';
const I1 = 'i-1';
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

type Row = Record<string, any>;

class World {
  order: Row = {
    id: ORDER, companyId: 'c1', storeId: 's1', orderNumber: 'JO-2026-0919', shippingStatus: 'OUT_FOR_DELIVERY', deliveryFee: 5,
    priceIncludesDelivery: false, customerId: 'cust-1', deliveredAt: null, returnedAt: null, deliveryProviderId: 'dp1',
    settlementStatus: 'PENDING_COLLECTION', version: 1, merchantRef: 'MR-919', trackingNumber: 'T-919', totalAmount: 30, collectedAmount: null,
    returnReceipt: null, addOns: [],
    items: [{ id: I1, productId: 'p1', productName: 'منتج تجريبي', quantity: 3, freeQuantity: 0, unitPrice: 10, discountShare: 0, lineTotal: 30, deliveredQty: null, returnedQty: null }],
  };
  statement: Row = { id: 'st1', companyId: 'c1', storeId: 's1', status: 'MATCHED', approvedAt: null, matchingClosedAt: null };
  customer = { deliveredOrders: 0, cancelledOrders: 0 };
  attempts = 0;
  recorded = 0;
  orderWrites: string[] = [];
  /** What each transaction did, in order: `lock:<table>` and `<model>.<op>`. */
  trace: { tx: number; what: string }[] = [];
  /** Every row lock asked: its SQL (the values as `?`) and its values. */
  locks: { tx: number; sql: string; values: unknown[] }[] = [];
  private tails = new Map<string, Promise<void>>();
  private held = new Map<string, number>();
  private next = 0;

  /** A transaction: the row locks it takes are held until it ends, committed or not. */
  async transaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    const id = ++this.next;
    const releases: (() => void)[] = [];
    const lock = async (sql: TemplateStringsArray, ...values: unknown[]) => {
      const text = sql.join('?');
      const table = /FROM "(\w+)"/.exec(text)?.[1] ?? '?';
      this.locks.push({ tx: id, sql: text, values });
      this.trace.push({ tx: id, what: `lock:${table}` });
      const key = `${table}:${String(values[0])}`;
      if (this.held.get(key) === id) return [{ id: values[0] }];
      const before = this.tails.get(key) ?? Promise.resolve();
      let release!: () => void;
      this.tails.set(key, new Promise<void>((r) => (release = r)));
      await before;
      this.held.set(key, id);
      releases.push(() => {
        this.held.delete(key);
        release();
      });
      return [{ id: values[0] }];
    };
    try {
      return await fn(clientOf(this, id, lock));
    } finally {
      releases.forEach((r) => r());
    }
  }

  /** Where the first step that matches comes in one transaction's trace (−1: never). */
  firstOf(tx: number, what: (s: string) => boolean): number {
    return this.trace.filter((t) => t.tx === tx).findIndex((t) => what(t.what));
  }
}

/** The transaction's client: the models the four doors touch, over the world's rows. */
function clientOf(w: World, id: number, lock: (sql: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>) {
  const at = (what: string) => w.trace.push({ tx: id, what });
  const theOrder = (where: Row) =>
    where.id === w.order.id && where.companyId === w.order.companyId && (where.storeId === undefined || where.storeId === w.order.storeId);
  return {
    $queryRaw: lock,
    order: {
      async findFirst({ where }: { where: Row }) {
        at('order.findFirst');
        await tick();
        return theOrder(where) ? structuredClone(w.order) : null;
      },
      async update({ data }: { data: Row }) {
        at('order.update');
        await tick();
        for (const [k, v] of Object.entries(data)) {
          if (k === 'version') w.order.version += 1;
          else w.order[k] = v;
        }
        w.orderWrites.push(String(w.order.shippingStatus));
        return structuredClone(w.order);
      },
    },
    orderItem: {
      async update({ where, data }: { where: Row; data: Row }) {
        at('orderItem.update');
        await tick();
        Object.assign(w.order.items.find((i: Row) => i.id === where.id), data);
        return {};
      },
    },
    customer: {
      async update({ data }: { data: Row }) {
        at('customer.update');
        await tick();
        if (data.deliveredOrders) w.customer.deliveredOrders += data.deliveredOrders.increment;
        if (data.cancelledOrders) w.customer.cancelledOrders += data.cancelledOrders.increment;
        return {};
      },
    },
    deliveryAttempt: {
      async findFirst() {
        return null;
      },
      async create() {
        at('deliveryAttempt.create');
        w.attempts += 1;
        return { id: `a${w.attempts}`, attemptNumber: w.attempts };
      },
    },
    orderActivity: {
      // The company's newest word on the parcel: «تم التوصيل», an hour ago (what the bulk door asks before it records).
      async findFirst({ where }: { where: Row }) {
        at('orderActivity.findFirst');
        await tick();
        return where.action === COURIER_SAID ? wordLine({ orderId: ORDER, code: 'DELIVERED_TO_RECIPIENT', at: new Date(NOW.getTime() - 3_600_000) }) : null;
      },
      async create({ data }: { data: Row }) {
        at('orderActivity.create');
        if (data.action === 'PARTIAL_DELIVERY_RECORDED') w.recorded += 1;
        return {};
      },
    },
    orderNote: { create: async () => ({}) },
    auditLog: { create: async () => ({}) },
    orderChangeRequest: { findFirst: async () => null },
    courierStatement: {
      async findFirst({ where }: { where: Row }) {
        at('courierStatement.findFirst');
        await tick();
        const s = w.statement;
        return where.id === s.id && where.companyId === s.companyId && where.storeId === s.storeId ? structuredClone(s) : null;
      },
      findMany: async () => [],
    },
    settlementMatch: {
      findMany: async () => [{ statementId: 'st1' }],
      findFirst: async () => ({ id: 'm1' }),
    },
    statementLine: { findMany: async () => [], findFirst: async () => null },
  };
}

let w: World;
beforeEach(() => {
  w = new World();
  current.matched = [];
});

/** The card's «تسليم جزئي»: one unit of three taken. */
const cardPress = (mayUndo = true) =>
  w.transaction((tx) =>
    partialFromMatching(tx, {
      scope: { companyId: 'c1', storeId: 's1' },
      user: { id: 'u-card', role: 'ADMIN' },
      statementId: 'st1',
      orderId: ORDER,
      lines: [{ itemId: I1, deliveredQty: 1 }],
      minorUnit: 2,
      mayUndo,
      shippingWord: (s) => s,
    })
  );

/** «استلم المحدد» on a page holding this parcel. */
const bulkPress = () =>
  deliverMany({ $transaction: (fn: (tx: any) => Promise<any>) => w.transaction(fn) } as never, {
    companyId: 'c1', storeId: 's1', userId: 'u-bulk', minorUnit: 2, orderIds: [ORDER], now: NOW,
  });

const isOrderRead = (s: string) => s === 'order.findFirst';
const isOrderWrite = (s: string) => s === 'order.update' || s === 'orderItem.update' || s === 'customer.update';

describe('the statement path takes the order’s row before it reads or records it', () => {
  it('after the statement’s row, before the order is read or written: FOR NO KEY UPDATE on this order of this company and store', async () => {
    const done = await cardPress();
    expect(done.outcome.status).toBe('PARTIALLY_DELIVERED');

    const order = w.firstOf(1, (s) => s === 'lock:orders');
    expect(order, 'the order’s row is never taken').toBeGreaterThanOrEqual(0);
    expect(w.firstOf(1, (s) => s === 'lock:courier_statements')).toBeLessThan(order);
    expect(order).toBeLessThan(w.firstOf(1, isOrderRead));
    expect(order).toBeLessThan(w.firstOf(1, isOrderWrite));

    const asked = w.locks.find((l) => l.sql.includes('FROM "orders"'))!;
    expect(asked.sql).toMatch(/FOR NO KEY UPDATE$/);
    expect(asked.sql).toContain('"companyId" = ?');
    expect(asked.sql).toContain('"storeId" = ?');
    expect(asked.values).toEqual([ORDER, 'c1', 's1']);
    expect(current.matched).toEqual(['st1']);
  });
});

describe('the force path takes the order’s row before it records', () => {
  it('«تسليم جزئي» by force on a parcel on the road: the order’s row after the statement’s, before the recorder reads or writes', async () => {
    const done = await w.transaction((tx) =>
      forceMatchingOutcome(tx, {
        scope: { companyId: 'c1', storeId: 's1' },
        user: { id: 'u-force' },
        statementId: 'st1',
        orderId: ORDER,
        kind: 'PARTIAL',
        reason: 'الشركة قالت انسلّمت قطعة وحدة',
        minorUnit: 2,
        lines: [{ itemId: I1, deliveredQty: 1 }],
        receivedAmount: 15,
      })
    );
    expect(done.status).toBe('PARTIALLY_DELIVERED');
    expect(w.recorded).toBe(1);

    const order = w.firstOf(1, (s) => s === 'lock:orders');
    expect(order).toBeGreaterThanOrEqual(0);
    expect(w.firstOf(1, (s) => s === 'lock:courier_statements')).toBeLessThan(order);
    expect(order).toBeLessThan(w.firstOf(1, isOrderRead));
    expect(order).toBeLessThan(w.firstOf(1, isOrderWrite));
    expect(w.locks.find((l) => l.sql.includes('FROM "orders"'))!.sql).toMatch(/FOR (NO KEY )?UPDATE$/);
  });
});

describe('a press on the card and the bulk door’s press on the same parcel, together: ONE delivery', () => {
  const oneDelivery = () => ({ recorded: w.recorded, customer: w.customer.deliveredOrders + w.customer.cancelledOrders, attempts: w.attempts, orderWrites: w.orderWrites.length });

  /*
   * The card here is pressed WITHOUT the undo key: what it does with an order it reads «مسلَّم» is then a refusal, not the undo-and-record
   * it does with the key (`partial-from-matching.test.ts` holds that road, and the order a second press reads is the point here). Its
   * refusal says it read the bulk door's write — the branch is chosen on the order as it is AFTER the wait, never on a stale read.
   */
  it('the bulk door first: the card waits, reads it recorded «مسلَّم», and records nothing', async () => {
    const [card, bulk] = await Promise.all([cardPress(false).catch((e) => e), bulkPress()]);

    expect(oneDelivery()).toEqual({ recorded: 1, customer: 1, attempts: 1, orderWrites: 1 });
    expect(bulk.delivered).toBe(1);
    expect(card).toBeInstanceOf(MatchingPartialRefused);
    expect(card).toMatchObject({ status: 403, code: 'UNDO_FORBIDDEN' });
    expect(w.order.shippingStatus).toBe('DELIVERED');
  });

  it('the card first: the bulk door waits, reads it recorded, and reports it so', async () => {
    const card = cardPress();
    // The bulk press arrives once the card has read the order (after its lock, when it takes one).
    while (w.firstOf(1, isOrderRead) < 0) await tick();
    const [done, bulk] = await Promise.all([card, bulkPress()]);

    expect(oneDelivery()).toEqual({ recorded: 1, customer: 1, attempts: 1, orderWrites: 1 });
    expect(done.outcome.status).toBe('PARTIALLY_DELIVERED');
    expect(bulk).toMatchObject({ delivered: 0, refused: 1 });
    expect(w.order.shippingStatus).toBe('PARTIALLY_DELIVERED');
  });
});

describe('every file that calls the recorder takes the order’s row before the call', () => {
  const ROOT = join(process.cwd(), 'src');
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) return name === 'node_modules' ? [] : walk(full);
      return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
    });
  const ORDER_LOCK = /FROM "orders" WHERE "id" = \$\{[^}]+\}[^`]*FOR (NO KEY )?UPDATE/;

  it('— each one, in the source, before its first call (the recorder’s own file is the recorder)', () => {
    const callers = walk(ROOT)
      .map((f) => relative(process.cwd(), f).split('\\').join('/'))
      .filter((rel) => rel !== 'src/lib/partial-delivery.ts')
      .filter((rel) => /recordPartialDelivery\(/.test(stripComments(repoFile(rel))));

    expect(callers.sort()).toEqual(
      expect.arrayContaining(['src/app/api/ops/tracking/deliver/route.ts', 'src/lib/matching-force.ts', 'src/lib/parcel-tracking/deliver-many.ts', 'src/lib/partial-from-matching.ts'])
    );
    for (const rel of callers) {
      const src = stripComments(repoFile(rel));
      const lock = src.search(ORDER_LOCK);
      expect(lock, `${rel} records a parcel without taking the order’s row`).toBeGreaterThanOrEqual(0);
      expect(lock, `${rel} takes the order’s row after it records`).toBeLessThan(src.indexOf('recordPartialDelivery('));
    }
  });
});
