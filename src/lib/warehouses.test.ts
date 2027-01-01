import { describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * WAREHOUSES — the reach rule, the stop list, and the promise that this
 * request is INERT for stock.
 */

vi.mock('@/lib/db', () => ({ db: {} }));

import { reachesWarehouse, reachesWarehouseByFacts, stopRefusalAr, storeIsPlaced, warehousesReachedBy, warehouseStopBlockers, type WarehouseReachFacts } from './warehouses';

const base: WarehouseReachFacts = {
  seesAll: false,
  countryOpen: true,
  countryAssigned: true,
  hasStoreGrants: false,
  storesInCountry: 0,
  keeperOf: [],
};
const reach = (over: Partial<WarehouseReachFacts>, id = 'w1') => reachesWarehouseByFacts({ ...base, ...over }, id);

describe('who reaches a warehouse', () => {
  it('somebody assigned the country, with no keeper rows: every warehouse of it', () => {
    expect(reach({})).toBe(true);
  });

  it('NEGATIVE: the country not assigned', () => {
    expect(reach({ countryAssigned: false })).toBe(false);
  });

  it('NEGATIVE: the country stopped — even for the owner', () => {
    expect(reach({ countryOpen: false })).toBe(false);
    expect(reach({ countryOpen: false, seesAll: true })).toBe(false);
  });

  it('the owner / geo.manage: every warehouse of an open country, keeper rows or not, assigned or not', () => {
    expect(reach({ seesAll: true, countryAssigned: false, keeperOf: ['w9'] })).toBe(true);
  });

  it('a keeper reaches the warehouses she keeps, and NEGATIVE: not their siblings', () => {
    expect(reach({ keeperOf: ['w1'] }, 'w1')).toBe(true);
    expect(reach({ keeperOf: ['w1'] }, 'w2')).toBe(false);
  });

  it('NEGATIVE: a keeper row elsewhere confines her here too (no rows HERE is not «everything here»)', () => {
    expect(reach({ keeperOf: ['w-other-country'] }, 'w1')).toBe(false);
  });

  it('NEGATIVE: a keeper who lost her country loses the warehouse, though the row stays', () => {
    expect(reach({ keeperOf: ['w1'], countryAssigned: false }, 'w1')).toBe(false);
  });

  it('NEGATIVE: somebody confined to named stores reaches only countries one of them is in', () => {
    expect(reach({ hasStoreGrants: true, storesInCountry: 0 })).toBe(false);
    expect(reach({ hasStoreGrants: true, storesInCountry: 1 })).toBe(true);
  });
});

describe('another company’s warehouse is never reached — answered before anything is read', () => {
  const me = { id: 'u1', role: 'SUPER_ADMIN', status: 'ACTIVE', companyId: 'c1' } as never;
  const foreign = { id: 'w9', companyId: 'c2', countryId: 'k9' };

  it('one warehouse of another company: no — even for the owner', async () => {
    expect(await reachesWarehouse(me, 'c1', foreign)).toBe(false);
  });

  it('a list of another company’s warehouses: empty', async () => {
    expect(await warehousesReachedBy(me, 'c1', [foreign])).toEqual([]);
  });
});

/*
 * 19/11, W1a: this answered «no» for every store by construction (old: `storeIsPlaced('any-store') === false` with no
 * read). The placement table exists now, so the answer is the row's: still «no» for every store without one — which is
 * every store until somebody places it — and «yes» only for the store whose row it is.
 */
describe('a store is not placed until its placement exists', () => {
  const client = (rows: { storeId: string }[]) => {
    const findUnique = vi.fn(async ({ where }: { where: { storeId: string } }) => (rows.some((r) => r.storeId === where.storeId) ? { id: 'p1' } : null));
    return { client: { warehousePlacement: { findUnique } } as never, findUnique };
  };

  it('storeIsPlaced answers no for a store with no placement row — every store behaves as before', async () => {
    expect(await storeIsPlaced('any-store', client([]).client)).toBe(false);
  });

  it('NEGATIVE: another store’s placement does not place this one', async () => {
    expect(await storeIsPlaced('s1', client([{ storeId: 's2' }]).client)).toBe(false);
  });

  it('yes once its own row exists — asked by the store, nothing else', async () => {
    const { client: c, findUnique } = client([{ storeId: 's1' }]);
    expect(await storeIsPlaced('s1', c)).toBe(true);
    expect(findUnique).toHaveBeenCalledWith({ where: { storeId: 's1' }, select: { id: true } });
  });
});

/*
 * warehousesOfStore — its first caller is the placement door (W1a). W0a's review noted two things untested: the company
 * scope, and whether a stopped warehouse is offered. Both pinned here against the query it really sends.
 */
describe('the warehouses a store may place its goods in', () => {
  it('NEGATIVE: a store of another company finds none — and no warehouse is asked for', async () => {
    const { db } = await import('./db');
    const findFirst = vi.fn(async () => null);
    const findMany = vi.fn(async () => [{ id: 'w1' }]);
    Object.assign(db as object, { store: { findFirst }, warehouse: { findMany } });
    const { warehousesOfStore } = await import('./warehouses');
    expect(await warehousesOfStore('c1', 'store-of-c2')).toEqual([]);
    expect(findFirst).toHaveBeenCalledWith({ where: { id: 'store-of-c2', companyId: 'c1' }, select: { countryId: true } });
    expect(findMany).not.toHaveBeenCalled();
  });

  it('only the RUNNING warehouses of the store’s own country and company (NEGATIVE: a stopped one is not offered)', async () => {
    const { db } = await import('./db');
    const findMany = vi.fn(async () => []);
    Object.assign(db as object, { store: { findFirst: async () => ({ countryId: 'k1' }) }, warehouse: { findMany } });
    const { warehousesOfStore } = await import('./warehouses');
    await warehousesOfStore('c1', 's1');
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { companyId: 'c1', countryId: 'k1', isActive: true } }));
  });
});

