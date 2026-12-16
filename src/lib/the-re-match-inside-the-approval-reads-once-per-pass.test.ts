import { describe, expect, it } from 'vitest';
import { CARRY_OUT_MATCHING, runMatching, type MatchingRun } from '@/lib/settlement';

/**
 * F-24 (A-069) — THE RE-MATCH INSIDE THE APPROVAL HAS TO FIT IN THE APPROVAL'S 30 SECONDS.
 *
 * A file statement is now matched again inside the approval's (and the close's) transaction. The matcher «طابق» runs reads each
 * line's order with its own query — and a Prisma relation select is a query of its own per relation (items · addOns · returnReceipt)
 * — so a statement of 300 lines cost about 600 round trips, and 600 lines 1200, inside one transaction. Inside the carry-out the
 * matcher reads the orders ONCE PER PASS (barcodes, then the references the barcodes did not find) and does not sweep: the number of
 * queries no longer grows with the lines. What is written — every row, every verdict — is the same either way.
 *
 * The REAL `runMatching`, over a counting stand-in that answers each question from plain rows.
 */

type Row = Record<string, any>;

/** N lines: even ones carry the courier's barcode, odd ones only our reference (the fallback), and one names nothing at all. */
function world(n: number) {
  const orders: Row[] = [];
  const lines: Row[] = [];
  for (let i = 0; i < n; i++) {
    const byBarcode = i % 2 === 0;
    orders.push({
      id: `o${String(i).padStart(4, '0')}`, settlementStatus: 'PENDING_COLLECTION', shippingStatus: 'DELIVERED',
      trackingNumber: byBarcode ? `BC${i}` : null, merchantRef: byBarcode ? null : `REF${i}`, deliveryProviderId: 'dp1',
      totalAmount: 22.5, collectedAmount: null, deliveryFee: 2.5, priceIncludesDelivery: false,
      items: [{ quantity: 1, freeQuantity: 0, unitPrice: 20, discountShare: 0, lineTotal: 20, deliveredQty: null }],
      addOns: [], returnReceipt: null,
    });
    lines.push({
      id: `l${i}`, statementId: 'st1', barcode: byBarcode ? `BC${i}` : null, merchantRef: byBarcode ? null : `REF${i}`,
      // every third line is short by a dinar: a question, not a clean row
      amount: i % 3 === 0 ? 19 : 20, fee: 2.5, status: null, createdAt: new Date(Date.UTC(2026, 11, 6, 9, 0, i)),
    });
  }
  lines.push({ id: 'l-nobody', statementId: 'st1', barcode: 'NOBODY', merchantRef: null, amount: 5, fee: null, status: null, createdAt: new Date(Date.UTC(2026, 11, 6, 10)) });
  return { orders, lines };
}

/** A transaction that counts every call and answers from the world; anything it is not taught answers empty. */
function countingTx(w: ReturnType<typeof world>) {
  const counts: Record<string, number> = {};
  const created: Row[] = [];
  const pick = (o: Row, select?: Row) => (select ? Object.fromEntries(Object.keys(select).map((k) => [k, o[k]])) : o);
  // `orderBy: { id: 'asc' }` honoured, as the database would; without it, the order the rows were stored in.
  const sorted = (rows: Row[], a: Row) => (a.orderBy?.id === 'asc' ? [...rows].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0)) : rows);
  const answers: Record<string, (a: Row) => unknown> = {
    'statementLine.findMany': () => w.lines,
    'courierStatement.findFirst': () => ({ id: 'st1', deliveryProviderId: 'dp1', periodFrom: null, periodTo: null, createdAt: new Date(Date.UTC(2026, 11, 6)), fileHash: 'ab'.repeat(32) }),
    'settlementMatch.findMany': () => [],
    'settlementMatch.deleteMany': () => ({ count: 0 }),
    'settlementMatch.create': (a) => (created.push(a.data), { id: `m${created.length}` }),
    'orderChangeRequest.findMany': () => [],
    'order.findFirst': (a) => {
      const where = a.where;
      const o = sorted(w.orders, a).find((x) => (where.trackingNumber ? x.trackingNumber === where.trackingNumber && x.deliveryProviderId === where.deliveryProviderId : x.merchantRef === where.merchantRef));
      return o ? pick(o, a.select) : null;
    },
    'order.findMany': (a) => {
      const where = a.where;
      if (where.trackingNumber) return sorted(w.orders, a).filter((x) => where.trackingNumber.in.includes(x.trackingNumber) && x.deliveryProviderId === where.deliveryProviderId).map((o) => pick(o, a.select));
      if (where.merchantRef) return sorted(w.orders, a).filter((x) => where.merchantRef.in.includes(x.merchantRef)).map((o) => pick(o, a.select));
      return []; // the sweep: no delivered order left out of every statement
    },
  };
  const tx = new Proxy({} as Row, {
    get: (_t, model: string) =>
      new Proxy({} as Row, {
        get: (_m, method: string) => async (a: Row = {}) => {
          const key = `${model}.${method}`;
          counts[key] = (counts[key] ?? 0) + 1;
          return answers[key] ? answers[key](a) : method === 'findMany' ? [] : method === 'findFirst' ? null : { count: 0 };
        },
      }),
  });
  return { tx, counts, created };
}

