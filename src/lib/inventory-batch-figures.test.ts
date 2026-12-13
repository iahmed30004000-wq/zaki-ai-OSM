import { describe, expect, it } from 'vitest';
import { countRuns } from '@/lib/batch-grade';
import { placesOf } from '@/lib/stock-places';
import { batchFiguresOf, type BatchFiguresClient } from './inventory-batch-figures';

/**
 * A–063 — the figures asked of the database equal the figures the old loop made of every row.
 *
 * The old loop is kept HERE, verbatim, as the oracle (`oldFigures`); a small in-memory client answers the four reads from the same rows.
 * What this proves is the arithmetic of the combination — sums, the first date, the runs (a chain, a root that is a row, a root that is
 * gone, a row of another product), the zero-cost runs, the places. That the real SQL means what the double says (`DISTINCT ON`, the sums,
 * the minimum) is `scripts/verify-on-postgres/inventory-batches.mjs`, on a real PostgreSQL.
 */
type B = {
  id: string;
  productId: string;
  quantityProduced: number;
  quantitySold: number;
  quantityRemaining: number;
  costPerUnit: number;
  productionDate: Date;
  createdAt: Date;
  splitFromBatchId: string | null;
  warehouseId: string | null;
  inTransitTransferId: string | null;
};

const D = (n: number) => new Date(Date.UTC(2026, 0, 1 + n));
let seq = 0;
const row = (o: Partial<B> & { productId: string }): B => ({
  id: `b${++seq}`,
  quantityProduced: 10,
  quantitySold: 0,
  quantityRemaining: 10,
  costPerUnit: 0,
  productionDate: D(0),
  createdAt: D(0),
  splitFromBatchId: null,
  warehouseId: null,
  inTransitTransferId: null,
  ...o,
});

/** The old route's loop over `include: { batches }`, oldest first by (productionDate, createdAt, id). */
function oldFigures(all: B[], productId: string) {
  const batches = all
    .filter((b) => b.productId === productId)
    .sort((a, b) => a.productionDate.getTime() - b.productionDate.getTime() || a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1));
  return {
    produced: batches.reduce((s, b) => s + b.quantityProduced, 0),
    sold: batches.reduce((s, b) => s + b.quantitySold, 0),
    remaining: batches.reduce((s, b) => s + b.quantityRemaining, 0),
    lastUnitCost: [...batches].reverse().find((b) => b.costPerUnit > 0)?.costPerUnit ?? null,
    firstStocked: batches.reduce<Date | null>((o, b) => (o === null || b.productionDate < o ? b.productionDate : o), null),
    runs: countRuns(batches),
    zeroCostRuns: countRuns(batches, batches.filter((b) => b.costPerUnit === 0 && b.quantityRemaining > 0)),
  };
}

