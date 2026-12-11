/**
 * THE PARCEL REACHED THE CUSTOMER, S26c-3a — `shadowDeliver` (`src/lib/erp/shadow-deliver.ts`), called by `consumeOrderStock`, on a real PostgreSQL.
 *
 * Needs a scratch database (`BASELINE_TEST_DATABASE_URL` or `ERP_OUTBOX_TEST_DATABASE_URL`, localhost, name starting `scratch_`), migrations applied. Skipped otherwise.
 *
 *   · a delivered parcel leaves `shipped` (DELIVER); a partial delivery takes only the delivered units and the refused ones stay shipped; asked twice, it moves once;
 *   · a parcel that was never labelled is SHIPPED first (the shelf follower), so DELIVER is not a fall-back; if the shelf facts were not even set, the fall-back is said once (`DELIVERED_NOT_SHIPPED`);
 *   · an order the counter never held, a country that is OFF: nothing; the same call through the legacy `consumeOrderStock`.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { applyCounterOp } from '../../src/lib/stock-counter';
import { releaseOrderLines, reserveOrderLines } from '../../src/lib/reservation';
import { shadowDeliver } from '../../src/lib/erp/shadow-deliver';
import { shadowShelf } from '../../src/lib/erp/shadow-shelf';
import { consumeOrderStock } from '../../src/lib/stock-consumption';

const URL_ = process.env.BASELINE_TEST_DATABASE_URL || process.env.ERP_OUTBOX_TEST_DATABASE_URL;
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
  let n = 0;

  const counter = (w: string, item: string, v = '') => db.stockCounter.findUnique({ where: { companyId_warehouseId_itemKey_variantKey: { companyId: id.company, warehouseId: w, itemKey: item, variantKey: v } } });
  const events = (orderId: string) => db.stockCounterEvent.findMany({ where: { orderId }, orderBy: { seq: 'asc' } });
  const diffs = async (orderId: string) => (await db.auditLog.findMany({ where: { entity: 'Order', entityId: orderId, action: 'SHADOW_DIFF' }, orderBy: { createdAt: 'asc' } })).map((a) => JSON.parse(a.newData ?? '{}') as { code: string });
  const staged = (companyId = id.company) => db.erpOutboxPending.count({ where: { companyId } });
  const stock = (productId: string, qty: number, w: string) =>
    db.productionBatch.create({ data: { companyId: id.company, storeId: id.store, productId, batchNumber: `S26-${++n}-${tag}`, quantityProduced: qty, quantityRemaining: qty, costPerUnit: 3, warehouseId: w } });
  const receipt = (w: string, item: string, qty: number, v = '') =>
    db.$transaction((t) => applyCounterOp(t, { companyId: id.company, key: `rc-${tag}-${++n}`, source: 'ERP', steps: [{ op: 'RECEIPT', warehouseId: w, itemKey: item, variantKey: v, qty }] }));

  async function makeOrder(storeId: string, lines: { productId: string; qty: number; reserved?: number; variantId?: string; wh?: string }[], over: Record<string, unknown> = {}) {
    const k = ++n;
    const customer = await db.customer.create({ data: { companyId: id.company, storeId, fullName: `x-${tag}-${k}`, phone: `0${tag}${k}`, rawPhone: `0${tag}${k}`, address: `x`, city: `x`, country: 'ZZ', totalOrders: 1 } });
    const order = await db.order.create({
      data: {
        companyId: id.company, countryId: id.country, storeId, orderNumber: `S26-${tag}-${k}`, merchantRef: `S26-${tag}-${k}`, regionId: id.region, customerId: customer.id,
        productId: lines[0].productId, quantity: lines[0].qty, sellingPrice: 20, shippingCost: 0, totalAmount: 20 * lines[0].qty, currency: 'USD', estimatedCostOfGoods: 3, source: 'Manual',
        status: 'CONFIRMED', confirmationStatus: 'CONFIRMED', shippingStatus: 'NOT_SHIPPED', ...over,
      },
    });
    const items: string[] = [];
    for (const l of lines) {
      const item = await db.orderItem.create({ data: { companyId: id.company, orderId: order.id, productId: l.productId, productName: 'سطر', quantity: l.qty, reservedQty: l.reserved ?? 0, reservedWarehouseId: l.wh ?? null, unitPrice: 20, lineTotal: 20 * l.qty } });
      items.push(item.id);
      if (l.variantId) await db.orderItemVariant.create({ data: { companyId: id.company, orderId: order.id, orderItemId: item.id, productId: l.productId, variantId: l.variantId, label: 'خيار', quantity: l.qty } });
    }
    return { orderId: order.id, items };
  }
  const reserve = (orderId: string, allowNegativeStock = false) => db.$transaction((tx) => reserveOrderLines(tx, orderId, { allowNegativeStock }));
  const release = (orderId: string) => db.$transaction((tx) => releaseOrderLines(tx, orderId));
  const heldOf = async (itemId: string) => db.orderItem.findUniqueOrThrow({ where: { id: itemId }, select: { reservedQty: true, reservedWarehouseId: true } });

  beforeAll(async () => {
    const company = await db.company.create({ data: { name: `S26-${tag}` } });
    id.company = company.id;
    const country = await db.country.create({ data: { companyId: company.id, code: 'ZZ', name: 'بلد الاختبار', currencyCode: 'USD' } });
    id.country = country.id;
    const off = await db.country.create({ data: { companyId: company.id, code: 'ZY', name: 'بلد مطفي', currencyCode: 'USD' } });
    id.offCountry = off.id;
    id.region = (await db.region.create({ data: { countryId: country.id, name: 'منطقة' } })).id;
    id.store = (await db.store.create({ data: { companyId: company.id, countryId: country.id, name: `متجر ${tag}`, slug: `s26-${tag}` } })).id;
    id.bench = (await db.store.create({ data: { companyId: company.id, countryId: country.id, name: `تجريبي ${tag}`, slug: `s26b-${tag}`, isTest: true } })).id;
    id.offStore = (await db.store.create({ data: { companyId: company.id, countryId: off.id, name: `مطفي ${tag}`, slug: `s26o-${tag}` } })).id;
    id.W1 = (await db.warehouse.create({ data: { companyId: company.id, countryId: country.id, name: `مخزن أ ${tag}` } })).id;
    id.W2 = (await db.warehouse.create({ data: { companyId: company.id, countryId: country.id, name: `مخزن ب ${tag}` } })).id;
    for (const [w, p] of [[id.W1, 1], [id.W2, 2]] as const) await db.storeWarehouseLink.create({ data: { companyId: company.id, storeId: id.store, warehouseId: w, priority: p } });
    const user = await db.user.findFirst({ select: { id: true } });
    await db.warehousePlacement.create({ data: { companyId: company.id, storeId: id.store, countedByName: 'اختبار', countedAt: new Date(), recordedById: user?.id ?? 'x', oldStockWarehouseId: id.W1, oldStockMovedAt: new Date() } });
    const product = (name: string, extra: Record<string, unknown> = {}, storeId = id.store) =>
      db.product.create({ data: { companyId: company.id, storeId, name, sku: `S26-${name}-${tag}`, basePrice: 20, status: 'ACTIVE', ...extra } });
    id.A = (await product('أ', { erpItemId: `item-a-${tag}` })).id;
    id.B = (await product('ب', { erpItemId: `item-b-${tag}` })).id;
    id.C = (await product('ج')).id; // not linked
    id.V = (await product('خيارات', { erpItemId: `item-v-${tag}` })).id;
    id.bench1 = (await product('تجريبي', { erpItemId: `item-t-${tag}` }, id.bench)).id;
    id.off1 = (await product('مطفي', { erpItemId: `item-o-${tag}` }, id.offStore)).id;
    id.v1 = (await db.productVariant.create({ data: { companyId: company.id, productId: id.V, optionValues: '["v1"]', label: 'v1', onHand: 5, erpVariantId: `ev1-${tag}` } })).id;
    id.v2 = (await db.productVariant.create({ data: { companyId: company.id, productId: id.V, optionValues: '["v2"]', label: 'v2', onHand: 5, erpVariantId: `ev2-${tag}` } })).id;
    await db.systemSetting.create({ data: { key: `erp.counter.mode:${country.id}`, value: '{"mode":"SHADOW"}' } });
    await db.systemSetting.create({ data: { key: `erp.link:${company.id}`, value: '{"on":true}' } });
  });

  afterAll(async () => {
    await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('ALTER TABLE "stock_counter_events" DISABLE TRIGGER stock_counter_events_no_delete');
      await tx.$executeRaw`DELETE FROM "stock_counter_events" WHERE "company_id" = ${id.company}`;
      await tx.$executeRawUnsafe('ALTER TABLE "stock_counter_events" ENABLE TRIGGER stock_counter_events_no_delete');
    });
    await db.stockCounter.deleteMany({ where: { companyId: id.company } });
    await db.erpOutboxPending.deleteMany({ where: { companyId: id.company } });
    await db.erpOutbox.deleteMany({ where: { companyId: id.company } });
    await db.erpOutboxSeq.deleteMany({ where: { companyId: id.company } });
    await db.systemSetting.deleteMany({ where: { key: { in: [`erp.counter.mode:${id.country}`, `erp.link:${id.company}`] } } });
    await db.$disconnect();
  });

  /** A confirmed order of two units on W1, held on the counter through the real reserver. */
  async function heldOrder(productId = id.A, qty = 2) {
    await stock(productId, 10, id.W1);
    await receipt(id.W1, productId === id.A ? `item-a-${tag}` : `item-b-${tag}`, 10);
    const o = await makeOrder(id.store, [{ productId, qty }]);
    await db.$transaction((tx) => reserveOrderLines(tx, o.orderId, { allowNegativeStock: false }));
    return o;
  }
  const rowOf = (item: string) => counter(id.W1, item);
  const ops = async (orderId: string) => (await events(orderId)).map((e) => e.op);
  const deliver = (orderId: string) => db.$transaction((tx) => shadowDeliver(tx, orderId));

  const row = () => rowOf(`item-a-${tag}`);

  it('a delivered parcel leaves `shipped`; asked again, it moves nothing', async () => {
    const o = await heldOrder();
    await db.order.update({ where: { id: o.orderId }, data: { labelPrintedAt: new Date(), shippingStatus: 'DELIVERED' } });
    await deliver(o.orderId);
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'SHIP', 'DELIVER']);
    const after = await row();
    await deliver(o.orderId);
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'SHIP', 'DELIVER']);
    expect((await row())?.shipped).toBe(after?.shipped);
    expect(await diffs(o.orderId)).toEqual([]);
  });

  it('a partial delivery takes the delivered units only; the refused ones stay on `shipped` until the returns desk', async () => {
    const o = await heldOrder(id.A, 3);
    await db.orderItem.update({ where: { id: o.items[0] }, data: { deliveredQty: 1 } });
    await db.order.update({ where: { id: o.orderId }, data: { labelPrintedAt: new Date(), shippingStatus: 'PARTIALLY_DELIVERED' } });
    const before = await row();
    await deliver(o.orderId);
    const evs = (await events(o.orderId)).filter((e) => e.op === 'DELIVER');
    expect(evs.map((e) => e.dShipped)).toEqual([-1]);
    expect((await row())?.shipped).toBe((before?.shipped ?? 0) + 3 - 1);
    await deliver(o.orderId); // again: still one unit delivered, not two
    expect((await events(o.orderId)).filter((e) => e.op === 'DELIVER')).toHaveLength(1);
  });

  it('a parcel delivered with no label yet is shipped first, so the delivery is not a fall-back', async () => {
    const o = await heldOrder();
    await db.order.update({ where: { id: o.orderId }, data: { shippingStatus: 'DELIVERED' } }); // a status that is off the shelf
    await deliver(o.orderId);
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'SHIP', 'DELIVER']);
    expect(await diffs(o.orderId)).toEqual([]);
  });

  it('delivered while the legacy facts still say ON the shelf: the counter falls back to the hold and says so ONCE', async () => {
    // a product of its own: the counter is one row per product, so units other orders hold on `shipped` would be taken first and hide the fall-back
    const alone = await db.product.create({ data: { companyId: id.company, storeId: id.store, name: 'منفرد', sku: `S26-solo-${tag}`, basePrice: 20, status: 'ACTIVE', erpItemId: `item-solo-${tag}` } });
    await stock(alone.id, 10, id.W1);
    await receipt(id.W1, `item-solo-${tag}`, 10);
    const o = await makeOrder(id.store, [{ productId: alone.id, qty: 2 }]);
    await db.$transaction((tx) => reserveOrderLines(tx, o.orderId, { allowNegativeStock: false }));
    await deliver(o.orderId);
    await deliver(o.orderId);
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'DELIVER']);
    expect((await events(o.orderId)).find((e) => e.op === 'DELIVER')?.review).toBe(true);
    expect((await diffs(o.orderId)).map((d) => d.code)).toEqual(['DELIVERED_NOT_SHIPPED']);
  });

  it('an order the counter never held (no events) moves nothing; a country that is OFF writes nothing', async () => {
    const never = await makeOrder(id.store, [{ productId: id.A, qty: 2 }], { shippingStatus: 'DELIVERED' }); // never reserved on the counter
    await deliver(never.orderId);
    expect(await events(never.orderId)).toEqual([]);
    await stock(id.off1, 5, id.W1);
    const offOrder = await makeOrder(id.offStore, [{ productId: id.off1, qty: 1, reserved: 1 }], { shippingStatus: 'DELIVERED' });
    await deliver(offOrder.orderId);
    expect(await events(offOrder.orderId)).toEqual([]);
    expect(await diffs(offOrder.orderId)).toEqual([]);
  });

  it('through the legacy door: consumeOrderStock on a SHADOW order delivers on the counter, and its early returns do not', async () => {
    const o = await heldOrder();
    await db.order.update({ where: { id: o.orderId }, data: { labelPrintedAt: new Date(), shippingStatus: 'DELIVERED' } });
    await db.$transaction((tx) => consumeOrderStock(tx, { orderId: o.orderId, companyId: id.company }));
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'SHIP', 'DELIVER']);
    await db.$transaction((tx) => consumeOrderStock(tx, { orderId: o.orderId, companyId: id.company })); // already consumed: the legacy says so and the shadow is not asked
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'SHIP', 'DELIVER']);
  });

  it('free units and add-ons are delivered with the line they belong to (and only what the counter holds)', async () => {
    const o = await heldOrder(id.A, 2);
    await db.orderItem.update({ where: { id: o.items[0] }, data: { freeQuantity: 1, reservedQty: 3 } });
    await db.order.update({ where: { id: o.orderId }, data: { labelPrintedAt: new Date(), shippingStatus: 'DELIVERED' } });
    await deliver(o.orderId);
    // the counter held 2 for this line (what the reserver put there); a delivery never takes more than the counter says
    expect((await events(o.orderId)).filter((e) => e.op === 'DELIVER').map((e) => e.qty)).toEqual([2]);
    expect(await diffs(o.orderId)).toEqual([]);
  });

  it('a DELIVER that fell back to `available` is not repeated by a second call', async () => {
    const alone = await db.product.create({ data: { companyId: id.company, storeId: id.store, name: 'منفرد٢', sku: `S26-solo2-${tag}`, basePrice: 20, status: 'ACTIVE', erpItemId: `item-solo2-${tag}` } });
    await stock(alone.id, 10, id.W1);
    await receipt(id.W1, `item-solo2-${tag}`, 10);
    const o = await makeOrder(id.store, [{ productId: alone.id, qty: 2 }]);
    await db.$transaction((tx) => reserveOrderLines(tx, o.orderId, { allowNegativeStock: false }));
    // the counter row drifts: someone released the hold behind the order's back, so nothing is `reserved` or `shipped` for DELIVER to take
    await db.$transaction((t) => applyCounterOp(t, { companyId: id.company, key: `drift2-${tag}-${++n}`, source: 'OMS', steps: [{ op: 'RELEASE', warehouseId: id.W1, itemKey: `item-solo2-${tag}`, variantKey: '', qty: 2, orderId: `drift-${tag}`, orderItemId: `drift-line-${tag}`, orderNumber: 'DRIFT', storeId: id.store }] }));
    await db.order.update({ where: { id: o.orderId }, data: { labelPrintedAt: new Date(), shippingStatus: 'DELIVERED' } });
    await deliver(o.orderId);
    await deliver(o.orderId);
    await deliver(o.orderId);
    expect((await events(o.orderId)).filter((e) => e.op === 'DELIVER')).toHaveLength(1);
  });

  it('a parcel the courier gives up on (the write-off door consumes the shelf too) is NOT a delivery', async () => {
    const o = await heldOrder();
    await db.order.update({ where: { id: o.orderId }, data: { labelPrintedAt: new Date(), shippingStatus: 'RETURN_REQUESTED' } });
    await db.$transaction((tx) => consumeOrderStock(tx, { orderId: o.orderId, companyId: id.company }));
    expect((await events(o.orderId)).some((e) => e.op === 'DELIVER')).toBe(false);
  });

  it('past the transaction’s shadow budget the shadow stops, says so ONCE, and the order goes on', async () => {
    const a = await heldOrder();
    const b = await heldOrder(id.B, 1);
    await db.order.updateMany({ where: { id: { in: [a.orderId, b.orderId] } }, data: { labelPrintedAt: new Date(), shippingStatus: 'DELIVERED' } });
    await db.$transaction(async (tx) => {
      await shadowDeliver(tx, a.orderId);
      // the clock jumps while the shadow works once more (a slow database): the transaction's budget is spent
      const real = Date.now;
      let t = real();
      Date.now = () => (t += 3_000);
      try {
        await shadowShelf(tx, a.orderId);
      } finally {
        Date.now = real;
      }
      await shadowDeliver(tx, b.orderId);
      await shadowDeliver(tx, b.orderId); // asked again: the stop is said once
    });
    expect(await ops(a.orderId)).toEqual(['RESERVE', 'SHIP', 'DELIVER']);
    expect(await ops(b.orderId)).toEqual(['RESERVE']);
    expect((await diffs(b.orderId)).map((d) => d.code)).toEqual(['SHADOW_ERROR']);
  });

  it('an error inside the shadow’s own work (after its reads) is rolled back to the savepoint: ONE SHADOW_ERROR with the error’s name only, the order’s writes stand', async () => {
    const o = await heldOrder();
    await db.order.update({ where: { id: o.orderId }, data: { labelPrintedAt: new Date(), shippingStatus: 'DELIVERED' } });
    await db.$transaction(async (tx) => {
      await shadowShelf(tx, o.orderId); // the shelf first, as the legacy statement order would have it
      await tx.$executeRawUnsafe('CREATE TEMP TABLE "stock_counters" (x int) ON COMMIT DROP'); // the counter write now fails (no such columns)
      await shadowDeliver(tx, o.orderId);
      await tx.orderItem.update({ where: { id: o.items[0] }, data: { reservedQty: 0 } });
    });
    expect((await heldOf(o.items[0])).reservedQty).toBe(0);
    expect(await diffs(o.orderId)).toEqual([expect.objectContaining({ code: 'SHADOW_ERROR' })]);
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'SHIP']);
  });

  it('a read of the shadow that FAILS inside the transaction does not abort it: the delivery’s own writes stand', async () => {
    const o = await heldOrder();
    await db.order.update({ where: { id: o.orderId }, data: { labelPrintedAt: new Date(), shippingStatus: 'DELIVERED' } });
    await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('CREATE TEMP TABLE "stock_counter_events" (x int) ON COMMIT DROP');
      await shadowDeliver(tx, o.orderId);
      await tx.orderItem.update({ where: { id: o.items[0] }, data: { reservedQty: 0 } }); // the legacy goes on, the transaction is alive
    });
    expect((await heldOf(o.items[0])).reservedQty).toBe(0);
  });
});
