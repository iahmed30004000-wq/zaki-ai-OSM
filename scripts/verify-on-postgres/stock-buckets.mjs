/**
 * THE STOCK BUCKETS ON REAL TABLES — the owner's model of 13/12 (متاح → محجوز → مشحون → مسلَّم) asked of the repo's REAL code
 * (`src/lib/stock-buckets.ts`, `reservation.ts`, `product-variants.ts`) on the REAL tables of the scratch PostgreSQL, with the owner's
 * worked example walked through the repo's REAL writers: `reserveOrderLines` (the confirmation) → the press «إغلاق الشحنة — سُلّمت
 * للشركة» (the rows its route writes) → `consumeOrderStock` (the delivery) → `receiveReturn` (the returns desk). The unit tests double
 * the database; the join from an order to its trolley, its receipt and its warehouse, and the `none` / `is: null` filters, only mean
 * something on a real engine.
 *
 * DEFINITION OF DONE:
 *   1. Runs only against the scratch database (`scratchUrl` + `assertScratchUrl`, DATABASE_URL set before `db.ts` is imported); imports the repo's own TypeScript under tsx.
 *   2. The readers go through the repo's own `db` connection, which cannot see another connection's open transaction, so this harness is not a rolled-back transaction like the others: everything it writes lives in ONE
 *      isolated store (its product, batches, warehouses, customers, orders, trolleys, receipts) and is DELETED at the end — except the audit row(s) the real receipt writes: `audit_logs` is append-only (a trigger refuses any DELETE), they hold ids and quantities only, and the scratch database is disposable — also when a case failed. The scratch database is disposable either way; the seeded companies are never touched.
 *   3. The cases: the owner's example (100 free → 50 confirmed → a trolley of 25 pressed → 22 delivered, 3 returned and RECEIVED: 53 · 25 · 0, 78 in the warehouse) · the press writes NO stock line and moves no batch · «متاح» is
 *      `availableStock`, the batches go down only at the delivery · a return the courier says is coming back is still «مشحون» until the desk counts it · a partial delivery owes back the refused units until the desk
 *      receives them · a printed waybill is not a handover · two warehouses read apart · two combinations read apart · a partly delivered parcel of two colours: each colour's owed-back and delivered
 *      is the line's first pieces, and the desk's own writer (`receiveReturn` → `restoreVariants`) puts back exactly those · the same parcel written the way `writeLineVariants` writes it (one instant for every piece: the reader
 *      keeps to what every order of the rows agrees on, and the desk's own writer stays inside it) · a partly delivered parcel the door never settled (no `deliveredQty`) is «راجع» only, never also
 *      «مسلَّم» (STK-14) · another company reads none of it.
 *   4. Exit code 0 when it ran to the end (and, with `--assert`, every case matched), 2 when a database/Prisma error stopped it, 3 when `--assert` found a mismatch.
 *
 *   node scripts/verify-on-postgres/stock-buckets.mjs [--assert]
 */
import * as prismaPackage from '@prisma/client';
import { argv, assertScratchUrl, relaunchUnderTsx, scratchUrl } from './lib.mjs';
import { COMPANY_OFF, COMPANY_ON, USERS } from './scenario.mjs';

relaunchUnderTsx(import.meta.url);

const PrismaClient = prismaPackage.PrismaClient ?? prismaPackage.default.PrismaClient;
const args = argv({ assert: 'flag' });
const url = scratchUrl();
assertScratchUrl(url);
process.env.DATABASE_URL = url;
for (const k of ['DIRECT_URL', 'SHADOW_DATABASE_URL']) delete process.env[k];
if (process.env.NODE_ENV === 'production') delete process.env.NODE_ENV;

const { bucketsForProducts, bucketsForVariants, unattributedBuckets } = await import('../../src/lib/stock-buckets.ts');
const { JIT_MODE, LIST_READ, PAGE_READ, PLAN_CACHE_MODE, SNAPSHOT_START, readPageBuckets } = await import('../../src/lib/stock-buckets-page.ts');
const { deliveredUnitsByProduct } = await import('../../src/lib/product-sold.ts');
const { availableStock, reserveOrderLines } = await import('../../src/lib/reservation.ts');
const { consumeOrderStock } = await import('../../src/lib/stock-consumption.ts');
const { receiveReturn } = await import('../../src/lib/return-receipt.ts');
const { db } = await import('../../src/lib/db.ts');
const probe = new PrismaClient({ datasourceUrl: url, log: [{ emit: 'stdout', level: 'error' }] });

/** A phone no real person has: the seed's own `09000xxxxx` shape, one per order of this run. */
const fakePhone = (n) => `09000${String(900 + n).padStart(5, '0')}`;

const mismatches = [];
function check(what, ok, detail = '') {
  if (ok) console.log(`${args.assert ? 'ASSERT OK    ' : 'ok           '}${what}`);
  else {
    console.log(`${args.assert ? 'ASSERT FAIL  ' : 'DIFFERENT    '}${what}${detail ? ` — ${detail}` : ''}`);
    mismatches.push(what);
  }
}
const same = (got, want) => JSON.stringify(got) === JSON.stringify(want);

let store = null;
let exit = 0;
/** The warehouses THIS run created — the only ones the cleanup may delete. */
const warehouseIds = [];