function clientOver(all: B[]): BatchFiguresClient & { calls: string[] } {
  const calls: string[] = [];
  const inIds = (w: { productId?: { in: string[] }; id?: { in: string[] } }) => (b: B) => (!w.productId || w.productId.in.includes(b.productId)) && (!w.id || w.id.in.includes(b.id));
  return {
    calls,
    productionBatch: {
      async groupBy(a: any) {
        calls.push(`groupBy:${a.by.join(',')}`);
        const groups = new Map<string, B[]>();
        for (const b of all.filter(inIds(a.where))) {
          const k = JSON.stringify(a.by.map((f: keyof B) => b[f]));
          groups.set(k, [...(groups.get(k) ?? []), b]);
        }
        return [...groups.values()].map((g) => ({
          ...Object.fromEntries(a.by.map((f: keyof B) => [f, g[0][f]])),
          _sum: Object.fromEntries(Object.keys(a._sum).map((f) => [f, g.reduce((s, b) => s + (b as any)[f], 0)])),
          ...(a._min ? { _min: { productionDate: g.reduce<Date | null>((m, b) => (m === null || b.productionDate < m ? b.productionDate : m), null) } } : {}),
          ...(a._count ? { _count: { _all: g.length } } : {}),
        }));
      },
      async findMany(a: any) {
        calls.push('findMany');
        const w = a.where;
        return all
          .filter(inIds(w))
          .filter((b) => (w.splitFromBatchId === undefined ? true : w.splitFromBatchId === null ? b.splitFromBatchId === null : b.splitFromBatchId !== null))
          .filter((b) => (w.costPerUnit === undefined ? true : b.costPerUnit === w.costPerUnit))
          .filter((b) => (w.quantityRemaining?.gt === undefined ? true : b.quantityRemaining > w.quantityRemaining.gt))
          .map((b) => ({ id: b.id, productId: b.productId, splitFromBatchId: b.splitFromBatchId }));
      },
    },
    async $queryRaw(_s: TemplateStringsArray, company: string, ids: string[]) {
      calls.push('queryRaw');
      expect(company).toBe('c1');
      const best = new Map<string, B>();
      for (const b of all.filter((x) => ids.includes(x.productId) && x.costPerUnit > 0)) {
        const c = best.get(b.productId);
        const k = (x: B) => [x.productionDate.getTime(), x.createdAt.getTime()];
        if (!c || k(b) > k(c) || (k(b).join() === k(c).join() && b.id > c.id)) best.set(b.productId, b);
      }
      return [...best.values()].map((b) => ({ productId: b.productId, costPerUnit: b.costPerUnit }));
    },
  };
}

async function compare(all: B[], productIds: string[]) {
  const client = clientOver(all);
  const got = await batchFiguresOf(client, { companyId: 'c1', productIds, showCost: true, placed: true });
  for (const id of productIds) {
    const f = got.get(id);
    const want = oldFigures(all, id);
    if (!all.some((b) => b.productId === id)) {
      expect(f, id).toBeUndefined();
      continue;
    }
    // The places: the old `placesOf` over every row, against the new one over the grouped sums (the warehouse order is the screen's, so named).
    const order = ['w0', 'w1', 'w2'];
    expect(placesOf(f!.placeRows, order), `${id} places`).toEqual(placesOf(all.filter((b) => b.productId === id), order));
    expect({ produced: f!.produced, sold: f!.sold, remaining: f!.remaining, lastUnitCost: f!.lastUnitCost, firstStocked: f!.firstStocked, runs: f!.runs, zeroCostRuns: f!.zeroCostRuns }, id).toEqual(want);
  }
  return client;
}

