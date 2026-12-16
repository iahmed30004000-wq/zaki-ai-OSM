import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * GET /api/ops/returns/pieces (the owner, 16/12) — THE DOOR OF THE RECEIVE DIALOG, NOW WITH THE STOCK OF THE RECEIVING PLACE.
 *
 *   · the returns desk's own key (`ops.returns`), the session's store: another store's order is not found;
 *   · a placed store: the warehouse the dialog names — or, named nothing at all, the one the parcel left from (the receipt's own
 *     fallback); named EMPTY (none chosen yet): the lines and no figures; a warehouse of another country or stopped is not found,
 *     one the person does not reach is refused — the very list the dialog's picker offers;
 *   · a store that is not placed: its one shelf, whatever is named;
 *   · the figures are read once, for the products coming back, and the colours only of the lines the desk inspects.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

const S = vi.hoisted(() => ({
  keys: new Set<string>(),
  orders: [] as Any[],
  placed: true,
  own: [] as Any[],
  reached: new Set<string>(),
  lines: [] as Any[],
  stockAsks: [] as Any[],
  lineReads: 0,
}));

vi.mock('@/lib/db', () => ({
  db: {
    order: {
      findFirst: async ({ where }: Any) => S.orders.find((o) => o.id === where.id && o.companyId === where.companyId && o.storeId === where.storeId) ?? null,
    },
  },
}));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1', country: { minorUnit: 2 } }),
}));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => {
    if (!S.keys.has(k)) throw new Error(`Forbidden: missing required permission ${k}`);
    return {};
  },
  can: (_u: unknown, k: string) => S.keys.has(k),
}));
vi.mock('@/lib/piece-correction/desk', async (orig) => ({
  ...(await orig<typeof import('@/lib/piece-correction/desk')>()),
  deskPieceLines: async (_c: unknown, p: Any) => {
    S.lineReads++;
    return new Map([[p.orders[0].id, S.lines]]);
  },
  // the hoodie has two colours (the switch off), the oil none
  deskColourSettings: async () =>
    new Map([
      ['pOil', { on: false, successorId: null, colours: 0 }],
      ['pHoodie', { on: false, successorId: null, colours: 2 }],
    ]),
}));
vi.mock('@/lib/warehouse-intake', () => ({ storeIsPlaced: async () => S.placed }));
vi.mock('@/lib/warehouses', () => ({
  warehousesOfStore: async () => S.own,
  warehousesReachedBy: async (_u: unknown, _c: string, ws: Any[]) => ws.filter((w) => S.reached.has(w.id)),
}));
vi.mock('@/lib/returns-desk-stock', () => ({
  readDeskStock: async (_c: unknown, p: Any) => {
    S.stockAsks.push(p);
    return { warehouseId: p.warehouseId, products: { pOil: { all: 9, reserved: 2, free: 7 } }, variants: {} };
  },
}));

import { GET } from './route';

const ORDER = {
  id: 'o1', companyId: 'c1', storeId: 's1', sourceWarehouseId: 'w1',
  items: [
    { id: 'i1', productId: 'pOil', productName: 'زيت', quantity: 2, freeQuantity: 0, deliveredQty: null },
    { id: 'i2', productId: 'pHoodie', productName: 'هودي', quantity: 2, freeQuantity: 0, deliveredQty: null },
    // a line the customer kept: nothing of it comes back, so its product is not asked about
    { id: 'i3', productId: 'pKept', productName: 'مكتمل', quantity: 1, freeQuantity: 0, deliveredQty: 1 },
  ],
  addOns: [{ id: 'a1', productId: 'pGift', quantity: 1 }],
};
const call = async (qs: string) => {
  const res = await GET(new Request(`http://x/api/ops/returns/pieces?${qs}`));
  return { status: res.status, body: await res.json() };
};

beforeEach(() => {
  S.keys = new Set(['ops.returns', 'inventory.view']);
  S.orders = [ORDER, { ...ORDER, id: 'o-other', storeId: 's2' }];
  S.placed = true;
  S.own = [{ id: 'w1', name: 'الرئيسي', countryId: 'k1' }, { id: 'w2', name: 'الفرع', countryId: 'k1' }];
  S.reached = new Set(['w1', 'w2']);
  S.lines = [{ orderItemId: 'i2', productName: 'هودي', units: 2, recorded: [], combinations: [], successorName: null, required: false }];
  S.stockAsks = [];
  S.lineReads = 0;
});

