import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — THE OWNER MOVES FREE PIECES FROM ONE PRODUCT TO ANOTHER, BY HAND (the owner, 13/12; PR-7)
 *
 *  1. ONLY FREE PIECES MOVE. A piece an order holds, a piece with the courier and a parcel coming back that nobody counted are
 *     refused — with the number that IS free in the sentence. The figure is the page's own (`stock-buckets.ts`), the least of the
 *     product's, the combination's and (a placed store) the warehouse's.
 *  2. PER COLOUR, BY OPTION ID AND VALUE ID. A colour with no counterpart in the target is refused (nothing creates a colour), a
 *     stopped counterpart is refused, a product with options and one without cannot exchange pieces.
 *  3. ONE TRANSACTION, NOTHING WRITTEN WHEN ANYTHING IS REFUSED: the locks first (`returnPlace`), then every read, then the draw,
 *     the ledger line out, the target's batch (its own ledger line in), the colours' counts. A rehearsal (`dryRun`) runs all of it
 *     and rolls it back.
 *  4. THE COST FOLLOWS THE PIECES, rounded once: the target's batch opens at `roundMinor(cost ÷ units)` a piece; the two sides differ
 *     only by that rounding, and the answer says by how much. The returned order's own `RET-` batch gives first.
 *  5. A REASON, always (3..300 characters); the same product, an archived one, an unreceived returned order are refused.
 *
 * Blockers: no price, no commission, no wallet, no order is read or written · the cost of nothing is invented · no migration.
 * ═══════════════════════════════════════════════════════════════════════
 */

const m = vi.hoisted(() => ({
  calls: [] as string[],
  returnPlace: vi.fn(),
  drawDownStock: vi.fn(),
  onHandTotal: vi.fn(),
  receiveStock: vi.fn(),
  changeVariants: vi.fn(),
  lockVariants: vi.fn(),
  bucketsForProducts: vi.fn(),
  bucketsForVariants: vi.fn(),
}));
vi.mock('@/lib/warehouse-intake', async (orig) => ({
  ...(await orig<typeof import('@/lib/warehouse-intake')>()),
  returnPlace: (...a: unknown[]) => m.returnPlace(...a),
}));
vi.mock('@/lib/receiving', async (orig) => ({
  ...(await orig<typeof import('@/lib/receiving')>()),
  drawDownStock: (...a: unknown[]) => m.drawDownStock(...a),
  onHandTotal: (...a: unknown[]) => m.onHandTotal(...a),
  receiveStock: (...a: unknown[]) => m.receiveStock(...a),
}));
vi.mock('@/lib/variant-stock', async (orig) => ({
  ...(await orig<typeof import('@/lib/variant-stock')>()),
  changeVariants: (...a: unknown[]) => m.changeVariants(...a),
  lockVariants: (...a: unknown[]) => m.lockVariants(...a),
}));
vi.mock('@/lib/stock-buckets', () => ({
  bucketsForProducts: (...a: unknown[]) => m.bucketsForProducts(...a),
  bucketsForVariants: (...a: unknown[]) => m.bucketsForVariants(...a),
}));

/** Records that a step happened (the order of the calls is part of the contract) and hands the value back. */
const hit = <T>(label: string, value: T): T => {
  m.calls.push(label);
  return value;
};

import {
  MOVE_MAX_LINES,
  MOVE_MAX_UNITS_PER_LINE,
  MoveRefused,
  PRODUCT_MOVE_IN,
  PRODUCT_MOVE_OUT,
  movable,
  moveBetweenProducts,
  movBatchNumber,
  orderTag,
  planMove,
  PREVIEW_READ,
  readMovePreview,
  refusalOf,
  runMove,
  type MoveFrees,
  type MoveInput,
  type MoveLineInput,
  type MoveRefusalCode,
} from './product-move';
import { JIT_MODE, PLAN_CACHE_MODE, SNAPSHOT_START, STATEMENT_TIMEOUT } from '@/lib/stock-buckets-page';
import { IntakePlaceRefused } from '@/lib/warehouse-intake';
import { VARIANT_MOVE } from '@/lib/variant-stock';

/* ───────────────────────── fixtures ───────────────────────── */

const opts = (labels: Record<string, string>) =>
  JSON.stringify([{ id: 'colour', name: 'اللون', values: Object.entries(labels).map(([id, label]) => ({ id, label })) }]);
const OLD_OPTIONS = opts({ burgundy: 'خمري', navy: 'كحلي', black: 'أسود', grey: 'رمادي' });
const NEW_OPTIONS = opts({ burgundy: 'عنابي', navy: 'كحلي', black: 'أسود', grey: 'رمادي' }); // a label renamed on the new side

const product = (id: string, name: string, variantOptions: string | null, status = 'ACTIVE') => ({ id, name, status, variantOptions });
const OLD = product('p-old', 'هودي قديم', OLD_OPTIONS);
const NEW = product('p-new', 'هودي جديد', NEW_OPTIONS);
const PLAIN_A = product('p-a', 'كوب', null);
const PLAIN_B = product('p-b', 'كوب كبير', null);

const row = (id: string, value: string, label: string, status = 'ACTIVE') => ({ id, label, optionValues: JSON.stringify([value]), status });
const OLD_ROWS = [row('o-bur', 'burgundy', 'خمري'), row('o-nav', 'navy', 'كحلي'), row('o-blk', 'black', 'أسود'), row('o-gry', 'grey', 'رمادي')];
const NEW_ROWS = [row('n-bur', 'burgundy', 'عنابي'), row('n-nav', 'navy', 'كحلي'), row('n-blk', 'black', 'أسود'), row('n-gry', 'grey', 'رمادي')];

const free = (store: number, place: number | null = null, onHand = store) => ({ onHand, freeStore: store, placeOnHand: place, freePlace: place });
const FREES: MoveFrees = {
  productStore: 100,
  productPlace: null,
  variants: new Map([
    ['o-bur', free(10)],
    ['o-nav', free(40)],
    ['o-blk', free(20)],
    ['o-gry', free(30)],
  ]),
};
const line = (fromVariantId: string | null, quantity: number, toVariantId: string | null = null): MoveLineInput => ({ fromVariantId, toVariantId, quantity });

const plan = (over: Partial<Parameters<typeof planMove>[0]> = {}) =>
  planMove({ from: OLD, to: NEW, fromVariants: OLD_ROWS, toVariants: NEW_ROWS, frees: FREES, lines: [line('o-nav', 5)], placed: false, ...over });

function refusal(fn: () => unknown): MoveRefused {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(MoveRefused);
    return e as MoveRefused;
  }
  throw new Error('expected the move to be refused');
}
const code = (fn: () => unknown): MoveRefusalCode => refusal(fn).code;

/* ───────────────────────── the pure planner ───────────────────────── */

