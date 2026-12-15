/**
 * THE COLOUR CARD'S SHELF ON REAL TABLES — what a person standing at the shelf should find of each colour, asked of the repo's REAL code
 * (`src/lib/product-variants.ts › offShelfOfVariants`, `src/lib/variant-shelf.ts › readVariantShelf`, `src/lib/warehouse-count.ts`, `src/lib/warehouse-figures.ts`)
 * on the REAL tables of the scratch PostgreSQL — PR-4 of «مشحون» (the owner's model of 13/12). The unit tests answer those reads from an in-memory double;
 * whether the SQL means what the double says — the union `OR` with the courier's `shippingBatch: { is: { status: { in } } }` relation, the grouped pieces
 * read through their line AND its order, the one transaction with its three settings — only a real PostgreSQL can say. This asks it.
 *
 * DEFINITION OF DONE:
 *   1. Runs only against the scratch database (`scratchUrl` + `assertScratchUrl`, DATABASE_URL set before `db.ts` is imported); imports the repo's own TypeScript under tsx.
 *      READS only: the rows it writes are its fixture (an isolated store, its products, batches, warehouses, trolleys, orders) and are DELETED at the end, also when a case failed.
 *      No stock line, no batch and no count is written by what it asks (it checks that too).
 *   2. The cases, every figure written here by hand from the rows, never through the function under test:
 *      · the pieces off the shelf per colour — store-wide, per warehouse, and for the orders that name none — over a parcel still on the shelf, a printed waybill on an open trolley, a
 *        parcel that joined a trolley AFTER the press (no waybill, no stamp), a parcel on a closed trolley, a shipped one, a returned one not yet received, a delivered one, and one with no warehouse;
 *      · the OLD line (waybill or shipped) against the NEW one (and the courier): the same rows give the same pieces except exactly the two parcels only the courier's term finds;
 *      · another store's order that names the very same colour is not counted;
 *      · `readVariantShelf`: the shelf, the buckets and the per-warehouse shelf of every colour; the gap that is null when the colours add up to the batches and is the difference when they do not;
 *      · the count sheet and the colour card agree: Σ colours' shelf of a warehouse = the quick count's expected of the product in it;
 *      · the balances' figures per warehouse (`warehouseHolds` with the courier's units): reserved · with the courier · packed and waiting · in the warehouse · booked;
 *      · a PLACED store's pieces off the shelf on orders that name no warehouse (`noWarehouse`, the 7 navy of the order that names none): said per colour, in no warehouse's figure, absent for an unplaced store;
      · the ERP counters' PLAN asks the COURIER's question since PR-6 (`readBackfillFacts` asks `handedToCourier`, like its live twin `shadow-shelf.ts`: the handover, not the waybill): a printed waybill on an open
        trolley is still «reserved» there, a parcel on a handed trolley with no waybill and no stamp is «shipped», its «shipped» per warehouse equals the balances' «مع الشحن», and an order on no trolley
        is on the shelf while sealed trolleys exist (the NOT/NULL trap a `NOT (shippingBatch is …)` would fall into);
      · the card's transaction on a real engine: one connection, READ ONLY, the three settings local to it, nothing left on the connection, a bounded number of statements;
 *      · a world of 1500 orders over 12 colours and 3 warehouses read against a hand-made oracle, and timed (BACKLOG STK-25: the card has its own ceiling, `PAGE_READ`).
 *   3. Exit code 0 when it ran to the end (and, with `--assert`, every case matched), 2 when a database/Prisma error stopped it, 3 when `--assert` found a mismatch.
 *
 *   node scripts/verify-on-postgres/colour-count.mjs [--assert]
 */
import { randomUUID } from 'node:crypto';
import * as prismaPackage from '@prisma/client';
import { argv, assertScratchUrl, relaunchUnderTsx, scratchUrl } from './lib.mjs';
import { COMPANY_ON, USERS } from './scenario.mjs';

relaunchUnderTsx(import.meta.url);

const PrismaClient = prismaPackage.PrismaClient ?? prismaPackage.default.PrismaClient;
const args = argv({ assert: 'flag' });
const url = scratchUrl();
assertScratchUrl(url);
process.env.DATABASE_URL = url;
for (const k of ['DIRECT_URL', 'SHADOW_DATABASE_URL']) delete process.env[k];
if (process.env.NODE_ENV === 'production') delete process.env.NODE_ENV;

const { offShelfOfVariants } = await import('../../src/lib/product-variants.ts');
const { readVariantShelf, shelfCountOf } = await import('../../src/lib/variant-shelf.ts');
const { figureOf, unsourcedHolds, warehouseHolds } = await import('../../src/lib/warehouse-figures.ts');
const { expectedInWarehouse, offTheShelfOrHandedWhere } = await import('../../src/lib/warehouse-count.ts');
const { offTheShelfWhere } = await import('../../src/lib/order-state.ts');
const { holdingWhere } = await import('../../src/lib/reservation.ts');
const { PAGE_READ } = await import('../../src/lib/stock-buckets-page.ts');
const { readBackfillFacts } = await import('../../src/lib/erp/backfill.ts');
const { db } = await import('../../src/lib/db.ts');
const probe = new PrismaClient({ datasourceUrl: url, log: [{ emit: 'stdout', level: 'error' }] });

