/**
 * THE REST OF THE FLOWS, S26c-3c — a line let go of while its parcel is off the shelf, a line edit that rewrites the lines, a swap's box, a historical order — `shadowHold` (`src/lib/erp/shadow.ts`) on a real PostgreSQL.
 *
 * Needs a scratch database (`BASELINE_TEST_DATABASE_URL` or `ERP_OUTBOX_TEST_DATABASE_URL`, localhost, name starting `scratch_`), migrations applied. Skipped otherwise.
 *
 *   · a cancel after the handover, a swap's box, a line edited on a shipped order: the legacy gives the units back to the shelf, so the counter UNSHIPs them and RELEASEs the hold in ONE call (no refusal);
 *   · a partial release unships only what it releases; a release of a line that is still on the shelf is the RELEASE it always was.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { applyCounterOp } from '../../src/lib/stock-counter';
import { releaseOrderLines, reserveOrderLines } from '../../src/lib/reservation';
import { shadowHold, stillHeldOnCounter } from '../../src/lib/erp/shadow';
import { shadowDeliver } from '../../src/lib/erp/shadow-deliver';
import { shadowReturn } from '../../src/lib/erp/shadow-return';
import { consumeOrderStock } from '../../src/lib/stock-consumption';
import { shadowShelf } from '../../src/lib/erp/shadow-shelf';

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
  /** a parcel on the road: labelled, shipped on the counter */
  async function onTheRoad(productId = id.A, qty = 2) {
    const o = await heldOrder(productId, qty);
    await db.order.update({ where: { id: o.orderId }, data: { labelPrintedAt: new Date(), shippingStatus: 'SHIPPED' } });
    await db.$transaction((tx) => shadowShelf(tx, o.orderId));
    return o;
  }

  const row = () => rowOf(`item-a-${tag}`);
  const byOp = async (orderId: string, op: string) => (await events(orderId)).filter((e) => e.op === op);

  it('a cancel after the handover: the legacy releases the hold, and the counter UNSHIPs then RELEASEs in one call — no refusal, the units are available again', async () => {
    const o = await onTheRoad(id.A, 2);
    const before = await row();
    await release(o.orderId);
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'SHIP', 'UNSHIP', 'RELEASE']);
    const after = await row();
    expect((after?.shipped ?? 0) - (before?.shipped ?? 0)).toBe(-2);
    expect((after?.available ?? 0) - (before?.available ?? 0)).toBe(2);
    expect((after?.reserved ?? 0) - (before?.reserved ?? 0)).toBe(0);
    expect(await diffs(o.orderId)).toEqual([]);
    expect((await heldOf(o.items[0])).reservedQty).toBe(0);
  });

  it('a line let go of by part: only the units released leave `shipped`', async () => {
    const o = await onTheRoad(id.A, 3);
    await db.orderItem.update({ where: { id: o.items[0] }, data: { reservedQty: 2 } }); // the legacy writer took one unit off the line
    await db.$transaction((tx) => shadowHold(tx, o.orderId, [{ kind: 'LINE', id: o.items[0], delta: -1, before: 3 }]));
    expect((await byOp(o.orderId, 'UNSHIP')).map((e) => e.qty)).toEqual([1]);
    expect((await byOp(o.orderId, 'RELEASE')).map((e) => e.qty)).toEqual([1]);
    expect(await diffs(o.orderId)).toEqual([]);
  });

  it('a line still on the shelf is released as it always was: no UNSHIP', async () => {
    const o = await heldOrder(id.A, 2);
    await release(o.orderId);
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'RELEASE']);
    expect(await diffs(o.orderId)).toEqual([]);
  });

  it('released twice, it moves once (the second release finds nothing held)', async () => {
    const o = await onTheRoad(id.A, 1);
    await release(o.orderId);
    await release(o.orderId);
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'SHIP', 'UNSHIP', 'RELEASE']);
  });
  it('a line edit that rewrites the lines (delete and write new): the old hold is let go BEFORE the rows go, the kept hold is held again by the new row — the counters end where they began', async () => {
    const o = await heldOrder(id.A, 2);
    const before = await row();
    // what the route does, step by step
    await db.$transaction(async (tx) => {
      await shadowHold(tx, o.orderId, [{ kind: 'LINE', id: o.items[0], delta: -2 }]);
      await tx.orderItem.deleteMany({ where: { orderId: o.orderId } });
      const fresh = await tx.orderItem.create({ data: { companyId: id.company, orderId: o.orderId, productId: id.A, productName: 'سطر', quantity: 2, reservedQty: 2, unitPrice: 25, lineTotal: 50 } });
      await shadowHold(tx, o.orderId, [{ kind: 'LINE', id: fresh.id, delta: 2, before: 0 }]);
    });
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'RELEASE', 'RESERVE']);
    const after = await row();
    expect((after?.reserved ?? 0) - (before?.reserved ?? 0)).toBe(0);
    expect((after?.available ?? 0) - (before?.available ?? 0)).toBe(0);
    expect(await diffs(o.orderId)).toEqual([]);
  });

  it('a swap: the box on the road is released (UNSHIP + RELEASE), the other customer’s order is born delivered and takes its units — nothing is counted twice', async () => {
    const y = await onTheRoad(id.A, 2);
    const before = await row();
    const x = await makeOrder(id.store, [{ productId: id.A, qty: 2 }], { status: 'DELIVERED', shippingStatus: 'DELIVERED', shippedAt: new Date() });
    await db.$transaction(async (tx) => {
      await releaseOrderLines(tx, y.orderId); // the box is given away
      await reserveOrderLines(tx, x.orderId, { allowNegativeStock: true }); // the new order holds the same goods…
      await consumeOrderStock(tx, { orderId: x.orderId, companyId: id.company }); // …and is delivered at once
    });
    expect(await ops(y.orderId)).toEqual(['RESERVE', 'SHIP', 'UNSHIP', 'RELEASE']);
    expect(await ops(x.orderId)).toEqual(['RESERVE', 'SHIP', 'DELIVER']);
    const after = await row();
    expect((after?.available ?? 0) - (before?.available ?? 0)).toBe(0);
    expect((after?.reserved ?? 0) - (before?.reserved ?? 0)).toBe(0);
    expect((after?.shipped ?? 0) - (before?.shipped ?? 0)).toBe(-2);
    expect([...(await diffs(y.orderId)), ...(await diffs(x.orderId))]).toEqual([]);
  });

  it('a historical order (it holds nothing: delivered or returned before the counters) moves nothing and says nothing', async () => {
    const h = await makeOrder(id.store, [{ productId: id.A, qty: 2 }], { source: 'Legacy import', status: 'DELIVERED', shippingStatus: 'DELIVERED', shippedAt: new Date() });
    await db.$transaction(async (tx) => {
      await consumeOrderStock(tx, { orderId: h.orderId, companyId: id.company }); // «outside the count»: the legacy takes nothing off the shelf
      await shadowDeliver(tx, h.orderId);
      await shadowReturn(tx, h.orderId, { sound: 2 });
    });
    expect(await events(h.orderId)).toEqual([]);
    expect(await diffs(h.orderId)).toEqual([]);
  });
  it('after a release the counters no longer hold the line; while it is held, or the question cannot be answered, it says «held» (so a re-hold under a new id is not done twice)', async () => {
    const o = await heldOrder(id.A, 2);
    expect(await db.$transaction((tx) => stillHeldOnCounter(tx, id.company, o.orderId, o.items))).toBe(true);
    await release(o.orderId);
    expect(await db.$transaction((tx) => stillHeldOnCounter(tx, id.company, o.orderId, o.items))).toBe(false);
    expect(await db.$transaction((tx) => stillHeldOnCounter(tx, id.company, o.orderId, []))).toBe(false);
    // another company's question never sees this order's events
    expect(await db.$transaction((tx) => stillHeldOnCounter(tx, 'other-company', o.orderId, o.items))).toBe(false);
  });

  it('a country that is OFF: the same flows write no event and no difference', async () => {
    const o = await makeOrder(id.offStore, [{ productId: id.off1, qty: 2, reserved: 2 }]);
    await db.$transaction(async (tx) => {
      await shadowHold(tx, o.orderId, [{ kind: 'LINE', id: o.items[0], delta: -2 }]);
      await shadowHold(tx, o.orderId, [{ kind: 'LINE', id: o.items[0], delta: 2, before: 0 }]);
      await releaseOrderLines(tx, o.orderId);
    });
    expect(await events(o.orderId)).toEqual([]);
    expect(await diffs(o.orderId)).toEqual([]);
  });
});