describe('what may move (planMove) — pure', () => {
  it('a colour goes to its counterpart by option id and value id — a renamed label still matches', () => {
    const [l] = plan({ lines: [line('o-bur', 4)] });
    expect(l).toMatchObject({ fromVariantId: 'o-bur', toVariantId: 'n-bur', fromLabel: 'خمري', toLabel: 'عنابي', quantity: 4, free: 10 });
  });

  it('the owner may name the counterpart himself; the pick is checked like the match', () => {
    const [l] = plan({ lines: [line('o-bur', 4, 'n-gry')] });
    expect(l.toVariantId).toBe('n-gry');
    expect(code(() => plan({ lines: [line('o-bur', 4, 'someone-elses')] }))).toBe('VARIANT_NOT_FOUND');
    expect(code(() => plan({ toVariants: [...NEW_ROWS.slice(0, 3), row('n-gry', 'grey', 'رمادي', 'ARCHIVED')], lines: [line('o-bur', 1, 'n-gry')] }))).toBe('TARGET_VARIANT_STOPPED');
  });

  it('a colour with no counterpart in the target is refused, naming it — nothing creates a colour', () => {
    const e = refusal(() => plan({ toVariants: NEW_ROWS.slice(0, 3), lines: [line('o-gry', 2)] }));
    expect(e.code).toBe('NO_COUNTERPART');
    expect(e.message).toContain('رمادي');
    expect(e.details).toMatchObject({ fromVariantId: 'o-gry', label: 'رمادي' });
  });

  it('a counterpart that exists but is STOPPED is not «missing»: it is refused as stopped, naming it — the cure is to switch it on', () => {
    const e = refusal(() => plan({ toVariants: [...NEW_ROWS.slice(0, 3), row('n-gry', 'grey', 'رمادي', 'ARCHIVED')], lines: [line('o-gry', 2)] }));
    expect(e.code).toBe('TARGET_VARIANT_STOPPED'); // the matcher skips it, but the planner knows it is there
    expect(e.message).toContain('موقوف');
    expect(e.details).toMatchObject({ toVariantId: 'n-gry', label: 'رمادي' });
  });

  it('a stopped row of ANOTHER colour does not turn «no counterpart» into «stopped»', () => {
    expect(code(() => plan({ toVariants: [...NEW_ROWS.slice(0, 3), row('n-xyz', 'xyz', 'ثاني', 'ARCHIVED')], lines: [line('o-gry', 2)] }))).toBe('NO_COUNTERPART');
  });

  it('a combination that is not the source’s, or no combination at all, is refused', () => {
    expect(code(() => plan({ lines: [line('n-bur', 1)] }))).toBe('VARIANT_NOT_FOUND');
    expect(code(() => plan({ lines: [line(null, 1)] }))).toBe('VARIANT_REQUIRED');
  });

  it('two different products only; neither archived', () => {
    expect(code(() => plan({ to: OLD }))).toBe('SAME_PRODUCT');
    expect(refusal(() => plan({ to: OLD })).status).toBe(400);
    expect(code(() => plan({ from: { ...OLD, status: 'ARCHIVED' } }))).toBe('PRODUCT_ARCHIVED');
    expect(code(() => plan({ to: { ...NEW, status: 'ARCHIVED' } }))).toBe('PRODUCT_ARCHIVED');
  });

  it('a product with options and one without cannot exchange pieces — either way round', () => {
    expect(code(() => plan({ to: PLAIN_A, toVariants: [] }))).toBe('OPTIONS_MISMATCH');
    expect(code(() => plan({ from: PLAIN_A, fromVariants: [], lines: [line(null, 1)] }))).toBe('OPTIONS_MISMATCH');
  });

  it('the lines: at least one, at most the ceiling, each a whole number from 1 to the ceiling', () => {
    expect(code(() => plan({ lines: [] }))).toBe('LINES_REQUIRED');
    expect(code(() => plan({ lines: Array.from({ length: MOVE_MAX_LINES + 1 }, () => line('o-nav', 1)) }))).toBe('LINES_REQUIRED');
    for (const bad of [0, -3, 1.5, Number.NaN, MOVE_MAX_UNITS_PER_LINE + 1]) {
      expect(code(() => plan({ lines: [line('o-nav', bad)] }))).toBe('LINES_REQUIRED');
    }
  });

  it('the same pair twice is one line with the quantities added', () => {
    const lines = plan({ lines: [line('o-nav', 3), line('o-nav', 4), line('o-blk', 2)] });
    expect(lines.map((l) => [l.fromVariantId, l.toVariantId, l.quantity])).toEqual([
      ['o-nav', 'n-nav', 7],
      ['o-blk', 'n-blk', 2],
    ]);
  });

  describe('only FREE pieces — the refusal carries the number that is free', () => {
    it('more than a colour’s free pieces is refused, with «available» and «wanted»', () => {
      const e = refusal(() => plan({ lines: [line('o-bur', 11)] }));
      expect(e.code).toBe('NOT_ENOUGH_FREE');
      expect(e.status).toBe(409);
      expect(e.details).toMatchObject({ available: 10, wanted: 11, fromVariantId: 'o-bur' });
      expect(e.message).toContain('10');
      expect(e.message).toContain('11');
    });

    it('exactly the free pieces move', () => {
      expect(plan({ lines: [line('o-bur', 10)] })[0].quantity).toBe(10);
    });

    it('a colour whose free count is negative (held more than it has) gives nothing — never a negative pass', () => {
      const frees: MoveFrees = { ...FREES, variants: new Map([...FREES.variants, ['o-bur', free(-3)]]) };
      expect(refusal(() => plan({ frees, lines: [line('o-bur', 1)] })).details).toMatchObject({ available: 0, wanted: 1 });
    });

    it('a colour the readers did not answer for has nothing free (a refusal, never a pass)', () => {
      const frees: MoveFrees = { ...FREES, variants: new Map() };
      expect(refusal(() => plan({ frees, lines: [line('o-nav', 1)] })).details).toMatchObject({ available: 0 });
    });

    it('several lines out of the SAME colour are judged together', () => {
      expect(code(() => plan({ lines: [line('o-bur', 6, 'n-bur'), line('o-bur', 6, 'n-gry')] }))).toBe('NOT_ENOUGH_FREE');
      expect(plan({ lines: [line('o-bur', 5, 'n-bur'), line('o-bur', 5, 'n-gry')] })).toHaveLength(2);
    });

    it('the product’s own free pieces cap the total even when every colour alone is fine', () => {
      const frees: MoveFrees = { ...FREES, productStore: 12 };
      const e = refusal(() => plan({ frees, lines: [line('o-nav', 10), line('o-blk', 10)] }));
      expect(e.code).toBe('NOT_ENOUGH_FREE');
      expect(e.details).toMatchObject({ available: 12, wanted: 20 });
    });

    it('a placed store: the LEAST of the store’s free and the warehouse’s wins — and the sentence says «بهالمخزن»', () => {
      const frees: MoveFrees = { productStore: 100, productPlace: 100, variants: new Map([['o-nav', free(40, 7)]]) };
      expect(plan({ frees, placed: true, lines: [line('o-nav', 7)] })[0].free).toBe(7);
      const e = refusal(() => plan({ frees, placed: true, lines: [line('o-nav', 8)] }));
      expect(e.details).toMatchObject({ available: 7, wanted: 8 });
      expect(e.message).toContain('بهالمخزن');
      // …and the warehouse can hold more than the store has free: the store's figure still caps it
      const tight: MoveFrees = { productStore: 100, productPlace: 100, variants: new Map([['o-nav', { ...free(5), placeOnHand: 50, freePlace: 50 }]]) };
      expect(refusal(() => plan({ frees: tight, placed: true, lines: [line('o-nav', 6)] })).details).toMatchObject({ available: 5 });
    });

    it('a placed store whose warehouse has no free pieces of the product gives nothing', () => {
      const frees: MoveFrees = { productStore: 100, productPlace: 0, variants: new Map([['o-nav', free(40, 40)]]) };
      expect(code(() => plan({ frees, placed: true, lines: [line('o-nav', 1)] }))).toBe('NOT_ENOUGH_FREE');
    });
  });

  describe('a product with no options', () => {
    const frees: MoveFrees = { productStore: 8, productPlace: null, variants: new Map() };
    const plain = (lines: MoveLineInput[]) => planMove({ from: PLAIN_A, to: PLAIN_B, fromVariants: [], toVariants: [], frees, lines, placed: false });
    it('moves its free pieces and no more', () => {
      expect(plain([line(null, 8)])).toMatchObject([{ fromVariantId: null, toVariantId: null, quantity: 8, free: 8 }]);
      expect(refusal(() => plain([line(null, 9)])).details).toMatchObject({ available: 8, wanted: 9 });
    });
    it('a line that names a combination is a slip, not guessed away', () => {
      expect(code(() => plain([line('x', 1)]))).toBe('VARIANT_NOT_FOUND');
      expect(code(() => plain([line(null, 1, 'x')]))).toBe('VARIANT_NOT_FOUND');
    });
  });

  it('PROPERTY (seeded): whatever the figures, a plan that passes never takes more than any free figure, and the lines add up', () => {
    let seed = 20261213;
    const rnd = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
    let passed = 0;
    let refused = 0;
    for (let i = 0; i < 400; i++) {
      const placed = rnd() < 0.5;
      const frees: MoveFrees = {
        productStore: int(-5, 60),
        productPlace: placed ? int(-5, 60) : null,
        variants: new Map(OLD_ROWS.map((r) => [r.id, free(int(-5, 30), placed ? int(-5, 30) : null)])),
      };
      const lines = Array.from({ length: int(1, 5) }, () => line(OLD_ROWS[int(0, 3)].id, int(1, 20)));
      try {
        const out = planMove({ from: OLD, to: NEW, fromVariants: OLD_ROWS, toVariants: NEW_ROWS, frees, lines, placed });
        passed++;
        const total = out.reduce((s, l) => s + l.quantity, 0);
        expect(total).toBe(lines.reduce((s, l) => s + l.quantity, 0));
        expect(total).toBeLessThanOrEqual(movable(frees.productStore, frees.productPlace, placed));
        const per = new Map<string, number>();
        for (const l of out) per.set(l.fromVariantId!, (per.get(l.fromVariantId!) ?? 0) + l.quantity);
        for (const [id, n] of per) {
          const f = frees.variants.get(id)!;
          expect(n).toBeLessThanOrEqual(movable(f.freeStore, f.freePlace, placed));
          expect(n).toBeGreaterThanOrEqual(1);
        }
      } catch (e) {
        expect(e).toBeInstanceOf(MoveRefused);
        expect((e as MoveRefused).code).toBe('NOT_ENOUGH_FREE');
        refused++;
      }
    }
    // the seeded run exercises both outcomes (a property that only ever passes, or only ever refuses, proves nothing)
    expect(passed).toBeGreaterThan(20);
    expect(refused).toBeGreaterThan(20);
  });
});