const mismatches = [];
function check(what, ok, detail = '') {
  if (ok) console.log(`${args.assert ? 'ASSERT OK    ' : 'ok           '}${what}`);
  else {
    console.log(`${args.assert ? 'ASSERT FAIL  ' : 'DIFFERENT    '}${what}${detail ? ` — ${detail}` : ''}`);
    mismatches.push(what);
  }
}
const same = (got, want) => JSON.stringify(got) === JSON.stringify(want);
const byLabel = (map, ids) => Object.fromEntries(Object.entries(ids).map(([label, id]) => [label, map.get(id) ?? 0]));

let store = null;
let otherStore = null;
let exit = 0;
const warehouseIds = [];

try {
  const company = await probe.company.findFirst({ where: { name: COMPANY_ON } });
  if (!company) throw new Error(`ما لقيت الشركة "${COMPANY_ON}" — شغّل seed.mjs أول.`);
  const country = await probe.country.findFirst({ where: { companyId: company.id, code: 'SY' } });
  const region = await probe.region.findFirst({ where: { countryId: country.id } });
  const admin = await probe.user.findFirst({ where: { email: USERS.adminOn.email } });
  if (!admin) throw new Error(`ما لقيت ${USERS.adminOn.email} — شغّل seed.mjs أول.`);

  const stamp = String(Date.now()).slice(-6);
  store = await probe.store.create({ data: { companyId: company.id, countryId: country.id, name: `KIT-CC-${stamp}`, slug: `kit-cc-${stamp}` } });
  otherStore = await probe.store.create({ data: { companyId: company.id, countryId: country.id, name: `KIT-CC2-${stamp}`, slug: `kit-cc2-${stamp}` } });
  const mkWarehouse = async (tag) => {
    const w = await probe.warehouse.create({ data: { companyId: company.id, countryId: country.id, name: `KIT-CC-${tag}-${stamp}` } });
    warehouseIds.push(w.id);
    return w;
  };
  const W1 = await mkWarehouse('W1');
  const W2 = await mkWarehouse('W2');
  const W3 = await mkWarehouse('W3');
  const mkProduct = (s, suffix) =>
    probe.product.create({ data: { companyId: company.id, storeId: s.id, name: `منتج الألوان ${suffix}`, sku: `KIT-CC${suffix}-${stamp}`, basePrice: 20, status: 'ACTIVE' } });
  const mkBatch = (productId, qty, tag, warehouseId) =>
    probe.productionBatch.create({
      data: { companyId: company.id, storeId: store.id, productId, batchNumber: `KIT-CC-${tag}-${stamp}`, quantityProduced: qty, quantityRemaining: qty, costPerUnit: 3.25, productionDate: new Date('2026-10-01'), warehouseId },
    });
  const mkVariant = async (productId, label, option, stored) => {
    const v = await probe.productVariant.create({ data: { companyId: company.id, productId, optionValues: JSON.stringify([option]), label, onHand: Object.values(stored).reduce((s, n) => s + n, 0) } });
    for (const [warehouseId, onHand] of Object.entries(stored)) await probe.productVariantStock.create({ data: { companyId: company.id, variantId: v.id, warehouseId, onHand } });
    return v;
  };
  /** A phone no real person has: the seed's own `09000xxxxx` shape. */
  const fakePhone = (k) => `09000${String(900 + k).padStart(5, '0')}`;
  const mkCustomer = (s, k) =>
    probe.customer.create({
      data: { companyId: company.id, storeId: s.id, fullName: `زبون الألوان ${k}`, phone: fakePhone(k), rawPhone: fakePhone(k), address: 'عنوان', city: region.name, country: 'SY', totalOrders: 1 },
    });
  const customer = await mkCustomer(store, 1);
  const otherCustomer = await mkCustomer(otherStore, 2);
  const trolley = (tag, status) =>
    probe.shippingBatch.create({
      data: { companyId: company.id, storeId: store.id, batchNumber: `KIT-CC-T${tag}-${stamp}`, status, shippedAt: status === 'READY' ? null : new Date(), createdById: admin.id },
    });

  let n = 0;
  /** One order of one product with its pieces. `held` is the line's `reservedQty` (0 = the delivery already took it). */
  async function order(p, s, who, { held, pieces, warehouseId = null, shippingStatus = 'NOT_READY', labelPrintedAt = null, shippedAt = null, shippingBatchId = null }) {
    n += 1;
    const number = `KIT-CC-${stamp}-${n}`;
    const quantity = pieces.reduce((sum, x) => sum + x.qty, 0);
    const o = await probe.order.create({
      data: {
        companyId: company.id, countryId: country.id, storeId: s.id, orderNumber: number, merchantRef: number, regionId: region.id, customerId: who.id, productId: p.id, quantity,
        sellingPrice: 20, shippingCost: 0, totalAmount: 20 * quantity, currency: country.currencyCode, estimatedCostOfGoods: 0, source: 'Manual', status: 'CONFIRMED',
        confirmationStatus: 'CONFIRMED', shippingStatus, sourceWarehouseId: warehouseId, labelPrintedAt, shippedAt, shippingBatchId,
      },
    });
    const item = await probe.orderItem.create({
      data: { companyId: company.id, orderId: o.id, productId: p.id, productName: p.name, quantity, freeQuantity: 0, unitPrice: 20, lineTotal: 20 * quantity, reservedQty: held },
    });
    for (const v of pieces) {
      await probe.orderItemVariant.create({
        data: { companyId: company.id, orderId: o.id, orderItemId: item.id, productId: p.id, variantId: v.id, label: v.label, quantity: v.qty, freeQuantity: 0, priceDelta: 0 },
      });
    }
    return o;
  }

  /* ══ the hoodie-like product: three colours, two warehouses, nine parcels in every state the shelf has to tell apart ══ */
  const H = await mkProduct(store, 'H');
  const batchW1 = await mkBatch(H.id, 82, 'H1', W1.id);
  await mkBatch(H.id, 30, 'H2', W2.id);
  const navy = await mkVariant(H.id, 'كحلي', 'navy', { [W1.id]: 40, [W2.id]: 20 });
  const grey = await mkVariant(H.id, 'رمادي', 'grey', { [W1.id]: 30, [W2.id]: 10 });
  const red = await mkVariant(H.id, 'أحمر', 'red', { [W1.id]: 12 });
  const COLOURS = { navy: navy.id, grey: grey.id, red: red.id };
  const piece = (v, qty) => ({ id: v.id, label: v.label, qty });
  const tOpen = await trolley('open', 'READY');
  const tSent = await trolley('sent', 'SHIPPED');
  const tClosed = await trolley('closed', 'CLOSED');
  const now = new Date();
  // 1 · on the shelf: confirmed, nothing printed, on no trolley
  await order(H, store, customer, { held: 3, pieces: [piece(navy, 3)], warehouseId: W1.id });
  // 2 · packed under a printed waybill on a trolley still being filled — off the shelf, NOT with the courier
  await order(H, store, customer, { held: 3, pieces: [piece(navy, 2), piece(grey, 1)], warehouseId: W1.id, shippingStatus: 'READY_FOR_PICKUP', labelPrintedAt: now, shippingBatchId: tOpen.id });
  // 3 · joined a trolley AFTER the press: no waybill, no stamp, «جاهز للشحن» — but the trolley is the courier's
  await order(H, store, customer, { held: 4, pieces: [piece(navy, 4)], warehouseId: W1.id, shippingStatus: 'READY_FOR_SHIPPING', shippingBatchId: tSent.id });
  // 4 · on a closed trolley, no waybill, no stamp
  await order(H, store, customer, { held: 5, pieces: [piece(grey, 5)], warehouseId: W2.id, shippingStatus: 'READY_FOR_PICKUP', shippingBatchId: tClosed.id });
  // 5 · shipped the ordinary way
  await order(H, store, customer, { held: 6, pieces: [piece(navy, 6)], warehouseId: W2.id, shippingStatus: 'SHIPPED', shippedAt: now });
  // 6 · coming back, the desk has not received it: still held, still with the courier
  await order(H, store, customer, { held: 2, pieces: [piece(red, 2)], warehouseId: W1.id, shippingStatus: 'RETURNED', shippedAt: now });
  // 7 · delivered: the delivery took the stock off the books and the hold with it
  await order(H, store, customer, { held: 0, pieces: [piece(grey, 3)], warehouseId: W1.id, shippingStatus: 'DELIVERED', shippedAt: now });
  // 8 · shipped, and the order names no warehouse
  await order(H, store, customer, { held: 7, pieces: [piece(navy, 7)], warehouseId: null, shippingStatus: 'SHIPPED', shippedAt: now });

  const off = (extra = {}) => offShelfOfVariants(db, { companyId: company.id, productId: H.id, variantIds: Object.values(COLOURS), storeId: store.id, ...extra });

  /* ── the pieces off the shelf ── */
  check('القطع الطالعة عن الرف لكل لون (المتجر كله): كحلي 19 · رمادي 6 · أحمر 2', same(byLabel(await off(), COLOURS), { navy: 19, grey: 6, red: 2 }), JSON.stringify(byLabel(await off(), COLOURS)));
  check('مخزن 1: كحلي 6 · رمادي 1 · أحمر 2', same(byLabel(await off({ sourceWarehouseId: W1.id }), COLOURS), { navy: 6, grey: 1, red: 2 }), JSON.stringify(byLabel(await off({ sourceWarehouseId: W1.id }), COLOURS)));
  check('مخزن 2: كحلي 6 · رمادي 5 · أحمر 0', same(byLabel(await off({ sourceWarehouseId: W2.id }), COLOURS), { navy: 6, grey: 5, red: 0 }), JSON.stringify(byLabel(await off({ sourceWarehouseId: W2.id }), COLOURS)));
  check('الطلبات اللي ما سمّت مخزن: كحلي 7 بس', same(byLabel(await off({ sourceWarehouseId: null }), COLOURS), { navy: 7, grey: 0, red: 0 }), JSON.stringify(byLabel(await off({ sourceWarehouseId: null }), COLOURS)));

  // The OLD line (waybill or shipped), asked of the same rows the way `offShelfHoldingWhere` asked it before the courier's term.
  const held = holdingWhere({ companyId: company.id, productId: { in: [H.id] }, storeId: store.id });
  const oldRows = await probe.orderItemVariant.groupBy({
    by: ['variantId'],
    where: { variantId: { in: Object.values(COLOURS) }, orderItem: { ...held, order: { ...held.order, ...offTheShelfWhere() } } },
    _sum: { quantity: true, freeQuantity: true },
  });
  const oldOff = new Map(oldRows.map((r) => [r.variantId, (r._sum?.quantity ?? 0) + (r._sum?.freeQuantity ?? 0)]));
  check('الخط القديم (بوليصة أو شحن) على نفس الصفوف: كحلي 15 · رمادي 1 · أحمر 2', same(byLabel(oldOff, COLOURS), { navy: 15, grey: 1, red: 2 }), JSON.stringify(byLabel(oldOff, COLOURS)));
  const newOff = await off();
  check('الفرق بين القديم والجديد هو الطردين اللي ما بيلاقيهم إلا حدّ الشركة بالضبط: كحلي 4 (الطلب 3) · رمادي 5 (الطلب 4)',
    same(Object.fromEntries(Object.entries(COLOURS).map(([k, id]) => [k, (newOff.get(id) ?? 0) - (oldOff.get(id) ?? 0)])), { navy: 4, grey: 5, red: 0 }));

  /* ── another store's order that names the very same colour is not counted ── */
  const X = await mkProduct(store, 'X');
  const xv = await mkVariant(X.id, 'لون', 'x', { [W1.id]: 10 });
  const xOrder = (s, who) => order(X, s, who, { held: 4, pieces: [piece(xv, 4)], warehouseId: W1.id, shippingStatus: 'SHIPPED', shippedAt: now });
  await xOrder(otherStore, otherCustomer);
  const xAsk = (storeId) => offShelfOfVariants(db, { companyId: company.id, productId: X.id, variantIds: [xv.id], storeId }).then((m) => m.get(xv.id) ?? 0);
  check('طلب متجر تاني على نفس اللون: متجرنا 0 · المتجر التاني 4 · بلا متجر (الشركة كلها) 4', (await xAsk(store.id)) === 0 && (await xAsk(otherStore.id)) === 4 && (await xAsk(null)) === 4, JSON.stringify([await xAsk(store.id), await xAsk(otherStore.id), await xAsk(null)]));

  /* ── the card: the shelf, the buckets, the per-warehouse shelf ── */
  const shelf = await readVariantShelf(db, { companyId: company.id, productId: H.id, storeId: store.id, warehouseIds: [W1.id, W2.id] });
  const want = (onHand, offShelf) => ({ onHand, offShelf, onShelf: onHand - offShelf });
  const figs = (m, pick) => Object.fromEntries(Object.entries(COLOURS).map(([k, id]) => [k, m?.[id] ? pick(m[id]) : null]));
  const plain = (f) => ({ onHand: f.onHand, offShelf: f.offShelf, onShelf: f.onShelf });
  check('الرف لكل لون: كحلي 60−19=41 · رمادي 40−6=34 · أحمر 12−2=10', same(figs(shelf?.combinations, plain), { navy: want(60, 19), grey: want(40, 6), red: want(12, 2) }), JSON.stringify(figs(shelf?.combinations, plain)));
  check('مخزن 1: كحلي 40−6=34 · رمادي 30−1=29 · أحمر 12−2=10', same(figs(shelf?.warehouses?.[W1.id], plain), { navy: want(40, 6), grey: want(30, 1), red: want(12, 2) }), JSON.stringify(figs(shelf?.warehouses?.[W1.id], plain)));
  check('مخزن 2: كحلي 20−6=14 · رمادي 10−5=5 · أحمر 0', same(figs(shelf?.warehouses?.[W2.id], plain), { navy: want(20, 6), grey: want(10, 5), red: want(0, 0) }), JSON.stringify(figs(shelf?.warehouses?.[W2.id], plain)));
  const bk = (b) => b && { free: b.free, booked: b.booked, shipped: b.shipped, inWarehouse: b.inWarehouse, owned: b.owned };
  check('دلاء الكحلي: متاح 38 · محجوز 5 · مشحون 17 (كلو مع المندوب) · بالمستودع 43 · الكل 60',
    same(bk(shelf?.combinations[navy.id]?.buckets), { free: 38, booked: 5, shipped: { total: 17, withCourier: 17, comingBack: 0 }, inWarehouse: 43, owned: 60 }), JSON.stringify(bk(shelf?.combinations[navy.id]?.buckets)));
  check('دلاء الرمادي: متاح 34 · محجوز 1 · مشحون 5 · بالمستودع 35 · الكل 40 — والأحمر الراجع: مشحون 2 كلو «راجع»',
    same(bk(shelf?.combinations[grey.id]?.buckets), { free: 34, booked: 1, shipped: { total: 5, withCourier: 5, comingBack: 0 }, inWarehouse: 35, owned: 40 }) &&
      same(bk(shelf?.combinations[red.id]?.buckets), { free: 10, booked: 0, shipped: { total: 2, withCourier: 0, comingBack: 2 }, inWarehouse: 10, owned: 12 }),
    JSON.stringify([bk(shelf?.combinations[grey.id]?.buckets), bk(shelf?.combinations[red.id]?.buckets)]));
  // The old parcels of a PLACED store: pieces off the shelf on orders that name no warehouse are in the store-wide figure and in no warehouse's — the card does not take a count of that colour.
  check('متجر موزّع: القطع الطالعة بطلبات بلا مخزن — كحلي 7 (الطلب 8) — والرمادي والأحمر ولا قطعة (المفتاح مش موجود)',
    shelf?.combinations[navy.id]?.noWarehouse === 7 && !('noWarehouse' in (shelf?.combinations[grey.id] ?? {})) && !('noWarehouse' in (shelf?.combinations[red.id] ?? {})),
    JSON.stringify(Object.fromEntries(Object.entries(COLOURS).map(([k, id]) => [k, shelf?.combinations[id]?.noWarehouse ?? null]))));
  const unplacedShelf = await readVariantShelf(db, { companyId: company.id, productId: H.id, storeId: store.id, warehouseIds: [] });
  check('ومتجر غير موزّع ما بيذكرها: بتنحسب بالرقم الكلي (كحلي 19) وبينضاف رجوعها بالعدّ',
    unplacedShelf !== null && !('noWarehouse' in unplacedShelf.combinations[navy.id]) && unplacedShelf.combinations[navy.id].offShelf === 19, JSON.stringify(unplacedShelf?.combinations[navy.id]));
  check('الألوان بتجمع للدفعات (112): ما في فرق', shelf?.gap === null, JSON.stringify(shelf?.gap));
  await probe.productionBatch.update({ where: { id: batchW1.id }, data: { quantityRemaining: 88, quantityProduced: 88 } });
  const gapped = await readVariantShelf(db, { companyId: company.id, productId: H.id, storeId: store.id, warehouseIds: [] });
  check('لما الدفعات (118) أكتر من الألوان (112): الفرق متاح 6 · بالمستودع 6 · الكل 6 — وبلا مخازن ما في مفتاح warehouses',
    same(bk(gapped?.gap), { free: 6, booked: 0, shipped: { total: 0, withCourier: 0, comingBack: 0 }, inWarehouse: 6, owned: 6 }) && gapped !== null && !('warehouses' in gapped), JSON.stringify(gapped?.gap));
  await probe.productionBatch.update({ where: { id: batchW1.id }, data: { quantityRemaining: 82, quantityProduced: 82 } });

  // The rule that writes: five more than the shelf adds exactly five to the stored count, whatever is with the courier.
  const navyW1 = shelf?.warehouses?.[W1.id]?.[navy.id];
  const rule = navyW1 && shelfCountOf({ typed: navyW1.onShelf + 5, was: navyW1.onShelf, stored: navyW1.onHand, offShelf: navyW1.offShelf });
  check('اللي بنكتبو بمخزن 1: المكتوب = الرف + 5 ← المخزَّن 45 (مش المكتوب كما هو) — والرقم اللي ما انلمس ما بينكتب', same(rule, { write: true, onHand: 45 }) && same(navyW1 && shelfCountOf({ typed: 34, was: 34, stored: 40, offShelf: 6 }), { write: false }), JSON.stringify(rule));

  /* ── the count sheet and the colour card say the same thing ── */
  const quick = (warehouseId) => expectedInWarehouse(db, { companyId: company.id, storeId: store.id, productId: H.id, warehouseId });
  const q1 = await quick(W1.id);
  const q2 = await quick(W2.id);
  check('الجرد السريع: مخزن 1 دفاتر 82 · طالع 9 · المتوقع 73 — مخزن 2 دفاتر 30 · طالع 11 · المتوقع 19', same(q1, { book: 82, withCourier: 9, expected: 73 }) && same(q2, { book: 30, withCourier: 11, expected: 19 }), JSON.stringify([q1, q2]));
  const sum = (w) => Object.values(COLOURS).reduce((s, id) => s + (shelf?.warehouses?.[w]?.[id]?.onShelf ?? 0), 0);
  check('مجموع رف الألوان بالمخزن = متوقع الجرد السريع للمنتج: 73 و19', sum(W1.id) === q1.expected && sum(W2.id) === q2.expected, `${sum(W1.id)} / ${sum(W2.id)}`);

  /* ── the balances' figures per warehouse ── */
  const holds = await warehouseHolds(db, { companyId: company.id, storeId: store.id, warehouseIds: [W1.id, W2.id], productIds: [H.id], withShipped: true });
  const h1 = holds.get(W1.id)?.get(H.id);
  const h2 = holds.get(W2.id)?.get(H.id);
  check('مخزن 1: محجوز 12 · مع الشحن 6 · مغلّف 3', same([h1?.reserved, h1?.shipped, h1?.wrapped], [12, 6, 3]), JSON.stringify(h1));
  check('مخزن 2: محجوز 11 · مع الشحن 11 · مغلّف 0', same([h2?.reserved, h2?.shipped, h2?.wrapped], [11, 11, 0]), JSON.stringify(h2));
  const f1 = figureOf(82, h1);
  check('الرقم المعروض لمخزن 1: بالمستودع 76 · محجوز 6 · مشحون 6 · متاح 70', same([f1.inWarehouse, f1.booked, f1.shipped, f1.free, f1.wrapped], [76, 6, 6, 70, 3]), JSON.stringify(f1));
  const nameless = await unsourcedHolds(db, { companyId: company.id, storeId: store.id, productIds: [H.id], left: { AND: [offTheShelfOrHandedWhere()] } });
  check('الطالع وبلا مخزن (للمتجر): 7 — والمخزنين + بلا مخزن = كل اللي محجوز (12 + 11 + 7 = 30)', nameless.get(H.id) === 7 && (h1?.reserved ?? 0) + (h2?.reserved ?? 0) + (nameless.get(H.id) ?? 0) === 30, String(nameless.get(H.id)));
  check('ولا حركة مخزون ولا تغيير بعدد ولا دفعة بسبب هالقراءات',
    (await probe.inventoryMovement.count({ where: { productId: H.id } })) === 0 &&
      same(Object.fromEntries(await Promise.all(Object.entries(COLOURS).map(async ([k, id]) => [k, (await probe.productVariant.findUnique({ where: { id }, select: { onHand: true } })).onHand]))), { navy: 60, grey: 40, red: 12 }));

  /* ── the ERP counters' plan asks the courier's question (PR-6): the handover press, not the waybill ── */
  {
    // A placed store is what `readBackfillFacts` reads; the placement is this case's own row and is removed right after it (and again by the sweep below).
    await probe.warehousePlacement.create({
      data: { companyId: company.id, storeId: store.id, countedByName: 'KIT-CC', countedAt: now, recordedById: admin.id, oldStockWarehouseId: W1.id, oldStockMovedAt: now },
    });
    try {
      const facts = await db.$transaction(async (tx) => readBackfillFacts(tx, { companyId: company.id }));
      const mine = facts.find((f) => f.storeId === store.id);
      const hp = mine?.products.find((x) => x.productId === H.id);
      // Orders 1-8 under the COURIER's line (the handover): on the shelf 1 (W1 3) · 2 (W1 3: a printed waybill on a trolley still being filled — «reserved», not «shipped») — with the courier 3 (W1 4: a handed
      // trolley, no waybill, no stamp) · 4 (W2 5: a closed trolley) · 5 (W2 6) · 6 (W1 2) · 8 (no warehouse 7). Before PR-6 the plan asked the legacy line (waybill printed or shipped): 2 was off and 3, 4 were on.
      check('خطة عدّادات الإدارة العامة بتسأل سؤال الشركة: عالرف مخزن 1 = 6 (الطلب 1 + الطلب 2: بوليصة على دفعة مفتوحة، لسا مش مسلَّمة) ومخزن 2 = 0',
        same(hp?.held.onShelf, { [W1.id]: 6 }), JSON.stringify(hp?.held.onShelf));
      check('…والطالع (مسلَّم للشركة): مخزن 1 = 6 (الطلب 3 + 6) · مخزن 2 = 11 (الطلب 4 + 5) · بلا مخزن (\'\') = 7 — ومجموع كل مخزن = اللي بتقوله الأرصدة (12 · 11 · 7)',
        same(hp?.held.offShelf, { [W1.id]: 6, [W2.id]: 11, '': 7 }) && !(mine?.mismatches?.length), JSON.stringify([hp?.held.offShelf, mine?.mismatches]));
      check('…و«مشحون» بالخطة لكل مخزن = «مع الشحن» بالأرصدة بالضبط (6 و11): الخطة والعدّاد والشاشة بيسألوا نفس السؤال',
        (hp?.held.offShelf[W1.id] ?? 0) === h1?.shipped && (hp?.held.offShelf[W2.id] ?? 0) === h2?.shipped, JSON.stringify([hp?.held.offShelf, h1?.shipped, h2?.shipped]));
      const nv = hp?.variants.find((v) => v.variantId === navy.id);
      check('…وكحلي لوحدو بنفس الخط: عالرف مخزن 1 = 5 (الطلب 1: 3، الطلب 2: 2) والطالع 4 · 6 · 7',
        same(nv?.held.onShelf, { [W1.id]: 5 }) && same(nv?.held.offShelf, { [W1.id]: 4, [W2.id]: 6, '': 7 }), JSON.stringify([nv?.held.onShelf, nv?.held.offShelf]));
      // The one order on no trolley (1) must still be on the shelf with sealed trolleys around: a `NOT (shippingBatch is …)` is NULL, not true, for it and would drop it.
      check('الطلب اللي على ولا دفعة (1) لسا عالرف بوجود دفعات مختومة — ما بيطير من الحساب', (hp?.held.onShelf[W1.id] ?? 0) >= 3 && (await probe.shippingBatch.count({ where: { storeId: store.id, status: { in: ['SHIPPED', 'CLOSED'] } } })) === 2);
    } finally {
      await probe.warehousePlacement.deleteMany({ where: { storeId: store.id } });
    }
  }

  /* ── the card's transaction on a real engine ── */
  {
    const one = new PrismaClient({ datasourceUrl: `${url}${url.includes('?') ? '&' : '?'}connection_limit=1`, log: [{ emit: 'event', level: 'query' }] });
    const seen = [];
    one.$on('query', (e) => seen.push(String(e.query)));
    const [{ jit: jitBefore }] = await one.$queryRaw`SHOW jit`;
    seen.length = 0;
    const answer = await readVariantShelf(one, { companyId: company.id, productId: H.id, storeId: store.id, warehouseIds: [W1.id, W2.id] });
    const sent = seen.slice();
    const asked = sent.filter((q) => !/^\s*(BEGIN|COMMIT|SET |SELECT set_config)/i.test(q));
    console.log(`             (قراءة البطاقة: ${asked.length} استعلام + ${sent.length - asked.length} للمعاملة والإعدادات)`);
    check('البطاقة بتقرا بمعاملة وحدة، READ ONLY، وبعدد محدود من الاستعلامات (≤ 40 لمخزنين)', answer !== null && sent.some((q) => /REPEATABLE READ READ ONLY/i.test(q)) && asked.length > 0 && asked.length <= 40, `${asked.length} statements`);
    check('وما بتكتب: ولا INSERT ولا UPDATE ولا DELETE بالمرسَل', !sent.some((q) => /^\s*(INSERT|UPDATE|DELETE)\b/i.test(q)), sent.filter((q) => /^\s*(INSERT|UPDATE|DELETE)\b/i.test(q)).join(' | ').slice(0, 200));
    const settings = sent.filter((q) => /set_config/i.test(q));
    check('الإعدادات التلاتة محلية للمعاملة (مهلة العبارة · خطة بكل تشغيل · بلا JIT)',
      settings.length === 1 && /set_config\(\s*'statement_timeout'.*set_config\(\s*'plan_cache_mode'.*set_config\(\s*'jit'/is.test(settings[0]) && (settings[0].match(/,\s*true\s*\)/g) ?? []).length === 3, JSON.stringify(settings).slice(0, 300));
    const [{ plan_cache_mode: plan }] = await one.$queryRaw`SHOW plan_cache_mode`;
    const [{ statement_timeout: timeout }] = await one.$queryRaw`SHOW statement_timeout`;
    const [{ transaction_read_only: readOnly }] = await one.$queryRaw`SHOW transaction_read_only`;
    const [{ jit }] = await one.$queryRaw`SHOW jit`;
    check('وما بقي شي منها على الاتصال بعدها', plan === 'auto' && timeout === '0' && readOnly === 'off' && jit === jitBefore, JSON.stringify({ plan, timeout, readOnly, jit, jitBefore }));
    await one.$disconnect();
  }

  /* ══ 1500 orders, 12 colours, 3 warehouses: read against a hand-made oracle, and timed (STK-25) ══ */
  const B = await mkProduct(store, 'B');
  const SHADES = Array.from({ length: 12 }, (_, i) => `ظل ${i + 1}`);
  const stored = (i) => ({ [W1.id]: 200 + i, [W2.id]: 150 + i, [W3.id]: 100 + i });
  const bv = [];
  for (const [i, label] of SHADES.entries()) bv.push(await mkVariant(B.id, label, `s${i + 1}`, stored(i)));
  const bigTrolleys = { open: await trolley('bopen', 'READY'), sent: await trolley('bsent', 'SHIPPED') };
  const WH = [W1.id, W2.id, W3.id, null];
  const plan = [];
  const orderRows = [];
  const itemRows = [];
  const pieceRows = [];
  for (let i = 0; i < 1500; i += 1) {
    const state = i % 10; // 0 plain · 1 waybill on an open trolley · 2,3 on a sent trolley with no stamp · 4 shipped · 5 returned · 6-9 delivered
    const first = i % 12;
    const second = (first + 1 + (i % 5)) % 12;
    const pieces = i % 4 === 0 ? [{ v: first, qty: 1 + (i % 3) }, { v: second, qty: 1 + ((i + 1) % 3) }] : [{ v: first, qty: 1 + (i % 3) }];
    const qty = pieces.reduce((s, x) => s + x.qty, 0);
    const warehouseId = WH[i % 4];
    const held = state <= 5;
    const orderId = randomUUID();
    const itemId = randomUUID();
    const number = `KIT-CC-${stamp}-B${i}`;
    orderRows.push({
      id: orderId, companyId: company.id, countryId: country.id, storeId: store.id, orderNumber: number, merchantRef: number, regionId: region.id, customerId: customer.id, productId: B.id, quantity: qty,
      sellingPrice: 20, shippingCost: 0, totalAmount: 20 * qty, currency: country.currencyCode, estimatedCostOfGoods: 0, source: 'Manual', status: 'CONFIRMED', confirmationStatus: 'CONFIRMED',
      shippingStatus: state === 0 ? 'NOT_READY' : state === 1 ? 'READY_FOR_PICKUP' : state <= 3 ? 'READY_FOR_SHIPPING' : state === 4 ? 'SHIPPED' : state === 5 ? 'RETURNED' : 'DELIVERED',
      labelPrintedAt: state === 1 ? now : null, shippedAt: state >= 4 ? now : null, sourceWarehouseId: warehouseId,
      shippingBatchId: state === 1 ? bigTrolleys.open.id : state === 2 || state === 3 ? bigTrolleys.sent.id : null,
    });
    itemRows.push({ id: itemId, companyId: company.id, orderId, productId: B.id, productName: B.name, quantity: qty, freeQuantity: 0, unitPrice: 20, lineTotal: 20 * qty, reservedQty: held ? qty : 0 });
    for (const x of pieces) pieceRows.push({ companyId: company.id, orderId, orderItemId: itemId, productId: B.id, variantId: bv[x.v].id, label: SHADES[x.v], quantity: x.qty, freeQuantity: 0, priceDelta: 0 });
    plan.push({ state, warehouseId, pieces, held });
  }
  await probe.order.createMany({ data: orderRows });
  await probe.orderItem.createMany({ data: itemRows });
  await probe.orderItemVariant.createMany({ data: pieceRows });
  // A live database keeps its statistics (autovacuum analyzes a table that grew); a scratch one has none for rows it has just been given — the planner would be guessing, and so would the timing below.
  await probe.$executeRawUnsafe('ANALYZE');
  // The oracle: a piece is off the shelf when its line is still held and its parcel is under a waybill (1) or with the courier (2-5) — written from the generator, not from the code.
  const oracle = (warehouse) => {
    const out = new Array(12).fill(0);
    for (const p of plan) {
      if (!p.held || p.state === 0) continue;
      if (warehouse !== undefined && p.warehouseId !== warehouse) continue;
      for (const x of p.pieces) out[x.v] += x.qty;
    }
    return out;
  };
  const bigIds = Object.fromEntries(bv.map((v, i) => [i, v.id]));
  const wanted = (warehouse) => oracle(warehouse);
  const asked = async (warehouse) => {
    const m = await offShelfOfVariants(db, { companyId: company.id, productId: B.id, variantIds: bv.map((v) => v.id), storeId: store.id, ...(warehouse === undefined ? {} : { sourceWarehouseId: warehouse }) });
    return bv.map((v) => m.get(v.id) ?? 0);
  };
  check('1500 طلب على 12 لون: الطالع عن الرف لكل لون (المتجر كله) مطابق للحساب اليدوي', same(await asked(), wanted()), JSON.stringify([await asked(), wanted()]));
  for (const [tag, w] of [['مخزن 1', W1.id], ['مخزن 2', W2.id], ['مخزن 3', W3.id], ['بلا مخزن', null]]) {
    check(`…و${tag}`, same(await asked(w), wanted(w)));
  }
  const times = [];
  let big = null;
  for (let k = 0; k < 5; k += 1) {
    const t0 = Date.now();
    big = await readVariantShelf(db, { companyId: company.id, productId: B.id, storeId: store.id, warehouseIds: [W1.id, W2.id, W3.id], options: PAGE_READ });
    times.push(Date.now() - t0);
  }
  times.sort((a, b) => a - b);
  console.log(`             (بطاقة 12 لون × 3 مخازن × 1500 طلب: الوسيط ${times[2]}ms — الأسرع ${times[0]}ms — الأبطأ ${times[4]}ms؛ السقف ${PAGE_READ.timeout}ms)`);
  check('البطاقة الكبيرة بتجاوب (مش null) وبأقل من سقفها (PAGE_READ)، بالتكرار الخمسة', big !== null && times[4] < PAGE_READ.timeout, JSON.stringify(times));
  {
    // Where the time goes (STK-25): the slowest statements of one read on a single connection — printed, and none may come near the statement limit the card's transaction sets.
    const one = new PrismaClient({ datasourceUrl: `${url}${url.includes('?') ? '&' : '?'}connection_limit=1`, log: [{ emit: 'event', level: 'query' }] });
    const timed = [];
    one.$on('query', (e) => timed.push({ ms: Number(e.duration), sql: String(e.query).replace(/\s+/g, ' ').slice(0, 110) }));
    const again = await readVariantShelf(one, { companyId: company.id, productId: B.id, storeId: store.id, warehouseIds: [W1.id, W2.id, W3.id], options: PAGE_READ });
    const slowest = [...timed].sort((a, b) => b.ms - a.ms).slice(0, 3);
    for (const t of slowest) console.log(`             (${t.ms}ms — ${t.sql})`);
    check('وأبطأ استعلام بقراءة وحدة بعيد عن حدّ العبارة (4s): أقل من نصفو', again !== null && slowest.length > 0 && slowest[0].ms < 2000, JSON.stringify(slowest.map((t) => t.ms)));
    await one.$disconnect();
  }
  const bigOff = bv.map((v) => big?.combinations[v.id]?.offShelf ?? null);
  check('والرف الكبير لكل لون = الحساب اليدوي', same(bigOff, wanted()));
  check('وكل مخزن لوحدو: كل لون بكل مخزن = الحساب اليدوي', [W1.id, W2.id, W3.id].every((w) => same(bv.map((v) => big?.warehouses?.[w]?.[v.id]?.offShelf ?? null), wanted(w))));
  check('والمخزّن لكل لون = صف المخزن (المتجر كله = مجموع المخازن)', bv.every((v, i) => big?.combinations[v.id]?.onHand === 200 + i + 150 + i + 100 + i));
} catch (e) {
  console.error(`\nوقف الفحص بخطأ قاعدة/Prisma: ${e instanceof Error ? e.stack || e.message : e}`);
  exit = 2;
} finally {
  // Everything this run made carries the `KIT-CC` prefix on its store and warehouses; a run that stopped halfway leaves rows under it, so the prefix is what is swept (never anything else).
  // Orders go first and for every store at once: an order of the other store names a product of this one.
  try {
    const mine = await probe.store.findMany({ where: { name: { startsWith: 'KIT-CC' } }, select: { id: true, companyId: true } });
    const storeIds = mine.map((x) => x.id);
    if (storeIds.length > 0) {
      const orders = await probe.order.findMany({ where: { storeId: { in: storeIds } }, select: { id: true } });
      const orderIds = orders.map((o) => o.id);
      await probe.orderItemVariant.deleteMany({ where: { orderId: { in: orderIds } } });
      await probe.order.deleteMany({ where: { storeId: { in: storeIds } } });
      await probe.shippingBatch.deleteMany({ where: { storeId: { in: storeIds } } });
      const products = await probe.product.findMany({ where: { storeId: { in: storeIds } }, select: { id: true } });
      await probe.productVariant.deleteMany({ where: { productId: { in: products.map((p) => p.id) } } });
      await probe.productionBatch.deleteMany({ where: { storeId: { in: storeIds } } });
      await probe.customer.deleteMany({ where: { storeId: { in: storeIds } } });
      await probe.warehousePlacement.deleteMany({ where: { storeId: { in: storeIds } } });
      await probe.product.deleteMany({ where: { storeId: { in: storeIds } } });
      await probe.warehouse.deleteMany({ where: { OR: [{ id: { in: warehouseIds } }, { name: { startsWith: 'KIT-CC-' } }], companyId: { in: mine.map((x) => x.companyId) } } });
      await probe.store.deleteMany({ where: { id: { in: storeIds } } });
    }
    console.log('\nانمسح كل اللي كتبو الفحص (المتجرين المعزولين، المنتجات، الألوان وأرقامها، الدفعات، المخازن، الزباين، الطلبات، دفعات الشحن).');
  } catch (e) {
    console.error(`\nما قدرت أمسح بقايا الفحص (القاعدة تجريبية): ${e instanceof Error ? e.message : e}`);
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
