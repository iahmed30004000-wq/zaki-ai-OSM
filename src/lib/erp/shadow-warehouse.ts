/**
 * WHICH WAREHOUSE A CONFIRMATION RESERVES FROM (02-architecture §3.4) — pure.
 *
 * Inputs: the store's active links in priority order (1 first, already restricted to the warehouses of the store's country by the caller), the lines that
 * need a hold and the counters' `available` figures.
 *
 *   1. the first warehouse where EVERY line has enough;
 *   2. else, line by line, the first warehouse with enough (what the lines before it took is already gone from the figure);
 *   3. else the priority-1 warehouse (today's shortage behaviour: recorded, and flagged when the country does not allow negative stock).
 *
 * Two lines of one item share the figure: the second sees what the first took. A figure that is not known (no counter row yet) is zero.
 */
export interface WarehouseNeed {
  /** The caller's own handle for the line (an order-line or add-on id, plus a variant when the line has pieces). */
  id: string;
  itemKey: string;
  variantKey: string;
  qty: number;
}

export type WarehouseHow = 'ALL_IN_ONE' | 'PER_LINE' | 'FALLBACK_TO_FIRST';

const figureKey = (warehouseId: string, n: Pick<WarehouseNeed, 'itemKey' | 'variantKey'>) => `${warehouseId}\u0000${n.itemKey}\u0000${n.variantKey}`;
export const availableKey = figureKey;

export function chooseWarehouses(input: {
  /** Warehouse ids, best first. */
  links: readonly string[];
  needs: readonly WarehouseNeed[];
  available: ReadonlyMap<string, number>;
}): { how: WarehouseHow; warehouseOf: Map<string, string> } | null {
  const { links, needs, available } = input;
  if (links.length === 0 || needs.length === 0) return null;

  const covers = (taken: Map<string, number>, w: string, n: WarehouseNeed) => (available.get(figureKey(w, n)) ?? 0) - (taken.get(figureKey(w, n)) ?? 0) >= n.qty;
  const take = (taken: Map<string, number>, w: string, n: WarehouseNeed) => taken.set(figureKey(w, n), (taken.get(figureKey(w, n)) ?? 0) + n.qty);

  // 1. one warehouse for the whole order
  for (const w of links) {
    const taken = new Map<string, number>();
    let all = true;
    for (const n of needs) {
      if (!covers(taken, w, n)) {
        all = false;
        break;
      }
      take(taken, w, n);
    }
    if (all) return { how: 'ALL_IN_ONE', warehouseOf: new Map(needs.map((n) => [n.id, w])) };
  }

  // 2. line by line, 3. a line nobody covers goes to the first
  const taken = new Map<string, number>();
  const warehouseOf = new Map<string, string>();
  let how: WarehouseHow = 'PER_LINE';
  for (const n of needs) {
    const w = links.find((x) => covers(taken, x, n));
    if (w) {
      warehouseOf.set(n.id, w);
      take(taken, w, n);
    } else {
      warehouseOf.set(n.id, links[0]);
      take(taken, links[0], n);
      how = 'FALLBACK_TO_FIRST';
    }
  }
  return { how, warehouseOf };
}