describe('movable()', () => {
  it('is never negative; a placed store takes the least of the two; an unplaced one ignores the warehouse', () => {
    expect(movable(-4, null, false)).toBe(0);
    expect(movable(10, 3, true)).toBe(3);
    expect(movable(3, 10, true)).toBe(3);
    expect(movable(10, 3, false)).toBe(10);
    expect(movable(10, null, true)).toBe(0);
  });
});

describe('refusalOf — both kinds of refusal the door answers, nothing else', () => {
  it('the move’s own, with its status, sentence and code', () => {
    const r = refusalOf(new MoveRefused('NOT_ENOUGH_FREE', 'جملة', 409, { available: 3 }));
    expect(r).toEqual({ status: 409, body: { available: 3, error: 'جملة', errorAr: 'جملة', code: 'NOT_ENOUGH_FREE' } });
  });
  it('the warehouse’s (a placed store, a warehouse under a count…)', () => {
    const r = refusalOf(new IntakePlaceRefused('WAREHOUSE_COUNTING', 'المخزن عليه جرد', 409));
    expect(r?.status).toBe(409);
    expect(r?.body).toMatchObject({ code: 'WAREHOUSE_COUNTING' });
  });
  it('anything else is NOT a refusal (the door lets it crash into the generic error)', () => {
    expect(refusalOf(new Error('boom'))).toBeNull();
    expect(refusalOf('x')).toBeNull();
  });
});

/* ───────────────────────── the transaction: order, refusals, cost ───────────────────────── */

const COMPANY = 'c1';
const STORE = 's1';
const WH = 'w1';

// the fake database is read back by the assertions below — its arguments have Prisma's own shapes, which the fake does not restate
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Args = any;

interface World {
  products?: ReturnType<typeof product>[];
  variants?: (ReturnType<typeof row> & { productId: string; onHand: number; sortOrder: number })[];
  retBatches?: { id: string; quantityRemaining: number; quantitySold: number; costPerUnit: number | null; splitFromBatchId?: string | null }[];
  order?: { id: string; returnReceipt: { id: string } | null } | null;
  placeRows?: { variantId: string; onHand: number }[];
}
const OLD_FULL = OLD_ROWS.map((r, i) => ({ ...r, productId: 'p-old', onHand: [10, 40, 20, 30][i], sortOrder: i }));
const NEW_FULL = NEW_ROWS.map((r, i) => ({ ...r, productId: 'p-new', onHand: 0, sortOrder: i }));

function fakeTx(w: World = {}) {
  return {
    product: { findMany: vi.fn<(a?: Args) => Promise<unknown>>(async () => hit('read:products', w.products ?? [OLD, NEW])) },
    productVariant: {
      findMany: vi.fn<(a?: Args) => Promise<unknown>>(async () => hit('read:variants', w.variants ?? [...OLD_FULL, ...NEW_FULL])),
      updateMany: vi.fn<(a?: Args) => Promise<unknown>>(async () => hit('write:variant-out', { count: 1 })),
      update: vi.fn<(a?: Args) => Promise<unknown>>(async () => hit('write:variant-in', {})),
    },
    productVariantStock: { findMany: vi.fn<(a?: Args) => Promise<unknown>>(async () => hit('read:places', w.placeRows ?? [])) },
    productionBatch: {
      aggregate: vi.fn<(a?: Args) => Promise<unknown>>(async () => hit('read:batch-sum', { _sum: { quantityRemaining: 100 } })),
      findMany: vi.fn<(a?: Args) => Promise<unknown>>(async () => hit('read:ret-batches', w.retBatches ?? [])),
      updateMany: vi.fn<(a?: Args) => Promise<unknown>>(async () => hit('write:ret-batch', { count: 1 })),
    },
    order: { findFirst: vi.fn<(a?: Args) => Promise<unknown>>(async () => hit('read:order', w.order === undefined ? { id: 'o1', returnReceipt: { id: 'rr1' } } : w.order)) },
    inventoryMovement: { create: vi.fn<(a?: Args) => Promise<unknown>>(async () => hit('write:movement-out', {})) },
    // the transaction's own settings statement (a tagged template: the strings, then the values)
    $queryRaw: vi.fn<(...a: Args[]) => Promise<unknown>>(async () => hit('settings', [])),
  };
}
type FakeTx = ReturnType<typeof fakeTx>;

