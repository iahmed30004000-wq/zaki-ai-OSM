/**
 * AN EARLIER ORDER MOVES THE COUNTER WHEN IT ENDS, AND THE HOUR CATCHES WHAT THE SHADOW LEFT — `counter-orders.ts`, `counter-prep.ts`, `counter-catchup.ts` on a real PostgreSQL.
 *
 * Needs a scratch database (`BASELINE_TEST_DATABASE_URL` or `ERP_OUTBOX_TEST_DATABASE_URL`, localhost, name starting `scratch_`), migrations applied. Skipped otherwise.
 *
 *   · the fault as it was: the first fill wrote one sum per row; an order already on the road is delivered and the counter keeps its units;
 *   · «مطفي» → «جهّز العدّاد»: the drifted row is put right, every order's units are written in its own name, the orders do not change, the ERP is told nothing; a second press writes nothing;
 *   · then «مراقبة»: those orders are delivered, partly delivered, returned sound, lost, moved to another warehouse and cancelled — and the counters equal the shelves after each;
 *   · a close of more orders than the shadow mirrors in one press, and a delivery it never saw: the catch-up settles them, twice does nothing, and a difference no order explains stays.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const URL_ = vi.hoisted(() => {
  const url = process.env.BASELINE_TEST_DATABASE_URL || process.env.ERP_OUTBOX_TEST_DATABASE_URL;
  if (url) process.env.DATABASE_URL = url; // `src/lib/db` reads it at import
  return url;
});

import { PrismaClient, type Prisma } from '@prisma/client';
import { applyBackfill, planBackfill, readBackfillFacts } from '../../src/lib/erp/backfill';
import { catchUpCountry } from '../../src/lib/erp/counter-catchup';
import { forgetShadowGate, setCounterMode } from '../../src/lib/erp/counter-mode';
import { prepareCounter, previewCounterPrep } from '../../src/lib/erp/counter-prep';
import { counterPreparedKey } from '../../src/lib/erp/counter-prepared';
import { shadowReturn } from '../../src/lib/erp/shadow-return';
import { shadowShelfAll, TX_MAX_WRITES } from '../../src/lib/erp/shadow-shelf';
import { compareShadowCountry } from '../../src/lib/erp/stock-watch';
import { compareCountersJob } from '../../src/lib/jobs/definitions/compare-counters';
import { releaseOrderLines, reserveOrderLines } from '../../src/lib/reservation';
import { consumeOrderStock, restoreOrderStock, takeOffUnreturned } from '../../src/lib/stock-consumption';

const scratch = (() => {
  if (!URL_) return false;
  const u = new URL(URL_);
  return ['localhost', '127.0.0.1'].includes(u.hostname) && decodeURIComponent(u.pathname.slice(1)).startsWith('scratch_');
})();
if (URL_ && !scratch) throw new Error('the test database must be on localhost with a name starting scratch_');

describe.skipIf(!scratch)('on a scratch PostgreSQL', () => {
  const db = new PrismaClient({ datasourceUrl: URL_ });
  const tag = randomUUID().slice(0, 8);
  const id = {} as Record<string, string>;
  const A = `item-a-${tag}`;
  const V = `item-v-${tag}`;
  let n = 0;
  interface Made { orderId: string; itemId: string }
  const o = {} as Record<string, Made>;

  const counter = async (w: string, item: string, v = '') => {
    const c = await db.stockCounter.findUnique({ where: { companyId_warehouseId_itemKey_variantKey: { companyId: id.company, warehouseId: w, itemKey: item, variantKey: v } } });
    return c && { available: c.available, reserved: c.reserved, shipped: c.shipped };
  };
  const compare = async () => {
    const r = await compareShadowCountry(db, { companyId: id.company, countryId: id.country });
    expect(r.problems).toBe(0);
    return r.differences;
  };
  const openOf = async (orderId: string) => {
    const [r] = await db.$queryRaw<{ reserved: number; shipped: number }[]>`SELECT COALESCE(SUM("d_reserved"), 0)::int AS reserved, COALESCE(SUM("d_shipped"), 0)::int AS shipped FROM "stock_counter_events" WHERE "order_id" = ${orderId}`;
    return r;
  };
  const staged = () => db.erpOutboxPending.count({ where: { companyId: id.company } });
  const events = () => db.stockCounterEvent.count({ where: { companyId: id.company } });
  const catchUp = () => catchUpCountry(db, { companyId: id.company, countryId: id.country });
  const diffCodes = async () => (await db.auditLog.findMany({ where: { companyId: id.company, action: 'SHADOW_DIFF' } })).map((a) => (JSON.parse(a.newData ?? '{}') as { code: string; error?: string }));

  const SHIPPED = { shippingStatus: 'SHIPPED', shippedAt: new Date() };
  async function order(lines: { productId: string; qty: number; variants?: [string, number][]; delivered?: number }[], over: Record<string, unknown> = {}, reserved = true): Promise<Made> {
    const k = ++n;
    const customer = await db.customer.create({ data: { companyId: id.company, storeId: id.store, fullName: `x-${tag}-${k}`, phone: `0${tag}${k}`, rawPhone: `0${tag}${k}`, address: 'x', city: 'x', country: 'ZZ', totalOrders: 1 } });
    const made = await db.order.create({
      data: {
        companyId: id.company, countryId: id.country, storeId: id.store, orderNumber: `CO-${tag}-${k}`, merchantRef: `CO-${tag}-${k}`, regionId: id.region, customerId: customer.id,
        productId: lines[0].productId, quantity: lines[0].qty, sellingPrice: 20, shippingCost: 0, totalAmount: 20 * lines[0].qty, currency: 'USD', estimatedCostOfGoods: 3, source: 'Manual',
        status: 'CONFIRMED', confirmationStatus: 'CONFIRMED', shippingStatus: 'READY_FOR_SHIPPING', ...over,
      },
    });
    let itemId = '';
    for (const l of lines) {
      const item = await db.orderItem.create({ data: { companyId: id.company, orderId: made.id, productId: l.productId, productName: 'سطر', quantity: l.qty, reservedQty: reserved ? l.qty : 0, deliveredQty: l.delivered ?? null, unitPrice: 20, lineTotal: 20 * l.qty, variantSummary: l.variants ? 'خيارات' : null } });
      itemId ||= item.id;
      for (const [variantId, quantity] of l.variants ?? []) await db.orderItemVariant.create({ data: { companyId: id.company, orderId: made.id, orderItemId: item.id, productId: l.productId, variantId, label: 'خيار', quantity } });
    }
    return { orderId: made.id, itemId };
  }

  /** What the delivery doors do: the state, then the books. */
  const deliver = (m: Made, kept?: number) =>
    db.$transaction(async (tx) => {
      if (kept !== undefined) await tx.orderItem.update({ where: { id: m.itemId }, data: { deliveredQty: kept } });
      await tx.order.update({ where: { id: m.orderId }, data: { shippingStatus: kept === undefined ? 'DELIVERED' : 'PARTIALLY_DELIVERED', deliveredAt: new Date() } });
      await consumeOrderStock(tx, { orderId: m.orderId, companyId: id.company });
    });
  /** What the returns desk does (`receiveReturn`), its stock half. */
  const desk = (m: Made, c: { sound: number; damaged?: number; missing?: number }) =>
    db.$transaction(async (tx) => {
      const { sound, damaged = 0, missing = 0 } = c;
      await tx.returnReceipt.create({ data: { companyId: id.company, orderId: m.orderId, expectedQty: sound + damaged + missing, receivedQty: sound, damagedQty: damaged, missingQty: missing, inspectedById: id.user, stockRestored: true } });
      await restoreOrderStock(tx, { orderId: m.orderId, companyId: id.company, receivedQty: sound, damagedQty: damaged, userId: id.user, warehouseId: id.W1 });
      await takeOffUnreturned(tx, { orderId: m.orderId, companyId: id.company, receivedQty: sound, damagedQty: damaged, missingQty: missing, userId: id.user, warehouseId: id.W1 });
      await shadowReturn(tx, m.orderId, { sound, receiverWarehouseId: id.W1 });
      await tx.orderItem.updateMany({ where: { orderId: m.orderId, reservedQty: { gt: 0 } }, data: { reservedQty: 0 } });
      await tx.order.update({ where: { id: m.orderId }, data: { shippingStatus: 'RETURNED' } });
    });
  /** What the write-off door does: nothing came back. */
  const writeOff = (m: Made) =>
    db.$transaction(async (tx) => {
      await consumeOrderStock(tx, { orderId: m.orderId, companyId: id.company });
      await tx.returnReceipt.create({ data: { companyId: id.company, orderId: m.orderId, expectedQty: 1, receivedQty: 0, missingQty: 1, inspectedById: id.user } });
      await shadowReturn(tx, m.orderId, { sound: 0 });
      await tx.order.update({ where: { id: m.orderId }, data: { shippingStatus: 'RETURNED' } });
    });
  /** The switch as it is stored, without voiding the preparation: a stretch of time the shadow did not see. */
  const rawMode = async (mode: 'OFF' | 'SHADOW') => {
    await db.systemSetting.upsert({ where: { key: `erp.counter.mode:${id.country}` }, create: { key: `erp.counter.mode:${id.country}`, value: JSON.stringify({ mode }) }, update: { value: JSON.stringify({ mode }) } });
    forgetShadowGate();
  };

  beforeAll(async () => {
    const company = await db.company.create({ data: { name: `CO-${tag}` } });
    id.company = company.id;
    id.user = (await db.user.create({ data: { companyId: company.id, email: `co-${tag}@x.test`, name: 'المالك', passwordHash: 'x', role: 'COMPANY_ADMIN' } })).id;
    id.country = (await db.country.create({ data: { companyId: company.id, code: 'ZZ', name: 'بلد الاختبار', currencyCode: 'USD' } })).id;
    id.region = (await db.region.create({ data: { countryId: id.country, name: 'منطقة' } })).id;
    id.store = (await db.store.create({ data: { companyId: company.id, countryId: id.country, name: `متجر ${tag}`, slug: `co-${tag}` } })).id;
    id.W1 = (await db.warehouse.create({ data: { companyId: company.id, countryId: id.country, name: `مخزن أ ${tag}` } })).id;
    id.W2 = (await db.warehouse.create({ data: { companyId: company.id, countryId: id.country, name: `مخزن ب ${tag}` } })).id;
    for (const [w, p] of [[id.W1, 1], [id.W2, 2]] as const) await db.storeWarehouseLink.create({ data: { companyId: company.id, storeId: id.store, warehouseId: w, priority: p } });
    await db.warehousePlacement.create({ data: { companyId: company.id, storeId: id.store, countedByName: 'اختبار', countedAt: new Date(), recordedById: id.user, oldStockWarehouseId: id.W1, oldStockMovedAt: new Date() } });
    const product = (name: string, item: string) => db.product.create({ data: { companyId: company.id, storeId: id.store, name, sku: `CO-${name}-${tag}`, basePrice: 20, status: 'ACTIVE', erpItemId: item } });
    id.A = (await product('أ', A)).id;
    id.V = (await product('خيارات', V)).id;
    const batch = (productId: string, qty: number, warehouseId: string) => db.productionBatch.create({ data: { companyId: company.id, storeId: id.store, productId, batchNumber: `CO-${++n}-${tag}`, quantityProduced: qty, quantityRemaining: qty, costPerUnit: 3, warehouseId } });
    await batch(id.A, 200, id.W1);
    await batch(id.A, 20, id.W2);
    await batch(id.V, 20, id.W1);
    for (const v of ['v1', 'v2']) {
      id[v] = (await db.productVariant.create({ data: { companyId: company.id, productId: id.V, optionValues: `["${v}"]`, label: v, onHand: 10, erpVariantId: `e${v}-${tag}` } })).id;
      await db.productVariantStock.create({ data: { companyId: company.id, variantId: id[v], warehouseId: id.W1, onHand: 10 } });
    }
    await db.systemSetting.create({ data: { key: `erp.link:${company.id}`, value: '{"on":true}' } });

    // orders of the time before the counters
    const out = { ...SHIPPED, sourceWarehouseId: id.W1 };
    o.delivered = await order([{ productId: id.A, qty: 2 }], out);
    o.drifted = await order([{ productId: id.A, qty: 3 }], out);
    o.partial = await order([{ productId: id.A, qty: 3 }], out);
    o.lost = await order([{ productId: id.A, qty: 1 }], out);
    o.sound = await order([{ productId: id.V, qty: 2, variants: [[id.v1, 1], [id.v2, 1]] }], out);
    o.waiting = await order([{ productId: id.A, qty: 2 }]); // confirmed, in the building, no warehouse named
    o.cancelled = await order([{ productId: id.A, qty: 4 }]);
    o.half = await order([{ productId: id.A, qty: 3 }], out); // partly delivered before the counters, the refused units still with the courier
    await deliver(o.half, 1);
  });

  afterAll(async () => {
    await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('ALTER TABLE "stock_counter_events" DISABLE TRIGGER stock_counter_events_no_delete');
      await tx.$executeRaw`DELETE FROM "stock_counter_events" WHERE "company_id" = ${id.company}`;
      await tx.$executeRawUnsafe('ALTER TABLE "stock_counter_events" ENABLE TRIGGER stock_counter_events_no_delete');
    });
    await db.stockCounter.deleteMany({ where: { companyId: id.company } });
    await db.erpOutboxPending.deleteMany({ where: { companyId: id.company } });
    await db.systemSetting.deleteMany({ where: { key: { in: [counterPreparedKey(id.country), `erp.counter.mode:${id.country}`, `erp.counter.watch:${id.country}`, `erp.link:${id.company}`] } } });
    forgetShadowGate();
    await db.$disconnect();
  });

  it('the fault: after a fill of sums an earlier order is delivered and the counter keeps its units; a country prepared that way is left alone by the catch-up', async () => {
    await db.$transaction(async (tx) => applyBackfill(tx, id.company, `old-${tag}`, planBackfill(await readBackfillFacts(tx, { companyId: id.company, countryId: id.country }))));
    await db.systemSetting.create({ data: { key: counterPreparedKey(id.country), value: JSON.stringify({ at: new Date().toISOString(), byId: id.user, run: `old-${tag}`, written: 3, alreadyThere: 0, caughtUp: 0, holding: 7, rows: 3 }) } });
    await setCounterMode(id.country, 'SHADOW', id.user);
    expect(await compare()).toEqual([]);

    await deliver(o.drifted);
    const d = await compare();
    expect(d).toHaveLength(1);
    expect(d[0].counter!.shipped - d[0].plan!.shipped).toBe(3);
    expect(await catchUp()).toEqual({ behind: 0, settled: 0 });
  });

  it('«جهّز العدّاد» puts the row right and writes every order in its own name; the orders do not change and the ERP is told nothing', async () => {
    await setCounterMode(id.country, 'OFF', id.user);
    const preview = await previewCounterPrep(id.company, id.country);
    if (!preview.ok) throw new Error(preview.error);
    expect(preview.preview).toMatchObject({ canPrepare: true, write: { newRows: 0, differing: 1 } });
    expect(preview.preview.corrections).toHaveLength(1);
    const [orders, told] = [await db.order.findMany({ where: { companyId: id.company }, orderBy: { id: 'asc' } }), await staged()];

    const r = await prepareCounter(id.company, id.user, id.country);
    if (!r.ok) throw new Error(`${r.code}: ${r.error} ${JSON.stringify((r as { problems?: string[] }).problems ?? [])}`);
    // 7 orders: six that hold stock and the one whose refused units are on their way back. Its two units are new to the row, so the A row is put right once.
    expect(r.result).toMatchObject({ already: false, written: 0, corrected: 1, caughtUp: 7, holding: 6 });
    expect(await compare()).toEqual([]);
    expect(await openOf(o.delivered.orderId)).toEqual({ reserved: 0, shipped: 2 });
    expect(await openOf(o.waiting.orderId)).toEqual({ reserved: 2, shipped: 0 });
    expect(await openOf(o.half.orderId)).toEqual({ reserved: 0, shipped: 2 });
    expect(await openOf(o.drifted.orderId)).toEqual({ reserved: 0, shipped: 0 });
    expect(await counter(id.W1, V, `ev1-${tag}`)).toEqual({ available: 9, reserved: 0, shipped: 1 });
    expect((await db.orderItem.findUniqueOrThrow({ where: { id: o.waiting.itemId } })).reservedWarehouseId).toBe(id.W1);
    expect(await db.order.findMany({ where: { companyId: id.company }, orderBy: { id: 'asc' } })).toEqual(orders);
    expect(await staged()).toBe(told);

    const wrote = await events();
    const again = await prepareCounter(id.company, id.user, id.country);
    expect(again).toMatchObject({ ok: true, result: { already: true, written: 0, corrected: 0, caughtUp: 0 } });
    expect(await events()).toBe(wrote);
  });

  it('then every earlier order moves the counter when it ends, and the ERP hears it', async () => {
    await setCounterMode(id.country, 'SHADOW', id.user);
    const told = await staged();
    await deliver(o.delivered);
    expect(await compare()).toEqual([]);
    expect(await staged()).toBeGreaterThan(told);
    await deliver(o.partial, 1); // two refused, still with the courier: no difference while the return is open
    expect(await openOf(o.partial.orderId)).toEqual({ reserved: 0, shipped: 2 });
    expect(await compare()).toEqual([]);
    await desk(o.partial, { sound: 2 });
    expect(await compare()).toEqual([]);
    await desk(o.half, { sound: 1, damaged: 1 }); // refused before the counters were prepared
    expect(await compare()).toEqual([]);
    await db.order.update({ where: { id: o.sound.orderId }, data: { shippingStatus: 'RETURN_REQUESTED' } });
    await desk(o.sound, { sound: 2 });
    expect(await counter(id.W1, V, `ev1-${tag}`)).toEqual({ available: 10, reserved: 0, shipped: 0 });
    await db.order.update({ where: { id: o.lost.orderId }, data: { shippingStatus: 'RETURN_REQUESTED' } });
    await writeOff(o.lost);
    expect(await compare()).toEqual([]);
    await db.$transaction((tx) => releaseOrderLines(tx, o.cancelled.orderId));
    expect(await openOf(o.cancelled.orderId)).toEqual({ reserved: 0, shipped: 0 });
    expect(await compare()).toEqual([]);
  });

  it('an order reserved on one warehouse and shipped from another follows its shipment', async () => {
    await db.order.update({ where: { id: o.waiting.orderId }, data: { sourceWarehouseId: id.W2 } });
    expect((await compare()).length).toBe(2);
    // the hourly job itself: it settles the order before it judges the country, and says so
    const job = await compareCountersJob.run({ now: new Date() } as never);
    expect(job.detail).toContain('لحّقنا 1 طلب');
    const watch = await db.systemSetting.findUnique({ where: { key: `erp.counter.watch:${id.country}` } });
    expect(JSON.parse(watch!.value)).toMatchObject({ differences: 0 });
    expect(await compare()).toEqual([]);
    expect(await counter(id.W2, A)).toEqual({ available: 18, reserved: 2, shipped: 0 });
    expect((await db.orderItem.findUniqueOrThrow({ where: { id: o.waiting.itemId } })).reservedWarehouseId).toBe(id.W2);
    // taken off the trolley: the shelves forget the place, the counter keeps the one it was told
    await db.order.update({ where: { id: o.waiting.orderId }, data: { sourceWarehouseId: null } });
    expect(await compare()).toEqual([]);
  });

  it('a close of more orders than one press mirrors, a delivery and a cancel the shadow never saw: settled, once; what no order explains stays', async () => {
    const many: Made[] = [];
    for (let i = 0; i < TX_MAX_WRITES + 6; i++) many.push(await order([{ productId: id.A, qty: 1 }], { sourceWarehouseId: id.W1 }, false));
    for (const m of many) await db.$transaction((tx) => reserveOrderLines(tx, m.orderId, { allowNegativeStock: false }));
    expect(await compare()).toEqual([]);
    await db.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.order.updateMany({ where: { id: { in: many.map((m) => m.orderId) } }, data: SHIPPED });
      await shadowShelfAll(tx, many.map((m) => m.orderId), 30_000);
    }, { timeout: 60_000 });
    expect((await diffCodes()).some((d) => d.error === 'BUDGET')).toBe(true);
    expect(await compare()).toHaveLength(1);

    // two the press mirrored and two it left behind: each pair ends, one delivered and one back on the shelf
    const open = await Promise.all(many.map((m) => openOf(m.orderId)));
    const mirrored = many.filter((_, k) => open[k].shipped === 1);
    const left = many.filter((_, k) => open[k].reserved === 1);
    expect([mirrored.length, left.length]).toEqual([TX_MAX_WRITES, 6]);

    await rawMode('OFF'); // the shadow sees none of what follows
    for (const m of [mirrored[0], left[0]]) await deliver(m);
    const unseen = await order([{ productId: id.A, qty: 2 }], {}, false);
    await db.$transaction((tx) => reserveOrderLines(tx, unseen.orderId, { allowNegativeStock: false }));
    for (const m of [mirrored[1], left[1]]) {
      await db.order.update({ where: { id: m.orderId }, data: { shippingStatus: 'RETURN_REQUESTED' } });
      await desk(m, { sound: 1 });
    }
    await rawMode('SHADOW');

    const first = await catchUp();
    expect(first).toEqual({ behind: 9, settled: 9 }); // the six left behind, the two mirrored ones that ended, and the one never reserved
    expect(await compare()).toEqual([]);
    for (const m of [mirrored[0], mirrored[1], left[0], left[1]]) expect(await openOf(m.orderId)).toEqual({ reserved: 0, shipped: 0 });
    expect(await openOf(unseen.orderId)).toEqual({ reserved: 2, shipped: 0 });
    const wrote = await events();
    expect(await catchUp()).toEqual({ behind: 0, settled: 0 });
    expect(await events()).toBe(wrote);

    // stock that moved behind the counters' back is no order's doing: it stays a difference
    await db.productionBatch.create({ data: { companyId: id.company, storeId: id.store, productId: id.A, batchNumber: `CO-behind-${tag}`, quantityProduced: 5, quantityRemaining: 5, costPerUnit: 3, warehouseId: id.W1 } });
    expect(await catchUp()).toEqual({ behind: 0, settled: 0 });
    expect(await compare()).toHaveLength(1);
  }, 120_000);
});
