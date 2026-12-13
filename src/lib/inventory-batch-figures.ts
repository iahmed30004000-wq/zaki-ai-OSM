/**
 * WHAT THE BALANCES SCREEN NEEDS FROM EACH PRODUCT'S BATCHES — ASKED OF THE DATABASE, NOT RECOMPUTED FROM EVERY ROW (F-48 · A-063).
 *
 * `GET /api/inventory` used to read `product.findMany({ include: { batches: … } })`: every batch ever written for the store, with eleven
 * columns each, on every load and with no page — and a return writes a new batch per line, so the read only grows. Seven numbers were then
 * made out of those rows in the process. This file asks for the seven numbers instead; the rows themselves are never read, except the
 * few that carry a split (below).
 *
 * THE SEVEN FIGURES, each equal to what the old loop made out of the old rows (the proof is on a real database:
 * `scripts/verify-on-postgres/inventory-batches.mjs`, which keeps the old read as the oracle and compares number for number):
 *
 *   produced · sold · remaining   `groupBy productId` → `_sum` of the three quantity columns (one statement for all products).
 *   firstStocked                  the same `groupBy` → `_min` of `productionDate`.
 *   lastUnitCost                  ONE raw statement, `DISTINCT ON ("productId")` — see the statement in `client.$queryRaw` below.
 *   runs  (`countRuns`)           a row split off when goods changed place is the same RUN as the row it came from. Only a row that carries
 *                                 `splitFromBatchId` can join two rows into one run, so the rows read are exactly those (three columns each);
 *                                 the others are counted by the `groupBy` above. `runOfRows` — the function the old code used — is what
 *                                 names the run of each split row, so the chain rule has still one home.
 *   zero-cost runs                the live rows costed at zero (three columns each) — through the same `runOfRows`.
 *   places                        `groupBy productId, warehouseId, inTransitTransferId` → `_sum` of `quantityRemaining`, handed to `placesOf`
 *                                 as the rows it already takes (it only adds, so a sum of sums is the same sum).
 *
 * Every read is scoped by the product ids the caller already got from `inStore(…)` — the same scope the old `include` had (the batches OF those
 * products), so no row of another store's product is ever asked for.
 */
import { runOfRows, type SplitRow } from '@/lib/batch-grade';

/*
 * The newest COSTED batch's cost of each product: newest by production date, then creation time, then id — the old list's order, reversed.
 * The statement is written out in `client.$queryRaw` below, as a tagged template (the ids go as a parameter, never into the text):
 *
 *   SELECT DISTINCT ON ("productId") "productId", "costPerUnit"
 *   FROM "production_batches"
 *   WHERE "companyId" = $1 AND "productId" = ANY($2::text[]) AND "costPerUnit" > 0
 *   ORDER BY "productId", "productionDate" DESC, "createdAt" DESC, "id" DESC
 */

export interface BatchFigures {
  produced: number;
  sold: number;
  remaining: number;
  /** The oldest production date over every batch of the product, null when it has none. */
  firstStocked: Date | null;
  /** Null when no batch of the product was ever costed above zero (only read for a caller who may see cost). */
  lastUnitCost: number | null;
  /** `countRuns(all)` — runs, not rows. */
  runs: number;
  /** `countRuns(all, zero-cost-and-live)` — only for a caller who may see cost, else 0. */
  zeroCostRuns: number;
  /** The remaining units by place, as the rows `placesOf` takes — only for a placed store, else empty. */
  placeRows: { warehouseId: string | null; inTransitTransferId: string | null; quantityRemaining: number }[];
}

type SplitRead = { id: string; productId: string; splitFromBatchId: string | null };

/** The slice of the Prisma client this file asks through (so a test can answer it, and the route's `db` fits). */
export interface BatchFiguresClient {
  productionBatch: {
    groupBy(args: any): Promise<any[]>;
    findMany(args: any): Promise<any[]>;
  };
  $queryRaw(strings: TemplateStringsArray, ...values: unknown[]): Promise<any>;
}