const MOVE_ID = '11111111-2222-3333-4444-555555555555';
const baseInput = (over: Partial<MoveInput> = {}): MoveInput => ({
  companyId: COMPANY,
  storeId: STORE,
  userId: 'u1',
  minorUnit: 2,
  fromProductId: 'p-old',
  toProductId: 'p-new',
  warehouseId: null,
  reason: 'الطلبات الجديدة كلها على YUVA 2',
  orderNumber: null,
  lines: [line('o-nav', 5)],
  moveId: MOVE_ID,
  ...over,
});
const run = (tx: FakeTx, over: Partial<MoveInput> = {}) => moveBetweenProducts(tx as never, baseInput(over));

/** Every write of the whole door — a refusal must leave this list empty. */
const writes = () => m.calls.filter((c) => c.startsWith('write:') || c === 'drawDownStock' || c === 'receiveStock' || c === 'changeVariants');

beforeEach(() => {
  vi.clearAllMocks();
  m.calls.length = 0;
  m.returnPlace.mockImplementation(async (_tx: unknown, input: { warehouseId?: string | null }) => hit('lock:returnPlace', input.warehouseId ?? null));
  m.drawDownStock.mockImplementation(async (_tx: unknown, input: { quantity: number }) => hit('drawDownStock', { taken: input.quantity, short: 0, cost: input.quantity * 10 }));
  m.onHandTotal.mockResolvedValue(95);
  m.receiveStock.mockImplementation(async () => hit('receiveStock', undefined));
  m.changeVariants.mockImplementation(async () => hit('changeVariants', undefined));
  m.lockVariants.mockImplementation(async (_tx: unknown, ids: readonly string[]) => hit('lock:variants', ids));
  // PR-1's readers: what the page prints. Every colour of the source has 100 free unless a test says otherwise.
  m.bucketsForProducts.mockImplementation(async () => new Map([['p-old', { free: 100 }]]));
  m.bucketsForVariants.mockImplementation(async (_tx: unknown, p: { variants: { id: string; onHand: number }[] }) => new Map(p.variants.map((v) => [v.id, { free: Math.min(v.onHand, 100) }])));
});

describe('the move writes in the order every stock door keeps, and only when nothing is refused', () => {
  it('locks first, reads after the lock, then: batches → ledger out → target batch (ledger in) → counts of the colours', async () => {
    const tx = fakeTx();
    const out = await run(tx);
    // the lock is the very first call; every read is after it; every write after every read
    expect(m.calls[0]).toBe('lock:returnPlace');
    const firstWrite = m.calls.findIndex((c) => c === 'drawDownStock');
    expect(m.calls.slice(0, firstWrite).every((c) => c === 'lock:returnPlace' || c.startsWith('read:'))).toBe(true);
    expect(writes()).toEqual(['drawDownStock', 'write:movement-out', 'receiveStock', 'write:variant-out', 'write:variant-in']);
    expect(out).toMatchObject({ units: 5, moveId: baseInput().moveId, warehouseId: null, from: { id: 'p-old' }, to: { id: 'p-new' } });
    expect(out.lines).toEqual([{ fromVariantId: 'o-nav', toVariantId: 'n-nav', fromLabel: 'كحلي', toLabel: 'كحلي', quantity: 5 }]);
  });

  it('both products are locked in ONE call (sorted by the lock itself), with the warehouse and the person’s reach', async () => {
    const mayUse = vi.fn(async () => true);
    await run(fakeTx({ placeRows: OLD_FULL.map((v) => ({ variantId: v.id, onHand: v.onHand })) }), { mayUse, warehouseId: 'w9' });
    expect(m.returnPlace).toHaveBeenCalledTimes(1);
    expect(m.returnPlace.mock.calls[0][1]).toMatchObject({ companyId: COMPANY, storeId: STORE, productIds: ['p-old', 'p-new'], warehouseId: 'w9', mayUse });
  });

  it('the source’s ledger line is a PRODUCT_MOVE_OUT (negative, the move’s id, the reason, the person) — never a SUCCESSOR line', async () => {
    const tx = fakeTx();
    await run(tx);
    expect(tx.inventoryMovement.create).toHaveBeenCalledTimes(1);
    expect(tx.inventoryMovement.create.mock.calls[0][0].data).toMatchObject({
      companyId: COMPANY,
      storeId: STORE,
      productId: 'p-old',
      type: PRODUCT_MOVE_OUT,
      quantity: -5,
      balanceAfter: 95,
      referenceId: baseInput().moveId,
      createdById: 'u1',
    });
    expect(tx.inventoryMovement.create.mock.calls[0][0].data.reason).toContain('الطلبات الجديدة كلها على YUVA 2');
    expect(tx.inventoryMovement.create.mock.calls[0][0].data.reason).toContain('هودي جديد');
    expect(tx.inventoryMovement.create.mock.calls[0][0].data).not.toHaveProperty('warehouseId'); // an unplaced store
  });

  it('the target’s batch is opened by the receiving door with its own ledger type and the same reference', async () => {
    await run(fakeTx());
    expect(m.receiveStock).toHaveBeenCalledTimes(1);
    expect(m.receiveStock.mock.calls[0][1]).toMatchObject({
      companyId: COMPANY,
      storeId: STORE,
      productId: 'p-new',
      quantity: 5,
      batchNumber: 'MOV-111111112222', // `MOV-` and the first 12 hex characters of the move's id, hyphens left out
      createdById: 'u1',
      movement: { type: PRODUCT_MOVE_IN, referenceId: baseInput().moveId },
    });
    expect(m.receiveStock.mock.calls[0][1].movement.reason).toContain('هودي قديم');
    expect(movBatchNumber(MOVE_ID)).toBe('MOV-111111112222');
  });

  it('an unplaced store: the colours’ counts move with guarded writes — out only if the colour still holds what it gives', async () => {
    const tx = fakeTx();
    await run(tx, { lines: [line('o-nav', 5), line('o-blk', 2)] });
    expect(tx.productVariant.updateMany.mock.calls.map((c) => c[0])).toEqual([
      { where: { id: 'o-blk', companyId: COMPANY, onHand: { gte: 2 } }, data: { onHand: { decrement: 2 } } },
      { where: { id: 'o-nav', companyId: COMPANY, onHand: { gte: 5 } }, data: { onHand: { decrement: 5 } } },
    ]); // sorted by id (the products' own locks already keep two moves apart)
    expect(tx.productVariant.update.mock.calls.map((c) => c[0])).toEqual([
      { where: { id: 'n-blk' }, data: { onHand: { increment: 2 } } },
      { where: { id: 'n-nav' }, data: { onHand: { increment: 5 } } },
    ]);
    expect(m.changeVariants).not.toHaveBeenCalled();
    // …and every combination row it writes was locked FIRST, in one statement (the one a delivery takes; it sorts the ids itself)
    expect(m.lockVariants).toHaveBeenCalledTimes(1);
    expect([...m.lockVariants.mock.calls[0][1]].sort()).toEqual(['n-blk', 'n-nav', 'o-blk', 'o-nav']);
    expect(m.calls.indexOf('lock:variants')).toBeGreaterThan(m.calls.indexOf('receiveStock'));
    expect(m.calls.indexOf('lock:variants')).toBeLessThan(m.calls.indexOf('write:variant-out'));
  });

  it('…and a colour that no longer holds what it gives rolls the whole move back (a refusal, not a clip)', async () => {
    const tx = fakeTx();
    tx.productVariant.updateMany.mockResolvedValueOnce({ count: 0 });
    const e = await run(tx).catch((x) => x);
    expect(e).toBeInstanceOf(MoveRefused);
    expect(e.code).toBe('STOCK_CHANGED');
    expect(tx.productVariant.update).not.toHaveBeenCalled();
  });

  it('a product with no options moves batches only — no colour is read or written', async () => {
    m.bucketsForProducts.mockImplementation(async () => new Map([['p-a', { free: 9 }]]));
    const tx = fakeTx({ products: [PLAIN_A, PLAIN_B], variants: [] });
    const out = await run(tx, { fromProductId: 'p-a', toProductId: 'p-b', lines: [line(null, 9)] });
    expect(out.units).toBe(9);
    expect(m.bucketsForVariants).not.toHaveBeenCalled();
    expect(m.changeVariants).not.toHaveBeenCalled();
    expect(tx.productVariant.updateMany).not.toHaveBeenCalled();
    expect(tx.productVariant.update).not.toHaveBeenCalled();
    expect(m.lockVariants).not.toHaveBeenCalled();
  });
});

