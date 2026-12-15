/**
 * THE SHELF FOLLOWS THE ORDER, S26c-2 — `shadowShelf` / `shadowShelfAll` (`src/lib/erp/shadow-shelf.ts`) on a real PostgreSQL.
 *
 * Needs a scratch database (`BASELINE_TEST_DATABASE_URL` or `ERP_OUTBOX_TEST_DATABASE_URL`, localhost, name starting `scratch_`), migrations applied. Skipped otherwise.
 *
 *   · PR-6 of the stock buckets (15/12): the counter's question is the COURIER's — `handedToCourierWhere`: the handover press's `shippedAt` stamp, a status that left the building, or a batch the
 *     press sealed — NOT the waybill. A held line whose parcel the courier has is SHIPPED on the counter; back (a cancel, a trolley that lets go), UNSHIPPED; asked twice, it moves once.
 *     Printing the waybill alone moves nothing (these tests used to pin `labelPrintedAt` as the stamp: they moved to the handover stamp, with the owner's word «نفّذ كل البنود»);
 *   · a line the legacy code no longer holds is not touched; a country that is OFF writes nothing; the same for a bench store;
 *   · a read that fails inside the transaction (PostgreSQL aborts it) is rolled back to its savepoint and the order goes on.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { applyCounterOp } from '../../src/lib/stock-counter';
import { releaseOrderLines, reserveOrderLines } from '../../src/lib/reservation';
import { shadowShelf, shadowShelfAll } from '../../src/lib/erp/shadow-shelf';
import { readBackfillFacts } from '../../src/lib/erp/backfill';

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
  const shelf = (orderId: string) => db.$transaction((tx) => shadowShelf(tx, orderId));

  const HANDED = { shippedAt: new Date(), shippingStatus: 'SHIPPED' } as const;

  it('PR-6: printing the waybill alone SHIPs nothing — the units stay reserved until the handover press', async () => {
    const o = await heldOrder();
    const before = (await rowOf(`item-a-${tag}`))!;
    await db.order.update({ where: { id: o.orderId }, data: { labelPrintedAt: new Date() } });
    await shelf(o.orderId);
    await db.$transaction((tx) => shadowShelfAll(tx, [o.orderId])); // the label press's own call
    expect(await ops(o.orderId)).toEqual(['RESERVE']);
    expect(await rowOf(`item-a-${tag}`)).toMatchObject({ reserved: before.reserved, shipped: before.shipped });
    // «جاهز للاستلام» on an open trolley, with the paper: still on our floor
    await db.order.update({ where: { id: o.orderId }, data: { shippingStatus: 'READY_FOR_PICKUP' } });
    await shelf(o.orderId);
    expect(await ops(o.orderId)).toEqual(['RESERVE']);
    expect(await diffs(o.orderId)).toEqual([]);
  });

  it('PR-6: the handover press takes the units from reserved to shipped; asked again, it moves nothing; the parcel taken back puts them back (UNSHIP)', async () => {
    const o = await heldOrder();
    const before = (await rowOf(`item-a-${tag}`))!;
    await db.order.update({ where: { id: o.orderId }, data: { labelPrintedAt: new Date(), shippingStatus: 'READY_FOR_PICKUP' } });
    await shelf(o.orderId); // labelled, not handed: nothing to move
    expect(await ops(o.orderId)).toEqual(['RESERVE']);

    await db.order.update({ where: { id: o.orderId }, data: HANDED }); // the press: shippedAt + SHIPPED
    await shelf(o.orderId);
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'SHIP']);
    expect(await rowOf(`item-a-${tag}`)).toMatchObject({ reserved: before.reserved - 2, shipped: before.shipped + 2, available: before.available });
    await shelf(o.orderId);
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'SHIP']); // once

    // the parcel leaves the shipment (a cancel, a trolley that lets go): no stamp, not shipped — even with the waybill still printed, it is not the courier's
    await db.order.update({ where: { id: o.orderId }, data: { shippedAt: null, shippingStatus: 'NOT_SHIPPED' } });
    await shelf(o.orderId);
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'SHIP', 'UNSHIP']);
    expect(await rowOf(`item-a-${tag}`)).toMatchObject({ reserved: before.reserved, shipped: before.shipped });
    expect(await diffs(o.orderId)).toEqual([]);
  });

  it('PR-6: a shipping status that left the building, or a batch the press sealed (no stamp on the parcel), is the same fact as the handover stamp', async () => {
    const o = await heldOrder();
    await db.order.update({ where: { id: o.orderId }, data: { shippingStatus: 'SHIPPED' } });
    await shelf(o.orderId);
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'SHIP']);

    // a parcel that joined a batch AFTER the press: no stamp, no waybill, but the courier has the batch
    const p = await heldOrder(id.B, 1);
    const user = await db.user.create({ data: { companyId: id.company, email: `s26-pr6-${tag}@example.test`, name: 'اختبار', passwordHash: 'x', role: 'MANAGER' } });
    const batch = await db.shippingBatch.create({ data: { companyId: id.company, storeId: id.store, batchNumber: `S26-b-${tag}-${++n}`, status: 'SHIPPED', shippedAt: new Date(), createdById: user.id } });
    await db.order.update({ where: { id: p.orderId }, data: { shippingBatchId: batch.id } });
    await shelf(p.orderId);
    expect(await ops(p.orderId)).toEqual(['RESERVE', 'SHIP']);
    await db.shippingBatch.update({ where: { id: batch.id }, data: { status: 'READY' } }); // an open trolley is not the courier's
    await shelf(p.orderId);
    expect(await ops(p.orderId)).toEqual(['RESERVE', 'SHIP', 'UNSHIP']);
  });

  it('PR-6: the plan the counters are compared with asks the SAME question — a labelled parcel is «reserved» there too, a handed one «shipped», one on no batch stays on the shelf', async () => {
    const solo = await db.product.create({ data: { companyId: id.company, storeId: id.store, name: 'خطة', sku: `S26-plan-${tag}`, basePrice: 20, status: 'ACTIVE', erpItemId: `item-plan-${tag}` } });
    await stock(solo.id, 10, id.W1);
    await receipt(id.W1, `item-plan-${tag}`, 10);
    const o = await makeOrder(id.store, [{ productId: solo.id, qty: 2 }]);
    await db.$transaction((tx) => reserveOrderLines(tx, o.orderId, { allowNegativeStock: false }));
    const held = async () => {
      const facts = await db.$transaction((tx) => readBackfillFacts(tx, { companyId: id.company }));
      return facts.find((f) => f.storeId === id.store)?.products.find((x) => x.productId === solo.id)?.held;
    };
    const wh = (h: Record<string, number> | undefined) => Object.values(h ?? {}).reduce((a, b) => a + b, 0);
    let h = await held();
    expect([wh(h?.onShelf), wh(h?.offShelf)]).toEqual([2, 0]); // on no batch, not labelled: on the shelf
    await db.order.update({ where: { id: o.orderId }, data: { labelPrintedAt: new Date() } });
    h = await held();
    expect([wh(h?.onShelf), wh(h?.offShelf)]).toEqual([2, 0]); // the waybill alone: still «reserved»
    await db.order.update({ where: { id: o.orderId }, data: HANDED });
    h = await held();
    expect([wh(h?.onShelf), wh(h?.offShelf)]).toEqual([0, 2]); // the handover: «shipped»
    // and the counter, brought to the same state, says the same
    await shelf(o.orderId);
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'SHIP']);
    expect(await counter(id.W1, `item-plan-${tag}`)).toMatchObject({ reserved: 0, shipped: 2 });
  });

  it('a line the legacy code no longer holds is not this function’s business', async () => {
    const o = await heldOrder();
    await db.$transaction((tx) => releaseOrderLines(tx, o.orderId)); // legacy: reservedQty 0; the shadow released the counter too
    await db.order.update({ where: { id: o.orderId }, data: { shippedAt: new Date(), shippingStatus: 'SHIPPED' } });
    await shelf(o.orderId);
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'RELEASE']);
  });

  it('a country whose switch is OFF writes nothing, and one read answers for any number of orders', async () => {
    await stock(id.off1, 5, id.W1);
    const o = await makeOrder(id.offStore, [{ productId: id.off1, qty: 1, reserved: 1 }]);
    await db.order.update({ where: { id: o.orderId }, data: { shippedAt: new Date(), shippingStatus: 'SHIPPED' } });
    const staged0 = await staged();
    await db.$transaction((tx) => shadowShelfAll(tx, [o.orderId]));
    expect(await events(o.orderId)).toEqual([]);
    expect(await staged()).toBe(staged0);
  });

  it('shadowShelfAll moves every order of a press that is in SHADOW, and leaves the others', async () => {
    const a = await heldOrder();
    const b = await heldOrder(id.B, 1);
    await db.order.updateMany({ where: { id: { in: [a.orderId, b.orderId] } }, data: { shippedAt: new Date(), shippingStatus: 'SHIPPED' } });
    await db.$transaction((tx) => shadowShelfAll(tx, [a.orderId, b.orderId]));
    expect(await ops(a.orderId)).toEqual(['RESERVE', 'SHIP']);
    expect(await ops(b.orderId)).toEqual(['RESERVE', 'SHIP']);
  });

  it('a press past its time budget leaves the rest, and says so with ONE diff naming how many were left', async () => {
    const a = await heldOrder();
    const b = await heldOrder(id.B, 1);
    await db.order.updateMany({ where: { id: { in: [a.orderId, b.orderId] } }, data: { shippedAt: new Date(), shippingStatus: 'SHIPPED' } });
    await db.$transaction((tx) => shadowShelfAll(tx, [a.orderId, b.orderId], -1));
    expect(await ops(a.orderId)).toEqual(['RESERVE']);
    expect(await ops(b.orderId)).toEqual(['RESERVE']);
    const left = [...(await diffs(a.orderId)), ...(await diffs(b.orderId))];
    expect(left.map((d) => d.code)).toEqual(['SHADOW_ERROR']);
    expect(JSON.stringify(left[0])).toContain('BUDGET');
    // the next call finds them where they are and catches up
    await db.$transaction((tx) => shadowShelfAll(tx, [a.orderId, b.orderId]));
    expect(await ops(a.orderId)).toEqual(['RESERVE', 'SHIP']);
    expect(await ops(b.orderId)).toEqual(['RESERVE', 'SHIP']);
  });

  it('a read of the shadow that FAILS inside the transaction does not abort it: the order’s own writes stand, and the counters are left for the next call', async () => {
    const o = await heldOrder();
    await db.order.update({ where: { id: o.orderId }, data: { shippedAt: new Date(), shippingStatus: 'SHIPPED' } });
    const answer = await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('CREATE TEMP TABLE "stock_counter_events" ("x" int) ON COMMIT DROP'); // the events read now fails with a missing column
      await shadowShelf(tx, o.orderId);
      await tx.order.update({ where: { id: o.orderId }, data: { internalNotes: 'x' } }); // the transaction is alive
      return 'ok';
    });
    expect(answer).toBe('ok');
    expect(await ops(o.orderId)).toEqual(['RESERVE']); // nothing moved this time
    await shelf(o.orderId);
    expect(await ops(o.orderId)).toEqual(['RESERVE', 'SHIP']); // and the next call catches up
  });

  it('a counter that cannot follow (it holds less than the line says) is ONE COUNTER_REFUSED, writes nothing, and the order goes on', async () => {
    // a product of its own, so that no other order holds units on its counter row
    const alone = await db.product.create({ data: { companyId: id.company, storeId: id.store, name: 'منفرد', sku: `S26-solo-${tag}`, basePrice: 20, status: 'ACTIVE', erpItemId: `item-solo-${tag}` } });
    await stock(alone.id, 10, id.W1);
    await receipt(id.W1, `item-solo-${tag}`, 10);
    const o = await makeOrder(id.store, [{ productId: alone.id, qty: 2 }]);
    await db.$transaction((tx) => reserveOrderLines(tx, o.orderId, { allowNegativeStock: false }));
    // the ERP's own door took the units meanwhile (an ISSUE of what is reserved is refused, so drain `reserved` the way a drift would: a release behind the order's back)
    const drift = await db.$transaction((tx) => applyCounterOp(tx, { companyId: id.company, key: `drift-${tag}-${++n}`, source: 'OMS', steps: [{ op: 'RELEASE', warehouseId: id.W1, itemKey: `item-solo-${tag}`, variantKey: '', qty: 2, orderId: `drift-${tag}`, orderItemId: `drift-line-${tag}`, orderNumber: 'DRIFT', storeId: id.store }] }));
    await db.order.update({ where: { id: o.orderId }, data: { shippedAt: new Date(), shippingStatus: 'SHIPPED' } });
    await shelf(o.orderId);
    expect(drift.ok).toBe(true); // the drift is real: the counter row now holds nothing for this order
    expect((await diffs(o.orderId)).map((d) => d.code)).toEqual(['COUNTER_REFUSED']);
    expect(await ops(o.orderId)).toEqual(['RESERVE']);
  });
});