export async function batchFiguresOf(
  client: BatchFiguresClient,
  opts: { companyId: string; productIds: string[]; showCost: boolean; placed: boolean }
): Promise<Map<string, BatchFigures>> {
  const { companyId, productIds, showCost, placed } = opts;
  const out = new Map<string, BatchFigures>();
  if (productIds.length === 0) return out;
  // `companyId` first: the index of the table is (companyId, productId[, warehouseId]). A product's batches always carry the product's own company, so the rows are the same rows.
  const mine = { companyId, productId: { in: productIds } };

  const [sums, splitRows, zeroRows, lastCosts, places] = await Promise.all([
    client.productionBatch.groupBy({
      by: ['productId'],
      where: mine,
      _sum: { quantityProduced: true, quantitySold: true, quantityRemaining: true },
      _min: { productionDate: true },
      _count: { _all: true },
    }),
    // The only rows that can make two rows one run.
    client.productionBatch.findMany({ where: { ...mine, splitFromBatchId: { not: null } }, select: { id: true, productId: true, splitFromBatchId: true } }),
    // Zero-cost, still on the shelf — what «بلا كلفة» counts.
    showCost
      ? client.productionBatch.findMany({
          where: { ...mine, costPerUnit: 0, quantityRemaining: { gt: 0 } },
          select: { id: true, productId: true, splitFromBatchId: true },
        })
      : Promise.resolve([] as SplitRead[]),
    showCost
      ? client.$queryRaw`SELECT DISTINCT ON ("productId") "productId", "costPerUnit"
FROM "production_batches"
WHERE "companyId" = ${companyId} AND "productId" = ANY(${productIds}::text[]) AND "costPerUnit" > 0
ORDER BY "productId", "productionDate" DESC, "createdAt" DESC, "id" DESC`
      : Promise.resolve([] as { productId: string; costPerUnit: number }[]),
    placed
      ? client.productionBatch.groupBy({
          by: ['productId', 'warehouseId', 'inTransitTransferId'],
          where: mine,
          _sum: { quantityRemaining: true },
        })
      : Promise.resolve([] as any[]),
  ]);

  // Runs. `runOfRows` is given the split rows of ONE product at a time (the old code built its parent map per product) and only the split rows:
  // a row with no split has no parent entry in the old map either.
  const splitsOf = new Map<string, SplitRead[]>();
  for (const r of splitRows as SplitRead[]) splitsOf.set(r.productId, [...(splitsOf.get(r.productId) ?? []), r]);
  const runOfProduct = new Map<string, (row: SplitRow) => string>();
  const runOf = (r: SplitRead) => {
    let f = runOfProduct.get(r.productId);
    if (!f) runOfProduct.set(r.productId, (f = runOfRows((splitsOf.get(r.productId) ?? []) as SplitRow[])));
    return f(r);
  };
  const rootsOf = new Map<string, Set<string>>();
  for (const r of splitRows as SplitRead[]) {
    const set = rootsOf.get(r.productId) ?? new Set<string>();
    set.add(runOf(r));
    rootsOf.set(r.productId, set);
  }
  const splitCount = new Map<string, number>();
  for (const r of splitRows as SplitRead[]) splitCount.set(r.productId, (splitCount.get(r.productId) ?? 0) + 1);
  // A chain's root that is itself a row of the product with no split is already one of the rows counted below: not a second run.
  const allRoots = [...new Set([...rootsOf.values()].flatMap((s) => [...s]))];
  const rootRows: { id: string; productId: string }[] = allRoots.length
    ? await client.productionBatch.findMany({ where: { ...mine, id: { in: allRoots }, splitFromBatchId: null }, select: { id: true, productId: true } })
    : [];
  const rootRowsOf = new Map<string, number>();
  for (const r of rootRows) if (rootsOf.get(r.productId)?.has(r.id)) rootRowsOf.set(r.productId, (rootRowsOf.get(r.productId) ?? 0) + 1);

  const zeroRuns = new Map<string, Set<string>>();
  for (const r of zeroRows as SplitRead[]) {
    const set = zeroRuns.get(r.productId) ?? new Set<string>();
    set.add(runOf(r));
    zeroRuns.set(r.productId, set);
  }
  const lastCostOf = new Map<string, number>((lastCosts as { productId: string; costPerUnit: number }[]).map((r) => [r.productId, Number(r.costPerUnit)]));
  const placeRows = new Map<string, BatchFigures['placeRows']>();
  for (const g of places as { productId: string; warehouseId: string | null; inTransitTransferId: string | null; _sum: { quantityRemaining: number | null } }[]) {
    const list = placeRows.get(g.productId) ?? [];
    list.push({ warehouseId: g.warehouseId, inTransitTransferId: g.inTransitTransferId, quantityRemaining: g._sum.quantityRemaining ?? 0 });
    placeRows.set(g.productId, list);
  }

  for (const g of sums as { productId: string; _sum: Record<string, number | null>; _min: { productionDate: Date | null }; _count: { _all: number } }[]) {
    const roots = rootsOf.get(g.productId);
    const withoutSplit = g._count._all - (splitCount.get(g.productId) ?? 0);
    out.set(g.productId, {
      produced: g._sum.quantityProduced ?? 0,
      sold: g._sum.quantitySold ?? 0,
      remaining: g._sum.quantityRemaining ?? 0,
      firstStocked: g._min.productionDate ?? null,
      lastUnitCost: lastCostOf.get(g.productId) ?? null,
      runs: withoutSplit - (rootRowsOf.get(g.productId) ?? 0) + (roots?.size ?? 0),
      zeroCostRuns: zeroRuns.get(g.productId)?.size ?? 0,
      placeRows: (placeRows.get(g.productId) ?? []).sort((a, b) => (a.warehouseId ?? '').localeCompare(b.warehouseId ?? '')),
    });
  }
  return out;
}

/** What a product with no batch at all reads as — the old loop's own zeroes. */
export const NO_BATCHES: BatchFigures = {
  produced: 0,
  sold: 0,
  remaining: 0,
  firstStocked: null,
  lastUnitCost: null,
  runs: 0,
  zeroCostRuns: 0,
  placeRows: [],
};
