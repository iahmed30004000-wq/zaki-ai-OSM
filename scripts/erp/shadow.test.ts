/**
 * THE SHADOW WRITERS, S26b — reserve and release — on a real PostgreSQL (`src/lib/erp/shadow.ts`, called by `reservation.ts`).
 *
 * Needs a scratch database (`BASELINE_TEST_DATABASE_URL` or `ERP_OUTBOX_TEST_DATABASE_URL`, localhost, name starting `scratch_`), migrations applied. Skipped otherwise.
 *
 *   · OFF (the default): the legacy answer and not one counter row, event or outbox row;
 *   · SHADOW: the same legacy answer, plus the counter op, the event, and the warehouse written on the line — chosen by 02 §3.4;
 *   · a line held before the counters existed is released from the store's old-stock home;
 *   · whatever the shadow cannot do (an unlinked product, a counter that would refuse, a counter row somebody else holds) is ONE `SHADOW_DIFF` and the order is untouched;
 *   · a rolled-back confirmation leaves no counter event and no staged outbox row; a bench store touches nothing; the lock timeout is put back.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { applyCounterOp } from '../../src/lib/stock-counter';
import { releaseOrderLines, reserveOrderLines } from '../../src/lib/reservation';
import { sequenceErpOutbox } from '../../src/lib/erp/sequencer';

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
  let confirmed: { orderId: string; items: string[] } | null = null;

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
    const customer = await db.customer.create({ data: { companyId: id.company, storeId, fullName: `زبون-اختبار-${tag}-${k}`, phone: `7712${tag}${k}`, rawPhone: `7712${tag}${k}`, address: `عنوان-${tag}`, city: `مدينة-${tag}`, country: 'ZZ', totalOrders: 1 } });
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

  it('OFF (no switch set): the legacy answer, and not one counter row, event or staged outbox row', async () => {
    await stock(id.off1, 5, id.W1);
    const o = await makeOrder(id.offStore, [{ productId: id.off1, qty: 2 }]);
    const staged0 = await staged();
    expect(await reserve(o.orderId)).toEqual({ reserved: 1, shortages: [] });
    expect(await heldOf(o.items[0])).toEqual({ reservedQty: 2, reservedWarehouseId: null });
    expect(await events(o.orderId)).toEqual([]);
    expect(await db.stockCounter.count({ where: { itemKey: `item-o-${tag}` } })).toBe(0);
    expect(await staged()).toBe(staged0);
    expect(await release(o.orderId)).toBe(1);
  });

  it('SHADOW confirm: the same legacy answer, plus RESERVE on the priority-1 warehouse, its event and the warehouse on the line', async () => {
    await stock(id.A, 10, id.W1);
    await receipt(id.W1, `item-a-${tag}`, 10);
    const o = await makeOrder(id.store, [{ productId: id.A, qty: 2 }]);
    confirmed = o;
    const staged0 = await staged();
    // the lock timeout is the transaction's own again after the shadow, on the success path too
    const answer = await db.$transaction(async (tx) => {
      const [{ v: before }] = await tx.$queryRaw<{ v: string }[]>`SELECT current_setting('lock_timeout') AS v`;
      const r = await reserveOrderLines(tx, o.orderId, { allowNegativeStock: false });
      expect((await tx.$queryRaw<{ v: string }[]>`SELECT current_setting('lock_timeout') AS v`)[0].v).toBe(before);
      return r;
    });
    expect(answer).toEqual({ reserved: 1, shortages: [] }); // exactly what OFF answers
    expect(await heldOf(o.items[0])).toEqual({ reservedQty: 2, reservedWarehouseId: id.W1 });
    expect(await counter(id.W1, `item-a-${tag}`)).toMatchObject({ available: 8, reserved: 2, shipped: 0 });
    expect((await events(o.orderId)).map((e) => [e.op, e.qty, e.source, e.orderItemId])).toEqual([['RESERVE', 2, 'OMS', o.items[0]]]);
    expect(await staged()).toBe(staged0 + 1); // `stock.reserved`, staged in the same transaction
    expect(await diffs(o.orderId)).toEqual([]);
    await sequenceErpOutbox(id.company, db);
    expect((await db.erpOutbox.findMany({ where: { companyId: id.company, type: 'stock.reserved' } })).length).toBeGreaterThanOrEqual(1);
  });

  it('SHADOW cancel: RELEASE from the warehouse written on the line, and the line forgets it', async () => {
    const prior = { id: confirmed!.items[0], orderId: confirmed!.orderId };
    expect(await release(prior.orderId)).toBe(1);
    expect(await counter(id.W1, `item-a-${tag}`)).toMatchObject({ available: 10, reserved: 0 });
    expect((await events(prior.orderId)).map((e) => e.op)).toEqual(['RESERVE', 'RELEASE']);
    expect(await heldOf(prior.id)).toEqual({ reservedQty: 0, reservedWarehouseId: null });
  });

  it('the warehouse follows 02 §3.4: priority 1 lacks the units → the order goes to priority 2', async () => {
    await stock(id.B, 5, id.W2);
    await receipt(id.W1, `item-b-${tag}`, 1);
    await receipt(id.W2, `item-b-${tag}`, 5);
    const o = await makeOrder(id.store, [{ productId: id.B, qty: 3 }]);
    expect(await reserve(o.orderId)).toEqual({ reserved: 1, shortages: [] });
    expect((await heldOf(o.items[0])).reservedWarehouseId).toBe(id.W2);
    expect(await counter(id.W2, `item-b-${tag}`)).toMatchObject({ available: 2, reserved: 3 });
    expect(await counter(id.W1, `item-b-${tag}`)).toMatchObject({ available: 1, reserved: 0 });
  });

  it('pieces: each combination is reserved on its own row, and released from it', async () => {
    await stock(id.V, 10, id.W1);
    await db.productVariantStock.createMany({ data: [{ companyId: id.company, variantId: id.v1, warehouseId: id.W1, onHand: 5 }, { companyId: id.company, variantId: id.v2, warehouseId: id.W1, onHand: 5 }] });
    await receipt(id.W1, `item-v-${tag}`, 5, `ev1-${tag}`);
    await receipt(id.W1, `item-v-${tag}`, 5, `ev2-${tag}`);
    const o = await makeOrder(id.store, [{ productId: id.V, qty: 2, variantId: id.v2 }]);
    await db.orderItem.update({ where: { id: o.items[0] }, data: { variantSummary: 'v2' } });
    expect(await reserve(o.orderId)).toEqual({ reserved: 1, shortages: [] });
    expect(await counter(id.W1, `item-v-${tag}`, `ev2-${tag}`)).toMatchObject({ available: 3, reserved: 2 });
    expect(await counter(id.W1, `item-v-${tag}`, `ev1-${tag}`)).toMatchObject({ available: 5, reserved: 0 });
    await release(o.orderId);
    expect(await counter(id.W1, `item-v-${tag}`, `ev2-${tag}`)).toMatchObject({ available: 5, reserved: 0 });
  });

  it('a line held BEFORE the counters existed (no warehouse on it) is released from the store’s old-stock home', async () => {
    await db.$transaction((t) => applyCounterOp(t, { companyId: id.company, key: `bf-${tag}-${++n}`, source: 'BACKFILL', steps: [{ op: 'RECEIPT', warehouseId: id.W1, itemKey: `item-a-${tag}`, qty: 2 }, { op: 'RESERVE', warehouseId: id.W1, itemKey: `item-a-${tag}`, qty: 2 }] }));
    const before = await counter(id.W1, `item-a-${tag}`);
    const o = await makeOrder(id.store, [{ productId: id.A, qty: 2, reserved: 2 }]); // reservedQty 2, no warehouse, no events
    expect(await release(o.orderId)).toBe(1);
    expect(await counter(id.W1, `item-a-${tag}`)).toMatchObject({ available: before!.available + 2, reserved: before!.reserved - 2 });
    expect(await diffs(o.orderId)).toEqual([]);
  });

  it('a product with no link to an item: the order is reserved as ever, ONE SHADOW_DIFF says why, no counter row', async () => {
    await stock(id.C, 4, id.W1);
    const o = await makeOrder(id.store, [{ productId: id.C, qty: 1 }]);
    expect(await reserve(o.orderId)).toEqual({ reserved: 1, shortages: [] });
    expect((await heldOf(o.items[0])).reservedQty).toBe(1);
    expect(await diffs(o.orderId)).toEqual([expect.objectContaining({ code: 'ITEM_NOT_LINKED' })]);
    expect(await events(o.orderId)).toEqual([]);
    // the line says it is held on no counter, so its release touches none (and writes no second difference)
    expect((await heldOf(o.items[0])).reservedWarehouseId).toBe('none');
    expect(await release(o.orderId)).toBe(1);
    expect(await events(o.orderId)).toEqual([]);
    expect(await heldOf(o.items[0])).toEqual({ reservedQty: 0, reservedWarehouseId: null });
    expect(await diffs(o.orderId)).toEqual([expect.objectContaining({ code: 'ITEM_NOT_LINKED' })]);
  });

  it('a counter that would have refused (the legacy shelf has the units, the counter has none): the counter follows, one WOULD_REFUSE, the order answers as ever', async () => {
    const item = `item-d-${tag}`;
    const D = await db.product.create({ data: { companyId: id.company, storeId: id.store, name: 'د', sku: `S26-d-${tag}`, basePrice: 20, status: 'ACTIVE', erpItemId: item } });
    await stock(D.id, 5, id.W1); // legacy: 5 on the shelf; counters: no row at all
    const o = await makeOrder(id.store, [{ productId: D.id, qty: 2 }]);
    expect(await reserve(o.orderId)).toEqual({ reserved: 1, shortages: [] });
    expect((await heldOf(o.items[0])).reservedQty).toBe(2);
    expect(await counter(id.W1, item)).toMatchObject({ available: -2, reserved: 2 });
    expect(await diffs(o.orderId)).toEqual([expect.objectContaining({ code: 'WOULD_REFUSE' })]);
  });

  it('a rolled-back confirmation leaves no counter event, no counter change and no staged outbox row', async () => {
    const item = `item-a-${tag}`;
    const o = await makeOrder(id.store, [{ productId: id.A, qty: 1 }]);
    const before = await counter(id.W1, item);
    const staged0 = await staged();
    await expect(
      db.$transaction(async (tx) => {
        await reserveOrderLines(tx, o.orderId, { allowNegativeStock: false });
        expect((await events(o.orderId)).length).toBe(0); // (read outside the transaction: invisible until commit)
        throw new Error('the confirmation failed');
      })
    ).rejects.toThrow('the confirmation failed');
    expect(await events(o.orderId)).toEqual([]);
    expect(await counter(id.W1, item)).toMatchObject({ available: before!.available, reserved: before!.reserved });
    expect(await staged()).toBe(staged0);
    expect(await heldOf(o.items[0])).toEqual({ reservedQty: 0, reservedWarehouseId: null });
  });

  it('a bench store touches no counter (and reserves nothing, as ever)', async () => {
    const o = await makeOrder(id.bench, [{ productId: id.bench1, qty: 1 }]);
    expect(await reserve(o.orderId)).toEqual({ reserved: 0, shortages: [] });
    expect(await db.stockCounter.count({ where: { itemKey: `item-t-${tag}` } })).toBe(0);
  });

  it('a counter row held by someone else: the shadow gives up after its short timeout, ONE LOCK_TIMEOUT, the order commits as ever, and the timeout is put back', async () => {
    const item = `item-a-${tag}`;
    const o = await makeOrder(id.store, [{ productId: id.A, qty: 1 }]);
    let release_!: () => void;
    const gate = new Promise<void>((r) => (release_ = r));
    let held!: () => void;
    const holds = new Promise<void>((r) => (held = r));
    const holder = db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "stock_counters" WHERE "company_id" = ${id.company} AND "item_key" = ${item} FOR UPDATE`;
      held();
      await gate;
    }, { timeout: 30000 });
    await holds;
    const started = Date.now();
    let after = '';
    await db.$transaction(async (tx) => {
      const [{ v: before }] = await tx.$queryRaw<{ v: string }[]>`SELECT current_setting('lock_timeout') AS v`;
      expect(await reserveOrderLines(tx, o.orderId, { allowNegativeStock: false })).toEqual({ reserved: 1, shortages: [] });
      after = (await tx.$queryRaw<{ v: string }[]>`SELECT current_setting('lock_timeout') AS v`)[0].v;
      expect(after).toBe(before);
    });
    expect(Date.now() - started).toBeLessThan(8000);
    release_();
    await holder;
    expect((await heldOf(o.items[0])).reservedQty).toBe(1); // the order itself was never touched
    expect(await diffs(o.orderId)).toEqual([expect.objectContaining({ code: 'LOCK_TIMEOUT' })]);
    expect(await events(o.orderId)).toEqual([]);
    // it never reached a counter, so it is marked as held on none — and its release does not touch the home warehouse's counter
    expect((await heldOf(o.items[0])).reservedWarehouseId).toBe('none');
    const homeBefore = await counter(id.W1, item);
    await release(o.orderId);
    expect(await counter(id.W1, item)).toMatchObject({ available: homeBefore!.available, reserved: homeBefore!.reserved });
  }, 40000);

  it('ON, and a switch that cannot be read, write nothing (only SHADOW does)', async () => {
    for (const raw of ['{"mode":"ON"}', 'not json', '{"mode":"shadow"}']) {
      await db.systemSetting.upsert({ where: { key: `erp.counter.mode:${id.offCountry}` }, create: { key: `erp.counter.mode:${id.offCountry}`, value: raw }, update: { value: raw } });
      const o = await makeOrder(id.offStore, [{ productId: id.off1, qty: 1 }]);
      expect(await reserve(o.orderId)).toEqual({ reserved: 1, shortages: [] });
      expect(await events(o.orderId), raw).toEqual([]);
      expect((await heldOf(o.items[0])).reservedWarehouseId, raw).toBeNull();
      await release(o.orderId);
    }
    await db.systemSetting.deleteMany({ where: { key: `erp.counter.mode:${id.offCountry}` } });
  });

  it('a top-up of a hold made BEFORE the counters existed goes to the store’s old-stock home, and its release lets go of the whole line from there', async () => {
    const item = `item-a-${tag}`;
    const o = await makeOrder(id.store, [{ productId: id.A, qty: 3, reserved: 1 }]); // 1 of 3 held, no warehouse, no events
    const before = await counter(id.W1, item);
    expect(await reserve(o.orderId)).toEqual({ reserved: 1, shortages: [] });
    expect((await events(o.orderId)).map((e) => [e.op, e.qty, e.warehouseId])).toEqual([['RESERVE', 2, id.W1]]); // only the 2 new units, on the home
    expect(await counter(id.W1, item)).toMatchObject({ reserved: before!.reserved + 2 });
    expect((await heldOf(o.items[0])).reservedWarehouseId).toBe(id.W1);
  });

  it('a release the counter cannot follow (it holds less than the line says) is ONE COUNTER_REFUSED, writes nothing, and the order cancels as ever', async () => {
    const item = `item-b-${tag}`;
    const o = await makeOrder(id.store, [{ productId: id.B, qty: 50, reserved: 50 }]); // a pre-counter hold of 50; the home counter holds nowhere near that
    expect(await release(o.orderId)).toBe(1);
    expect(await diffs(o.orderId)).toEqual([expect.objectContaining({ code: 'COUNTER_REFUSED' })]);
    expect(await events(o.orderId)).toEqual([]);
    expect(await heldOf(o.items[0])).toEqual({ reservedQty: 0, reservedWarehouseId: null });
    expect(await counter(id.W1, item)).toMatchObject({ available: 1, reserved: 0 });
  });

  it('a transaction that releases and then reserves again (a replacement, a line edit) is consistent, and its counter rows are taken once each', async () => {
    const item = `item-a-${tag}`;
    const o = await makeOrder(id.store, [{ productId: id.A, qty: 1 }]);
    await reserve(o.orderId);
    const before = await counter(id.W1, item);
    await db.$transaction(async (tx) => {
      await releaseOrderLines(tx, o.orderId);
      await reserveOrderLines(tx, o.orderId, { allowNegativeStock: false });
    });
    expect(await counter(id.W1, item)).toMatchObject({ available: before!.available, reserved: before!.reserved });
    expect((await events(o.orderId)).map((e) => e.op)).toEqual(['RESERVE', 'RELEASE', 'RESERVE']);
    expect((await heldOf(o.items[0])).reservedWarehouseId).toBe(id.W1);
  });

  // A read of the shadow that FAILS in PostgreSQL (here: a temporary table named like a real one hides it, so a column is missing) must not abort the order's transaction —
  // a try/catch in JavaScript cannot save a transaction PostgreSQL has aborted. The shadow's reads sit in a savepoint, so the order reserves and releases as ever.
  it('a read of the shadow that fails inside the transaction does not abort it: the order reserves and releases as ever, and the shadow writes nothing', async () => {
    await stock(id.A, 10, id.W1);
    const o = await makeOrder(id.store, [{ productId: id.A, qty: 1 }]);
    const evBefore = (await events(o.orderId)).length;
    const answer = await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('CREATE TEMP TABLE "countries" ("x" int) ON COMMIT DROP'); // the shadow's one order read joins "countries": it now fails with a missing column
      const r = await reserveOrderLines(tx, o.orderId, { allowNegativeStock: false });
      const held = await tx.orderItem.findUniqueOrThrow({ where: { id: o.items[0] }, select: { reservedQty: true } });
      const letGo = await releaseOrderLines(tx, o.orderId);
      return { r, held: held.reservedQty, letGo };
    });
    expect(answer).toEqual({ r: { reserved: 1, shortages: [] }, held: 1, letGo: 1 });
    expect(await heldOf(o.items[0])).toEqual({ reservedQty: 0, reservedWarehouseId: null });
    expect((await events(o.orderId)).length).toBe(evBefore);
  });
});