describe('a placed store: the move stays inside ONE warehouse, and the colours go through their one writer', () => {
  beforeEach(() => {
    m.returnPlace.mockImplementation(async () => hit('lock:returnPlace', WH));
  });
  const placed = (extra: Partial<World> = {}) => fakeTx({ placeRows: OLD_FULL.map((v) => ({ variantId: v.id, onHand: v.onHand })), ...extra });

  it('the draw and the ledger line carry the warehouse; the target’s batch lands in it', async () => {
    const tx = placed();
    const out = await run(tx, { warehouseId: WH });
    expect(out.warehouseId).toBe(WH);
    expect(m.drawDownStock.mock.calls[0][1]).toMatchObject({ productId: 'p-old', quantity: 5, allowNegative: false, warehouseId: WH, storeId: STORE });
    expect(tx.inventoryMovement.create.mock.calls[0][0].data).toMatchObject({ warehouseId: WH });
    expect(m.receiveStock.mock.calls[0][1]).toMatchObject({ warehouseId: WH });
  });

  it('the free figure is asked for the warehouse too (the batches IN it, never on the road), and the least wins', async () => {
    m.bucketsForVariants.mockImplementation(async (_tx: unknown, p: { sourceWarehouseId?: string; variants: { id: string; onHand: number }[] }) =>
      new Map(p.variants.map((v) => [v.id, { free: p.sourceWarehouseId ? Math.min(v.onHand, 3) : 50 }]))
    );
    const tx = placed();
    const e = await run(tx, { warehouseId: WH, lines: [line('o-nav', 4)] }).catch((x) => x);
    expect(e).toBeInstanceOf(MoveRefused);
    expect(e.details).toMatchObject({ available: 3, wanted: 4 });
    expect(tx.productionBatch.aggregate.mock.calls[0][0].where).toMatchObject({ warehouseId: WH, inTransitTransferId: null, productId: 'p-old' });
    expect(writes()).toEqual([]);
  });

  it('the counts of the colours are one `changeVariants` call: outs and ins, typed as the owner’s move', async () => {
    await run(placed(), { warehouseId: WH, lines: [line('o-nav', 5), line('o-blk', 2)] });
    expect(m.changeVariants).toHaveBeenCalledTimes(1);
    const [, who, changes] = m.changeVariants.mock.calls[0];
    expect(who).toMatchObject({ companyId: COMPANY, storeId: STORE, userId: 'u1', orderId: null, referenceId: baseInput().moveId });
    expect(changes.map((c: { variantId: string; type: string }) => [c.variantId, c.type])).toEqual([
      ['o-nav', VARIANT_MOVE.PRODUCT_MOVE_OUT],
      ['o-blk', VARIANT_MOVE.PRODUCT_MOVE_OUT],
      ['n-nav', VARIANT_MOVE.PRODUCT_MOVE_IN],
      ['n-blk', VARIANT_MOVE.PRODUCT_MOVE_IN],
    ]);
  });

  it('the out-plan takes from the warehouse’s own place and REFUSES when the place holds less — never clipped', async () => {
    await run(placed(), { warehouseId: WH, lines: [line('o-nav', 5)] });
    const out = m.changeVariants.mock.calls[0][2][0];
    const inn = m.changeVariants.mock.calls[0][2][1];
    expect(out.plan([{ id: 'r', warehouseId: WH, onHand: 5 }])).toEqual([{ warehouseId: WH, delta: -5 }]);
    expect(() => out.plan([{ id: 'r', warehouseId: WH, onHand: 4 }])).toThrow(MoveRefused);
    expect(() => out.plan([])).toThrow(MoveRefused);
    expect(() => out.plan([{ id: 'r', warehouseId: 'other', onHand: 99 }])).toThrow(MoveRefused);
    expect(inn.plan([])).toEqual([{ warehouseId: WH, delta: 5 }]);
    expect(m.lockVariants).not.toHaveBeenCalled(); // `changeVariants` takes the one sorted statement itself
  });
});

