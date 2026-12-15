/**
 * THE OWNER'S MOVE OF FREE PIECES BETWEEN TWO PRODUCTS ON REAL TABLES (PR-7, 13/12) — the repo's REAL writer
 * (`src/lib/piece-correction/product-move.ts` → `runMove`) asked on the REAL tables of the scratch PostgreSQL, over the repo's real
 * readers (`stock-buckets.ts`), reservation (`reserveOrderLines`) and locks. The unit tests double the database; the locks, the
 * guarded writes, the join from a colour to its place, the row arithmetic of a batch and two transactions that really run at the
 * same time only mean something on a real engine.
 *
 * DEFINITION OF DONE:
 *   1. Runs only against the scratch database (`scratchUrl` + `assertScratchUrl`, DATABASE_URL set before `db.ts` is imported); imports the repo's own TypeScript under tsx.
 *   2. The writer goes through the repo's own `db` connection, which cannot see another connection's open transaction, so this harness is not a rolled-back transaction like the others: everything it writes lives in TWO isolated stores
 *      (one placed in warehouses, one not — their products, batches, combinations, warehouses, customers, orders, trolleys, receipts, a count sheet) and is DELETED at the end, also when a case failed — except the audit rows the real
 *      desk may write (`audit_logs` is append-only, a trigger refuses any DELETE; ids and quantities only; the scratch database is disposable). The seeded companies are never touched.
 *   3. The cases (an UNPLACED store): the owner's case in miniature — colours that are free move, the held and the one with the courier do not (the refusal carries the number that IS free, and NOTHING is written: every batch, count, ledger line
 *      and order is byte-identical) · a colour with no counterpart in the target is refused and writes nothing · a rehearsal runs the whole move and rolls it back (the cost is told, the database is unchanged) · the real move: the batches go
 *      oldest first, the target opens its own batch at the cost that left, every row keeps its arithmetic (`remaining = produced + in − sold − out`), the colours' counts move, the ledger has one line out and one line in with the move's id and the
 *      reason, no order is touched (price, cost, status, held pieces), and what the two products own together is the same · the undo is the same door the other way, and is refused when the pieces were held meanwhile · the unit cost is rounded
 *      once (the answer states the gap, at most half a minor unit a piece) · a returned order the desk RECEIVED gives its own `RET-` batch first so the cost follows the piece; one it has not received, or one that does not exist, is refused ·
 *      two moves at once, a reservation and a move at once, and two moves in OPPOSITE directions at once: exactly one wins what was free, never a deadlock, never more promised than there is.
 *      A PLACED store: no warehouse named is refused · only the named warehouse's batches and places are touched · the free figure is that warehouse's (an order that joined a shipment out of the OTHER warehouse does not reduce it; one out of
 *      THIS one does) · a warehouse under count and one the person may not reach are refused · the target's batch and colours land in the same warehouse, with their ledger lines carrying the move's id · every combination's places add up to its count.
 *   4. Exit code 0 when it ran to the end (and, with `--assert`, every case matched), 2 when a database/Prisma error stopped it, 3 when `--assert` found a mismatch.
 *
 *   node scripts/verify-on-postgres/product-move.mjs [--assert]
 */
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

const { runMove, readMovePreview, movBatchNumber, MoveRefused } = await import('../../src/lib/piece-correction/product-move.ts');
const { IntakePlaceRefused } = await import('../../src/lib/warehouse-intake.ts');
const { bucketsForProducts, bucketsForVariants } = await import('../../src/lib/stock-buckets.ts');
const { reserveOrderLines } = await import('../../src/lib/reservation.ts');
const { db } = await import('../../src/lib/db.ts');
const probe = new PrismaClient({ datasourceUrl: url, log: [{ emit: 'stdout', level: 'error' }] });

/** A phone no real person has: the seed's own `09000xxxxx` shape, one per order of this run. */
const fakePhone = (n) => `09000${String(700 + n).padStart(5, '0')}`;
const MINOR = 2;

const mismatches = [];
function check(what, ok, detail = '') {
  if (ok) console.log(`${args.assert ? 'ASSERT OK    ' : 'ok           '}${what}`);
  else {
    console.log(`${args.assert ? 'ASSERT FAIL  ' : 'DIFFERENT    '}${what}${detail ? ` — ${detail}` : ''}`);
    mismatches.push(what);
  }
}
const same = (got, want) => JSON.stringify(got) === JSON.stringify(want);
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

const stores = [];
/** The warehouses THIS run created — the only ones the cleanup may delete. */
const warehouseIds = [];
let exit = 0;