const total = (counts: Record<string, number>) => Object.values(counts).reduce((a, b) => a + b, 0);

async function run(n: number, options: MatchingRun = {}) {
  const w = world(n);
  const t = countingTx(w);
  const outcome = await runMatching(t.tx as never, { companyId: 'c1', storeId: 's1', statementId: 'st1', minorUnit: 3, ...options });
  return { ...t, outcome, queries: total(t.counts) };
}

describe('the re-match inside the approval reads the orders once per pass', () => {
  it('300 lines and 600 lines cost the same number of queries inside the carry-out — the count does not grow with the lines', async () => {
    const small = await run(300, CARRY_OUT_MATCHING('u-approver'));
    const large = await run(600, CARRY_OUT_MATCHING('u-approver'));
    const reads = (r: typeof small) => r.queries - r.counts['settlementMatch.create'];
    expect(reads(small)).toBe(reads(large));
    // Two reads of the orders (the barcodes, then the references), never one per line.
    expect(small.counts['order.findMany']).toBe(2);
    expect(small.counts['order.findFirst']).toBeUndefined();
    // Measured here: the whole re-match, before the rows it writes (one create per line, as «طابق» writes them).
    expect(reads(small)).toBeLessThanOrEqual(10);
  });

  it('BEFORE — the matcher as «طابق» runs it: one read per line (about two calls per line with the writes)', async () => {
    const small = await run(300);
    const large = await run(600);
    expect(small.counts['order.findFirst']).toBe(301); // one per line (a line that names nobody too)
    expect(large.queries).toBeGreaterThanOrEqual(small.queries + 600);
  });

  it('and it writes exactly the rows, with exactly the verdicts, that the per-line matcher writes', async () => {
    const perLine = await run(300, { sweep: false });
    const onePass = await run(300, CARRY_OUT_MATCHING('u-approver'));
    expect(onePass.created).toEqual(perLine.created);
    expect(onePass.outcome).toEqual(perLine.outcome);
    expect(onePass.created.filter((r) => r.result === 'MATCHED').length).toBe(200);
    expect(onePass.created.filter((r) => r.result === 'MISMATCHED').length).toBe(100);
    expect(onePass.created.filter((r) => r.result === 'MISSING_IN_SYSTEM').length).toBe(1);
  });

  it('a barcode two orders share answers with the smallest id, on both roads', async () => {
    for (const options of [{}, CARRY_OUT_MATCHING('u')]) {
      const w = world(4);
      w.orders.push({ ...w.orders[0], id: 'a-first' }); // stored LAST, smallest id
      const t = countingTx(w);
      await runMatching(t.tx as never, { companyId: 'c1', storeId: 's1', statementId: 'st1', minorUnit: 3, ...options });
      expect(t.created.find((r) => r.statementLineId === 'l0')?.orderId).toBe('a-first');
    }
  });

  it('without a sweep, the sweep’s rows (no line) are not deleted, and the sweep’s queries are not made', async () => {
    const deletes: Row[] = [];
    const w = world(4);
    const t = countingTx(w);
    const tx = new Proxy(t.tx, {
      get: (target, model: string) =>
        model === 'settlementMatch'
          ? new Proxy(target[model], { get: (m, method: string) => (method === 'deleteMany' ? async (a: Row) => (deletes.push(a.where), { count: 0 }) : m[method]) })
          : target[model],
    });
    await runMatching(tx as never, { companyId: 'c1', storeId: 's1', statementId: 'st1', minorUnit: 3, sweep: false });
    expect(deletes).toEqual([expect.objectContaining({ statementLineId: { not: null }, appliedAt: null, resolution: null })]);
    // statementLine.findMany once (the lines) — the sweep's second read of the lines never happens.
    expect(t.counts['statementLine.findMany']).toBe(1);
  });
});
