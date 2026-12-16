import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * THE RETURNS DESK READS THE STOCK OF THE PLACE THE RECEIPT WRITES TO (the owner, 16/12) — `lib/returns-desk-stock.ts`.
 *
 * «المتاح هلق · المحجوز · الإجمالي» are the stock buckets' own fields (`free` · `booked + withCourier + returning` · `owned − owedBack`,
 * 16/12 12:20 — what the courier has is still «محجوز»): this file proves which inputs the desk hands
 * the buckets — a store's one shelf, or ONE warehouse's own batches and colour rows with the orders that left from it — and that it
 * adds no arithmetic of its own. The buckets' readers are stood in for by `bucketsOf` (the real, pure one) on the holds below.
 */

const H = vi.hoisted(() => ({
  /** What open orders hold, per product or colour, per place ('*' = the whole store). */
  held: {} as Record<string, Record<string, number>>,
  /** Of what is held, what the courier has (with him · on its way back), per place. */
  shipped: {} as Record<string, Record<string, { withCourier: number; returning: number }>>,
  calls: [] as { kind: 'products' | 'variants'; args: Record<string, unknown> }[],
}));

vi.mock('@/lib/stock-buckets', async (orig) => {
  const real = await orig<typeof import('@/lib/stock-buckets')>();
  const heldAt = (id: string, place: unknown) => H.held[typeof place === 'string' ? place : '*']?.[id] ?? 0;
  const shippedAt = (id: string, place: unknown) => H.shipped[typeof place === 'string' ? place : '*']?.[id];
  // what a consumed parcel owes back is NOT asked by the desk (`withoutOwedBack`); were it there, the total takes it off
  const owedBack = 9;
  return {
    ...real,
    bucketsForProducts: async (_tx: unknown, p: { productIds: string[]; sourceWarehouseId?: string | null; onHandOf?: Map<string, number> }) => {
      H.calls.push({ kind: 'products', args: p as unknown as Record<string, unknown> });
      const onHand = p.onHandOf ?? new Map(p.productIds.map((id) => [id, STORE_SHELF[id] ?? 0]));
      return new Map(p.productIds.map((id) => [id, real.bucketsOf({ onHand: onHand.get(id) ?? 0, held: heldAt(id, p.sourceWarehouseId), shipped: shippedAt(id, p.sourceWarehouseId), owedBack })]));
    },
    bucketsForVariants: async (_tx: unknown, p: { variants: { id: string; onHand: number }[]; sourceWarehouseId?: string | null }) => {
      H.calls.push({ kind: 'variants', args: p as unknown as Record<string, unknown> });
      return new Map(p.variants.map((v) => [v.id, real.bucketsOf({ onHand: v.onHand, held: heldAt(v.id, p.sourceWarehouseId), shipped: shippedAt(v.id, p.sourceWarehouseId), owedBack })]));
    },
  };
});

import { readDeskStock } from '@/lib/returns-desk-stock';

/** The store's shelf per product (what `bucketsForProducts` reads by itself for a store that is not placed). */
const STORE_SHELF: Record<string, number> = { oil: 40, hoodie: 30 };
/** Each warehouse's own batches. */
const BATCHES: Record<string, Record<string, number>> = { w1: { oil: 10, hoodie: 12 }, w2: { oil: 25, hoodie: 3 } };
/** The colours: the store's counts, and each warehouse's rows. */
const VARIANTS = [
  { id: 'black', productId: 'hoodie', onHand: 18 },
  { id: 'white', productId: 'hoodie', onHand: 12 },
];
const VARIANT_ROWS: Record<string, Record<string, number>> = { w1: { black: 7, white: 5 }, w2: { black: 1, white: 2 } };

type Where = Record<string, unknown>;
const client = () => {
  const tx = {
    $executeRawUnsafe: vi.fn(async () => 0),
    $queryRaw: vi.fn(async () => []),
    productionBatch: {
      groupBy: vi.fn(async ({ where }: { where: Where }) =>
        Object.entries(BATCHES[where.warehouseId as string] ?? {})
          .filter(([id]) => ((where.productId as { in: string[] }).in).includes(id))
          .map(([productId, n]) => ({ productId, _sum: { quantityRemaining: n } }))
      ),
    },
    productVariant: { findMany: vi.fn(async () => VARIANTS) },
    productVariantStock: {
      findMany: vi.fn(async ({ where }: { where: Where }) =>
        Object.entries(VARIANT_ROWS[where.warehouseId as string] ?? {}).map(([variantId, onHand]) => ({ variantId, onHand }))
      ),
    },
  };
  return { tx, db: { $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)) } };
};

