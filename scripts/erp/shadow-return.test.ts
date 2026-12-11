/**
 * THE PARCEL CAME BACK, S26c-3b — `shadowReturn` (`src/lib/erp/shadow-return.ts`), called by the returns desk (`receiveReturn`) and the write-off door, on a real PostgreSQL.
 *
 * Needs a scratch database (`BASELINE_TEST_DATABASE_URL` or `ERP_OUTBOX_TEST_DATABASE_URL`, localhost, name starting `scratch_`), migrations applied. Skipped otherwise.
 *
 *   · the sound units go back to a shelf (RETURN_SOUND, two rows), the broken and the missing are lost (RETURN_LOST); a parcel only `reserved` is SHIPped first; asked twice, it moves once;
 *   · a partial delivery returns only what the customer refused; a write-off loses it all, and the parcel turning up afterwards is found stock (TO side only);
 *   · an order the counter never held, a country that is OFF: nothing; the same through the real `receiveReturn`.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const URL0 = vi.hoisted(() => {
  const u = process.env.BASELINE_TEST_DATABASE_URL || process.env.ERP_OUTBOX_TEST_DATABASE_URL;
  // `receiveReturn` reads through the shared client: point it at the scratch database, and ONLY when that is a localhost database named scratch_…
  if (u) {
    const x = new URL(u);
    if (['localhost', '127.0.0.1'].includes(x.hostname) && decodeURIComponent(x.pathname.slice(1)).startsWith('scratch_')) process.env.DATABASE_URL = u;
  }
  return u;
});

import { PrismaClient } from '@prisma/client';
import { applyCounterOp } from '../../src/lib/stock-counter';
import { releaseOrderLines, reserveOrderLines } from '../../src/lib/reservation';
import { shadowDeliver } from '../../src/lib/erp/shadow-deliver';
import { shadowReturn } from '../../src/lib/erp/shadow-return';
import { shadowShelf } from '../../src/lib/erp/shadow-shelf';
import { receiveReturn } from '../../src/lib/return-receipt';

const URL_ = URL0;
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
  const back = (orderId: string, facts: { sound: number; receiverWarehouseId?: string | null; completing?: boolean }) => db.$transaction((tx) => shadowReturn(tx, orderId, facts));
  /** a parcel on the road: labelled, shipped on the counter, coming back */
  async function onTheRoad(productId = id.A, qty = 2) {
    const o = await heldOrder(productId, qty);
    await db.order.update({ where: { id: o.orderId }, data: { labelPrintedAt: new Date(), shippingStatus: 'RETURN_REQUESTED' } });
    await db.$transaction((tx) => shadowShelf(tx, o.orderId));
    return o;
  }

  const row = () => rowOf(`item-a-${tag}`);
  const byOp = async (orderId: string, op: string) => (await events(orderId)).filter((e) => e.op === op);

  it('a parcel refused whole: the sound units go back to a shelf — RETURN_SOUND on the row it left and on the receiving one; asked again, nothing moves', async () => {
    const o = await onTheRoad(id.A, 2);
    const before = await row();
    await back(o.orderId, { sound: 2 });
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'SHIP', 'RETURN_SOUND', 'RETURN_SOUND']);
    const after = await row();
    expect((after?.shipped ?? 0) - (before?.shipped ?? 0)).toBe(-2);
    expect((after?.available ?? 0) - (before?.available ?? 0)).toBe(2);
    await back(o.orderId, { sound: 2 });
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'SHIP', 'RETURN_SOUND', 'RETURN_SOUND']);
    expect(await diffs(o.orderId)).toEqual([]);
  });

  it('sound 1 of 3: one goes back, the other two (broken or missing) are LOST', async () => {
    const o = await onTheRoad(id.A, 3);
    const before = await row();
    await back(o.orderId, { sound: 1 });
    expect((await byOp(o.orderId, 'RETURN_LOST')).map((e) => e.qty)).toEqual([2]);
    const after = await row();
    expect((after?.shipped ?? 0) - (before?.shipped ?? 0)).toBe(-3);
    expect((after?.available ?? 0) - (before?.available ?? 0)).toBe(1);
  });

  it('a parcel the counter holds only as reserved (never shipped) is shipped first, in the same call', async () => {
    const o = await heldOrder(id.A, 2);
    await back(o.orderId, { sound: 2 });
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'SHIP', 'RETURN_SOUND', 'RETURN_SOUND']);
    expect(await diffs(o.orderId)).toEqual([]);
  });

  it('a partial delivery: only the refused units come back (the customer kept one of three)', async () => {
    const o = await heldOrder(id.A, 3);
    await db.orderItem.update({ where: { id: o.items[0] }, data: { deliveredQty: 1 } });
    await db.order.update({ where: { id: o.orderId }, data: { labelPrintedAt: new Date(), shippingStatus: 'PARTIALLY_DELIVERED' } });
    await deliver(o.orderId);
    await back(o.orderId, { sound: 2 });
    expect((await byOp(o.orderId, 'DELIVER')).map((e) => e.qty)).toEqual([1]);
    expect((await byOp(o.orderId, 'RETURN_SOUND')).map((e) => e.qty)).toEqual([2, 2]);
    expect(await diffs(o.orderId)).toEqual([]);
  });

  it('a write-off loses everything still owed back; the parcel turning up after is FOUND stock (TO side only), once', async () => {
    const o = await onTheRoad(id.A, 2);
    await back(o.orderId, { sound: 0 });
    expect((await byOp(o.orderId, 'RETURN_LOST')).map((e) => e.qty)).toEqual([2]);
    await back(o.orderId, { sound: 0 }); // the same write-off asked again
    expect(await byOp(o.orderId, 'RETURN_LOST')).toHaveLength(1);
    const before = await row();
    await back(o.orderId, { sound: 2, completing: true });
    const found = await byOp(o.orderId, 'RETURN_SOUND');
    expect(found.map((e) => [e.dShipped, e.dAvailable])).toEqual([[0, 2]]);
    await back(o.orderId, { sound: 2, completing: true });
    expect(await byOp(o.orderId, 'RETURN_SOUND')).toHaveLength(1);
    const after = await row();
    expect((after?.available ?? 0) - (before?.available ?? 0)).toBe(2);
    expect((after?.shipped ?? 0) - (before?.shipped ?? 0)).toBe(0);
    expect(await diffs(o.orderId)).toEqual([]);
  });

  it('the receiving warehouse is the one the desk named', async () => {
    const o = await onTheRoad(id.A, 1);
    await back(o.orderId, { sound: 1, receiverWarehouseId: id.W2 });
    const to = (await byOp(o.orderId, 'RETURN_SOUND')).find((e) => e.dAvailable > 0);
    expect(to?.warehouseId).toBe(id.W2);
  });

  it('an order the counter never held, and a country that is OFF, move nothing', async () => {
    const never = await makeOrder(id.store, [{ productId: id.A, qty: 2 }], { shippingStatus: 'RETURN_REQUESTED' });
    await back(never.orderId, { sound: 2 });
    expect(await events(never.orderId)).toEqual([]);
    await stock(id.off1, 5, id.W1);
    const offOrder = await makeOrder(id.offStore, [{ productId: id.off1, qty: 1, reserved: 1 }], { shippingStatus: 'RETURN_REQUESTED' });
    await back(offOrder.orderId, { sound: 1 });
    expect(await events(offOrder.orderId)).toEqual([]);
    expect(await diffs(offOrder.orderId)).toEqual([]);
  });

  it('through the real returns desk: receiveReturn counts a parcel back and the counters follow; the same press again is refused and moves nothing', async () => {
    const o = await onTheRoad(id.A, 2);
    const user = await db.user.findFirstOrThrow({ select: { id: true } });
    const ctx = { user, companyId: id.company, storeId: id.store, minorUnit: 2, mayUse: async () => true };
    const got = await receiveReturn(ctx, { orderId: o.orderId, receivedQty: 1, damagedQty: 1, chargeCourierFee: false, warehouseId: id.W1 });
    expect(got.ok, JSON.stringify(got)).toBe(true);
    expect((await byOp(o.orderId, 'RETURN_SOUND')).map((e) => e.qty)).toEqual([1, 1]);
    expect((await byOp(o.orderId, 'RETURN_LOST')).map((e) => e.qty)).toEqual([1]);
    const again = await receiveReturn(ctx, { orderId: o.orderId, receivedQty: 1, damagedQty: 1, chargeCourierFee: false, warehouseId: id.W1 });
    expect(again.ok).toBe(false);
    expect(await byOp(o.orderId, 'RETURN_SOUND')).toHaveLength(2);
    expect(await diffs(o.orderId)).toEqual([]);
  });

  it('an error inside the shadow’s own work is rolled back to the savepoint: ONE SHADOW_ERROR, the return’s own writes stand', async () => {
    const o = await onTheRoad(id.A, 1);
    await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('CREATE TEMP TABLE "stock_counters" (x int) ON COMMIT DROP');
      await shadowReturn(tx, o.orderId, { sound: 1 });
      await tx.orderItem.update({ where: { id: o.items[0] }, data: { reservedQty: 0 } });
    });
    expect((await heldOf(o.items[0])).reservedQty).toBe(0);
    expect(await diffs(o.orderId)).toEqual([expect.objectContaining({ code: 'SHADOW_ERROR' })]);
  });
});