describe('NOTHING IS WRITTEN when anything is refused', () => {
  const refused = async (over: Partial<MoveInput>, world: World = {}) => {
    const tx = fakeTx(world);
    const e = await run(tx, over).catch((x) => x);
    expect(e).toBeInstanceOf(MoveRefused);
    expect(writes()).toEqual([]);
    expect(tx.inventoryMovement.create).not.toHaveBeenCalled();
    expect(m.drawDownStock).not.toHaveBeenCalled();
    expect(m.receiveStock).not.toHaveBeenCalled();
    expect(m.changeVariants).not.toHaveBeenCalled();
    return e as MoveRefused;
  };

  it('more than the free pieces', async () => {
    m.bucketsForVariants.mockImplementation(async (_tx: unknown, p: { variants: { id: string }[] }) => new Map(p.variants.map((v) => [v.id, { free: 2 }])));
    expect((await refused({ lines: [line('o-nav', 3)] })).code).toBe('NOT_ENOUGH_FREE');
  });

  it('a colour with no counterpart', async () => {
    const e = await refused({ lines: [line('o-gry', 1)] }, { variants: [...OLD_FULL, ...NEW_FULL.filter((v) => v.id !== 'n-gry')] });
    expect(e.code).toBe('NO_COUNTERPART');
  });

  it('a product of another store (not found among the store’s)', async () => {
    expect((await refused({}, { products: [OLD] })).code).toBe('PRODUCT_NOT_FOUND');
  });

  it('a missing or too-short reason is refused BEFORE any lock is taken', async () => {
    for (const reason of ['', '  ', 'ab', 'x'.repeat(301)]) {
      m.calls.length = 0;
      const e = await refused({ reason });
      expect(e.code).toBe('REASON_REQUIRED');
      expect(e.status).toBe(400);
      expect(m.calls).not.toContain('lock:returnPlace');
    }
  });

  it('the same product on both sides is refused BEFORE any lock', async () => {
    const e = await refused({ toProductId: 'p-old' });
    expect(e.code).toBe('SAME_PRODUCT');
    expect(m.calls).not.toContain('lock:returnPlace');
  });

  it('a warehouse refusal (not reached, under a count, stopped…) comes out as itself and nothing is read or written', async () => {
    m.returnPlace.mockRejectedValueOnce(new IntakePlaceRefused('WAREHOUSE_COUNTING', 'المخزن عليه جرد', 409));
    const tx = fakeTx();
    await expect(run(tx, { warehouseId: WH })).rejects.toBeInstanceOf(IntakePlaceRefused);
    expect(tx.product.findMany).not.toHaveBeenCalled();
    expect(writes()).toEqual([]);
  });

  it('batches that hold fewer than the readers promised (a race) are a refusal with its own sentence', async () => {
    m.drawDownStock.mockRejectedValueOnce(new Error('المخزون غير كافٍ لـ«هودي قديم»'));
    const tx = fakeTx();
    const e = await run(tx).catch((x) => x);
    expect(e).toMatchObject({ code: 'NOT_ENOUGH_FREE' });
    m.drawDownStock.mockRejectedValueOnce(new Error('المخزون عم يتغيّر — جرّب كمان مرة'));
    expect(await run(fakeTx()).catch((x) => x)).toMatchObject({ code: 'STOCK_CHANGED' });
    m.drawDownStock.mockRejectedValueOnce(new Error('connection lost'));
    expect(await run(fakeTx()).catch((x) => x)).toMatchObject({ message: 'connection lost' }); // anything else is not disguised
    expect(tx.inventoryMovement.create).not.toHaveBeenCalled();
  });

  it('a draw that took fewer than asked writes no ledger line and opens no batch (the caller’s transaction rolls the draw back)', async () => {
    m.drawDownStock.mockResolvedValueOnce({ taken: 3, short: 2, cost: 30 });
    const tx = fakeTx();
    expect(await run(tx).catch((x) => x)).toMatchObject({ code: 'STOCK_CHANGED' });
    expect(tx.inventoryMovement.create).not.toHaveBeenCalled();
    expect(m.receiveStock).not.toHaveBeenCalled();
  });
});

describe('the cost follows the pieces, rounded once', () => {
  it('3 pieces that cost 100 in all: the target opens at 33.33 a piece, and the answer says the 0.01 that the rounding lost', async () => {
    m.drawDownStock.mockResolvedValueOnce({ taken: 3, short: 0, cost: 100 });
    const out = await run(fakeTx(), { lines: [line('o-nav', 3)] });
    expect(m.receiveStock.mock.calls[0][1]).toMatchObject({ quantity: 3, unitCost: 33.33 });
    expect(out).toMatchObject({ costOut: 100, unitCost: 33.33, costIn: 99.99, roundingGap: 0.01 });
  });

  it('a cost that divides evenly loses nothing', async () => {
    m.drawDownStock.mockResolvedValueOnce({ taken: 4, short: 0, cost: 50 });
    const out = await run(fakeTx(), { lines: [line('o-nav', 4)] });
    expect(out).toMatchObject({ costOut: 50, unitCost: 12.5, costIn: 50, roundingGap: 0 });
  });

  it('at most half a minor unit a piece is ever lost (seeded)', async () => {
    let s = 7;
    const next = () => ((s = (s * 48271) % 2147483647) / 2147483647);
    for (let i = 0; i < 60; i++) {
      const units = 1 + Math.floor(next() * 40);
      const cost = Math.round(next() * 100000) / 100; // 0.00 … 1000.00
      m.drawDownStock.mockResolvedValueOnce({ taken: units, short: 0, cost });
      const out = await run(fakeTx(), { lines: [line('o-nav', units)] });
      expect(out.roundingGap).toBeLessThanOrEqual(units * 0.005 + 1e-9);
      expect(out.costOut).toBeCloseTo(cost, 2);
    }
  });

  it('the country’s own minor unit rules the rounding (three decimals)', async () => {
    m.drawDownStock.mockResolvedValueOnce({ taken: 3, short: 0, cost: 100 });
    const out = await run(fakeTx(), { minorUnit: 3, lines: [line('o-nav', 3)] });
    expect(out).toMatchObject({ unitCost: 33.333, costIn: 99.999, roundingGap: 0.001 });
  });

  it('a zero cost is a zero cost (a free piece stays free — nothing invented)', async () => {
    m.drawDownStock.mockResolvedValueOnce({ taken: 5, short: 0, cost: 0 });
    const out = await run(fakeTx());
    expect(out).toMatchObject({ costOut: 0, unitCost: 0, costIn: 0, roundingGap: 0 });
    expect(m.receiveStock.mock.calls[0][1].unitCost).toBe(0);
  });
});

describe('free is asked AGAIN after the writes — a delivery that committed between the two reads cannot make the move hand over a held piece', () => {
  it('the readers are asked a second time, AFTER the colour writes; nothing is written after the check', async () => {
    const tx = fakeTx();
    await run(tx);
    expect(m.bucketsForProducts).toHaveBeenCalledTimes(2);
    expect(m.bucketsForVariants).toHaveBeenCalledTimes(2);
    const lastWrite = m.calls.lastIndexOf('write:variant-in');
    expect(m.calls.slice(lastWrite + 1).filter((c) => c.startsWith('read:')).length).toBeGreaterThan(0);
    expect(m.calls.slice(lastWrite + 1).some((c) => c.startsWith('write:') || c === 'drawDownStock' || c === 'receiveStock')).toBe(false);
  });

  it('a product that is short once the writes are in (what a delivery took was still held) is refused — STOCK_CHANGED, the transaction rolls back', async () => {
    let n = 0;
    m.bucketsForProducts.mockImplementation(async () => new Map([['p-old', { free: ++n === 1 ? 100 : -2 }]]));
    const e = await run(fakeTx()).catch((x) => x);
    expect(e).toBeInstanceOf(MoveRefused);
    expect(e).toMatchObject({ code: 'STOCK_CHANGED', status: 409 });
  });

  it('…and so is a COLOUR it gave that went below zero', async () => {
    let n = 0;
    m.bucketsForVariants.mockImplementation(async (_tx: unknown, p: { variants: { id: string; onHand: number }[] }) => {
      n += 1;
      return new Map(p.variants.map((v) => [v.id, { free: n >= 2 && v.id === 'o-nav' ? -1 : Math.min(v.onHand, 100) }]));
    });
    expect(await run(fakeTx()).catch((x) => x)).toMatchObject({ code: 'STOCK_CHANGED' });
  });

  it('a bucket the move did NOT take from is never judged — an old negative figure of another colour does not stop a move', async () => {
    m.bucketsForVariants.mockImplementation(async (_tx: unknown, p: { variants: { id: string; onHand: number }[] }) =>
      new Map(p.variants.map((v) => [v.id, { free: v.id === 'o-gry' ? -3 : Math.min(v.onHand, 100) }]))
    );
    expect((await run(fakeTx())).units).toBe(5); // o-nav only
  });

  describe('a placed store: the warehouse’s own figures are judged too', () => {
    const placed = () => fakeTx({ placeRows: OLD_FULL.map((v) => ({ variantId: v.id, onHand: v.onHand })) });
    beforeEach(() => {
      m.returnPlace.mockImplementation(async () => hit('lock:returnPlace', WH));
    });

    it('the product’s free pieces IN the warehouse', async () => {
      let n = 0;
      m.bucketsForProducts.mockImplementation(async (_tx: unknown, p: { sourceWarehouseId?: string }) => {
        n += 1;
        return new Map([['p-old', { free: p.sourceWarehouseId && n > 2 ? -1 : 100 }]]);
      });
      expect(await run(placed(), { warehouseId: WH }).catch((x) => x)).toMatchObject({ code: 'STOCK_CHANGED' });
    });

    it('a colour’s free pieces IN the warehouse', async () => {
      let n = 0;
      m.bucketsForVariants.mockImplementation(async (_tx: unknown, p: { sourceWarehouseId?: string; variants: { id: string; onHand: number }[] }) => {
        n += 1;
        return new Map(p.variants.map((v) => [v.id, { free: p.sourceWarehouseId && n > 2 && v.id === 'o-nav' ? -1 : Math.min(v.onHand, 100) }]));
      });
      expect(await run(placed(), { warehouseId: WH }).catch((x) => x)).toMatchObject({ code: 'STOCK_CHANGED' });
    });
  });
});