beforeEach(() => {
  H.calls.length = 0;
  // Held: in w1 oil 3, black 2; in w2 oil 20, white 1; the whole store oil 8, black 4.
  H.held = { w1: { oil: 3, hoodie: 2, black: 2 }, w2: { oil: 20, hoodie: 1, white: 1 }, '*': { oil: 8, hoodie: 4, black: 4 } };
  // Of it, with the courier: in w1 oil 1 out + 1 coming back, black 1 out; in the store oil 2 out.
  H.shipped = { w1: { oil: { withCourier: 1, returning: 1 }, black: { withCourier: 1, returning: 0 } }, '*': { oil: { withCourier: 2, returning: 0 } } };
});

const ask = (warehouseId: string | null) => {
  const c = client();
  return { c, read: readDeskStock(c.db as never, { companyId: 'c1', storeId: 's1', warehouseId, productIds: ['oil', 'hoodie'], colourProductIds: ['hoodie'] }) };
};

describe('the figures of the receiving place', () => {
  it('a placed store: ONE warehouse — its own batches and colour rows, and the orders that left from it; المحجوز holds the courier\'s, الإجمالي = المتاح + المحجوز', async () => {
    const { c, read } = ask('w1');
    const stock = await read;
    expect(stock?.warehouseId).toBe('w1');
    expect(stock?.products.oil).toEqual({ all: 10, reserved: 3, free: 7 });
    expect(stock?.variants.black).toEqual({ all: 7, reserved: 2, free: 5 });
    expect(stock?.variants.white).toEqual({ all: 5, reserved: 0, free: 5 });
    // the warehouse's own rows, never the road
    expect(c.tx.productionBatch.groupBy.mock.calls[0][0].where).toMatchObject({ companyId: 'c1', storeId: 's1', warehouseId: 'w1', inTransitTransferId: null });
    expect(c.tx.productVariantStock.findMany.mock.calls[0][0].where).toMatchObject({ warehouseId: 'w1', inTransitTransferId: null });
    expect(H.calls.map((x) => [x.kind, x.args.sourceWarehouseId])).toEqual([['products', 'w1'], ['variants', 'w1']]);
    // «راجع من طرد مستهلَك» — the heaviest read — is not asked: none of the three figures reads it
    expect(H.calls.every((x) => x.args.withoutOwedBack === true)).toBe(true);
  });

  it('another warehouse gives other figures', async () => {
    const stock = await ask('w2').read;
    expect(stock?.products.oil).toEqual({ all: 25, reserved: 20, free: 5 });
    expect(stock?.variants.white).toEqual({ all: 2, reserved: 1, free: 1 });
  });

  it('a store that is not placed: its one shelf (no warehouse asked, the colours\' own counts)', async () => {
    const { c, read } = ask(null);
    const stock = await read;
    expect(stock?.warehouseId).toBeNull();
    expect(stock?.products.oil).toEqual({ all: 40, reserved: 8, free: 32 });
    expect(stock?.variants.black).toEqual({ all: 18, reserved: 4, free: 14 });
    expect(c.tx.productionBatch.groupBy).not.toHaveBeenCalled();
    expect(c.tx.productVariantStock.findMany).not.toHaveBeenCalled();
    expect(H.calls.every((x) => x.args.sourceWarehouseId === undefined && x.args.withoutOwedBack === true)).toBe(true);
  });

  it('one read-only snapshot, and the colours of a product the desk does not ask about are not read', async () => {
    const c = client();
    await readDeskStock(c.db as never, { companyId: 'c1', storeId: 's1', warehouseId: 'w1', productIds: ['oil'], colourProductIds: [] });
    expect(c.db.$transaction).toHaveBeenCalledTimes(1);
    expect(c.tx.$executeRawUnsafe).toHaveBeenCalledWith('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    expect(c.tx.productVariant.findMany).not.toHaveBeenCalled();
  });

  it('a read that fails is null — never a zero', async () => {
    const db = { $transaction: vi.fn(async () => { throw new Error('boom'); }) };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await readDeskStock(db as never, { companyId: 'c1', storeId: 's1', warehouseId: null, productIds: ['oil'], colourProductIds: [] })).toBeNull();
    warn.mockRestore();
  });
});
