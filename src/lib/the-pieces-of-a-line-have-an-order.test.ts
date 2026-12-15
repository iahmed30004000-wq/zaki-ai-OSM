import { describe, expect, it } from 'vitest';
import { restoreVariants, takeOffRefusedVariants, writeLineVariants, piecesOfOrder, type UnitGroup } from './product-variants';

/**
 * STK-13 — THE PIECES OF A LINE HAVE AN ORDER.
 *
 * «The first pieces of the line are the ones that come back» (`restoreVariants`, `takeOffRefusedVariants`) only means something
 * if the rows have an order the CODE decided. `writeLineVariants` used to write the whole line with one `createMany`, so every
 * piece had the same `createdAt` and the database picked the first one. Now each piece carries its own stamp (1 ms apart, in line
 * order), and every reader that orders the pieces adds `id` as the second key, so rows that were already stored with one shared
 * stamp resolve the same way on every read.
 *
 * The fake database is adversarial on purpose: rows that tie on EVERY key it was asked to sort by come back in REVERSE of the
 * order they were written — the worst «anybody's order» a real database could give.
 */

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- an in-memory row

function fakeTx() {
  const variants: Row[] = [];
  const counts = new Map<string, number>();
  let seq = 0;
  const NOW = new Date('2026-12-15T10:00:00.000Z');
  const sortRows = (rows: Row[], orderBy?: Row | Row[]) => {
    const keys = orderBy ? (Array.isArray(orderBy) ? orderBy : [orderBy]).flatMap((o) => Object.entries(o)) : [];
    const rank = new Map(rows.map((r, i) => [r, i]));
    return [...rows].sort((a, b) => {
      for (const [k, dir] of keys) {
        const x = a[k] instanceof Date ? a[k].getTime() : a[k];
        const y = b[k] instanceof Date ? b[k].getTime() : b[k];
        if (x < y) return dir === 'desc' ? 1 : -1;
        if (x > y) return dir === 'desc' ? -1 : 1;
      }
      return rank.get(b)! - rank.get(a)!; // a full tie: reversed — «anybody's order»
    });
  };
  const match = (r: Row, w: Row = {}) =>
    Object.entries(w).every(([k, c]) => (c && typeof c === 'object' && 'not' in c ? r[k] !== c.not : r[k] === c));
  const tx = {
    orderItemVariant: {
      deleteMany: async ({ where }: Row) => {
        for (let i = variants.length - 1; i >= 0; i--) if (match(variants[i], where)) variants.splice(i, 1);
      },
      createMany: async ({ data }: Row) => {
        for (const d of data as Row[]) variants.push({ id: `v${String(++seq).padStart(3, '0')}`, ...d, createdAt: d.createdAt ?? NOW });
      },
      findMany: async ({ where, orderBy }: Row) => sortRows(variants.filter((r) => match(r, where)), orderBy),
    },
    orderItem: {
      update: async () => ({}),
      // the line read of `piecesOfOrder`: its pieces come back sorted by the `orderBy` of the nested select, like the include does
      findMany: async ({ where, select }: Row) => {
        if (!select?.variants) return [];
        const ids = [...new Set(variants.map((r) => r.orderItemId))];
        return ids
          .filter((id) => !where?.orderId || variants.some((r) => r.orderItemId === id && r.orderId === where.orderId))
          .map((id) => ({ productId: 'p1', quantity: 5, freeQuantity: 1, variants: sortRows(variants.filter((r) => r.orderItemId === id), select.variants.orderBy) }));
      },
    },
    order: { findFirst: async () => ({ companyId: 'c1', storeId: null }) },
    productVariant: {
      update: async ({ where, data }: Row) => {
        counts.set(where.id, (counts.get(where.id) ?? 0) + (data.onHand?.increment ?? 0));
      },
      updateMany: async ({ where, data }: Row) => {
        counts.set(where.id, (counts.get(where.id) ?? 0) - (data.onHand?.decrement ?? 0));
        return { count: 1 };
      },
    },
  };
  return { tx: tx as never, variants, counts };
}

const group = (variantId: string, quantity: number, freeQuantity = 0): UnitGroup =>
  ({ variantId, label: variantId, quantity, freeQuantity, priceDelta: 0 }) as UnitGroup;

const line = { companyId: 'c1', orderId: 'o1', orderItemId: 'i1', productId: 'p1' };
const GROUPS = [group('A', 2), group('B', 2), group('C', 1, 1)];

describe('STK-13 — the pieces of a line come back in the order they were written', () => {
  it('writeLineVariants stamps every piece with its own createdAt, one millisecond apart, in line order', async () => {
    const w = fakeTx();
    await writeLineVariants(w.tx, { ...line, groups: GROUPS });
    const stamps = w.variants.map((r) => r.createdAt.getTime());
    expect(new Set(stamps).size).toBe(GROUPS.length);
    expect(stamps.map((s, i) => s - stamps[0] - i)).toEqual([0, 0, 0]);
    // nothing else about the rows changed
    expect(w.variants.map((r) => [r.variantId, r.quantity, r.freeQuantity])).toEqual([['A', 2, 0], ['B', 2, 0], ['C', 1, 1]]);
  });

  it('restoreVariants puts the FIRST pieces of the line back first, whatever the database returns for ties', async () => {
    const w = fakeTx();
    await writeLineVariants(w.tx, { ...line, groups: GROUPS });
    await restoreVariants(w.tx, { orderId: 'o1', orderItemId: 'i1', productId: 'p1', take: 3 });
    expect(Object.fromEntries(w.counts)).toEqual({ A: 2, B: 1 });
  });

  it('takeOffRefusedVariants takes the broken pieces from the line in its own order', async () => {
    const w = fakeTx();
    await writeLineVariants(w.tx, { ...line, groups: GROUPS });
    // 1 sound piece (the first one), 2 broken: A has 2 pieces, so the sound one is A's, the broken are A's second and B's first.
    await takeOffRefusedVariants(w.tx, {
      orderId: 'o1',
      orderNumber: '1001',
      lines: [{ orderItemId: 'i1', sound: 1, damaged: 2, missing: 0 }],
      sourceWarehouseId: null,
    } as never);
    expect(Object.fromEntries(w.counts)).toEqual({ A: -1, B: -1 });
  });

  it('piecesOfOrder reads a line\'s pieces in the order they were written', async () => {
    const w = fakeTx();
    await writeLineVariants(w.tx, { ...line, groups: GROUPS });
    const out = await piecesOfOrder(w.tx, 'o1');
    expect(out).toHaveLength(1);
    expect(out[0].groups.map((g) => g.variantId)).toEqual(['A', 'B', 'C']);
  });
});

describe('STK-13 — rows already stored with ONE shared createdAt resolve the same way on every read', () => {
  it('a tie falls to the id: restore and take-off read the same first piece however the rows were written', async () => {
    const same = new Date('2026-11-01T08:00:00.000Z');
    const rows = (order: string[]) =>
      order.map((id) => ({ id, ...line, variantId: id.toUpperCase(), label: id, quantity: 1, freeQuantity: 0, createdAt: same }));
    for (const written of [['a', 'b', 'c'], ['c', 'a', 'b'], ['b', 'c', 'a']]) {
      const w = fakeTx();
      w.variants.push(...rows(written));
      await restoreVariants(w.tx, { orderId: 'o1', orderItemId: 'i1', productId: 'p1', take: 2 });
      expect(Object.fromEntries(w.counts)).toEqual({ A: 1, B: 1 });
    }
  });
});