describe('the ledger names the returned order only for the pieces that really came out of its batch', () => {
  it('orderTag: all of them, «X من Y», or nothing at all', () => {
    expect(orderTag('10042', 5, 5)).toBe(' (مرتجع الطلب 10042)');
    expect(orderTag('10042', 2, 5)).toBe(' (مرتجع الطلب 10042: 2 من 5)');
    expect(orderTag('10042', 0, 5)).toBe('');
    expect(orderTag(null, 3, 5)).toBe('');
  });
});

describe('the returned order’s own batch gives first, so the cost of the returned piece follows it', () => {
  const RET = { id: 'ret1', quantityRemaining: 2, quantitySold: 0, costPerUnit: 20 };

  it('the RET- batch is drawn first (guarded), the rest comes oldest first; the cost adds the two', async () => {
    const tx = fakeTx({ retBatches: [RET] });
    m.drawDownStock.mockResolvedValueOnce({ taken: 3, short: 0, cost: 30 });
    const out = await run(tx, { orderNumber: ' 10042 ', lines: [line('o-nav', 5)] });
    expect(tx.order.findFirst.mock.calls[0][0].where).toMatchObject({ companyId: COMPANY, storeId: STORE, orderNumber: '10042' });
    expect(tx.productionBatch.findMany.mock.calls[0][0].where.batchNumber).toEqual({ startsWith: 'RET-10042-p-old' }); // the order's number, then the product's first six characters
    // the row's own arithmetic stays true: what leaves `quantityRemaining` is added to `quantitySold`, guarded by the figure that was read
    expect(tx.productionBatch.updateMany).toHaveBeenCalledWith({ where: { id: 'ret1', quantityRemaining: 2 }, data: { quantityRemaining: 0, quantitySold: 2 } });
    expect(m.drawDownStock.mock.calls[0][1]).toMatchObject({ quantity: 3, allowNegative: false });
    expect(out).toMatchObject({ units: 5, fromReturnBatch: 2, costOut: 70, unitCost: 14, costIn: 70, roundingGap: 0 }); // 2×20 + 30
  });

  it('only as many as asked are taken from it', async () => {
    const tx = fakeTx({ retBatches: [{ ...RET, quantityRemaining: 9, quantitySold: 1 }] });
    const out = await run(tx, { orderNumber: '10042', lines: [line('o-nav', 4)] });
    expect(tx.productionBatch.updateMany).toHaveBeenCalledWith({ where: { id: 'ret1', quantityRemaining: 9 }, data: { quantityRemaining: 5, quantitySold: 5 } });
    expect(m.drawDownStock).not.toHaveBeenCalled(); // nothing left to draw
    expect(out).toMatchObject({ fromReturnBatch: 4, costOut: 80, unitCost: 20 });
  });

  it('the ledger lines say «(مرتجع الطلب N: 2 من 5)» when only part came from the batch — and carry the same sentence on both sides', async () => {
    const tx = fakeTx({ retBatches: [RET] });
    m.drawDownStock.mockResolvedValueOnce({ taken: 3, short: 0, cost: 30 });
    await run(tx, { orderNumber: '10042', lines: [line('o-nav', 5)] });
    expect(tx.inventoryMovement.create.mock.calls[0][0].data.reason).toContain('(مرتجع الطلب 10042: 2 من 5)');
    expect(m.receiveStock.mock.calls[0][1].note).toContain('(مرتجع الطلب 10042: 2 من 5)');
    expect(m.receiveStock.mock.calls[0][1].movement.reason).toContain('(مرتجع الطلب 10042: 2 من 5)');
  });

  it('…«(مرتجع الطلب N)» when all of it came from the batch', async () => {
    const tx = fakeTx({ retBatches: [{ ...RET, quantityRemaining: 9 }] });
    await run(tx, { orderNumber: '10042', lines: [line('o-nav', 4)] });
    expect(tx.inventoryMovement.create.mock.calls[0][0].data.reason).toContain('(مرتجع الطلب 10042)');
    expect(tx.inventoryMovement.create.mock.calls[0][0].data.reason).not.toContain(': 4 من 4');
  });

  it('…and NO mention of the order when nothing came out of its batch (a number that gave nothing must not sign the ledger)', async () => {
    const tx = fakeTx({ retBatches: [] }); // the batch is in another warehouse, spent, or another product's
    const out = await run(tx, { orderNumber: '10042', lines: [line('o-nav', 5)] });
    expect(out.fromReturnBatch).toBe(0);
    expect(tx.inventoryMovement.create.mock.calls[0][0].data.reason).not.toContain('مرتجع الطلب');
    expect(m.receiveStock.mock.calls[0][1].note).not.toContain('مرتجع الطلب');
    expect(m.receiveStock.mock.calls[0][1].movement.reason).not.toContain('مرتجع الطلب');
  });

  it('a RET- batch somebody else just spent (the guarded write counts 0) is skipped — the rest comes from the shelf', async () => {
    const tx = fakeTx({ retBatches: [RET] });
    tx.productionBatch.updateMany.mockResolvedValueOnce({ count: 0 });
    const out = await run(tx, { orderNumber: '10042', lines: [line('o-nav', 5)] });
    expect(m.drawDownStock.mock.calls[0][1]).toMatchObject({ quantity: 5 });
    expect(out.fromReturnBatch).toBe(0);
  });

  it('a placed store reads only the batch IN the warehouse of the move', async () => {
    m.returnPlace.mockImplementation(async () => WH);
    const tx = fakeTx({ retBatches: [RET], placeRows: OLD_FULL.map((v) => ({ variantId: v.id, onHand: v.onHand })) });
    await run(tx, { warehouseId: WH, orderNumber: '10042' });
    expect(tx.productionBatch.findMany.mock.calls[0][0].where).toMatchObject({ warehouseId: WH, inTransitTransferId: null, quantityRemaining: { gt: 0 } });
  });

  it('an order that does not exist in this store is refused, and so is one the desk has not received (still «مشحون، راجع»)', async () => {
    const tx1 = fakeTx({ order: null });
    expect(await run(tx1, { orderNumber: '1' }).catch((x) => x)).toMatchObject({ code: 'ORDER_NOT_FOUND', status: 404 });
    const tx2 = fakeTx({ order: { id: 'o', returnReceipt: null } });
    expect(await run(tx2, { orderNumber: '1' }).catch((x) => x)).toMatchObject({ code: 'ORDER_NOT_RECEIVED', status: 409 });
    expect(writes()).toEqual([]);
    expect(tx1.productionBatch.findMany).not.toHaveBeenCalled();
    expect(tx2.productionBatch.findMany).not.toHaveBeenCalled();
  });

  it('with no order named, no order is read and no RET- batch is looked for', async () => {
    const tx = fakeTx();
    await run(tx, { orderNumber: '   ' });
    expect(tx.order.findFirst).not.toHaveBeenCalled();
    expect(tx.productionBatch.findMany).not.toHaveBeenCalled();
  });
});