try {
  const company = await probe.company.findFirst({ where: { name: COMPANY_ON } });
  if (!company) throw new Error(`ما لقيت الشركة "${COMPANY_ON}" — شغّل seed.mjs أول.`);
  const country = await probe.country.findFirst({ where: { companyId: company.id, code: 'SY' } });
  const region = await probe.region.findFirst({ where: { countryId: country.id } });
  const admin = await probe.user.findFirst({ where: { email: USERS.adminOn.email } });
  if (!admin) throw new Error(`ما لقيت ${USERS.adminOn.email} — شغّل seed.mjs أول.`);

  const stamp = String(Date.now()).slice(-6);
  const mkStore = async (suffix) => {
    const s = await probe.store.create({ data: { companyId: company.id, countryId: country.id, name: `KIT-PM${suffix}-${stamp}`, slug: `kit-pm${suffix.toLowerCase()}-${stamp}` } });
    stores.push(s);
    return s;
  };
  const store = await mkStore('U'); // not placed in warehouses
  const placedStore = await mkStore('P'); // placed
  await probe.warehousePlacement.create({ data: { companyId: company.id, storeId: placedStore.id, countedByName: 'KIT', countedAt: new Date('2026-12-01'), recordedById: admin.id } });
  const W1 = await probe.warehouse.create({ data: { companyId: company.id, countryId: country.id, name: `KIT-PM-W1-${stamp}` } });
  const W2 = await probe.warehouse.create({ data: { companyId: company.id, countryId: country.id, name: `KIT-PM-W2-${stamp}` } });
  warehouseIds.push(W1.id, W2.id);

  /* ───────────────────────── the fixtures ───────────────────────── */

  const COLOURS = [['burgundy', 'خمري'], ['navy', 'كحلي'], ['black', 'أسود'], ['grey', 'رمادي']];
  const optionsOf = (renamed = {}) => JSON.stringify([{ id: 'colour', name: 'اللون', values: COLOURS.map(([id, label]) => ({ id, label: renamed[id] ?? label })) }]);
  let pn = 0;
  let batchNo = 0;
  const mkProduct = (st, name, renamed) =>
    probe.product.create({
      data: { companyId: company.id, storeId: st.id, name: `${name}-${stamp}`, sku: `KIT-PM${++pn}-${stamp}`, basePrice: 20, status: 'ACTIVE', variantOptions: optionsOf(renamed) },
    });
  const mkBatch = (st, product, qty, cost, { warehouseId = null, date = '2026-09-01', number } = {}) =>
    probe.productionBatch.create({
      data: {
        companyId: company.id, storeId: st.id, productId: product.id, batchNumber: number ?? `KIT-PM-B${++batchNo}-${stamp}`, quantityProduced: qty, quantityRemaining: qty, costPerUnit: cost,
        productionDate: new Date(date), warehouseId,
      },
    });
  /** A pair of products with colours: the OLD hoodie (stock given as colour → pieces) and the NEW one (the same colours, a renamed label, nothing in it yet). */
  async function pair(st, tag, { pieces, without = [], places = null }) {
    const old = await mkProduct(st, `هودي قديم ${tag}`);
    const neu = await mkProduct(st, `هودي جديد ${tag}`, { burgundy: 'عنابي' });
    const oldVars = {};
    const newVars = {};
    for (const [id, label] of COLOURS) {
      if (pieces[id] !== undefined) {
        oldVars[id] = await probe.productVariant.create({ data: { companyId: company.id, productId: old.id, optionValues: JSON.stringify([id]), label, onHand: pieces[id] } });
        if (places) for (const [wid, n] of Object.entries(places[id] ?? {})) await probe.productVariantStock.create({ data: { companyId: company.id, variantId: oldVars[id].id, warehouseId: wid, onHand: n } });
      }
      if (!without.includes(id)) newVars[id] = await probe.productVariant.create({ data: { companyId: company.id, productId: neu.id, optionValues: JSON.stringify([id]), label: id === 'burgundy' ? 'عنابي' : label, onHand: 0 } });
    }
    return { st, old, neu, oldVars, newVars, ids: [old.id, neu.id] };
  }

  let n = 0;
  const BASE_AT = Date.UTC(2026, 11, 1);
  async function order(st, p, { quantity, warehouseId = null, pieces = [], held = null, number = null }) {
    n += 1;
    const cust = await probe.customer.create({
      data: { companyId: company.id, storeId: st.id, fullName: `زبون النقل ${n}`, phone: fakePhone(n), rawPhone: fakePhone(n), address: 'عنوان', city: region.name, country: 'SY', totalOrders: 1 },
    });
    const orderNumber = number ?? `KIT-PM-${stamp}-${n}`;
    const o = await probe.order.create({
      data: {
        companyId: company.id, countryId: country.id, storeId: st.id, orderNumber, merchantRef: orderNumber, regionId: region.id, customerId: cust.id, productId: p.id, quantity,
        sellingPrice: 20, shippingCost: 0, totalAmount: 20 * quantity, currency: country.currencyCode, estimatedCostOfGoods: 7.5 * quantity, source: 'Manual', status: 'CONFIRMED',
        confirmationStatus: 'CONFIRMED', shippingStatus: 'NOT_READY', sourceWarehouseId: warehouseId,
      },
    });
    const item = await probe.orderItem.create({
      data: {
        companyId: company.id, orderId: o.id, productId: p.id, productName: p.name, quantity, freeQuantity: 0, unitPrice: 20, lineTotal: 20 * quantity, reservedQty: held ?? 0,
        variantSummary: pieces.length > 0 ? pieces.map((v) => `${v.label} ×${v.qty}`).join('، ') : null,
      },
    });
    for (const [i, v] of pieces.entries()) {
      await probe.orderItemVariant.create({
        data: { companyId: company.id, orderId: o.id, orderItemId: item.id, productId: p.id, variantId: v.id, label: v.label, quantity: v.qty, freeQuantity: 0, priceDelta: 0, createdAt: new Date(BASE_AT + (n * 100 + i) * 1000) },
      });
    }
    if (held === null) await db.$transaction((tx) => reserveOrderLines(tx, o.id, { allowNegativeStock: false }));
    return o;
  }
  const trolley = (st, tag) => probe.shippingBatch.create({ data: { companyId: company.id, storeId: st.id, batchNumber: `KIT-PM-T${tag}-${stamp}`, status: 'READY', createdById: admin.id } });
  /** «إغلاق الشحنة — سُلّمت للشركة»: the rows its route writes (no stock line). */
  async function press(t, orderIds) {
    const at = new Date();
    await probe.shippingBatch.update({ where: { id: t.id }, data: { status: 'SHIPPED', shippedAt: at } });
    await probe.order.updateMany({ where: { id: { in: orderIds } }, data: { shippingBatchId: t.id, shippingStatus: 'SHIPPED', shippedAt: at } });
  }

  /* ───────────────────────── the readers ───────────────────────── */

  const piece = (v, qty) => ({ id: v.id, label: v.label, qty });
  /** Everything the move may write, and everything it must not — one string, so «nothing was written» is a single comparison. */
  async function snap(pr) {
    const pids = pr.ids;
    const batches = await probe.productionBatch.findMany({
      where: { productId: { in: pids } },
      select: { id: true, productId: true, batchNumber: true, quantityProduced: true, quantityRemaining: true, quantitySold: true, quantityMovedIn: true, quantityMovedOut: true, costPerUnit: true, warehouseId: true },
      orderBy: { id: 'asc' },
    });
    const variants = await probe.productVariant.findMany({ where: { productId: { in: pids } }, select: { id: true, productId: true, onHand: true }, orderBy: { id: 'asc' } });
    const places = await probe.productVariantStock.findMany({ where: { variantId: { in: variants.map((v) => v.id) } }, select: { variantId: true, warehouseId: true, onHand: true }, orderBy: [{ variantId: 'asc' }, { warehouseId: 'asc' }] });
    const lines = await probe.inventoryMovement.count({ where: { productId: { in: pids } } });
    const vlines = await probe.variantStockMovement.count({ where: { productId: { in: pids } } });
    const orders = await probe.order.findMany({
      where: { storeId: pr.st.id },
      select: { id: true, totalAmount: true, estimatedCostOfGoods: true, status: true, shippingStatus: true, shippedAt: true, items: { select: { id: true, reservedQty: true, deliveredQty: true } } },
      orderBy: { id: 'asc' },
    });
    return JSON.stringify({ batches, variants, places, lines, vlines, orders });
  }
  const owned = async (pr) => {
    const m = await bucketsForProducts(db, { companyId: company.id, storeId: pr.st.id, productIds: pr.ids });
    return { old: m.get(pr.old.id), neu: m.get(pr.neu.id) };
  };
  const colourBuckets = async (pr, which) =>
    bucketsForVariants(db, {
      companyId: company.id, productId: pr[which].id, storeId: pr.st.id,
      variants: (await probe.productVariant.findMany({ where: { productId: pr[which].id }, select: { id: true, onHand: true } })),
    });
  const count = async (variant) => (await probe.productVariant.findUnique({ where: { id: variant.id }, select: { onHand: true } })).onHand;
  const batchSum = async (product, extra = {}) => (await probe.productionBatch.aggregate({ where: { productId: product.id, inTransitTransferId: null, ...extra }, _sum: { quantityRemaining: true } }))._sum.quantityRemaining ?? 0;
  /** `remaining = produced + in − sold − out` for every batch of the two products — the row arithmetic the warehouse plan states. */
  async function batchArithmetic(pr) {
    const rows = await probe.productionBatch.findMany({ where: { productId: { in: pr.ids } } });
    const bad = rows.filter((b) => b.quantityRemaining !== b.quantityProduced + b.quantityMovedIn - b.quantitySold - b.quantityMovedOut);
    return bad.map((b) => `${b.batchNumber}: rem ${b.quantityRemaining} ≠ ${b.quantityProduced}+${b.quantityMovedIn}−${b.quantitySold}−${b.quantityMovedOut}`);
  }
  /** Σ the places of every combination = the combination's count, and (everything is in colours here) Σ the colours = the product's batches. */
  async function combinationsAddUp(pr, placed) {
    const out = [];
    for (const p of [pr.old, pr.neu]) {
      const vars = await probe.productVariant.findMany({ where: { productId: p.id }, select: { id: true, label: true, onHand: true } });
      let sum = 0;
      for (const v of vars) {
        sum += v.onHand;
        if (placed) {
          const rows = await probe.productVariantStock.findMany({ where: { variantId: v.id }, select: { onHand: true } });
          const s = rows.reduce((a, r) => a + r.onHand, 0);
          if (s !== v.onHand) out.push(`${v.label}: places ${s} ≠ count ${v.onHand}`);
        }
      }
      const b = await batchSum(p);
      if (sum !== b) out.push(`${p.name}: colours ${sum} ≠ batches ${b}`);
    }
    return out;
  }
  const input = (pr, over = {}) => ({
    companyId: company.id, storeId: pr.st.id, userId: admin.id, minorUnit: MINOR, fromProductId: pr.old.id, toProductId: pr.neu.id,
    warehouseId: null, reason: 'الطلبات الجديدة كلها على YUVA 2', orderNumber: null, lines: [], ...over,
  });
  const line = (pr, colour, quantity, toColour = colour) => ({ fromVariantId: pr.oldVars[colour].id, toVariantId: pr.newVars[toColour]?.id ?? null, quantity });
  async function attempt(inp, opts, client = db) {
    try {
      return { ok: true, result: await runMove(client, inp, opts) };
    } catch (e) {
      if (e instanceof MoveRefused) return { ok: false, code: e.code, status: e.status, details: e.details, message: e.message };
      if (e instanceof IntakePlaceRefused) return { ok: false, code: e.code, status: e.status, intake: true, message: e.message };
      throw e;
    }
  }
  const refused = (r, code) => r.ok === false && r.code === code;

  /* ═══════════════ A — a store that is NOT placed in warehouses ═══════════════ */

  console.log('\n── A: متجر غير موزّع على مخازن ──');
  const PA = await pair(store, 'A', { pieces: { burgundy: 25, navy: 30, black: 25, grey: 20 } });
  await mkBatch(store, PA.old, 40, 3.25, { date: '2026-09-01' });
  await mkBatch(store, PA.old, 60, 4.1, { date: '2026-10-01' });
  // 10 kitchen-navy are confirmed (the repo's own reservation); 5 black are pressed «سُلّمت للشركة» (with the courier)
  await order(store, PA.old, { quantity: 10, pieces: [piece(PA.oldVars.navy, 10)] });
  const shipped = await order(store, PA.old, { quantity: 5, held: 5, pieces: [piece(PA.oldVars.black, 5)] });
  const tA = await trolley(store, 'A');
  await probe.order.update({ where: { id: shipped.id }, data: { shippingBatchId: tA.id, shippingStatus: 'READY_FOR_PICKUP' } });
  await press(tA, [shipped.id]);

  const base = await owned(PA);
  check('البداية: القديم 100 قطعة، محجوز 10 (كحلي) ومشحون 5 (أسود) — متاح 85، والجديد فاضي', base.old.owned === 100 && base.old.booked === 10 && base.old.shipped.total === 5 && base.old.free === 85 && base.neu.owned === 0, JSON.stringify([base.old, base.neu]));
  const startColours = await colourBuckets(PA, 'old');
  check('المتاح لكل لون: خمري 25 · كحلي 20 (30 − 10 محجوزة) · أسود 20 (25 − 5 مع المندوب) · رمادي 20', [25, 20, 20, 20].every((f, i) => startColours.get(PA.oldVars[['burgundy', 'navy', 'black', 'grey'][i]].id).free === f), JSON.stringify([...startColours.values()].map((b) => b.free)));

  // ── refusals: the number that IS free, and nothing written
  const before = await snap(PA);
  const over = await attempt(input(PA, { lines: [line(PA, 'navy', 21)] }));
  check('كحلي 21 وبس 20 متاحة: مرفوض NOT_ENOUGH_FREE مع الرقم المتاح (20) والمطلوب (21)', refused(over, 'NOT_ENOUGH_FREE') && over.details.available === 20 && over.details.wanted === 21, JSON.stringify(over));
  const overBlack = await attempt(input(PA, { lines: [line(PA, 'black', 21)] }));
  check('أسود 21 (منها 5 مع المندوب): مرفوض والمتاح 20 — اللي مع المندوب ما بينتقل', refused(overBlack, 'NOT_ENOUGH_FREE') && overBlack.details.available === 20, JSON.stringify(overBlack));
  const noReason = await attempt(input(PA, { reason: ' ab ', lines: [line(PA, 'navy', 1)] }));
  check('سبب من حرفين: مرفوض REASON_REQUIRED', refused(noReason, 'REASON_REQUIRED'), JSON.stringify(noReason));
  check('كل الرفض فوق ما كتب شي: الدفعات والألوان والسجل والطلبات (السعر والكلفة والحجز) كلها زي ما هي بالحرف', (await snap(PA)) === before);

  const PB = await pair(store, 'B', { pieces: { navy: 10, grey: 10 }, without: ['grey'] });
  await mkBatch(store, PB.old, 20, 2.5);
  const beforeB = await snap(PB);
  const noMatch = await attempt(input(PB, { lines: [line(PB, 'navy', 2), line(PB, 'grey', 2)] }));
  check('رمادي بلا مقابل بالمنتج الجديد: NO_COUNTERPART (ما بنخلق لون)، وكحلي اللي قبلو ما انكتب', refused(noMatch, 'NO_COUNTERPART') && (await snap(PB)) === beforeB, JSON.stringify(noMatch));
  const archivedTarget = await probe.productVariant.update({ where: { id: PB.newVars.navy.id }, data: { status: 'ARCHIVED' } });
  const stopped = await attempt(input(PB, { lines: [line(PB, 'navy', 2)] }));
  check('المقابل لقيناه بس هو موقوف: مرفوض TARGET_VARIANT_STOPPED (ما بنكتب عالوان موقوف)، وما انكتب شي', refused(stopped, 'TARGET_VARIANT_STOPPED') && (await snap(PB)) === beforeB, JSON.stringify(stopped));
  const forcedStopped = await attempt(input(PB, { lines: [{ fromVariantId: PB.oldVars.navy.id, toVariantId: archivedTarget.id, quantity: 2 }] }));
  check('ولو انسمّى بالإيد: نفس الرفض TARGET_VARIANT_STOPPED', refused(forcedStopped, 'TARGET_VARIANT_STOPPED') && (await snap(PB)) === beforeB, JSON.stringify(forcedStopped));
  const autoStopped = await attempt(input(PB, { lines: [{ fromVariantId: PB.oldVars.navy.id, toVariantId: null, quantity: 2 }] }));
  check('وبلا ما ينسمّى (المقابل بالمطابقة): نفس الرفض TARGET_VARIANT_STOPPED مش «ما في مقابل» — العلاج تفعيلو، مش إضافة لون', refused(autoStopped, 'TARGET_VARIANT_STOPPED') && autoStopped.details.toVariantId === archivedTarget.id && (await snap(PB)) === beforeB, JSON.stringify(autoStopped));
  await probe.productVariant.update({ where: { id: PB.newVars.navy.id }, data: { status: 'ACTIVE' } });

  // ── the preview: the readers of the move, in one read-only snapshot, writing nothing
  const pv = await readMovePreview(db, { companyId: company.id, storeId: store.id, fromProductId: PA.old.id, toProductId: PA.neu.id, placeId: null });
  check('المعاينة (لقطة قراءة فقط بنفس قارئات الصفحة): متاح المنتج 85 · خمري 25 · كحلي 20 · أسود 20 · رمادي 20 — وما كتبت شي',
    pv.placed === false && pv.frees.productStore === 85 && [25, 20, 20, 20].every((f, i) => pv.frees.variants.get(PA.oldVars[['burgundy', 'navy', 'black', 'grey'][i]].id)?.freeStore === f) && (await snap(PA)) === before,
    JSON.stringify([pv.frees.productStore, [...pv.frees.variants.values()].map((v) => v.freeStore)]));

  // ── the rehearsal: the whole move, rolled back
  const moveA = input(PA, { lines: [line(PA, 'navy', 20), line(PA, 'grey', 5), line(PA, 'burgundy', 3)] });
  const dry = await attempt(moveA, { dryRun: true });
  check('«راجع النقلة» (dryRun) بتجرّب الكل: 28 قطعة، الكلفة 91.00 (28 × 3.25 من أقدم دفعة)، والقاعدة ما اتغيّرت بالحرف',
    dry.ok && dry.result.dryRun === true && dry.result.units === 28 && near(dry.result.costOut, 91) && near(dry.result.unitCost, 3.25) && dry.result.roundingGap === 0 && (await snap(PA)) === before,
    JSON.stringify(dry.ok ? dry.result : dry));

  // ── the real move
  const real = await attempt(moveA);
  const r = real.ok ? real.result : null;
  check('النقلة الحقيقية: 28 قطعة بـ3 سطور، الكلفة اللي طلعت 91.00', Boolean(r) && r.dryRun === false && r.units === 28 && near(r.costOut, 91) && r.lines.length === 3, JSON.stringify(real));
  const colourAfter = { navy: await count(PA.oldVars.navy), grey: await count(PA.oldVars.grey), burgundy: await count(PA.oldVars.burgundy), black: await count(PA.oldVars.black) };
  const newAfter = { navy: await count(PA.newVars.navy), grey: await count(PA.newVars.grey), burgundy: await count(PA.newVars.burgundy), black: await count(PA.newVars.black) };
  check('ألوان القديم: كحلي 10 · رمادي 15 · خمري 22 · أسود 25 (ما اتلمس)', same(colourAfter, { navy: 10, grey: 15, burgundy: 22, black: 25 }), JSON.stringify(colourAfter));
  check('ألوان الجديد وصلت بنفس اللون: كحلي 20 · رمادي 5 · خمري (عنابي) 3 · أسود 0', same(newAfter, { navy: 20, grey: 5, burgundy: 3, black: 0 }), JSON.stringify(newAfter));
  const batches = await probe.productionBatch.findMany({ where: { productId: { in: PA.ids } }, orderBy: { productionDate: 'asc' } });
  const oldBatches = batches.filter((b) => b.productId === PA.old.id);
  const newBatch = batches.find((b) => b.productId === PA.neu.id);
  check('الدفعات: الأقدم نزلت 28 (40 ← 12) والأحدث ما اتلمست (60)، ودفعة جديدة للمنتج التاني فيها 28 بكلفة 3.25',
    oldBatches[0].quantityRemaining === 12 && oldBatches[1].quantityRemaining === 60 && newBatch?.quantityRemaining === 28 && newBatch.quantityProduced === 28 && near(newBatch.costPerUnit, 3.25) && newBatch.batchNumber === movBatchNumber(r.moveId) && /^MOV-[0-9a-f]{12}$/.test(newBatch.batchNumber),
    JSON.stringify({ oldBatches: oldBatches.map((b) => b.quantityRemaining), newBatch }));
  const arithmetic = await batchArithmetic(PA);
  check('حساب كل صف دفعة محفوظ: المتبقي = المنتج + الداخل − المباع − الخارج (للدفعات القديمة والجديدة)', arithmetic.length === 0, arithmetic.join(' | '));
  const ledger = await probe.inventoryMovement.findMany({ where: { productId: { in: PA.ids }, referenceId: r.moveId }, orderBy: { quantity: 'asc' } });
  const outLine = ledger.find((l) => l.productId === PA.old.id);
  const inLine = ledger.find((l) => l.productId === PA.neu.id);
  check('سجل المخزون: سطر طالع PRODUCT_MOVE_OUT (−28، الرصيد بعدو 72) وسطر داخل PRODUCT_MOVE_IN (+28) بنفس رقم النقلة وبسببها',
    ledger.length === 2 && outLine?.type === 'PRODUCT_MOVE_OUT' && outLine.quantity === -28 && outLine.balanceAfter === 72 && inLine?.type === 'PRODUCT_MOVE_IN' && inLine.quantity === 28 && outLine.reason.includes('الطلبات الجديدة كلها على YUVA 2') && inLine.reason.includes('الطلبات الجديدة كلها على YUVA 2') && outLine.createdById === admin.id,
    JSON.stringify(ledger.map((l) => [l.type, l.quantity, l.balanceAfter])));
  check('وما انكتب ولا سطر SUCCESSOR_ (هاي مش وصلة الخليفة التلقائية)', (await probe.inventoryMovement.count({ where: { productId: { in: PA.ids }, type: { startsWith: 'SUCCESSOR_' } } })) === 0);
  const afterA = await snap(PA);
  const ordersBefore = JSON.parse(before).orders;
  const ordersAfter = JSON.parse(afterA).orders;
  check('الطلبات ما اتلمست: السعر والكلفة والحالة والحجز (10 محجوزة + 5 مشحونة) زي ما هنّي بالحرف', same(ordersAfter, ordersBefore), JSON.stringify(ordersAfter));
  const ownedA = await owned(PA);
  check('الدلاء بعد النقل: القديم الكل 72 (محجوز 10 · مشحون 5 · متاح 57)، الجديد الكل 28 متاح 28 — ومجموعهم 100 زي البداية',
    ownedA.old.owned === 72 && ownedA.old.booked === 10 && ownedA.old.shipped.total === 5 && ownedA.old.free === 57 && ownedA.neu.owned === 28 && ownedA.neu.free === 28 && ownedA.old.owned + ownedA.neu.owned === 100,
    JSON.stringify([ownedA.old, ownedA.neu]));
  const sumsA = await combinationsAddUp(PA, false);
  check('مجموع ألوان كل منتج = مجموع دفعاتو (القديم 72 والجديد 28)', sumsA.length === 0, sumsA.join(' | '));

  // ── the undo is refused when the pieces were held meanwhile…
  const holdsNew = await order(store, PA.neu, { quantity: 15, held: 15, pieces: [piece(PA.newVars.navy, 15)] });
  const beforeUndo = await snap(PA);
  const undoAll = await attempt(input(PA, { fromProductId: PA.neu.id, toProductId: PA.old.id, lines: [{ fromVariantId: PA.newVars.navy.id, toVariantId: PA.oldVars.navy.id, quantity: 20 }] }));
  check('التراجع بعد ما انحجز 15 كحلي من الجديد: مرفوض والمتاح 5 — اللي انحجز ما بيرجع', refused(undoAll, 'NOT_ENOUGH_FREE') && undoAll.details.available === 5 && undoAll.details.wanted === 20 && (await snap(PA)) === beforeUndo, JSON.stringify(undoAll));
  await probe.orderItem.updateMany({ where: { orderId: holdsNew.id }, data: { reservedQty: 0 } });
  await probe.order.update({ where: { id: holdsNew.id }, data: { status: 'CANCELLED' } });
  // …and goes through when they are free again, the same door the other way
  const undo = await attempt(input(PA, {
    fromProductId: PA.neu.id, toProductId: PA.old.id, reason: 'تراجع — النقلة كانت غلط',
    lines: [['navy', 20], ['grey', 5], ['burgundy', 3]].map(([c, q]) => ({ fromVariantId: PA.newVars[c].id, toVariantId: PA.oldVars[c].id, quantity: q })),
  }));
  const back = { navy: await count(PA.oldVars.navy), grey: await count(PA.oldVars.grey), burgundy: await count(PA.oldVars.burgundy), black: await count(PA.oldVars.black) };
  check('التراجع (نقلة بالاتجاه المعاكس من نفس الباب): القديم رجع 100 بألوانو (خمري 25 · كحلي 30 · أسود 25 · رمادي 20) والجديد 0',
    undo.ok && undo.result.units === 28 && same(back, { navy: 30, grey: 20, burgundy: 25, black: 25 }) && (await batchSum(PA.old)) === 100 && (await batchSum(PA.neu)) === 0 && near(undo.result.costOut, 91),
    JSON.stringify([undo, back]));
  check('وكلفة القطع رجعت معها (91.00 ← 28 × 3.25)، وحساب الصفوف محفوظ', undo.ok && near(undo.result.unitCost, 3.25) && (await batchArithmetic(PA)).length === 0 && (await combinationsAddUp(PA, false)).length === 0, JSON.stringify(undo.ok ? undo.result : undo));

  // ── the unit cost is rounded once, the gap is told and is at most half a minor unit a piece
  const PC = await pair(store, 'C', { pieces: { navy: 100 } });
  await mkBatch(store, PC.old, 40, 3.25, { date: '2026-09-01' });
  await mkBatch(store, PC.old, 60, 4.1, { date: '2026-10-01' });
  const rb = await snap(PC);
  const rounding = await attempt(input(PC, { lines: [line(PC, 'navy', 43)] }));
  const rr = rounding.ok ? rounding.result : null;
  const batchesC = await probe.productionBatch.findMany({ where: { productId: PC.old.id }, orderBy: { productionDate: 'asc' } });
  const drawnCost = (40 - batchesC[0].quantityRemaining) * 3.25 + (60 - batchesC[1].quantityRemaining) * 4.1;
  const targetC = await probe.productionBatch.findFirst({ where: { productId: PC.neu.id } });
  check('43 قطعة بتعبر دفعتين (40 × 3.25 + 3 × 4.10 = 142.30): الكلفة اللي طلعت من الدفعات نفسها (محسوبة من الفرق قبل/بعد) = اللي قالو الباب',
    Boolean(rr) && near(drawnCost, 142.3, 1e-6) && near(rr.costOut, 142.3, 1e-6), JSON.stringify({ rr, drawnCost }));
  check('كلفة القطعة اتقرّبت مرة وحدة: 3.31 (142.30 ÷ 43 = 3.3093) — دفعة الجديد فيها 43 بـ3.31، والباب بيقول الفرق (0.03) ≤ نص وحدة بالقطعة',
    Boolean(rr) && near(rr.unitCost, 3.31) && near(targetC.costPerUnit, 3.31) && targetC.quantityProduced === 43 && near(rr.costIn, 142.33, 1e-6) && near(rr.roundingGap, 0.03, 1e-6) && rr.roundingGap <= 43 * 0.005 + 1e-9,
    JSON.stringify({ rr, targetC }));
  check('الفرق صغير والكل ثابت: القديم 57 والجديد 43، وحساب الصفوف محفوظ', (await batchSum(PC.old)) === 57 && (await batchSum(PC.neu)) === 43 && (await batchArithmetic(PC)).length === 0 && rb !== (await snap(PC)));

  // ── the returned order the desk received gives its own `RET-` batch first, so the cost follows the piece
  const PD = await pair(store, 'D', { pieces: { navy: 33 } });
  await mkBatch(store, PD.old, 30, 3.25, { date: '2026-09-01' });
  const returned = await order(store, PD.old, { quantity: 3, held: 0, pieces: [piece(PD.oldVars.navy, 3)], number: `KIT-PM-RET-${stamp}` });
  await probe.order.update({ where: { id: returned.id }, data: { shippingStatus: 'RETURNED' } });
  const retBatch = await mkBatch(store, PD.old, 3, 9.0, { date: '2026-12-10', number: `RET-${returned.orderNumber}-${PD.old.id.slice(0, 6)}` });
  const beforeD = await snap(PD);
  const notReceived = await attempt(input(PD, { orderNumber: returned.orderNumber, lines: [line(PD, 'navy', 3)] }));
  check('الطلب المرتجع لسا ما انستلم بمكتب المرتجعات: مرفوض ORDER_NOT_RECEIVED (قطعو «مشحون، راجع»، مش متاحة)', refused(notReceived, 'ORDER_NOT_RECEIVED') && (await snap(PD)) === beforeD, JSON.stringify(notReceived));
  const unknown = await attempt(input(PD, { orderNumber: 'NOPE-0000', lines: [line(PD, 'navy', 3)] }));
  check('رقم طلب مش موجود بالمتجر: ORDER_NOT_FOUND، وما انكتب شي', refused(unknown, 'ORDER_NOT_FOUND') && (await snap(PD)) === beforeD, JSON.stringify(unknown));
  await probe.returnReceipt.create({ data: { companyId: company.id, orderId: returned.id, expectedQty: 3, receivedQty: 3, inspectedById: admin.id, stockRestored: true } });
  const withRet = await attempt(input(PD, { orderNumber: returned.orderNumber, lines: [line(PD, 'navy', 3)] }));
  const retAfter = await probe.productionBatch.findUnique({ where: { id: retBatch.id } });
  const targetD = await probe.productionBatch.findFirst({ where: { productId: PD.neu.id } });
  check('بعد ما المكتب استلمو: النقلة بتاخد دفعة الطلب نفسها (RET-) أول — 3 قطع بـ9.00، الكلفة 27.00 مش 9.75 (3.25 × 3)، ودفعة الجديد بـ9.00',
    withRet.ok && withRet.result.fromReturnBatch === 3 && near(withRet.result.costOut, 27) && near(withRet.result.unitCost, 9) && retAfter.quantityRemaining === 0 && retAfter.quantitySold === 3 && near(targetD.costPerUnit, 9) && (await batchSum(PD.old, { batchNumber: { not: retBatch.batchNumber } })) === 30,
    JSON.stringify(withRet.ok ? withRet.result : withRet));
  check('وحساب صف الـRET- محفوظ (المتبقي 0 = 3 − 3 مباع)', (await batchArithmetic(PD)).length === 0, (await batchArithmetic(PD)).join(' | '));
  const retLedger = await probe.inventoryMovement.findMany({ where: { referenceId: withRet.ok ? withRet.result.moveId : 'none' } });
  check('سجل المخزون بيذكر الطلب المرتجع لأن كل القطع طلعت من دفعتو: «(مرتجع الطلب N)» بالسطرين', retLedger.length === 2 && retLedger.every((l) => l.reason.includes(`(مرتجع الطلب ${returned.orderNumber})`)), JSON.stringify(retLedger.map((l) => l.reason)));
  const without = await attempt(input(PD, { lines: [line(PD, 'navy', 3)] }));
  check('وبلا رقم الطلب: بياخد الأقدم (3.25)، مش الـRET-', without.ok && without.result.fromReturnBatch === 0 && near(without.result.unitCost, 3.25), JSON.stringify(without.ok ? without.result : without));
  const gave0 = await attempt(input(PD, { orderNumber: returned.orderNumber, lines: [line(PD, 'navy', 2)] }));
  const gave0Ledger = await probe.inventoryMovement.findMany({ where: { referenceId: gave0.ok ? gave0.result.moveId : 'none' } });
  check('رقم طلب انكتب بس دفعتو فاضية (انصرفت): ما طلع منها ولا قطعة (0)، الكلفة من الأقدم (3.25)، والسجل ما بيذكر الطلب (الرقم ما بيوقّع على شي ما طلع منو)',
    gave0.ok && gave0.result.fromReturnBatch === 0 && near(gave0.result.unitCost, 3.25) && gave0Ledger.length === 2 && gave0Ledger.every((l) => !l.reason.includes('مرتجع الطلب')),
    JSON.stringify(gave0.ok ? [gave0.result.fromReturnBatch, gave0Ledger.map((l) => l.reason)] : gave0));

  /* ── races (real concurrency): the product's stock lock is the one a reservation takes ── */
  console.log('\n── سباقات حقيقية ──');
  const PE = await pair(store, 'E', { pieces: { navy: 10 } });
  await mkBatch(store, PE.old, 10, 2.0);
  const reserving = await order(store, PE.old, { quantity: 8, held: 0, pieces: [piece(PE.oldVars.navy, 8)] });
  const [moveRes, reserveRes] = await Promise.allSettled([
    runMove(db, input(PE, { lines: [line(PE, 'navy', 8)] })),
    db.$transaction((tx) => reserveOrderLines(tx, reserving.id, { allowNegativeStock: false })),
  ]);
  const heldNow = (await probe.orderItem.findFirst({ where: { orderId: reserving.id }, select: { reservedQty: true } })).reservedQty;
  const moved = moveRes.status === 'fulfilled';
  const reservationWon = reserveRes.status === 'fulfilled' && heldNow === 8;
  const navyLeft = await count(PE.oldVars.navy);
  check('حجز 8 وقطع 8 من 10 بنفس اللحظة: واحد بس بياخد اللي كان متاح (إما النقل أو الحجز، مش الاتنين)',
    moved !== reservationWon && (moved ? navyLeft === 2 && heldNow === 0 : navyLeft === 10 && heldNow === 8 && moveRes.reason instanceof MoveRefused && moveRes.reason.code === 'NOT_ENOUGH_FREE'),
    JSON.stringify({ moved, reservationWon, navyLeft, heldNow, move: moveRes.status === 'rejected' ? String(moveRes.reason?.message ?? moveRes.reason) : 'ok', reserve: reserveRes.status }));
  check('ولا وعد زايد عن الموجود: الكحلي بالمخزن ≥ المحجوز دايماً، وصفوف الدفعات سليمة', (await count(PE.oldVars.navy)) >= heldNow && (await batchArithmetic(PE)).length === 0);

  const PF = await pair(store, 'F', { pieces: { navy: 10 } });
  await mkBatch(store, PF.old, 10, 2.0);
  const twin = await Promise.allSettled([runMove(db, input(PF, { lines: [line(PF, 'navy', 8)] })), runMove(db, input(PF, { lines: [line(PF, 'navy', 8)] }))]);
  const wins = twin.filter((t) => t.status === 'fulfilled').length;
  const losers = twin.filter((t) => t.status === 'rejected');
  check('نقلتين بنفس اللحظة (8 و8 من 10 متاحة): وحدة بس بتنجح، والتانية مرفوضة بجملتها (NOT_ENOUGH_FREE)', wins === 1 && losers.length === 1 && losers[0].reason instanceof MoveRefused && losers[0].reason.code === 'NOT_ENOUGH_FREE', JSON.stringify(twin.map((t) => (t.status === 'fulfilled' ? 'ok' : String(t.reason?.message ?? t.reason)))));
  check('والمجموع ثابت: القديم 2 والجديد 8 — ولا قطعة ضاعت ولا اتكررت', (await batchSum(PF.old)) === 2 && (await batchSum(PF.neu)) === 8 && (await combinationsAddUp(PF, false)).length === 0);

  const PG = await pair(store, 'G', { pieces: { navy: 10 } });
  await mkBatch(store, PG.old, 10, 2.0);
  await mkBatch(store, PG.neu, 10, 2.5);
  await probe.productVariant.update({ where: { id: PG.newVars.navy.id }, data: { onHand: 10 } });
  const opposite = await Promise.allSettled([
    runMove(db, input(PG, { lines: [line(PG, 'navy', 3)] })),
    runMove(db, input(PG, { fromProductId: PG.neu.id, toProductId: PG.old.id, lines: [{ fromVariantId: PG.newVars.navy.id, toVariantId: PG.oldVars.navy.id, quantity: 3 }] })),
  ]);
  check('نقلتين بالاتجاهين المعاكسين بنفس اللحظة (قديم←جديد وجديد←قديم): الاتنتين بتنجحوا، ما في deadlock (الأقفال مرتّبة بنداء واحد)', opposite.every((o) => o.status === 'fulfilled'), JSON.stringify(opposite.map((o) => (o.status === 'fulfilled' ? 'ok' : String(o.reason?.message ?? o.reason)))));
  check('والكل ثابت: 10 + 10 = 20 وألوان كل منتج = دفعاتو', (await batchSum(PG.old)) + (await batchSum(PG.neu)) === 20 && (await combinationsAddUp(PG, false)).length === 0 && (await batchArithmetic(PG)).length === 0);

  // ── a hold that lands AFTER the planner read and the batches were drawn (a delivery committed between the two reads of «free»): free is asked
  // again after the writes — what the move took must not be what an order holds — and the whole transaction rolls back
  const PR = await pair(store, 'R', { pieces: { navy: 10 } });
  await mkBatch(store, PR.old, 10, 2.0);
  const lateOrder = await order(store, PR.old, { quantity: 1, held: 0, pieces: [piece(PR.oldVars.navy, 1)] });
  const lateItem = await probe.orderItem.findFirst({ where: { orderId: lateOrder.id } });
  const beforeR = await snap(PR);
  const bound = (v, owner) => (typeof v === 'function' ? v.bind(owner) : v);
  const holdAfterTheDraw = {
    $transaction: (cb, o) =>
      db.$transaction(
        (tx) =>
          cb(
            new Proxy(tx, {
              get: (t, prop) =>
                prop === 'inventoryMovement'
                  ? new Proxy(t.inventoryMovement, {
                      get: (m, q) =>
                        q === 'create'
                          ? async (...a) => {
                              await probe.orderItem.update({ where: { id: lateItem.id }, data: { reservedQty: 8 } }); // another connection, committed at once
                              return m.create(...a);
                            }
                          : bound(Reflect.get(m, q), m),
                    })
                  : bound(Reflect.get(t, prop), t),
            })
          ),
        o
      ),
  };
  const late = await attempt(input(PR, { lines: [line(PR, 'navy', 6)] }), undefined, holdAfterTheDraw);
  await probe.orderItem.update({ where: { id: lateItem.id }, data: { reservedQty: 0 } });
  check('حجز 8 نزل بعد ما المخطط قرأ وبعد سحب الدفعات (10 بالمخزن، النقل 6، الباقي 4 < 8): مرفوض STOCK_CHANGED، والدفعات والألوان والسجل رجعوا بالحرف (المتاح انسأل مرة تانية بعد الكتابات)',
    refused(late, 'STOCK_CHANGED') && (await snap(PR)) === beforeR && (await batchSum(PR.old)) === 10 && (await count(PR.oldVars.navy)) === 10,
    JSON.stringify(late));
  const lateOk = await attempt(input(PR, { lines: [line(PR, 'navy', 6)] }));
  check('ولو ما نزل حجز: نفس النقلة بتنجح (الفحص التاني ما بيرفض شي سليم) — 6 قطع والباقي 4', lateOk.ok && lateOk.result.units === 6 && (await batchSum(PR.old)) === 4 && (await count(PR.oldVars.navy)) === 4 && (await batchArithmetic(PR)).length === 0, JSON.stringify(lateOk.ok ? lateOk.result : lateOk));

  /* ═══════════════ B — a store PLACED in warehouses ═══════════════ */

  console.log('\n── B: متجر موزّع على مخازن ──');
  const PH = await pair(placedStore, 'H', {
    pieces: { navy: 30, burgundy: 40, black: 30 },
    places: { navy: { [W1.id]: 20, [W2.id]: 10 }, burgundy: { [W1.id]: 25, [W2.id]: 15 }, black: { [W1.id]: 15, [W2.id]: 15 } },
  });
  await mkBatch(placedStore, PH.old, 60, 3.25, { warehouseId: W1.id, date: '2026-09-01' });
  await mkBatch(placedStore, PH.old, 40, 4.1, { warehouseId: W2.id, date: '2026-09-01' });
  await order(placedStore, PH.old, { quantity: 5, held: 5, warehouseId: W1.id, pieces: [piece(PH.oldVars.navy, 5)] }); // joined a shipment out of W1
  await order(placedStore, PH.old, { quantity: 4, held: 4, warehouseId: W2.id, pieces: [piece(PH.oldVars.navy, 4)] }); // …out of W2
  await order(placedStore, PH.old, { quantity: 3, held: 3, pieces: [piece(PH.oldVars.burgundy, 3)] }); // confirmed, no warehouse yet
  const placedBefore = await snap(PH);

  const noWarehouse = await attempt(input(PH, { lines: [line(PH, 'navy', 1)] }));
  check('متجر موزّع وما انسمّى مخزن: مرفوض WAREHOUSE_REQUIRED، وما انكتب شي', refused(noWarehouse, 'WAREHOUSE_REQUIRED') && (await snap(PH)) === placedBefore, JSON.stringify(noWarehouse));
  const navyW1 = await attempt(input(PH, { warehouseId: W1.id, lines: [line(PH, 'navy', 16)] }));
  check('كحلي 16 من مخزن 1: مرفوض والمتاح 15 (20 − 5 محجوزة لشحنة من مخزن 1) — الـ4 المحجوزة من مخزن 2 ما بتنقص متاح مخزن 1', refused(navyW1, 'NOT_ENOUGH_FREE') && navyW1.details.available === 15 && navyW1.details.wanted === 16 && (await snap(PH)) === placedBefore, JSON.stringify(navyW1));
  const burgundyW1 = await attempt(input(PH, { warehouseId: W1.id, lines: [line(PH, 'burgundy', 26)] }));
  check('خمري 26 من مخزن 1: مرفوض والمتاح 25 (حجز بلا مخزن ما بيقلل متاح مخزن بعينو، بس بينقص متاح المتجر: 37)', refused(burgundyW1, 'NOT_ENOUGH_FREE') && burgundyW1.details.available === 25, JSON.stringify(burgundyW1));
  const open = await probe.stockCount.create({ data: { companyId: company.id, storeId: placedStore.id, warehouseId: W1.id, status: 'OPEN', openedById: admin.id } });
  const counting = await attempt(input(PH, { warehouseId: W1.id, lines: [line(PH, 'navy', 1)] }));
  check('مخزن 1 عليه جرد مفتوح: مرفوض WAREHOUSE_COUNTING (المخزن واقف)، وما انكتب شي', refused(counting, 'WAREHOUSE_COUNTING') && (await snap(PH)) === placedBefore, JSON.stringify(counting));
  await probe.stockCount.update({ where: { id: open.id }, data: { status: 'VOIDED' } });
  const notReached = await attempt(input(PH, { warehouseId: W1.id, lines: [line(PH, 'navy', 1)], mayUse: async () => false }));
  check('مخزن ما إلو الشخص وصول: مرفوض WAREHOUSE_NOT_REACHED', refused(notReached, 'WAREHOUSE_NOT_REACHED') && (await snap(PH)) === placedBefore, JSON.stringify(notReached));

  const pvP = await readMovePreview(db, { companyId: company.id, storeId: placedStore.id, fromProductId: PH.old.id, toProductId: PH.neu.id, placeId: W1.id });
  const fp = (c) => pvP.frees.variants.get(PH.oldVars[c].id);
  check('معاينة المتجر الموزّع من مخزن 1: متاح المنتج 55 بالمخزن و88 بالمتجر · كحلي 15 و21 · خمري 25 و37 · أسود 15 و30 — وما كتبت شي',
    pvP.placed === true && pvP.frees.productPlace === 55 && pvP.frees.productStore === 88 && fp('navy').freePlace === 15 && fp('navy').freeStore === 21 && fp('burgundy').freePlace === 25 && fp('burgundy').freeStore === 37 && fp('black').freePlace === 15 && fp('black').freeStore === 30 && (await snap(PH)) === placedBefore,
    JSON.stringify([pvP.frees.productPlace, pvP.frees.productStore, [...pvP.frees.variants.values()].map((v) => [v.freePlace, v.freeStore])]));

  const dryPlaced = await attempt(input(PH, { warehouseId: W1.id, lines: [line(PH, 'navy', 15), line(PH, 'burgundy', 10)] }), { dryRun: true });
  check('تجربة النقل بمخزن 1: بتنجح (25 قطعة، 81.25) والقاعدة ما اتغيّرت', dryPlaced.ok && dryPlaced.result.units === 25 && near(dryPlaced.result.costOut, 81.25) && (await snap(PH)) === placedBefore, JSON.stringify(dryPlaced.ok ? dryPlaced.result : dryPlaced));
  const w2Before = JSON.stringify(await probe.productVariantStock.findMany({ where: { warehouseId: W2.id, variantId: { in: Object.values(PH.oldVars).map((v) => v.id) } }, orderBy: { variantId: 'asc' }, select: { variantId: true, onHand: true } }));
  const placedReal = await attempt(input(PH, { warehouseId: W1.id, lines: [line(PH, 'navy', 15), line(PH, 'burgundy', 10)] }));
  const pr = placedReal.ok ? placedReal.result : null;
  const w1Batch = await probe.productionBatch.findFirst({ where: { productId: PH.old.id, warehouseId: W1.id } });
  const w2Batch = await probe.productionBatch.findFirst({ where: { productId: PH.old.id, warehouseId: W2.id } });
  const newBatchP = await probe.productionBatch.findFirst({ where: { productId: PH.neu.id } });
  check('النقلة الحقيقية من مخزن 1: دفعة مخزن 1 نزلت 25 (60 ← 35)، ودفعة مخزن 2 ما اتلمست (40)، ودفعة الجديد 25 بنفس المخزن بكلفة 3.25',
    Boolean(pr) && pr.warehouseId === W1.id && w1Batch.quantityRemaining === 35 && w2Batch.quantityRemaining === 40 && newBatchP.quantityRemaining === 25 && newBatchP.warehouseId === W1.id && near(newBatchP.costPerUnit, 3.25),
    JSON.stringify({ pr, w1: w1Batch?.quantityRemaining, w2: w2Batch?.quantityRemaining, newBatchP }));
  // keys in a fixed order: PostgreSQL returns rows in the order they sit on disk, which a row's UPDATE changes
  const placesOf = async (variant) =>
    Object.fromEntries(
      (await probe.productVariantStock.findMany({ where: { variantId: variant.id } }))
        .map((p) => [p.warehouseId === W1.id ? 'W1' : p.warehouseId === W2.id ? 'W2' : 'none', p.onHand])
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    );
  check('أماكن الألوان: كحلي القديم W1 5 · W2 10 (عدّو 15)، كحلي الجديد W1 15 (عدّو 15) — وخمري القديم W1 15 · W2 15 (عدّو 30)، الجديد W1 10',
    same(await placesOf(PH.oldVars.navy), { W1: 5, W2: 10 }) && same(await placesOf(PH.newVars.navy), { W1: 15 }) && same(await placesOf(PH.oldVars.burgundy), { W1: 15, W2: 15 }) && same(await placesOf(PH.newVars.burgundy), { W1: 10 }) &&
      (await count(PH.oldVars.navy)) === 15 && (await count(PH.newVars.navy)) === 15 && (await count(PH.oldVars.burgundy)) === 30 && (await count(PH.newVars.burgundy)) === 10,
    JSON.stringify([await placesOf(PH.oldVars.navy), await placesOf(PH.newVars.navy)]));
  const w2After = JSON.stringify(await probe.productVariantStock.findMany({ where: { warehouseId: W2.id, variantId: { in: Object.values(PH.oldVars).map((v) => v.id) } }, orderBy: { variantId: 'asc' }, select: { variantId: true, onHand: true } }));
  check('مخزن 2 ما اتلمس أبداً (أماكن ألوانو زي ما هنّي)', w2Before === w2After);
  const vlines = await probe.variantStockMovement.findMany({ where: { referenceId: pr?.moveId ?? 'none' }, orderBy: [{ type: 'asc' }, { variantId: 'asc' }] });
  check('سجل الألوان: 2 طالعة (PRODUCT_MOVE_OUT −15 و−10) و2 داخلة (PRODUCT_MOVE_IN +15 و+10) بمخزن 1 وبرقم النقلة',
    vlines.length === 4 && vlines.filter((l) => l.type === 'PRODUCT_MOVE_OUT').map((l) => l.quantity).sort((a, b) => a - b).join() === '-15,-10' && vlines.filter((l) => l.type === 'PRODUCT_MOVE_IN').map((l) => l.quantity).sort((a, b) => a - b).join() === '10,15' && vlines.every((l) => l.warehouseId === W1.id),
    JSON.stringify(vlines.map((l) => [l.type, l.quantity, l.warehouseId === W1.id ? 'W1' : l.warehouseId])));
  const ledgerP = await probe.inventoryMovement.findMany({ where: { referenceId: pr?.moveId ?? 'none' } });
  check('سجل المخزون بمخزن 1 (طالع −25 وداخل +25) وبرقم النقلة', ledgerP.length === 2 && ledgerP.every((l) => l.warehouseId === W1.id) && ledgerP.map((l) => l.quantity).sort((a, b) => a - b).join() === '-25,25', JSON.stringify(ledgerP.map((l) => [l.type, l.quantity])));
  const addUp = await combinationsAddUp(PH, true);
  check('أماكن كل لون مجموعها = عدّو، وألوان كل منتج = دفعاتو (القديم 75 والجديد 25)، وحساب الصفوف محفوظ', addUp.length === 0 && (await batchArithmetic(PH)).length === 0 && (await batchSum(PH.old)) === 75 && (await batchSum(PH.neu)) === 25, addUp.join(' | '));
  const placedOwned = await owned(PH);
  check('الدلاء: القديم الكل 75 والجديد 25 (المجموع 100)', placedOwned.old.owned === 75 && placedOwned.neu.owned === 25, JSON.stringify([placedOwned.old, placedOwned.neu]));
  const afterPlaced = JSON.parse(await snap(PH)).orders;
  check('الطلبات (المحجوزة بالمخازن) ما اتلمست: السعر والكلفة والحجز بالحرف', same(afterPlaced, JSON.parse(placedBefore).orders));
} catch (e) {
  console.error(`\nوقف الفحص بخطأ قاعدة/Prisma: ${e instanceof Error ? e.stack || e.message : e}`);
  exit = 2;
} finally {
  for (const st of stores) {
    try {
      const orders = await probe.order.findMany({ where: { storeId: st.id }, select: { id: true } });
      const orderIds = orders.map((o) => o.id);
      await probe.returnReceipt.deleteMany({ where: { orderId: { in: orderIds } } });
      await probe.orderItemVariant.deleteMany({ where: { orderId: { in: orderIds } } });
      await probe.order.deleteMany({ where: { storeId: st.id } });
      await probe.shippingBatch.deleteMany({ where: { storeId: st.id } });
      await probe.stockCount.deleteMany({ where: { storeId: st.id } });
      const products = await probe.product.findMany({ where: { storeId: st.id }, select: { id: true } });
      const productIds = products.map((p) => p.id);
      const variants = await probe.productVariant.findMany({ where: { productId: { in: productIds } }, select: { id: true } });
      await probe.variantStockMovement.deleteMany({ where: { productId: { in: productIds } } });
      await probe.productVariantStock.deleteMany({ where: { variantId: { in: variants.map((v) => v.id) } } });
      await probe.inventoryMovement.deleteMany({ where: { productId: { in: productIds } } });
      await probe.productVariant.deleteMany({ where: { productId: { in: productIds } } });
      await probe.productionBatch.deleteMany({ where: { storeId: st.id } });
      await probe.customer.deleteMany({ where: { storeId: st.id } });
      await probe.product.deleteMany({ where: { storeId: st.id } });
      await probe.warehousePlacement.deleteMany({ where: { storeId: st.id } });
      await probe.store.deleteMany({ where: { id: st.id } });
    } catch (e) {
      console.error(`\nما قدرت أمسح بقايا الفحص للمتجر ${st.name} (القاعدة تجريبية): ${e instanceof Error ? e.message : e}`);
    }
  }
  try {
    await probe.warehouse.deleteMany({ where: { id: { in: warehouseIds } } });
    if (stores.length) console.log('\nانمسح كل اللي كتبو الفحص (المتجرين المعزولين، المنتجات، الدفعات، الألوان وأماكنها، المخزنين، الزباين، الطلبات، ورقة الجرد).');
  } catch (e) {
    console.error(`\nما قدرت أمسح المخزنين (القاعدة تجريبية): ${e instanceof Error ? e.message : e}`);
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