describe('A–063 · the batches’ figures asked of the database equal the old loop’s', () => {
  it('a product with plain rows: sums, first date, newest costed batch, runs = rows', async () => {
    const all = [
      row({ productId: 'p1', quantityProduced: 5, quantitySold: 2, quantityRemaining: 3, costPerUnit: 4, productionDate: D(3) }),
      row({ productId: 'p1', quantityProduced: 7, quantitySold: 1, quantityRemaining: 6, costPerUnit: 9, productionDate: D(1) }),
      row({ productId: 'p1', quantityProduced: 1, quantitySold: 0, quantityRemaining: 1, costPerUnit: 0, productionDate: D(5) }),
    ];
    await compare(all, ['p1']);
  });

  it('a chain of splits is ONE run, whether its root is a row, a row that is gone, or the chain is two levels deep', async () => {
    const root = row({ productId: 'p1', costPerUnit: 3 });
    const a = row({ productId: 'p1', splitFromBatchId: root.id, costPerUnit: 3, warehouseId: 'w1' });
    const b = row({ productId: 'p1', splitFromBatchId: a.id, costPerUnit: 3, inTransitTransferId: 't1' });
    const orphanA = row({ productId: 'p2', splitFromBatchId: 'gone', costPerUnit: 0 });
    const orphanB = row({ productId: 'p2', splitFromBatchId: 'gone', costPerUnit: 0, warehouseId: 'w2' });
    const lone = row({ productId: 'p2', costPerUnit: 0 });
    await compare([root, a, b, orphanA, orphanB, lone], ['p1', 'p2']);
  });

  it('zero-cost LIVE rows are counted by run: two split twins of one zero-cost run are one; an emptied zero-cost row is none', async () => {
    const root = row({ productId: 'p1', costPerUnit: 0 });
    const twin = row({ productId: 'p1', splitFromBatchId: root.id, costPerUnit: 0, warehouseId: 'w1' });
    const emptied = row({ productId: 'p1', costPerUnit: 0, quantityRemaining: 0 });
    const costed = row({ productId: 'p1', costPerUnit: 2 });
    await compare([root, twin, emptied, costed], ['p1']);
  });

  it('a tie on production date is broken by creation time and then id, exactly as the old order did', async () => {
    const a = row({ productId: 'p1', costPerUnit: 1, productionDate: D(2), createdAt: D(2) });
    const b = row({ productId: 'p1', costPerUnit: 2, productionDate: D(2), createdAt: D(3) });
    const c = row({ productId: 'p1', costPerUnit: 3, productionDate: D(2), createdAt: D(3) });
    await compare([a, b, c], ['p1']);
    await compare([c, b, a], ['p1']);
  });

  it('300 random stores: every figure equals the old loop’s, in a fixed number of statements', async () => {
    let seed = 7;
    const r = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let n = 0; n < 300; n++) {
      const all: B[] = [];
      const products = ['p1', 'p2', 'p3', 'p4'];
      for (let i = 0; i < Math.floor(r() * 25); i++) {
        const productId = products[Math.floor(r() * products.length)];
        const same = all.filter((b) => b.productId === productId);
        const splitFrom = same.length && r() < 0.35 ? same[Math.floor(r() * same.length)].id : r() < 0.05 ? 'gone' : null;
        all.push(
          row({
            productId,
            quantityProduced: Math.floor(r() * 30),
            quantitySold: Math.floor(r() * 10),
            quantityRemaining: Math.floor(r() * 20) - (r() < 0.05 ? 3 : 0),
            costPerUnit: r() < 0.4 ? 0 : Math.round(r() * 100) / 10,
            productionDate: D(Math.floor(r() * 6)),
            createdAt: D(Math.floor(r() * 6)),
            splitFromBatchId: splitFrom,
            warehouseId: r() < 0.3 ? `w${Math.floor(r() * 3)}` : null,
          })
        );
      }
      const client = await compare(all, products);
      expect(client.calls.length, `seed ${n}`).toBeLessThanOrEqual(6);
    }
  });

  it('every read is bound by the company first (the table’s index starts with it)', async () => {
    const seen: unknown[] = [];
    const root = row({ productId: 'p1', costPerUnit: 3 });
    const client = clientOver([root, row({ productId: 'p1', costPerUnit: 3, splitFromBatchId: root.id })]);
    const g = client.productionBatch.groupBy;
    const f = client.productionBatch.findMany;
    client.productionBatch.groupBy = async (a: any) => (seen.push(a.where), g(a));
    client.productionBatch.findMany = async (a: any) => (seen.push(a.where), f(a));
    await batchFiguresOf(client, { companyId: 'c1', productIds: ['p1'], showCost: true, placed: true });
    expect(seen.length).toBeGreaterThanOrEqual(5);
    for (const w of seen) expect(w).toMatchObject({ companyId: 'c1' });
  });

  it('no product ids → nothing is asked', async () => {
    const client = clientOver([]);
    expect((await batchFiguresOf(client, { companyId: 'c1', productIds: [], showCost: true, placed: true })).size).toBe(0);
    expect(client.calls).toEqual([]);
  });

  it('a caller who may not see cost: no cost read and no zero-cost read are made', async () => {
    const client = clientOver([row({ productId: 'p1', costPerUnit: 3 })]);
    const got = await batchFiguresOf(client, { companyId: 'c1', productIds: ['p1'], showCost: false, placed: false });
    expect(got.get('p1')!.lastUnitCost).toBeNull();
    expect(client.calls).not.toContain('queryRaw');
  });
});
