/**
 * WHAT THE SHADOW COSTS AN ORDER WRITE — database statements per operation, counted on a real PostgreSQL (S26c-4, speed-up before the first country goes SHADOW).
 *
 * Needs a scratch database (`BASELINE_TEST_DATABASE_URL` or `ERP_OUTBOX_TEST_DATABASE_URL`, localhost, name starting `scratch_`), migrations applied. Skipped otherwise.
 *
 * The statements of ONE transaction are counted between two marks (`SELECT 'mark'`), through Prisma's own query log: BEGIN and COMMIT are not counted, a SAVEPOINT is (it is a round trip).
 * Each operation is measured three ways: the country OFF (what every order pays today), the country in SHADOW, and a bulk of orders (a label press, a shipment close).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { applyCounterOp } from '../../src/lib/stock-counter';
import { releaseOrderLines, reserveOrderLines } from '../../src/lib/reservation';
import { shadowReturn } from '../../src/lib/erp/shadow-return';
import { consumeOrderStock } from '../../src/lib/stock-consumption';
import { shadowShelf, shadowShelfAll } from '../../src/lib/erp/shadow-shelf';
import { forgetShadowGate, rememberShadowGate, setShadowGateTtl } from '../../src/lib/erp/counter-mode';
import { primeShadowOrders } from '../../src/lib/erp/shadow';

const URL_ = process.env.BASELINE_TEST_DATABASE_URL || process.env.ERP_OUTBOX_TEST_DATABASE_URL;
const scratch = (() => {
  if (!URL_) return false;
  const u = new URL(URL_);
  return ['localhost', '127.0.0.1'].includes(u.hostname) && decodeURIComponent(u.pathname.slice(1)).startsWith('scratch_');
})();
if (URL_ && !scratch) throw new Error('the test database must be on localhost with a name starting scratch_');

describe.skipIf(!scratch)('on a scratch PostgreSQL', () => {
  const db = new PrismaClient({ datasourceUrl: URL_ });
  const meter = new PrismaClient({ datasourceUrl: URL_, log: [{ emit: 'event', level: 'query' }] });
  const seen: string[] = [];
  (meter as unknown as { $on: (e: string, f: (q: { query: string }) => void) => void }).$on('query', (q) => { seen.push(q.query); });
  const tag = randomUUID().slice(0, 8);
  const id = {} as Record<string, string>;
  let n = 0;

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
    id.W3 = (await db.warehouse.create({ data: { companyId: company.id, countryId: off.id, name: `مخزن ج ${tag}` } })).id;
    await db.storeWarehouseLink.create({ data: { companyId: company.id, storeId: id.offStore, warehouseId: id.W3, priority: 1 } });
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
    await meter.$disconnect();
  });


  /** The statements `work` makes inside ONE transaction (marks excluded). */
  async function count(work: (tx: Parameters<Parameters<typeof meter.$transaction>[0]>[0]) => Promise<unknown>): Promise<number> {
    let from = 0;
    let to = 0;
    await meter.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 'mark-start'`;
      await work(tx);
      await tx.$queryRaw`SELECT 'mark-end'`;
    });
    // the query log is delivered a moment later: wait for BOTH marks, and fail loudly if they never come (a late log must not read as «fewer statements»)
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline && !(seen.some((q) => q.includes('mark-start')) && seen.some((q) => q.includes('mark-end')))) await new Promise((r) => setTimeout(r, 20));
    from = seen.findIndex((q) => q.includes('mark-start'));
    to = seen.findIndex((q) => q.includes('mark-end'));
    if (from < 0 || to < from) throw new Error('the query log did not deliver the marks');
    const mine = seen.slice(from + 1, to);
    const made = mine.length;
    seen.length = 0;
    return made;
  }

  const row = (store: string, product: string, qty: number, extra: Record<string, unknown> = {}) => makeOrder(store, [{ productId: product, qty }], extra);
  /** orders on a store, their lines not yet reserved */
  async function fresh(store: string, product: string, k: number) {
    const out: { orderId: string; items: string[] }[] = [];
    for (let i = 0; i < k; i++) out.push(await row(store, product, 1));
    return out;
  }
  /** a country's units on its counter / in its batches, enough for the orders */
  async function supply(productId: string, itemKey: string, qty: number, w: string) {
    await stock(productId, qty, w);
    await receipt(w, itemKey, qty);
  }
  const reserveAll = (orders: { orderId: string }[]) => db.$transaction(async (tx) => { for (const o of orders) await reserveOrderLines(tx, o.orderId, { allowNegativeStock: true }); }, { timeout: 60_000 });
  const label = (orders: { orderId: string }[]) => db.order.updateMany({ where: { id: { in: orders.map((o) => o.orderId) } }, data: { labelPrintedAt: new Date(), shippingStatus: 'SHIPPED' } });

  const table: Record<string, number> = {};
  const note = (k: string, v: number) => { table[k] = v; };

  async function measure(name: string, store: string, product: string, itemKey: string, w: string) {
    await supply(product, itemKey, 200, w);
    // reserve
    const [r1] = await fresh(store, product, 1);
    note(`${name} · reserve`, await count((tx) => reserveOrderLines(tx, r1.orderId, { allowNegativeStock: true })));
    // release
    note(`${name} · release`, await count((tx) => releaseOrderLines(tx, r1.orderId)));
    // label (the shadow's call only)
    const [l1] = await fresh(store, product, 1);
    await reserveAll([l1]);
    await label([l1]);
    note(`${name} · label (shadowShelf)`, await count((tx) => shadowShelf(tx, l1.orderId)));
    // delivery (the one door)
    const [d1] = await fresh(store, product, 1);
    await reserveAll([d1]);
    await label([d1]);
    await db.order.update({ where: { id: d1.orderId }, data: { status: 'DELIVERED', shippingStatus: 'DELIVERED', shippedAt: new Date() } });
    note(`${name} · delivery (consumeOrderStock)`, await count((tx) => consumeOrderStock(tx, { orderId: d1.orderId, companyId: id.company })));
    // return
    const [t1] = await fresh(store, product, 1);
    await reserveAll([t1]);
    await label([t1]);
    note(`${name} · return (shadowReturn)`, await count((tx) => shadowReturn(tx, t1.orderId, { sound: 1 })));
    // a bulk of 20 labelled orders
    const bulk = await fresh(store, product, 20);
    await reserveAll(bulk);
    await label(bulk);
    note(`${name} · label press of 20 (shadowShelfAll)`, await count((tx) => shadowShelfAll(tx, bulk.map((o) => o.orderId))));
  }

  it('measures', async () => {
    setShadowGateTtl(5_000); // the process's gate as in production (it is off in tests unless asked)
    // production with every country OFF: the gate's answer is «no country shadows» (this scratch database has a country in SHADOW of its own, so the answer is given here; `shadow-gate.test.ts` proves how it is found)
    rememberShadowGate(false);
    await measure('OFF', id.offStore, id.off1, `item-o-${tag}`, id.W3);
    // the first country goes SHADOW: the gate learns it from the settings, once
    forgetShadowGate();
    await db.$transaction((tx) => primeShadowOrders(tx, ['none']));
    await measure('SHADOW', id.store, id.A, `item-a-${tag}`, id.W1);
    // THE REALISTIC FIRST SHADOW DAY — one country shadows, the others are OFF: the gate is open, so an order of an OFF country still asks its one question (3 statements, once per transaction)
    await db.$transaction((tx) => primeShadowOrders(tx, ['none'])); // the gate learns «a country shadows»
    const [mixed] = await fresh(id.offStore, id.off1, 1);
    note('MIXED (a country shadows) · an OFF country’s reserve', await count((tx) => reserveOrderLines(tx, mixed.orderId, { allowNegativeStock: true })));
    (await import('node:fs')).writeFileSync(process.env.SHADOW_COST_OUT || '/dev/null', '\nSHADOW COST (statements per transaction)\n' + Object.entries(table).map(([k, v]) => `${k.padEnd(52)} ${v}`).join('\n'));
    // THE BUDGET — a regression is a number going up
    for (const k of ['label (shadowShelf)', 'return (shadowReturn)', 'label press of 20 (shadowShelfAll)']) expect(table[`OFF · ${k}`], k).toBe(0); // a country that is OFF pays the shadow NOTHING
    expect(table['OFF · release']).toBeLessThanOrEqual(2);
    expect(table['MIXED (a country shadows) · an OFF country’s reserve']).toBeLessThanOrEqual(table['OFF · reserve'] + 3); // the price of the gate being open: one question
    expect(table['SHADOW · label press of 20 (shadowShelfAll)']).toBeLessThanOrEqual(300); // was 463: 14 a parcel, not 23
    expect(table['SHADOW · label (shadowShelf)']).toBeLessThanOrEqual(24); // was 26
    expect(table['SHADOW · delivery (consumeOrderStock)']).toBeLessThanOrEqual(58); // was 63
  }, 120_000);

  it('a bulk press moves the same counters as one press per order, and an order with nothing to move costs no savepoint', async () => {
    forgetShadowGate();
    await db.$transaction((tx) => primeShadowOrders(tx, ['none']));
    await supply(id.A, `item-a-${tag}`, 50, id.W1);
    const three = await fresh(id.store, id.A, 3);
    await reserveAll(three);
    await label([three[0], three[1]]); // the third stays on the shelf
    const made = await count((tx) => shadowShelfAll(tx, three.map((o) => o.orderId)));
    const ops = async (o: { orderId: string }) => (await db.stockCounterEvent.findMany({ where: { orderId: o.orderId }, orderBy: { seq: 'asc' } })).map((e) => e.op);
    expect(await ops(three[0])).toEqual(['RESERVE', 'SHIP']);
    expect(await ops(three[1])).toEqual(['RESERVE', 'SHIP']);
    expect(await ops(three[2])).toEqual(['RESERVE']);
    expect(made).toBeLessThan(3 * 14 + 8);
    // nothing to move at all: the question of the press is all it costs (no savepoint)
    const sameAgain = await count((tx) => shadowShelfAll(tx, three.map((o) => o.orderId)));
    expect(sameAgain).toBeLessThanOrEqual(10); // the order lookup (3) and the prefetch (3 + 3 reads): the same for 3 orders or 300
    expect(await ops(three[0])).toEqual(['RESERVE', 'SHIP']);
  }, 60_000);
  it('a read that fails INSIDE the shadow rolls back to its savepoint, says SHADOW_ERROR once, and leaves the transaction usable (the legacy statements after it still run)', async () => {
    forgetShadowGate();
    await db.$transaction((tx) => primeShadowOrders(tx, ['none']));
    await supply(id.A, `item-a-${tag}`, 10, id.W1);
    const [o] = await fresh(id.store, id.A, 1);
    await reserveAll([o]);
    await label([o]);
    await db.$transaction(async (tx) => {
      // an empty look-alike of the events table in this transaction only: the shadow's own read of it fails
      await tx.$executeRawUnsafe('CREATE TEMP TABLE "stock_counter_events" (id int) ON COMMIT DROP');
      await shadowShelf(tx, o.orderId);
      await tx.$executeRawUnsafe('DROP TABLE pg_temp."stock_counter_events"');
      expect(Number((await tx.$queryRaw<{ n: bigint }[]>`SELECT 1::bigint AS n`)[0].n)).toBe(1); // the transaction is not aborted
    });
    const said = await db.auditLog.findMany({ where: { entity: 'Order', entityId: o.orderId, action: 'SHADOW_DIFF' } });
    expect(said.map((a) => (JSON.parse(a.newData ?? '{}') as { code: string }).code)).toEqual(['SHADOW_ERROR']);
    expect((await db.stockCounterEvent.findMany({ where: { orderId: o.orderId } })).map((e) => e.op)).toEqual(['RESERVE']); // nothing half-moved
  }, 60_000);
});
