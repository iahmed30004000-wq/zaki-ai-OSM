/**
 * «جهّز العدّاد» ON A REAL POSTGRESQL (STK-48) — `previewCounterPrep` / `prepareCounter` (`src/lib/erp/counter-prep.ts`) and the SHADOW gate (`setCounterMode`, `changeCountryMode`).
 *
 * Needs a scratch database (`BASELINE_TEST_DATABASE_URL` or `ERP_OUTBOX_TEST_DATABASE_URL`, localhost, name starting `scratch_`), migrations applied. Skipped otherwise.
 *
 *   · a country with a store not placed in warehouses: the preview names the store and what to do, writes nothing; the press is refused (409) and writes nothing;
 *   · a country ready to go: one product already on the counter from an earlier SHADOW (its order then handed to the courier while the country was OFF), one product never counted.
 *     The preview says one new row, one row there and different, one order holding stock with its own counter lines, two differences — and writes nothing. SHADOW is refused.
 *     The press writes the new row, the catch-up SHIPs the handed order's units, the compare is zero, the mark and one audit row are written; the order is untouched.
 *     A second press writes nothing and says so. SHADOW is then allowed.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const URL_ = vi.hoisted(() => {
  const url = process.env.BASELINE_TEST_DATABASE_URL || process.env.ERP_OUTBOX_TEST_DATABASE_URL;
  // `src/lib/db` reads the address when it is first imported: set it before any import below
  if (url) process.env.DATABASE_URL = url;
  return url;
});

import { PrismaClient } from '@prisma/client';
import { applyCounterOp } from '../../src/lib/stock-counter';
import { diffAgainstCounters, planBackfill, readBackfillFacts } from '../../src/lib/erp/backfill';
import { prepareCounter, previewCounterPrep } from '../../src/lib/erp/counter-prep';
import { counterPreparedKey } from '../../src/lib/erp/counter-prepared';
import { setCounterMode } from '../../src/lib/erp/counter-mode';
import { changeCountryMode } from '../../src/lib/erp/switches';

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

  const counter = (w: string, item: string) => db.stockCounter.findUnique({ where: { companyId_warehouseId_itemKey_variantKey: { companyId: id.company, warehouseId: w, itemKey: item, variantKey: '' } } });
  const footprint = async () => ({
    counters: await db.stockCounter.count({ where: { companyId: id.company } }),
    events: await db.stockCounterEvent.count({ where: { companyId: id.company } }),
    marks: await db.systemSetting.count({ where: { key: { in: [counterPreparedKey(id.country), counterPreparedKey(id.country2)] } } }),
    audits: await db.auditLog.count({ where: { companyId: id.company } }),
  });

  beforeAll(async () => {
    const company = await db.company.create({ data: { name: `PREP-${tag}` } });
    id.company = company.id;
    id.user = (await db.user.create({ data: { companyId: company.id, email: `prep-${tag}@x.test`, name: 'المالك', passwordHash: 'x', role: 'COMPANY_ADMIN' } })).id;
    id.country = (await db.country.create({ data: { companyId: company.id, code: 'ZZ', name: 'بلد جاهز', currencyCode: 'USD' } })).id;
    id.country2 = (await db.country.create({ data: { companyId: company.id, code: 'ZY', name: 'بلد ناقص', currencyCode: 'USD' } })).id;
    id.region = (await db.region.create({ data: { countryId: id.country, name: 'منطقة' } })).id;
    id.store = (await db.store.create({ data: { companyId: company.id, countryId: id.country, name: `متجر جاهز ${tag}`, slug: `prep-${tag}` } })).id;
    id.store2 = (await db.store.create({ data: { companyId: company.id, countryId: id.country2, name: `متجر مش موزّع ${tag}`, slug: `prep2-${tag}` } })).id;
    id.W1 = (await db.warehouse.create({ data: { companyId: company.id, countryId: id.country, name: `مخزن أ ${tag}` } })).id;
    await db.warehousePlacement.create({ data: { companyId: company.id, storeId: id.store, countedByName: 'اختبار', countedAt: new Date(), recordedById: id.user, oldStockWarehouseId: id.W1, oldStockMovedAt: new Date() } });
    const product = (name: string, storeId: string, item: string) => db.product.create({ data: { companyId: company.id, storeId, name, sku: `PREP-${name}-${tag}`, basePrice: 20, status: 'ACTIVE', erpItemId: item } });
    const batch = (productId: string, storeId: string, qty: number, warehouseId: string | null) =>
      db.productionBatch.create({ data: { companyId: company.id, storeId, productId, batchNumber: `PREP-${++n}-${tag}`, quantityProduced: qty, quantityRemaining: qty, costPerUnit: 3, warehouseId } });
    id.A = (await product('أ', id.store, `item-a-${tag}`)).id;
    id.B = (await product('ب', id.store, `item-b-${tag}`)).id;
    id.P2 = (await product('ناقص', id.store2, `item-p-${tag}`)).id;
    await batch(id.A, id.store, 10, id.W1);
    await batch(id.B, id.store, 5, id.W1);
    await batch(id.P2, id.store2, 3, null);

    // an order holding 2 of A on W1, still on our floor
    const customer = await db.customer.create({ data: { companyId: company.id, storeId: id.store, fullName: `x-${tag}`, phone: `0${tag}`, rawPhone: `0${tag}`, address: 'x', city: 'x', country: 'ZZ', totalOrders: 1 } });
    const order = await db.order.create({
      data: {
        companyId: company.id, countryId: id.country, storeId: id.store, orderNumber: `PREP-${tag}-1`, merchantRef: `PREP-${tag}-1`, regionId: id.region, customerId: customer.id,
        productId: id.A, quantity: 2, sellingPrice: 20, shippingCost: 0, totalAmount: 40, currency: 'USD', estimatedCostOfGoods: 3, source: 'Manual',
        status: 'CONFIRMED', confirmationStatus: 'CONFIRMED', shippingStatus: 'READY_FOR_SHIPPING', sourceWarehouseId: id.W1,
      },
    });
    id.order = order.id;
    id.line = (await db.orderItem.create({ data: { companyId: company.id, orderId: order.id, productId: id.A, productName: 'سطر', quantity: 2, reservedQty: 2, reservedWarehouseId: id.W1, unitPrice: 20, lineTotal: 40 } })).id;

    // A was on the counter from an earlier SHADOW: its ten received, the order's two reserved ON THE ORDER'S OWN LINE
    await db.$transaction((tx) => applyCounterOp(tx, { companyId: company.id, key: `prep-rc-${tag}`, source: 'ERP', steps: [{ op: 'RECEIPT', warehouseId: id.W1, itemKey: `item-a-${tag}`, variantKey: '', qty: 10 }] }));
    await db.$transaction((tx) =>
      applyCounterOp(tx, { companyId: company.id, key: `prep-rs-${tag}`, source: 'OMS', steps: [{ op: 'RESERVE', warehouseId: id.W1, itemKey: `item-a-${tag}`, variantKey: '', qty: 2, orderId: order.id, orderItemId: id.line, orderNumber: order.orderNumber, storeId: id.store }] })
    );
    // …and while the country was OFF the courier took the parcel: the shelves say «shipped», the counter still «reserved»
    await db.order.update({ where: { id: order.id }, data: { shippingStatus: 'SHIPPED', shippedAt: new Date() } });
  });

  afterAll(async () => {
    await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('ALTER TABLE "stock_counter_events" DISABLE TRIGGER stock_counter_events_no_delete');
      await tx.$executeRaw`DELETE FROM "stock_counter_events" WHERE "company_id" = ${id.company}`;
      await tx.$executeRawUnsafe('ALTER TABLE "stock_counter_events" ENABLE TRIGGER stock_counter_events_no_delete');
    });
    await db.stockCounter.deleteMany({ where: { companyId: id.company } });
    await db.erpOutboxPending.deleteMany({ where: { companyId: id.company } });
    await db.systemSetting.deleteMany({ where: { key: { in: [counterPreparedKey(id.country), counterPreparedKey(id.country2), `erp.counter.mode:${id.country}`, `erp.counter.mode:${id.country2}`] } } });
    await db.$disconnect();
  });

  it('a country with a store not placed: the preview names it and says what to do, and writes nothing; the press is refused and writes nothing', async () => {
    const before = await footprint();
    const r = await previewCounterPrep(id.company, id.country2);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.preview.canPrepare).toBe(false);
    expect(r.preview.problems.join('\n')).toContain(`متجر مش موزّع ${tag}`);
    expect(r.preview.problems.join('\n')).toContain('وزّع الرصيد على المخازن');
    const p = await prepareCounter(id.company, id.user, id.country2);
    expect(p).toMatchObject({ ok: false, status: 409, code: 'PREP_BLOCKED' });
    expect((p as { problems?: string[] }).problems?.length).toBeGreaterThan(0);
    expect(await footprint()).toEqual(before);
  });

  it('the preview of a ready country: one new row, one row there and different, one holding order with counter lines, two differences today (B missing, A differs) — nothing written', async () => {
    const before = await footprint();
    const r = await previewCounterPrep(id.company, id.country);
    if (!r.ok) throw new Error(r.error);
    expect(r.preview).toMatchObject({ canPrepare: true, problems: [], write: { newRows: 1, alreadyThere: 1, differing: 1 }, holding: { orders: 1, withCounterLines: 1 }, differences: 2, prepared: null });
    expect(JSON.stringify(r.preview)).not.toContain(`x-${tag}`); // no customer in the answer
    expect(await footprint()).toEqual(before);
  });

  it('SHADOW is refused before the press — by the door and by the writer itself', async () => {
    expect(await changeCountryMode(id.company, id.user, id.country, 'SHADOW')).toMatchObject({ ok: false, status: 409, code: 'COUNTER_NOT_PREPARED' });
    await expect(setCounterMode(id.country, 'SHADOW', id.user)).rejects.toThrow('COUNTER_NOT_PREPARED');
    expect(await db.systemSetting.findUnique({ where: { key: `erp.counter.mode:${id.country}` } })).toBeNull(); // the lock's row was rolled back with the refusal
  });

  it('the press writes the plan, catches the handed order up, compares zero, marks the country and audits once; the order is untouched', async () => {
    const orderBefore = await db.order.findUniqueOrThrow({ where: { id: id.order } });
    const r = await prepareCounter(id.company, id.user, id.country);
    if (!r.ok) throw new Error(`${r.code}: ${r.error} ${JSON.stringify((r as { problems?: string[] }).problems ?? [])}`);
    expect(r.result).toMatchObject({ already: false, written: 1, alreadyThere: 1, caughtUp: 1, holding: 1 });
    expect(await counter(id.W1, `item-a-${tag}`)).toMatchObject({ available: 8, reserved: 0, shipped: 2 });
    expect(await counter(id.W1, `item-b-${tag}`)).toMatchObject({ available: 5, reserved: 0, shipped: 0 });
    const zero = await db.$transaction(async (tx) => diffAgainstCounters(tx, id.company, planBackfill(await readBackfillFacts(tx, { companyId: id.company, countryId: id.country })), [id.W1]));
    expect(zero).toEqual([]);
    const mark = await db.systemSetting.findUniqueOrThrow({ where: { key: counterPreparedKey(id.country) } });
    expect(JSON.parse(mark.value)).toMatchObject({ byId: id.user, written: 1, caughtUp: 1, holding: 1 });
    expect(await db.auditLog.count({ where: { companyId: id.company, action: 'ERP_COUNTER_PREPARED', entityId: id.country } })).toBe(1);
    expect(await db.auditLog.count({ where: { companyId: id.company, action: 'SHADOW_DIFF' } })).toBe(0);
    expect(await db.order.findUniqueOrThrow({ where: { id: id.order } })).toEqual(orderBefore);
  });

  it('a second press writes nothing and says so', async () => {
    const before = await footprint();
    const r = await prepareCounter(id.company, id.user, id.country);
    if (!r.ok) throw new Error(r.error);
    expect(r.result).toMatchObject({ already: true, written: 0, caughtUp: 0 });
    expect(r.result.message).toContain('ما انكتب شي');
    expect(await footprint()).toEqual(before);
  });

  it('SHADOW is allowed after the press; the unprepared country is still refused', async () => {
    expect(await changeCountryMode(id.company, id.user, id.country, 'SHADOW')).toMatchObject({ ok: true });
    expect(await previewCounterPrep(id.company, id.country)).toMatchObject({ ok: true, preview: { canPrepare: false } }); // in SHADOW the press is shut
    expect(await setCounterMode(id.country, 'OFF', id.user)).toBe('SHADOW');
    await expect(setCounterMode(id.country2, 'SHADOW', id.user)).rejects.toThrow('COUNTER_NOT_PREPARED');
    // back to OFF voided the mark: SHADOW again needs a new press
    expect(JSON.parse((await db.systemSetting.findUniqueOrThrow({ where: { key: counterPreparedKey(id.country) } })).value)).toMatchObject({ voidedAt: expect.any(String) });
    await expect(setCounterMode(id.country, 'SHADOW', id.user)).rejects.toThrow('COUNTER_NOT_PREPARED');
  });
});