describe('why a warehouse may not stop', () => {
  // 20/11 (W3a): the client answers the open-transfer question too (old: only `productionBatch.count`); 0 open = today.
  // 20/11 (W6a): …and the pending-exit question (old: batches + transfers); 0 pending = the answer before W6a.
  // 21/11 (W5a): …and the open-count question (old: batches + transfers + exits); 0 open sheets = the answer before W5a.
  const client = (n: number, open = 0, pending = 0, counting = 0) => {
    const count = vi.fn().mockResolvedValue(n);
    const transfers = vi.fn().mockResolvedValue(open);
    const exits = vi.fn().mockResolvedValue(pending);
    const sheets = vi.fn().mockResolvedValue(counting);
    return {
      client: { productionBatch: { count }, stockTransfer: { count: transfers }, stockExit: { count: exits }, stockCount: { count: sheets } } as never,
      count,
      transfers,
      exits,
      sheets,
    };
  };

  it('NEGATIVE (W5a): an open count sheet on it is a blocker — being counted or waiting for its second hand', async () => {
    const { client: c, sheets } = client(0, 0, 0, 1);
    expect(await warehouseStopBlockers(c, 'c1', 'w1')).toEqual([{ code: 'OPEN_COUNT', count: 1, ar: expect.stringContaining('جرد') }]);
    // THIS company, THIS warehouse, only a sheet OPEN or SUBMITTED (an approved or voided one holds nothing).
    expect(sheets).toHaveBeenCalledWith({ where: { companyId: 'c1', warehouseId: 'w1', status: { in: ['OPEN', 'SUBMITTED'] } } });
  });

  it('NEGATIVE (W6a): a pending exit from it is a blocker — its units are held for an approval in this warehouse', async () => {
    const { client: c, exits } = client(0, 0, 1);
    expect(await warehouseStopBlockers(c, 'c1', 'w1')).toEqual([{ code: 'PENDING_EXIT', count: 1, ar: expect.stringContaining('إخراج') }]);
    // THIS company, THIS warehouse, only the PENDING ones (an approved or rejected exit holds nothing).
    expect(exits).toHaveBeenCalledWith({ where: { companyId: 'c1', warehouseId: 'w1', status: 'PENDING' } });
  });

  it('NEGATIVE (W3a): an open transfer from or to it is a blocker — units on the road have no warehouse', async () => {
    const { client: c, transfers } = client(0, 2);
    expect(await warehouseStopBlockers(c, 'c1', 'w1')).toEqual([{ code: 'OPEN_TRANSFER', count: 2, ar: expect.stringContaining('نقل مفتوح') }]);
    expect(transfers).toHaveBeenCalledWith({
      where: {
        companyId: 'c1',
        OR: [{ fromWarehouseId: 'w1' }, { toWarehouseId: 'w1' }],
        // 20/11 (W7b): a transfer to another country AWAITING the owner holds its units too, so it keeps the warehouse
        // running (was: SENT and the unapproved difference only).
        AND: [{ OR: [{ status: 'AWAITING_APPROVAL' }, { status: 'SENT' }, { status: 'RECEIVED_WITH_DIFFERENCE', differenceApprovedAt: null }] }],
      },
    });
  });

  it('asks for batches of THIS company and THIS warehouse with any units, positive or owed', async () => {
    const { client: c, count } = client(0);
    expect(await warehouseStopBlockers(c, 'c1', 'w1')).toEqual([]);
    expect(count).toHaveBeenCalledWith({ where: { companyId: 'c1', warehouseId: 'w1', quantityRemaining: { not: 0 } } });
  });

  it('NEGATIVE: a batch with units is a blocker, said in Arabic', async () => {
    const blockers = await warehouseStopBlockers(client(3).client, 'c1', 'w1');
    expect(blockers).toEqual([{ code: 'HOLDS_UNITS', count: 3, ar: expect.stringContaining('3') }]);
    expect(stopRefusalAr(blockers)).toMatch(/^ما بينوقف هالمخزن/);
  });
});