try {
  const company = await probe.company.findFirst({ where: { name: COMPANY_ON } });
  if (!company) throw new Error(`ما لقيت الشركة "${COMPANY_ON}" — شغّل seed.mjs أول.`);
  const country = await probe.country.findFirst({ where: { companyId: company.id, code: 'SY' } });
  const region = await probe.region.findFirst({ where: { countryId: country.id } });
  const admin = await probe.user.findFirst({ where: { email: USERS.adminOn.email } });
  if (!admin) throw new Error(`ما لقيت ${USERS.adminOn.email} — شغّل seed.mjs أول.`);

  const stamp = String(Date.now()).slice(-6);
  store = await probe.store.create({ data: { companyId: company.id, countryId: country.id, name: `KIT-SB-${stamp}`, slug: `kit-sb-${stamp}` } });
  const mkProduct = (suffix) =>
    probe.product.create({ data: { companyId: company.id, storeId: store.id, name: `منتج الدلاء ${suffix}`, sku: `KIT-SB${suffix}-${stamp}`, basePrice: 20, status: 'ACTIVE' } });
  const product = await mkProduct('A');
  const withCombinations = await mkProduct('V');
  const W1 = await probe.warehouse.create({ data: { companyId: company.id, countryId: country.id, name: `KIT-SB-W1-${stamp}` } });
  const W2 = await probe.warehouse.create({ data: { companyId: company.id, countryId: country.id, name: `KIT-SB-W2-${stamp}` } });
  warehouseIds.push(W1.id, W2.id);
  const mkBatch = (productId, qty, tag) =>
    probe.productionBatch.create({
      data: { companyId: company.id, storeId: store.id, productId, batchNumber: `KIT-SB-${tag}-${stamp}`, quantityProduced: qty, quantityRemaining: qty, costPerUnit: 3.25, productionDate: new Date('2026-10-01') },
    });
  await mkBatch(product.id, 100, 'A');

  let n = 0;
  // The pieces of a line are written one after another here, so each gets its OWN stamp (`createdAt` an instant apart): the order «the first pieces of the line» is then the order they are listed in,
  // never the luck of two inserts landing in the same millisecond. A `tiedAt` writes them the way `writeLineVariants` (one `createMany`) does: ONE instant for all of them.
  const BASE_AT = Date.UTC(2026, 11, 1);
  async function order(p, { quantity, warehouseId = null, pieces = [], held = null, tiedAt = null }) {
    n += 1;
    const cust = await probe.customer.create({
      data: { companyId: company.id, storeId: store.id, fullName: `زبون الدلاء ${n}`, phone: fakePhone(n), rawPhone: fakePhone(n), address: 'عنوان', city: region.name, country: 'SY', totalOrders: 1 },
    });
    const number = `KIT-SB-${stamp}-${n}`;
    const o = await probe.order.create({
      data: {
        companyId: company.id, countryId: country.id, storeId: store.id, orderNumber: number, merchantRef: number, regionId: region.id, customerId: cust.id, productId: p.id, quantity,
        sellingPrice: 20, shippingCost: 0, totalAmount: 20 * quantity, currency: country.currencyCode, estimatedCostOfGoods: 0, source: 'Manual', status: 'CONFIRMED',
        confirmationStatus: 'CONFIRMED', shippingStatus: 'NOT_READY', sourceWarehouseId: warehouseId,
      },
    });
    const item = await probe.orderItem.create({
      data: {
        companyId: company.id, orderId: o.id, productId: p.id, productName: p.name, quantity, freeQuantity: 0, unitPrice: 20, lineTotal: 20 * quantity, reservedQty: held ?? 0,
        // the delivery draws combinations down only for a line that carries its pieces' summary (`stock-consumption.ts`)
        variantSummary: pieces.length > 0 ? pieces.map((v) => `${v.label} ×${v.qty}`).join('، ') : null,
      },
    });
    for (const [i, v] of pieces.entries()) {
      await probe.orderItemVariant.create({
        data: {
          companyId: company.id, orderId: o.id, orderItemId: item.id, productId: p.id, variantId: v.id, label: v.label, quantity: v.qty, freeQuantity: 0, priceDelta: 0,
          createdAt: tiedAt ?? new Date(BASE_AT + (n * 100 + i) * 1000),
        },
      });
    }
    // The owner's own door: the confirmation reserves, in the order's own transaction. (A case that wants an exact hold writes it and skips this.)
    if (held === null) await db.$transaction((tx) => reserveOrderLines(tx, o.id, { allowNegativeStock: false }));
    return o;
  }
  const trolley = (tag) =>
    probe.shippingBatch.create({ data: { companyId: company.id, storeId: store.id, batchNumber: `KIT-SB-T${tag}-${stamp}`, status: 'READY', createdById: admin.id } });
  /** The rows the press «إغلاق الشحنة — سُلّمت للشركة» writes (`api/shipping-batches/[id]` PATCH): the trolley SHIPPED, every order on it SHIPPED and stamped. No stock line. */
  async function press(t, orderIds) {
    const at = new Date();
    await probe.shippingBatch.update({ where: { id: t.id }, data: { status: 'SHIPPED', shippedAt: at } });
    await probe.order.updateMany({ where: { id: { in: orderIds } }, data: { shippingStatus: 'SHIPPED', shippedAt: at } });
  }
  const join = (t, orderIds, extra = {}) =>
    probe.order.updateMany({ where: { id: { in: orderIds } }, data: { shippingBatchId: t.id, shippingStatus: 'READY_FOR_PICKUP', ...extra } });
  const read = async (p, extra = {}) => (await bucketsForProducts(db, { companyId: company.id, storeId: store.id, productIds: [p.id], ...extra })).get(p.id);
  const shelf = async (p) => (await probe.productionBatch.aggregate({ where: { productId: p.id }, _sum: { quantityRemaining: true } }))._sum.quantityRemaining ?? 0;
  const movements = (p) => probe.inventoryMovement.count({ where: { productId: p.id } });
  const pick = (b) => (b ? { free: b.free, booked: b.booked, shipped: b.shipped.total, inWarehouse: b.inWarehouse, owned: b.owned } : null);

  /* ── the owner's example ── */
  check('100 فاضية: متاح 100 · محجوز 0 · مشحون 0 · بالمستودع 100 · الكل 100', same(pick(await read(product)), { free: 100, booked: 0, shipped: 0, inWarehouse: 100, owned: 100 }), JSON.stringify(pick(await read(product))));

  const d = await order(product, { quantity: 22, warehouseId: W1.id });
  const r = await order(product, { quantity: 3, warehouseId: W1.id });
  const b = await order(product, { quantity: 25, warehouseId: W2.id });
  const confirmed = await read(product);
  check('انأكد 50 (بالـ reserveOrderLines الحقيقية): متاح 50 · محجوز 50 · مشحون 0', same(pick(confirmed), { free: 50, booked: 50, shipped: 0, inWarehouse: 100, owned: 100 }), JSON.stringify(pick(confirmed)));
  check('«متاح» هو availableStock نفسو', confirmed.free === (await availableStock(db, company.id, product.id, undefined, store.id)));

  const t1 = await trolley('1');
  await join(t1, [d.id, r.id], { labelPrintedAt: new Date() });
  check('انضمّوا لدفعة وانطبعت بوليصتهم: لسا بالمبنى — محجوز 50 · مشحون 0 (الطباعة مش تسليم)', same(pick(await read(product)), { free: 50, booked: 50, shipped: 0, inWarehouse: 100, owned: 100 }), JSON.stringify(pick(await read(product))));

  const linesBefore = await movements(product);
  const shelfBefore = await shelf(product);
  await press(t1, [d.id, r.id]);
  const pressed = await read(product);
  check('ضغطة «سُلّمت للشركة» على 25: متاح 50 · محجوز 25 · مشحون 25 · بالمستودع 75 · الكل 100', same(pick(pressed), { free: 50, booked: 25, shipped: 25, inWarehouse: 75, owned: 100 }), JSON.stringify(pick(pressed)));
  check('الضغطة ما كتبت سطر مخزون وما حرّكت دفعة (الدفعات بتنزل بالتسليم بس)', (await movements(product)) === linesBefore && (await shelf(product)) === shelfBefore);
  // The PAGE's own door (`readPageBuckets`: one read-only transaction, the whole shelf): the same numbers, with «راجع» already added up.
  const pageNow = (await readPageBuckets(db, { companyId: company.id, productIds: [product.id], options: PAGE_READ }))?.get(product.id);
  check('الصفحة (readPageBuckets) بنفس الأرقام: متاح 50 · محجوز 25 · مشحون 25 (مع المندوب 25، راجع 0) · بالمستودع 75 · الكل 100',
    same(pageNow, { free: 50, booked: 25, shipped: { total: 25, withCourier: 25, comingBack: 0 }, inWarehouse: 75, owned: 100 }), JSON.stringify(pageNow));

  // 22 delivered — the delivery's own transition, then the consumption, in one transaction (the order the doors use)
  await db.$transaction(async (tx) => {
    await tx.order.update({ where: { id: d.id }, data: { shippingStatus: 'DELIVERED', deliveredAt: new Date() } });
    await consumeOrderStock(tx, { orderId: d.id, companyId: company.id, userId: admin.id });
  });
  check('22 انسلّموا: الدفعات نزلت 22 (78) — وبس بالتسليم', (await shelf(product)) === 78);

  // 3 the courier says are coming back: still «مشحون» — «راجع» — until somebody here has them
  await probe.order.update({ where: { id: r.id }, data: { shippingStatus: 'RETURNED' } });
  const coming = await read(product);
  check('3 «راجعين» والمكتب لسا ما استلم: لسا مشحون (راجع 3)، ما رجعوا متاح', coming.shipped.returning === 3 && coming.shipped.total === 3 && coming.free === 50, JSON.stringify(coming));
  const pageComing = (await readPageBuckets(db, { companyId: company.id, productIds: [product.id], options: PAGE_READ }))?.get(product.id);
  check('والصفحة بتقول «راجع 3» مش «مع المندوب»، وما بتزيد المتاح', same(pageComing, { free: 50, booked: 25, shipped: { total: 3, withCourier: 0, comingBack: 3 }, inWarehouse: 75, owned: 78 }), JSON.stringify(pageComing));

  const ctx = { user: { id: admin.id }, companyId: company.id, storeId: store.id, minorUnit: country.minorUnit };
  const received = await receiveReturn(ctx, { orderId: r.id, receivedQty: 3, damagedQty: 0, chargeCourierFee: false });
  check('مكتب المرتجعات استلم الـ3 سليمين', received.ok === true, JSON.stringify(received.ok ? { ok: true } : received.body));
  const done = await read(product);
  check('بالنهاية: متاح 53 · محجوز 25 · مشحون 0 · بالمستودع 78 · الكل 78 (مثال المالك بالحرف)', same(pick(done), { free: 53, booked: 25, shipped: 0, inWarehouse: 78, owned: 78 }), JSON.stringify(pick(done)));
  check('«متاح» لسا availableStock', done.free === (await availableStock(db, company.id, product.id, undefined, store.id)));

  /* ── the page's transaction on a real engine: one connection, read-only, nothing left behind, a bounded number of statements ── */
  {
    const one = new PrismaClient({ datasourceUrl: `${url}${url.includes('?') ? '&' : '?'}connection_limit=1`, log: [{ emit: 'event', level: 'query' }] });
    const seen = [];
    one.$on('query', (e) => seen.push(String(e.query)));
    const [{ jit: jitBefore }] = await one.$queryRaw`SHOW jit`;
    seen.length = 0;
    const answer = await readPageBuckets(one, { companyId: company.id, productIds: [product.id], options: PAGE_READ });
    // What the page's own transaction sent, frozen BEFORE the `SHOW`s below (they are logged too and would match anything).
    const sent = seen.slice();
    const asked = sent.filter((q) => !/^\s*(BEGIN|COMMIT|SET |SELECT set_config)/i.test(q));
    check('الصفحة بتقرا بمعاملة وحدة وبعدد محدود من الاستعلامات (≤ 24، البوّابة STK-9)', answer !== null && asked.length > 0 && asked.length <= 24, `${asked.length} statements`);
    check('وبترجّع نفس أرقام القارئ: متاح 53 · محجوز 25 · مشحون 0 · بالمستودع 78 · الكل 78', same(answer?.get(product.id), { free: 53, booked: 25, shipped: { total: 0, withCourier: 0, comingBack: 0 }, inWarehouse: 78, owned: 78 }), JSON.stringify(answer?.get(product.id)));
    // The same single connection, after the page's transaction: nothing it set is still set (`set_config(…, true)` is local to it).
    const [{ plan_cache_mode: plan }] = await one.$queryRaw`SHOW plan_cache_mode`;
    const [{ statement_timeout: timeout }] = await one.$queryRaw`SHOW statement_timeout`;
    const [{ transaction_read_only: readOnly }] = await one.$queryRaw`SHOW transaction_read_only`;
    const [{ jit }] = await one.$queryRaw`SHOW jit`;
    check('ما بقي شي من إعدادات الصفحة على الاتصال بعدها (خطة تلقائية · بلا مهلة · مش للقراءة بس · JIT زي ما كان)', plan === 'auto' && timeout === '0' && readOnly === 'off' && jit === jitBefore, JSON.stringify({ plan, timeout, readOnly, jit, jitBefore }));
    // What the page's transaction really sent (the list frozen above, NOT the `SHOW`s that came after): the three settings, local to it.
    const settings = sent.filter((q) => /set_config/i.test(q));
    check(
      `وعبارة الإعدادات بتحطّ التلاتة محليّاً للمعاملة: مهلة العبارة · ${PLAN_CACHE_MODE} · JIT ${JIT_MODE}`,
      PLAN_CACHE_MODE === 'force_custom_plan' && JIT_MODE === 'off' && settings.length === 1 && /set_config\(\s*'statement_timeout'.*set_config\(\s*'plan_cache_mode'.*set_config\(\s*'jit'/is.test(settings[0]) && (settings[0].match(/,\s*true\s*\)/g) ?? []).length === 3,
      JSON.stringify(settings).slice(0, 300),
    );
    check('وحدّا أقصى لكل باب: الصفحة أقصر من القائمة', PAGE_READ.timeout < LIST_READ.timeout);
    // The statement the page opens with really is read-only on this engine: a write after it is refused by PostgreSQL itself.
    let refused = '';
    try {
      await one.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(SNAPSHOT_START);
        await tx.product.update({ where: { id: product.id }, data: { name: product.name } });
      });
    } catch (err) {
      refused = String(err?.message ?? err);
    }
    check('ولو حدا كتب بعد عبارة البداية، PostgreSQL نفسو بيرفض (read-only transaction)', /read-only transaction/i.test(refused), refused.slice(0, 160));
    await one.$disconnect();
  }

  /* ── a partial delivery owes back what the customer refused, until the desk counts it ── */
  const e = await order(product, { quantity: 5, warehouseId: W1.id });
  const t2 = await trolley('2');
  await join(t2, [e.id]);
  await press(t2, [e.id]);
  await probe.orderItem.updateMany({ where: { orderId: e.id }, data: { deliveredQty: 3 } });
  await db.$transaction(async (tx) => {
    await tx.order.update({ where: { id: e.id }, data: { shippingStatus: 'PARTIALLY_DELIVERED' } });
    await consumeOrderStock(tx, { orderId: e.id, companyId: company.id, userId: admin.id });
  });
  const partial = await read(product);
  check('تسليم جزئي (5، استلم 3): الدفعات 73، والـ2 المرفوضين مشحون «راجع من طرد مستهلَك» — الكل 75', (await shelf(product)) === 73 && partial.shipped.owedBack === 2 && partial.owned === 75 && partial.free === 48 && partial.inWarehouse === 73, JSON.stringify(partial));
  const partialReceipt = await receiveReturn(ctx, { orderId: e.id, receivedQty: 2, damagedQty: 0, chargeCourierFee: false });
  check('المكتب استلم الـ2', partialReceipt.ok === true, JSON.stringify(partialReceipt.ok ? { ok: true } : partialReceipt.body));
  const afterPartial = await read(product);
  check('بعد الاستلام: رجعوا للدفعات (75) ومتاح 50 · مشحون 0 · الكل 75', (await shelf(product)) === 75 && same(pick(afterPartial), { free: 50, booked: 25, shipped: 0, inWarehouse: 75, owned: 75 }), JSON.stringify(pick(afterPartial)));

  /* ── two warehouses read apart; the buckets of the orders that name none are their own ── */
  const atW1 = await read(product, { sourceWarehouseId: W1.id, onHandOf: new Map([[product.id, 50]]) });
  const atW2 = await read(product, { sourceWarehouseId: W2.id, onHandOf: new Map([[product.id, 25]]) });
  const nowhere = await read(product, { sourceWarehouseId: null, onHandOf: new Map([[product.id, 0]]) });
  check('مخزن 1 ما فيه محجوز ولا مشحون (طلباتو انتهت)، ومخزن 2 فيه الـ25 محجوزة', pick(atW1).booked === 0 && pick(atW1).shipped === 0 && pick(atW2).booked === 25 && pick(atW2).shipped === 0, JSON.stringify([pick(atW1), pick(atW2)]));
  check('الطلبات اللي ما سمّت مخزن: ولا واحد', nowhere.booked === 0 && nowhere.shipped.total === 0, JSON.stringify(nowhere));
  const t3 = await trolley('3');
  await join(t3, [b.id]);
  await press(t3, [b.id]);
  const w2Pressed = await read(product, { sourceWarehouseId: W2.id, onHandOf: new Map([[product.id, 25]]) });
  check('ضغطة على دفعة طلب مخزن 2: مشحون 25 بمخزن 2 بس', w2Pressed.shipped.withCourier === 25 && w2Pressed.booked === 0 && (await read(product, { sourceWarehouseId: W1.id, onHandOf: new Map([[product.id, 50]]) })).shipped.total === 0, JSON.stringify(pick(w2Pressed)));

  /* ── a transfer to a DIRECT courier takes an order back off the courier: the stamp is cleared and it is «محجوز» again, nothing written ── */
  await probe.order.update({ where: { id: b.id }, data: { shippedAt: null, shippingStatus: 'READY_FOR_PICKUP', shippingBatchId: (await trolley('4')).id } });
  const back = await read(product);
  check('نقل لمندوب فردي (مسح shippedAt ورجعو لدفعة مفتوحة): محجوز 25 من جديد، مشحون 0', back.booked === 25 && back.shipped.total === 0, JSON.stringify(pick(back)));

  /* ── two combinations (size × colour) read apart ── */
  await mkBatch(withCombinations.id, 30, 'V');
  const L = await probe.productVariant.create({ data: { companyId: company.id, productId: withCombinations.id, optionValues: '["L","black"]', label: 'L · أسود', onHand: 20 } });
  const M = await probe.productVariant.create({ data: { companyId: company.id, productId: withCombinations.id, optionValues: '["M","red"]', label: 'M · أحمر', onHand: 10 } });
  const o1 = await order(withCombinations, { quantity: 6, held: 6, pieces: [{ id: L.id, label: L.label, qty: 4 }, { id: M.id, label: M.label, qty: 2 }] });
  await order(withCombinations, { quantity: 3, held: 3, pieces: [{ id: L.id, label: L.label, qty: 3 }] });
  const t5 = await trolley('5');
  await join(t5, [o1.id]);
  await press(t5, [o1.id]);
  const combos = await bucketsForVariants(db, {
    companyId: company.id, productId: withCombinations.id, storeId: store.id,
    variants: [{ id: L.id, onHand: 20 }, { id: M.id, onHand: 10 }],
  });
  check('تركيبة L: متاح 13 · محجوز 3 · مشحون 4 · الكل 20', same(pick(combos.get(L.id)), { free: 13, booked: 3, shipped: 4, inWarehouse: 16, owned: 20 }), JSON.stringify(pick(combos.get(L.id))));
  check('تركيبة M: متاح 8 · محجوز 0 · مشحون 2 · الكل 10', same(pick(combos.get(M.id)), { free: 8, booked: 0, shipped: 2, inWarehouse: 8, owned: 10 }), JSON.stringify(pick(combos.get(M.id))));
  const productLevel = await read(withCombinations);
  check('وبتجمع لرقم المنتج: مشحون 6 · محجوز 3 · متاح 21', productLevel.shipped.total === 6 && productLevel.booked === 3 && productLevel.free === 21, JSON.stringify(pick(productLevel)));

  /* ── a partly delivered parcel of two colours: each colour's share is the line's FIRST pieces — and the desk's own writer puts exactly those back ── */
  const coloured = await mkProduct('C');
  await mkBatch(coloured.id, 40, 'C');
  const NAVY = await probe.productVariant.create({ data: { companyId: company.id, productId: coloured.id, optionValues: '["navy"]', label: 'كحلي', onHand: 25 } });
  const GREY = await probe.productVariant.create({ data: { companyId: company.id, productId: coloured.id, optionValues: '["grey"]', label: 'رمادي', onHand: 15 } });
  const colourOnHand = async () => ({
    navy: (await probe.productVariant.findUnique({ where: { id: NAVY.id }, select: { onHand: true } })).onHand,
    grey: (await probe.productVariant.findUnique({ where: { id: GREY.id }, select: { onHand: true } })).onHand,
  });
  const colours = async (withDelivered = true) =>
    bucketsForVariants(db, {
      companyId: company.id, productId: coloured.id, storeId: store.id, withDelivered,
      variants: [{ id: NAVY.id, onHand: (await colourOnHand()).navy }, { id: GREY.id, onHand: (await colourOnHand()).grey }],
    });
  const pieces5 = [{ id: NAVY.id, label: 'كحلي', qty: 3 }, { id: GREY.id, label: 'رمادي', qty: 2 }];
  const c1 = await order(coloured, { quantity: 5, held: 5, pieces: pieces5 });
  const t6 = await trolley('6');
  await join(t6, [c1.id]);
  await press(t6, [c1.id]);
  const handed = await colours();
  check('كحلي 3 ورمادي 2 مع المندوب بعد الضغطة: مشحون كحلي 3 · رمادي 2 (كل تركيبة لحالها)', handed.get(NAVY.id).shipped.withCourier === 3 && handed.get(GREY.id).shipped.withCourier === 2 && handed.get(NAVY.id).booked === 0, JSON.stringify([pick(handed.get(NAVY.id)), pick(handed.get(GREY.id))]));

  await probe.orderItem.updateMany({ where: { orderId: c1.id }, data: { deliveredQty: 3 } });
  await db.$transaction(async (tx) => {
    await tx.order.update({ where: { id: c1.id }, data: { shippingStatus: 'PARTIALLY_DELIVERED' } });
    await consumeOrderStock(tx, { orderId: c1.id, companyId: company.id, userId: admin.id });
  });
  const afterDelivery = await colours();
  const onHandAfterDelivery = await colourOnHand();
  check('التسليم الجزئي سحب القطع الخمسة من تركيباتها: كحلي 22 · رمادي 13', onHandAfterDelivery.navy === 22 && onHandAfterDelivery.grey === 13, JSON.stringify(onHandAfterDelivery));
  check('الراجع من الطرد المستهلَك: أول قطعتين من السطر، يعني كحلي 2 ورمادي 0 (الكل كحلي 24)', afterDelivery.get(NAVY.id).shipped.owedBack === 2 && afterDelivery.get(GREY.id).shipped.owedBack === 0 && afterDelivery.get(NAVY.id).owned === 24, JSON.stringify([afterDelivery.get(NAVY.id), afterDelivery.get(GREY.id)]));
  check('المسلَّم: الباقي بعد أول قطعتين، يعني كحلي 1 ورمادي 2 — ومجموعهم رقم deliveredUnitsByProduct للمنتج (3)', afterDelivery.get(NAVY.id).delivered === 1 && afterDelivery.get(GREY.id).delivered === 2 && (await deliveredUnitsByProduct(db, { companyId: company.id, storeId: store.id, productIds: [coloured.id] })).get(coloured.id) === 3);
  const colouredProduct = await read(coloured, { withDelivered: true });
  const gap = unattributedBuckets(colouredProduct, afterDelivery.values());
  check('مجموع التركيبات + «غير موزّع» = المنتج: راجع 2 · مسلَّم 3، ولا فرق بالراجع ولا بالمسلَّم', colouredProduct.shipped.owedBack === 2 && colouredProduct.delivered === 3 && gap.shipped.owedBack === 0 && gap.delivered === 0 && gap.shipped.total === 0, JSON.stringify({ colouredProduct, gap }));

  const desk = await receiveReturn(ctx, { orderId: c1.id, receivedQty: 2, damagedQty: 0, chargeCourierFee: false });
  check('المكتب استلم الـ2', desk.ok === true, JSON.stringify(desk.ok ? { ok: true } : desk.body));
  const onHandAfterDesk = await colourOnHand();
  check('الكاتب الحقيقي للمكتب رجّع بالضبط اللي القارئ قاله: كحلي 22+2 = 24 · رمادي 13', onHandAfterDesk.navy === 24 && onHandAfterDesk.grey === 13, JSON.stringify(onHandAfterDesk));
  const afterDesk = await colours();
  check('بعد الاستلام ما بقي راجع، والمسلَّم ما اتغيّر (كحلي 1 · رمادي 2)', afterDesk.get(NAVY.id).shipped.owedBack === 0 && afterDesk.get(NAVY.id).delivered === 1 && afterDesk.get(GREY.id).delivered === 2 && afterDesk.get(NAVY.id).owned === 24, JSON.stringify([afterDesk.get(NAVY.id), afterDesk.get(GREY.id)]));

  /* ── the same parcel written the way `writeLineVariants` writes it: ONE instant for every piece. The rows cannot say which two came back, so the reader keeps to what both orders agree on — and the desk's own writer, in whichever order the database hands it the rows, never contradicts it ── */
  const tiedProduct = await mkProduct('T');
  await mkBatch(tiedProduct.id, 40, 'T');
  const TNAVY = await probe.productVariant.create({ data: { companyId: company.id, productId: tiedProduct.id, optionValues: '["navy"]', label: 'كحلي', onHand: 25 } });
  const TGREY = await probe.productVariant.create({ data: { companyId: company.id, productId: tiedProduct.id, optionValues: '["grey"]', label: 'رمادي', onHand: 15 } });
  const tiedOnHand = async () => ({
    navy: (await probe.productVariant.findUnique({ where: { id: TNAVY.id }, select: { onHand: true } })).onHand,
    grey: (await probe.productVariant.findUnique({ where: { id: TGREY.id }, select: { onHand: true } })).onHand,
  });
  const tiedColours = async () => {
    const now = await tiedOnHand();
    return bucketsForVariants(db, {
      companyId: company.id, productId: tiedProduct.id, storeId: store.id, withDelivered: true,
      variants: [{ id: TNAVY.id, onHand: now.navy }, { id: TGREY.id, onHand: now.grey }],
    });
  };
  const ties = await order(tiedProduct, {
    quantity: 5, held: 5, tiedAt: new Date(Date.UTC(2026, 11, 2)),
    pieces: [{ id: TNAVY.id, label: 'كحلي', qty: 3 }, { id: TGREY.id, label: 'رمادي', qty: 2 }],
  });
  const t7 = await trolley('7');
  await join(t7, [ties.id]);
  await press(t7, [ties.id]);
  await probe.orderItem.updateMany({ where: { orderId: ties.id }, data: { deliveredQty: 3 } });
  await db.$transaction(async (tx) => {
    await tx.order.update({ where: { id: ties.id }, data: { shippingStatus: 'PARTIALLY_DELIVERED' } });
    await consumeOrderStock(tx, { orderId: ties.id, companyId: company.id, userId: admin.id });
  });
  const tiedBefore = await tiedColours();
  check(
    'قطع بتوقيت واحد: القارئ بيأكّد بس اللي ما بيتغيّر بأي ترتيب — راجع كحلي 0 ورمادي 0، مسلَّم كحلي 1 ورمادي 0',
    tiedBefore.get(TNAVY.id).shipped.owedBack === 0 && tiedBefore.get(TGREY.id).shipped.owedBack === 0 && tiedBefore.get(TNAVY.id).delivered === 1 && tiedBefore.get(TGREY.id).delivered === 0,
    JSON.stringify([tiedBefore.get(TNAVY.id), tiedBefore.get(TGREY.id)])
  );
  const tiedWhole = await read(tiedProduct, { withDelivered: true });
  const tiedGap = unattributedBuckets(tiedWhole, tiedBefore.values());
  check('والباقي «غير موزّع»: الراجع 2 (المنتج 2) والمسلَّم 2 (المنتج 3، المؤكد 1) — ولا قطعة ضاعت', tiedWhole.shipped.owedBack === 2 && tiedWhole.delivered === 3 && tiedGap.shipped.owedBack === 2 && tiedGap.delivered === 2, JSON.stringify({ tiedWhole, tiedGap }));
  const tiedDesk = await receiveReturn(ctx, { orderId: ties.id, receivedQty: 2, damagedQty: 0, chargeCourierFee: false });
  check('المكتب استلم الـ2', tiedDesk.ok === true, JSON.stringify(tiedDesk.ok ? { ok: true } : tiedDesk.body));
  const tiedAfterDesk = await tiedOnHand();
  const backNavy = tiedAfterDesk.navy - 22;
  const backGrey = tiedAfterDesk.grey - 13;
  check(
    'الكاتب الحقيقي رجّع قطعتين بالمجموع، وبأي ترتيب أعطتو القاعدة بيضل ضمن اللي القارئ ضمنه (الراجع المؤكد ≤ اللي رجع، والمسلَّم المؤكد ≤ اللي بقي)',
    backNavy + backGrey === 2 && backNavy >= (tiedBefore.get(TNAVY.id).shipped.owedBack) && backGrey >= (tiedBefore.get(TGREY.id).shipped.owedBack) &&
      3 - backNavy >= tiedBefore.get(TNAVY.id).delivered && 2 - backGrey >= tiedBefore.get(TGREY.id).delivered,
    JSON.stringify({ backNavy, backGrey })
  );
  const tiedAfter = await tiedColours();
  check('بعد الاستلام ما بقي راجع، والمسلَّم المؤكد ما اتغيّر', tiedAfter.get(TNAVY.id).shipped.owedBack === 0 && tiedAfter.get(TGREY.id).shipped.owedBack === 0 && tiedAfter.get(TNAVY.id).delivered === 1 && tiedAfter.get(TGREY.id).delivered === 0, JSON.stringify([tiedAfter.get(TNAVY.id), tiedAfter.get(TGREY.id)]));

  /* ── the odd parcel (BACKLOG STK-14, the coordinator's ruling of 13/12): PARTIALLY_DELIVERED and the door never wrote a delivered quantity. It is «راجع» ONLY — counted once, never also «مسلَّم» ── */
  const oddProduct = await mkProduct('O');
  await mkBatch(oddProduct.id, 30, 'O');
  const ONAVY = await probe.productVariant.create({ data: { companyId: company.id, productId: oddProduct.id, optionValues: '["navy"]', label: 'كحلي', onHand: 30 } });
  const oddOrder = await order(oddProduct, { quantity: 4, held: 4, pieces: [{ id: ONAVY.id, label: 'كحلي', qty: 4 }] });
  const oddTrolley = await trolley('9');
  await join(oddTrolley, [oddOrder.id]);
  await press(oddTrolley, [oddOrder.id]);
  await db.$transaction(async (tx) => {
    await tx.order.update({ where: { id: oddOrder.id }, data: { shippingStatus: 'PARTIALLY_DELIVERED' } }); // …and no `deliveredQty` on any line
    await consumeOrderStock(tx, { orderId: oddOrder.id, companyId: company.id, userId: admin.id });
  });
  const oddNow = await probe.productVariant.findUnique({ where: { id: ONAVY.id }, select: { onHand: true } });
  const oddWhole = await read(oddProduct, { withDelivered: true });
  const oddColours = await bucketsForVariants(db, { companyId: company.id, productId: oddProduct.id, storeId: store.id, withDelivered: true, variants: [{ id: ONAVY.id, onHand: oddNow.onHand }] });
  check('الطرد الجزئي بلا كمية مسلّمة: راجع 4 ومسلَّم 0 — الكل 30 (26 بالمستودع + 4 راجعين)', oddWhole.shipped.owedBack === 4 && oddWhole.delivered === 0 && oddWhole.inWarehouse === 26 && oddWhole.owned === 30, JSON.stringify(oddWhole));
  check('التركيبة نفسها: راجع 4 ومسلَّم 0، وما في فرق بـ«غير موزّع»', oddColours.get(ONAVY.id).shipped.owedBack === 4 && oddColours.get(ONAVY.id).delivered === 0 && unattributedBuckets(oddWhole, oddColours.values()).delivered === 0, JSON.stringify(oddColours.get(ONAVY.id)));
  check('وعدّاد المبيعات تبع الشاشات التانية (deliveredUnitsByProduct) لسا بيقول 4 — رقمها ما انلمس', (await deliveredUnitsByProduct(db, { companyId: company.id, storeId: store.id, productIds: [oddProduct.id] })).get(oddProduct.id) === 4);

  // another company reads none of it, though the ids are the very same ones
  const other = await probe.company.findFirst({ where: { name: COMPANY_OFF } });
  check('الشركة التانية موجودة بالبيانات الأولية (وإلا فحص العزل ما معناه شي)', Boolean(other), other ? '' : `ما لقيت الشركة "${COMPANY_OFF}" — شغّل seed.mjs أول.`);
  if (other) {
    const theirs = await bucketsForVariants(db, { companyId: other.id, productId: coloured.id, storeId: store.id, withDelivered: true, variants: [{ id: NAVY.id, onHand: 0 }] });
    check('شركة تانية بنفس الأرقام ما بتشوف ولا قطعة: كل شي صفر', same(pick(theirs.get(NAVY.id)), { free: 0, booked: 0, shipped: 0, inWarehouse: 0, owned: 0 }) && theirs.get(NAVY.id).delivered === 0, JSON.stringify(theirs.get(NAVY.id)));
  }
} catch (e) {
  console.error(`\nوقف الفحص بخطأ قاعدة/Prisma: ${e instanceof Error ? e.stack || e.message : e}`);
  exit = 2;
} finally {
  if (store) {
    try {
      const orders = await probe.order.findMany({ where: { storeId: store.id }, select: { id: true } });
      const orderIds = orders.map((o) => o.id);
      await probe.returnReceipt.deleteMany({ where: { orderId: { in: orderIds } } });
      await probe.orderItemVariant.deleteMany({ where: { orderId: { in: orderIds } } });
      await probe.order.deleteMany({ where: { storeId: store.id } });
      await probe.shippingBatch.deleteMany({ where: { storeId: store.id } });
      const products = await probe.product.findMany({ where: { storeId: store.id }, select: { id: true } });
      const productIds = products.map((p) => p.id);
      await probe.inventoryMovement.deleteMany({ where: { productId: { in: productIds } } });
      await probe.productVariant.deleteMany({ where: { productId: { in: productIds } } });
      await probe.productionBatch.deleteMany({ where: { storeId: store.id } });
      await probe.customer.deleteMany({ where: { storeId: store.id } });
      await probe.product.deleteMany({ where: { storeId: store.id } });
      await probe.warehouse.deleteMany({ where: { id: { in: warehouseIds }, companyId: store.companyId } });
      await probe.store.deleteMany({ where: { id: store.id } });
      console.log('\nانمسح كل اللي كتبو الفحص (المتجر المعزول، المنتجين، الدفعات، المخزنين، الزباين، الطلبات، الدفعات الشحن) — ما عدا سطر التدقيق اللي بيكتبه الاستلام الحقيقي (جدول التدقيق ما بينمسح منه، أرقام وكميات بس).');
    } catch (e) {
      console.error(`\nما قدرت أمسح بقايا الفحص (القاعدة تجريبية): ${e instanceof Error ? e.message : e}`);
    }
  }
  await probe.$disconnect();
  await db.$disconnect?.();
}

if (exit) process.exit(exit);
if (args.assert && mismatches.length) {
  console.error(`\nفرق (${mismatches.length}): ${mismatches.join(' | ')}`);
  process.exit(3);
}
process.exit(0);