describe('runMove — its own transaction, and a rehearsal that writes nothing', () => {
  /** A fake client whose `$transaction` behaves like Prisma's: the callback's throw rolls back and is rethrown. */
  const client = (tx: FakeTx) => {
    const rolledBack: string[] = [];
    return {
      rolledBack,
      $transaction: vi.fn(async (cb: (t: never) => Promise<unknown>, options?: unknown) => {
        void options;
        try {
          return await cb(tx as never);
        } catch (e) {
          rolledBack.push((e as Error).message);
          throw e;
        }
      }),
    };
  };

  it('a real move returns what moved, `dryRun: false`, and holds the long transaction options', async () => {
    const c = client(fakeTx());
    const out = await runMove(c as never, baseInput());
    expect(out).toMatchObject({ dryRun: false, units: 5 });
    expect(c.$transaction.mock.calls[0][1]).toEqual({ timeout: 30_000, maxWait: 10_000 });
    expect(c.rolledBack).toEqual([]);
  });

  it('the transaction opens by planning every statement with its own values and without JIT — the page reader’s two settings, BEFORE the lock and every read', async () => {
    const tx = fakeTx();
    await runMove(client(tx) as never, baseInput());
    expect(m.calls.slice(0, 2)).toEqual(['settings', 'lock:returnPlace']); // the very first statement; then the lock; reads come after
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    const [strings, ...values] = tx.$queryRaw.mock.calls[0] as unknown as [string[], ...string[]];
    expect(strings.join('?')).toBe("SELECT set_config('plan_cache_mode', ?, true), set_config('jit', ?, true)"); // local to the transaction (`true`)
    expect(values).toEqual([PLAN_CACHE_MODE, JIT_MODE]);
    expect([PLAN_CACHE_MODE, JIT_MODE]).toEqual(['force_custom_plan', 'off']); // the values the page's own door was measured with
  });

  it('a rehearsal carries the WHOLE move out — the very writes — and rolls them back, answering `dryRun: true`', async () => {
    const tx = fakeTx();
    const c = client(tx);
    const out = await runMove(c as never, baseInput(), { dryRun: true });
    expect(out).toMatchObject({ dryRun: true, units: 5, costOut: 50, unitCost: 10 });
    expect(writes()).toEqual(['drawDownStock', 'write:movement-out', 'receiveStock', 'write:variant-out', 'write:variant-in']); // it did the work…
    expect(c.rolledBack).toEqual(['rollback']); // …and the transaction was told to undo it
  });

  it('a rehearsal is refused exactly like the real move (the same code decides)', async () => {
    const c = client(fakeTx());
    await expect(runMove(c as never, baseInput({ lines: [line('o-gry', 999)] }), { dryRun: true })).rejects.toMatchObject({ code: 'NOT_ENOUGH_FREE' });
  });

  it('an unexpected crash is not swallowed by the rehearsal', async () => {
    m.receiveStock.mockRejectedValueOnce(new Error('disk full'));
    await expect(runMove(client(fakeTx()) as never, baseInput(), { dryRun: true })).rejects.toThrow('disk full');
  });
});

describe('the batch number the target opens', () => {
  it('is `MOV-` and 12 hex characters of the move’s id — 48 bits, since a batch number is unique per company', () => {
    expect(movBatchNumber('0f1e2d3c-4b5a-4968-8776-655443322110')).toBe('MOV-0f1e2d3c4b5a');
    expect(movBatchNumber(randomUUID())).toMatch(/^MOV-[0-9a-f]{12}$/);
  });
  it('differs for two moves that share the first 8 characters of their id (the 32-bit twin the old number could meet)', () => {
    expect(movBatchNumber('0f1e2d3c-1111-4111-8111-111111111111')).not.toBe(movBatchNumber('0f1e2d3c-2222-4222-8222-222222222222'));
  });
});

describe('readMovePreview — the preview reads like a page does: one read-only snapshot, every statement planned with its own values', () => {
  const previewClient = (tx: unknown) => ({
    $transaction: vi.fn(async (cb: (t: never) => Promise<unknown>, options?: unknown) => {
      void options;
      return cb(tx as never);
    }),
  });
  const snapshotTx = (w: World = {}) => ({ ...fakeTx(w), $executeRawUnsafe: vi.fn<(sql: string) => Promise<number>>(async () => hit('snapshot', 0)) });
  const ask = { companyId: COMPANY, storeId: STORE, fromProductId: 'p-old', toProductId: 'p-new', placeId: null };

  it('opens with the snapshot statement, then the planner settings, and only then reads — the same reads the move makes', async () => {
    const tx = snapshotTx();
    const state = await readMovePreview(previewClient(tx) as never, ask);
    expect(m.calls.slice(0, 2)).toEqual(['snapshot', 'settings']);
    expect(tx.$executeRawUnsafe).toHaveBeenCalledWith(SNAPSHOT_START);
    expect(SNAPSHOT_START).toBe('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const [strings, ...values] = tx.$queryRaw.mock.calls[0] as unknown as [string[], ...string[]];
    expect(strings.join('?')).toBe("SELECT set_config('statement_timeout', ?, true), set_config('plan_cache_mode', ?, true), set_config('jit', ?, true)");
    expect(values).toEqual([STATEMENT_TIMEOUT, PLAN_CACHE_MODE, JIT_MODE]);
    expect(state.from.id).toBe('p-old');
    expect(state.frees.productStore).toBe(100);
    expect(m.calls.filter((c) => c.startsWith('read:')).length).toBeGreaterThan(0);
  });

  it('takes no lock and writes nothing: the move alone locks the products', async () => {
    await readMovePreview(previewClient(snapshotTx()) as never, ask);
    expect(m.returnPlace).not.toHaveBeenCalled();
    expect(writes()).toEqual([]);
    expect(m.calls).not.toContain('lock:returnPlace');
  });

  it('waits no longer than the page-reader’s ceiling, and holds that ceiling as a constant', async () => {
    const c = previewClient(snapshotTx());
    await readMovePreview(c as never, ask);
    expect(c.$transaction.mock.calls[0][1]).toEqual(PREVIEW_READ);
    expect(PREVIEW_READ).toEqual({ timeout: 8_000, maxWait: 2_000 });
    expect(STATEMENT_TIMEOUT).toBe('4s'); // no statement longer than that inside it
  });

  it('a refusal of the reads travels out as itself (a missing product is the move’s own 404)', async () => {
    await expect(readMovePreview(previewClient(snapshotTx({ products: [OLD] })) as never, ask)).rejects.toMatchObject({ code: 'PRODUCT_NOT_FOUND', status: 404 });
  });
});