/**
 * THIS REQUEST IS INERT FOR STOCK.
 *
 * The new columns (a batch's place, its move counters, a movement's place, a
 * shipment's warehouse, an order's source) exist but NO stock door reads or
 * writes them yet. This list is every production file allowed to name them;
 * each later request of the warehouse plan adds its own files here, in the
 * same pull request that makes them read — so a stock door can never start
 * reading a place without the change being visible in review.
 */
describe('nothing outside the warehouse doors names the new columns', () => {
  const ROOT = process.cwd();
  const ALLOWED = new Set([
    'src/lib/warehouses.ts',
    'src/app/api/geo/warehouses/route.ts',
    'src/app/api/geo/warehouses/[id]/route.ts',
    'src/app/api/geo/warehouses/[id]/keepers/route.ts',
    // 19/11, W1a (the opening placement): the split primitive, the placement, its two doors and their shared helper; the
    // cost fix that carries a run's corrected cost to the rows split from it; the store-removal list that counts the
    // placement row.
    'src/lib/batch-split.ts',
    'src/lib/warehouse-placement.ts',
    'src/lib/placement-door.ts',
    'src/app/api/inventory/placement/route.ts',
    'src/app/api/inventory/placement/preview/route.ts',
    'src/app/api/production/[id]/route.ts',
    'src/lib/geo-removal.ts',
    // 19/11, W1a review: the money readers cost a run and the rows split from it as one layer (`batch-family.ts`), and the
    // draw-down writes a row only while it still holds what was read.
    'src/lib/batch-family.ts',
    'src/lib/receiving.ts',
    'src/lib/product-cost.ts',
    // 19/11, W2a (receiving and production name a warehouse): the intake rule, the two doors that put units in, the
    // opening count that refuses a placed store, and the stop door's lock against a receipt.
    'src/lib/warehouse-intake.ts',
    'src/app/api/inventory/route.ts',
    'src/app/api/production/route.ts',
    // 19/11, W1b (the placement sheet): the screen of the placement doors above. It reads no column; it writes the door's
    // own body field `counts[].warehouseId` (W1a's `countsSchema`), which this sweep cannot tell from a column by its name.
    'src/components/inventory/PlacementSheet.tsx',
    // 20/11, W8a (a combination's count per warehouse): the one writer and its ledger, the draw-down and the restock that
    // hand a placed store's pieces to it (the draw reads the order's source warehouse), and the variants door's count.
    'src/lib/variant-stock.ts',
    // 7/12 (piece-level return correction): moving a combination's count and the successor step read a placed store's
    // source warehouse through the one count mover, and the return desk's correction writes through it.
    'src/lib/piece-correction/changes.ts',
    'src/lib/piece-correction/return-pieces.ts',
    'src/lib/piece-correction/stock.ts',
    'src/lib/product-variants.ts',
    'src/app/api/products/[id]/variants/route.ts',
    // 19/11, W2c (the stock screens show places): the balances and the ledger read where units are; the runs list and the
    // product page fold a split row into its run; the receive dialog sends the receive door's own `warehouseId` field.
    'src/app/api/inventory/movements/route.ts',
    'src/app/api/products/[id]/route.ts',
    'src/components/inventory/ReceiveDialog.tsx',
    'src/components/screens/InventoryBalancesScreen.tsx',
    'src/lib/batch-grade.ts',
    'src/lib/stock-places.ts',
    // 27/11: the swap names its sale as the swapped box's warehouse before it is counted out.
    'src/lib/parcel-swap.ts',
    // 27/11 («كل إشي قديم من قدسيا»): the per-warehouse figures and their read door, the one press that gives the old
    // stock its warehouse with its door and sheet, and the two stock readers that fall back to that warehouse.
    'src/lib/warehouse-figures.ts',
    'src/lib/old-stock-home.ts',
    'src/app/api/inventory/old-stock/route.ts',
    'src/app/api/inventory/shelf/route.ts',
    'src/components/inventory/OldStockHome.tsx',
    'src/components/inventory/WarehouseTable.tsx',
    'src/components/inventory/ShelfFigures.tsx',
    'src/components/inventory/the-old-stock-press.test.tsx',
    // 20/11, W3a (the transfer inside one store): the transfer lib and its door helper, the four doors (send + list,
    // receive, cancel, difference), and the kind file that holds the stop door's «open transfer» question.
    'src/lib/stock-transfers.ts',
    'src/lib/stock-transfer-door.ts',
    'src/lib/stock-transfer-kind.ts',
    'src/app/api/inventory/transfers/route.ts',
    'src/app/api/inventory/transfers/[id]/receive/route.ts',
    'src/app/api/inventory/transfers/[id]/cancel/route.ts',
    'src/app/api/inventory/transfers/[id]/difference/route.ts',
    // 20/11, W6a (goods out of a warehouse for good): the exit lib, its door helper and its three doors (request + list,
    // approve, reject). They name the exit's own `warehouseId` and draw from it (`receiving.drawDownStock`).
    'src/lib/stock-exits.ts',
    'src/lib/stock-exit-door.ts',
    'src/app/api/inventory/exits/route.ts',
    'src/app/api/inventory/exits/[id]/approve/route.ts',
    'src/app/api/inventory/exits/[id]/reject/route.ts',
    // 20/11, W3b (the «نقل البضاعة» screen): the screen of the four transfer doors above. It reads no column; it hands
    // `stock-transfer-kind.readStockTransfer` the end's own field `warehouseId` (`StockTransferEnd`) to say the kind before
    // the press, which this sweep cannot tell from a column by its name.
    'src/components/screens/StockTransfersScreen.tsx',
    // 20/11, W6b (the «إخراج بضاعة» screen and its month): the screen sends the request door's own body field `warehouseId`
    // (W6a's `requestSchema`); the month's report reads each approved exit's `warehouseId` and its warehouse's NAME only
    // (`db.warehouse.findMany` — id and name), to say where the units left from. Neither reads a stock column.
    'src/components/screens/StockExitsScreen.tsx',
    'src/lib/stock-exit-report.ts',
    // 20/11, W4a (a shipment is made in ONE warehouse): the shipment's place and the warehouse's shelf for the blocks; the
    // two doors that open a trolley and the preparation list that may be asked per warehouse; the two «off the trolley»
    // column lists that drop the order's source; the doors that put an order on an existing trolley (assign to a batch,
    // move to another courier's trolley before the handover) so a trolley never mixes warehouses.
    'src/lib/shipment-warehouse.ts',
    'src/lib/shipment-cancel.ts',
    'src/app/api/ops/shipments/route.ts',
    'src/app/api/shipping-batches/route.ts',
    'src/app/api/ops/preparation/route.ts',
    'src/app/api/orders/[id]/shipping/route.ts',
    'src/app/api/ops/tracking/transfer/route.ts',
    // 20/11, W4c (the shipping screens by warehouse): «إنشاء شحنة» sends the warehouse the press leaves from (`warehouseId`),
    // for a placed store only — the body W4a's door asks for.
    'src/components/screens/ShipmentsNewScreen.tsx',
    // 20/11, W4d (the order says where it left from): READ ONLY — the name lookup, and the three doors that read the
    // order's `sourceWarehouseId` to send the warehouse's name (order window, tracking row, returns desk). None writes it.
    'src/lib/order-source-warehouse.ts',
    'src/app/api/orders/[id]/route.ts',
    'src/app/api/ops/tracking/route.ts',
    'src/app/api/ops/returns/route.ts',
    // 20/11, W3c («بالطريق» where it matters): the notice of a sent transfer reads the two ends' names and the
    // destination's keeper rows (`userWarehouseAccess`) to tell the keepers who may receive — no stock column, no unit.
    'src/lib/stock-transfer-alerts.ts',
    // 20/11, W8b (combinations in the stock documents): the module that moves a combination's pieces with a transfer, an
    // exit and the opening placement — it reads a combination's place in a warehouse (`warehouseId`) and on a road.
    'src/lib/variant-lines.ts',
    // 20/11, W8c (the combination grid in the stock screens): READ ONLY — it reads the variants door's own answer
    // (`places[].warehouseId`, W8a) to print one combination's shelf figure in the form's source warehouse. No column, no write.
    'src/components/inventory/CombinationBoxes.tsx',
    // 20/12 (a receipt names its colours): the pieces land on the batch's own warehouse, handed to the one count mover.
    'src/lib/receive-variants.ts',
    'src/lib/count-variants.ts',
    // The same request: the rows of the receive window, READ ONLY, per warehouse this person reaches.
    'src/app/api/inventory/receive-options/route.ts',
    // 20/11, W4b (the delivery takes the units from the order's warehouse — the owner's word on the cost point): the one
    // function every delivery door shares reads the order's `sourceWarehouseId`, hands it to the draw as `prefer` and
    // writes it on the SALE line; the warehouse names of a «فرق مكان» come from `order-source-warehouse.ts`.
    'src/lib/stock-consumption.ts',
    // 20/11, W2b (returns and the quick count name a warehouse — the owner's decision 4): the receipt reads the order's
    // `sourceWarehouseId` (the desk's default receiver) and whether its store has a `warehousePlacement`; the receive-all
    // door sends one `warehouseId` for the press; the quick count of one warehouse reads its rows and the orders that
    // left it (`warehouse-count.ts`); the two screens send the warehouse the person picked.
    'src/lib/return-receipt.ts',
    // 13/12 (matching fix 4): the correction of a received return writes its reversing movements into the SAME warehouse each receipt line landed in, and
    // asks the returns desk's own `mayUse` rule for it — it never picks a warehouse.
    'src/lib/return-receipt-correction.ts',
    'src/app/api/ops/returns/receive-all/route.ts',
    'src/lib/warehouse-count.ts',
    'src/components/screens/ReturnsScreen.tsx',
    // 21/11, W5a (the count against the keeper): the count lib (a sheet names its warehouse; the expected figure is
    // `warehouse-count.expectedInWarehouse`; a combination's expected reads its place in the warehouse and the orders that
    // left it), its door helper, its five doors, and the freeze (a sheet's `warehouseId` that every stock door asks about).
    'src/lib/stock-counts.ts',
    'src/lib/stock-count-freeze.ts',
    'src/lib/stock-count-door.ts',
    'src/app/api/inventory/counts/route.ts',
    'src/app/api/inventory/counts/[id]/route.ts',
    'src/app/api/inventory/counts/[id]/submit/route.ts',
    'src/app/api/inventory/counts/[id]/approve/route.ts',
    'src/app/api/inventory/counts/[id]/void/route.ts',
    // 21/11, W5b (the «الجرد» screen and «كشف عهدة الأمين»): the screen sends the open door's own body field `warehouseId`
    // (W5a's `openSchema`) and the statement's `?warehouseId=`; the statement door reads that one warehouse (id, country,
    // name) to ask the count doors' reach rule; the statement reads the approved sheets OF that warehouse (their
    // `warehouseId` filter) and its keepers' names (`userWarehouseAccess`). None reads or writes a stock column.
    'src/components/screens/StockCountsScreen.tsx',
    'src/app/api/inventory/counts/statement/route.ts',
    'src/lib/keeper-statement.ts',
    // 22/11, F1 (the owner's «صلحها»: a placed store works from its screens): the choices a screen offers (the store's
    // running warehouses this person reaches, and the one she keeps — `userWarehouseAccess`), and the two screens that send
    // the doors' own body field `warehouseId` (production run, a combination's count). None reads or writes a stock column.
    'src/lib/placed-warehouse-choices.ts',
    'src/components/screens/ManufacturingScreen.tsx',
    'src/components/products/ProductVariants.tsx',
    // 25/11, F10 («من أي مخزن طلع المرتجع»): the returns desk's filter reads `sourceWarehouseId` as a `where` — a placed
    // store only, read only. It reads or writes no stock column.
    'src/lib/returns-warehouse-filter.ts',
    // 4/12, Zaki Command's door: its stock block reads a batch's `splitFromBatchId` for ONE thing — `countRuns`, the inventory screen's own
    // «how many production runs» (the split rows are one run) — read only, as `api/inventory/route.ts` does. No placement, no write.
    'src/lib/v1/command-money.ts',
    // 11/12, S21 («صورة الأرقام قبل التشغيل»): the ERP baseline and its comparison READ stock per warehouse (batch places, `sourceWarehouseId` of the
    // holding orders) to print a picture before «الإدارة العامة» is switched on. Read only by the database itself (`SET TRANSACTION … READ ONLY`,
    // proven by its own test); no placement, no write, no customer column.
    'scripts/erp/baseline.ts',
    'scripts/erp/compare.ts',
    // 11/12, S24 (the stock counters): the counter's door, its one writer and the backfill name `warehouse_id` / `warehouseId` as the KEY of a counter row
    // (the mirror of an ERP warehouse); the backfill also READS batch places and `sourceWarehouseId` to write today's shelves as counter rows — read only, no batch
    // or order column is ever written (`backfill-counters.test.ts` scans it), no placement.
    'src/app/api/v1/erp/counters/route.ts',
    'src/lib/erp/counters-page.ts',
    'src/lib/erp/backfill.ts',
    'src/lib/erp/backfill-report.ts',
    // 29/12, STK-48 (prepare a country's counters): reads which warehouses the company has (id, name, country) and the counter rows by `warehouseId`, to compare the
    // counters with the shelves and name a difference's warehouse. Read only: it writes through the backfill and the shelf follower, never a batch place or an order column.
    'src/lib/erp/counter-prep.ts',
    'src/lib/stock-counter.ts',
    // 11/12, S25 (the ERP's write doors): `stock/apply` names `warehouse_id` as the key of a counter row and asks which warehouses the company has; the mirror creates and renames
    // warehouses (name, active, `erp_managed_at`) and checks a warehouse's country; the warehouse links name which warehouses a store draws from. None reads or writes a batch place,
    // a placement or an order column.
    'src/lib/erp/apply-ops.ts',
    'src/lib/erp/links.ts',
    'src/lib/erp/mirror.ts',
    // 11/12, S26b (the shadow writers): they choose the warehouse a hold goes to (02 §3.4, from the store's links and the counters) and name it on the order line
    // (`reservedWarehouseId`, S24); a hold made before the counters existed is released from the store's old-stock home (the placement's `oldStockWarehouseId`, read only).
    // No batch place and no order's `sourceWarehouseId` is read or written.
    'src/lib/erp/shadow.ts',
    'src/lib/erp/shadow-warehouse.ts',
    // 11/12, S26c-2: the shelf follower reads the warehouse of the counter row a line's events name (`warehouse_id` of `stock_counter_events`) to move its units between reserved and shipped there; nothing else.
    'src/lib/erp/shadow-shelf.ts',
    // 11/12, S26c-3a: the delivery follower reads the warehouse of the counter row a line's events name, to take the delivered units from the row that holds them.
    'src/lib/erp/shadow-deliver.ts',
    // 11/12, S26c-3b: the return follower reads the warehouse of the counter row a line's events name, to take the returned units from the row they left and put the sound ones on the receiving one.
    'src/lib/erp/shadow-return.ts',
    // …and its pure arithmetic (`shadow-return-plan.ts`), which only passes those row names through to the counter steps.
    'src/lib/erp/shadow-return-plan.ts',
    'src/lib/erp/shadow-return-plan.test.ts',
    // 11/12, S26c: the watch reads which warehouses belong to a country, to keep only that country's rows of the comparison. Read only.
    'src/lib/erp/stock-watch.ts',
    // 1/1, the earlier orders on the counters: the row each order line is counted on — the order's `sourceWarehouseId`, else the shadow's own `reservedWarehouseId`, else the placement's home (the plan's rule, `placeOfHold`) —
    // and the warehouse its counter events name. It writes `reserved_warehouse_id` (S24) and nothing else of an order.
    'src/lib/erp/counter-orders.ts',
    // …and the hourly catch-up: which warehouse a RETURN line of ONE order names, so that the sound pieces go up on the shelf that took them. Read only.
    'src/lib/erp/counter-catchup.ts',
    // 13/12, مخزون «مشحون» (PR-1, the readers): the buckets are asked per warehouse by the order's `sourceWarehouseId` — `reservation.ts` narrows `holdingWhere` to the orders of one warehouse (`handedHoldingWhere`, `reservedForProducts`),
    // and `stock-buckets.ts` hands that same filter to the readers it combines. The readers READ ONLY: no write, no placement, no batch column.
    // The kit script is the one that writes — scratch rows, on the throwaway database only (`the-verification-kit-never-leaves-the-scratch-database.test.ts` holds it there) — and it reads the same column back.
    'src/lib/reservation.ts',
    'src/lib/stock-buckets.ts',
    // …and «مسلَّم» (what a delivery took) per warehouse: `deliveredUnitsByProduct` takes the same optional `sourceWarehouseId`; left out, its question is exactly what it was — the same `where`, pinned by `product-sold.test.ts`.
    'src/lib/product-sold.ts',
    'scripts/verify-on-postgres/stock-buckets.mjs',
    // 13/12, مخزون «مشحون» (PR-2, the first-day report): it prints the buckets per warehouse, so it reads a batch's place (`warehouseId`, `inTransitTransferId`), the colour cards' per-warehouse rows and the holding
    // orders' `sourceWarehouseId` (through `handedHoldingWhere`) — INSIDE one `SET TRANSACTION … READ ONLY` the database itself enforces; its own test (`scripts/stock/buckets-report.test.ts`) scans the source for any write verb, any
    // `include`, any customer column and any `client.` use but the one transaction. No placement, no write, no customer column.
    'scripts/stock/buckets-report.ts',
    // 13/12, F-48 / A-063: the balances screen's batch figures are asked of the database instead of made out of every row (`inventory-batch-figures.ts`). It READS ONLY, and the columns it names are the ones the old
    // `include: { batches }` already read in `api/inventory/route.ts` (`splitFromBatchId` to name a run, `warehouseId`/`inTransitTransferId` for «أين الوحدات»). The kit script compares it with that old read on the throwaway database.
    'src/lib/inventory-batch-figures.ts',
    'scripts/verify-on-postgres/inventory-batches.mjs',
    // 14/12, مخزون «مشحون» (PR-7, the owner's move of FREE pieces between two products): a move names ONE warehouse of a placed store. The door takes it as its own body field / query (`warehouseId`, `?warehouse=`) and the
    // dialog sends the one the person picked; the writer asks the free pieces IN that warehouse of the buckets readers (`sourceWarehouseId`, as PR-1 added), draws only that warehouse's batches that are not on a road
    // (`warehouseId`, `inTransitTransferId: null` — a piece on a road is never moved), opens the target's batch in the same warehouse, and moves the colours' counts through `changeVariants` (the placed stock's own door);
    // the warehouse itself is checked by `returnPlace` (the person's reach, the country, the count freeze). The kit script writes scratch rows (a placement, two warehouses, batches, place rows) on the throwaway database only.
    // No placement and no order column is written by the product.
    'src/lib/piece-correction/product-move.ts',
    'src/app/api/products/[id]/move-pieces/route.ts',
    'src/components/products/MovePiecesDialog.tsx',
    'scripts/verify-on-postgres/product-move.mjs',
    // 13/12, مخزون «مشحون» (PR-4, the colour card says what is on the shelf): `variant-shelf.ts` reads a combination's per-warehouse rows (`ProductVariantStock.warehouseId`, through `variantPlaces`) and asks `offShelfOfVariants`
    // for the pieces that left the shelf of ONE warehouse (the order's `sourceWarehouseId`, passed down — the very question the count sheet asks); its door `variants/stock/route.ts` only hands it the warehouses this person
    // reaches (`placedWarehouseChoices`) and names `warehouseId` in a comment of its answer's shape. Both are read only, in one `REPEATABLE READ READ ONLY` transaction (their own tests scan the source for any write verb).
    'src/lib/variant-shelf.ts',
    'src/app/api/products/[id]/variants/stock/route.ts',
    // …and its kit script, which writes ITS OWN scratch rows (a fixture store with warehouses, batches, per-warehouse colour rows and orders that name a source warehouse) on the throwaway database only, and reads the same columns back; it deletes them at the end.
    'scripts/verify-on-postgres/colour-count.mjs',
    // 16/12, «استلام مرتجع» shows the stock of the place the receipt writes to: `returns-desk-stock.ts` reads ONE warehouse's own batches and colour rows (`warehouseId`, `inTransitTransferId: null` — never the
    // road) and hands the buckets readers that warehouse as `sourceWarehouseId`, the very inputs `product-move.ts › readMoveState` gives them, in one `REPEATABLE READ READ ONLY` transaction; its door
    // (`returns/pieces/route.ts`) falls back to the order's `sourceWarehouseId` as the receipt does and checks a named warehouse against the person's reach; the dialog's half (`ReturnPieces.tsx`) only names
    // the `warehouseId` of the figures it was given and of the query it asks. Read only: nothing here writes a placement, a batch's place or an order column.
    'src/lib/returns-desk-stock.ts',
    'src/app/api/ops/returns/pieces/route.ts',
    'src/components/screens/ReturnPieces.tsx',
  ]);
  // …and the shadow files name none of the OTHER warehouse columns they could be mistaken for reading (a batch's place, its move counters, an order's source warehouse).
  it('the shadow writers read no batch place and no order source warehouse (S26b)', () => {
    for (const f of ['src/lib/erp/shadow.ts', 'src/lib/erp/shadow-warehouse.ts']) {
      expect(readFileSync(join(ROOT, f), 'utf8'), f).not.toMatch(/sourceWarehouseId|quantityMovedIn|quantityMovedOut|splitFromBatchId|inTransitTransferId/);
    }
  });
  // 19/11, W1a: WIDENED, never loosened — to the RELATION names as well (a door could read a batch's place through
  // `include: { warehouse: true }` or walk `splits` without naming one column) and to the placement table.
  const NEW_NAMES =
    /\b(warehouseId|sourceWarehouseId|quantityMovedIn|quantityMovedOut|splitFromBatchId|inTransitTransferId|userWarehouseAccess|warehousePlacement|warehouse_id|quantity_moved_in|quantity_moved_out|split_from_batch_id|in_transit_transfer_id|warehouse_placements|splitFrom|sourcedOrders)\b|\b(db|tx)\.warehouse\.|\b(warehouse|warehouses|splits|keepers)\s*:\s*(\{|true)/;

  function files(dir: string): string[] {
    const out: string[] = [];
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) out.push(...files(p));
      else if (/\.(ts|tsx|mjs)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
    }
    return out;
  }

  it('the sweep finds the warehouse doors themselves (it is looking at a real tree)', () => {
    const named = files(join(ROOT, 'src')).map((p) => relative(ROOT, p).split(sep).join('/')).filter((r) => NEW_NAMES.test(readFileSync(join(ROOT, r), 'utf8')));
    expect(named).toContain('src/lib/warehouses.ts');
  });

  it('and no other file of src/ or scripts/ names them', () => {
    const offenders = [...files(join(ROOT, 'src')), ...files(join(ROOT, 'scripts'))]
      .map((p) => relative(ROOT, p).split(sep).join('/'))
      .filter((r) => !ALLOWED.has(r) && NEW_NAMES.test(readFileSync(join(ROOT, r), 'utf8')));
    expect(offenders, 'بابٌ يقرأ أعمدة المخازن قبل أن يُبنى طلبُه').toEqual([]);
  });

  it('and the warehouse module touches no money: no wallet, expense or profit import', () => {
    const src = readFileSync(join(ROOT, 'src/lib/warehouses.ts'), 'utf8');
    const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(imports.filter((i) => /wallet|expense|profit|financ|commission|settlement/i.test(i))).toEqual([]);
  });
});