describe('who may ask, and about which order', () => {
  it('without the returns desk\'s key: refused, nothing read', async () => {
    S.keys = new Set();
    const r = await call('orderId=o1&warehouseId=w1');
    expect(r.status).toBe(403);
    expect(S.stockAsks).toEqual([]);
  });
  it('an order of another store is not found', async () => {
    const r = await call('orderId=o-other&warehouseId=w1');
    expect(r.status).toBe(404);
    expect(S.stockAsks).toEqual([]);
  });
});

describe('the receiving place', () => {
  it('the warehouse named: its figures, for the products coming back, and the colours only of the inspected lines', async () => {
    const r = await call('orderId=o1&warehouseId=w2');
    expect(r.status).toBe(200);
    // the kept line's product is not asked about, nor the add-on (it stays with what the customer kept — `addOnUnitsBack`)
    expect(S.stockAsks).toEqual([{ companyId: 'c1', storeId: 's1', warehouseId: 'w2', productIds: ['pOil', 'pHoodie'], colourProductIds: ['pHoodie'] }]);
    expect(r.body.stock).toMatchObject({ warehouseId: 'w2', products: { pOil: { all: 9, reserved: 2, free: 7 } } });
    expect(r.body.lineProducts).toEqual({ i1: 'pOil', i2: 'pHoodie', i3: 'pKept', a1: 'pGift' });
    expect(r.body.lines).toHaveLength(1);
  });
  it('an add-on that comes back is asked about with the lines', async () => {
    S.orders = [{ ...ORDER, items: ORDER.items.filter((i) => i.id !== 'i3') }];
    await call('orderId=o1&warehouseId=w1');
    expect(S.stockAsks[0].productIds).toEqual(['pOil', 'pHoodie', 'pGift']);
  });
  it('named nothing: the warehouse it left from, as the receipt itself falls back', async () => {
    await call('orderId=o1');
    expect(S.stockAsks.map((a) => a.warehouseId)).toEqual(['w1']);
  });
  it('named empty (none chosen yet): the lines, and no figures', async () => {
    const r = await call('orderId=o1&warehouseId=');
    expect(r.status).toBe(200);
    expect(r.body.stock).toBeNull();
    expect(r.body.lines).toHaveLength(1);
    expect(S.stockAsks).toEqual([]);
  });
  it('a warehouse the person does not reach is refused; one that is not the store\'s is not found — nothing read', async () => {
    S.reached = new Set(['w1']);
    expect((await call('orderId=o1&warehouseId=w2')).status).toBe(403);
    expect((await call('orderId=o1&warehouseId=w-elsewhere')).status).toBe(404);
    expect(S.stockAsks).toEqual([]);
  });
  it('the fallback (the warehouse it left from) stopped or out of reach: the lines, and no figures — never a refusal', async () => {
    S.reached = new Set(['w2']);
    const unreached = await call('orderId=o1');
    expect([unreached.status, unreached.body.stock, unreached.body.lines.length]).toEqual([200, null, 1]);
    S.own = [{ id: 'w2', name: 'الفرع', countryId: 'k1' }];
    const stopped = await call('orderId=o1');
    expect([stopped.status, stopped.body.stock, stopped.body.lines.length]).toEqual([200, null, 1]);
    expect(S.stockAsks).toEqual([]);
  });
  it('a store that is not placed: its one shelf, whatever is named', async () => {
    S.placed = false;
    await call('orderId=o1&warehouseId=w2');
    expect(S.stockAsks.map((a) => a.warehouseId)).toEqual([null]);
  });
});

describe('who sees the figures, and the two reads of the dialog', () => {
  it('without «عرض المخزون» (`inventory.view`): the lines, no figures, and the flag that says why', async () => {
    S.keys = new Set(['ops.returns']);
    const r = await call('orderId=o1&warehouseId=w1');
    expect(r.status).toBe(200);
    expect(r.body.stock).toBeNull();
    expect(r.body.stockHidden).toBe(true);
    expect(r.body.lines).toHaveLength(1);
    expect(S.stockAsks).toEqual([]);
  });
  it('`stock=0` (the dialog opens): the lines only, no figures read', async () => {
    const r = await call('orderId=o1&stock=0');
    expect(r.body.lines).toHaveLength(1);
    expect(r.body.stock).toBeNull();
    expect(S.stockAsks).toEqual([]);
  });
  it('`stockOnly=1` (a place is named): the figures only — no line is read, the colours by the same rule', async () => {
    const r = await call('orderId=o1&stockOnly=1&warehouseId=w2');
    expect(r.body).not.toHaveProperty('lines');
    expect(S.lineReads).toBe(0);
    expect(S.stockAsks).toEqual([{ companyId: 'c1', storeId: 's1', warehouseId: 'w2', productIds: ['pOil', 'pHoodie'], colourProductIds: ['pHoodie'] }]);
  });
});
