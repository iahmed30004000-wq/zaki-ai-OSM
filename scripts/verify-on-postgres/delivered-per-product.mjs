/**
 * WHAT LEFT, PER PRODUCT — THE OLD READ vs THE GROUPED STATEMENT, ON A REAL POSTGRESQL, number for number (F-48 · A-063 follow-up, BACKLOG F48-A063-4).
 *
 * `deliveredPerProduct` (`src/lib/stock-ledger.ts`) is what the balances screen, the media buyer's `stock_days` and the Command door's shelf rate are measured
 * against. It used to read EVERY delivered order line of the window (joined to its order) and add them up in the process — unbounded in order volume. It is now
 * one grouped statement. The unit tests answer it from an in-memory double; whether the SQL means what the old loop meant — `COALESCE(deliveredQty, quantity +
 * freeQuantity)`, a line that delivered nothing left out BEFORE the count and the latest date, the window's lower bound inclusive, DELIVERED only, this store only —
 * only a real PostgreSQL can say. This asks it.
 *
 * DEFINITION OF DONE:
 *   1. Runs only against the scratch database (`scratchUrl` + `assertScratchUrl`, DATABASE_URL set before `db.ts` is imported); the rows it writes live in TWO
 *      ISOLATED stores (products, customers, orders and their lines) and are DELETED at the end, also when a case failed. The seeded companies are only read.
 *   2. The OLD read is kept here as the oracle (the same `findMany` and loop the function had); the NEW one is the repo's own `deliveredPerProduct`.
 *   3. Cases: hand-made (a partial delivery · a line that delivered 0 · quantity 0 with a gift · a line of nothing · two lines of one product in one order · the
 *      latest of several dates · an order delivered exactly at the window's edge and one a millisecond before · RETURNED/SHIPPED/NOT_READY orders · another store ·
 *      no store at all) and 150 seeded random orders. Per product: units · lines · the latest delivery — all equal, and the same set of products.
 *   4. `KIT_DB_TIMEZONE=<zone>` runs the same comparison with the database's sessions in that zone (reset at the end) — a window edge that moves with the session zone is caught.
 *   5. Exit code 0 when it ran to the end (and, with `--assert`, every case matched), 2 when a database/Prisma error stopped it, 3 when `--assert` found a mismatch.
 *
 *   node scripts/verify-on-postgres/delivered-per-product.mjs [--assert]
 */
import * as prismaPackage from '@prisma/client';
import { argv, assertScratchUrl, relaunchUnderTsx, scratchUrl } from './lib.mjs';
import { COMPANY_ON } from './scenario.mjs';

relaunchUnderTsx(import.meta.url);

const PrismaClient = prismaPackage.PrismaClient ?? prismaPackage.default.PrismaClient;
const args = argv({ assert: 'flag' });
const url = scratchUrl();
assertScratchUrl(url);
process.env.DATABASE_URL = url;
for (const k of ['DIRECT_URL', 'SHADOW_DATABASE_URL']) delete process.env[k];
if (process.env.NODE_ENV === 'production') delete process.env.NODE_ENV;

// THE SESSION'S TIME ZONE (code review of F48-A063-4): the window's start is a `Date` bound in a raw statement against a `timestamp(3)` (no zone) column. The kit's container is UTC, which
// hides a zone-dependent comparison; `KIT_DB_TIMEZONE=Asia/Damascus` sets the scratch DATABASE's zone BEFORE any connection of this run opens, and it is reset at the end.
const DB_ZONE = process.env.KIT_DB_TIMEZONE;
const DB_NAME = decodeURIComponent(new URL(url).pathname.slice(1));
async function setDbZone(zone) {
  if (zone && !/^[A-Za-z_/+-]+$/.test(zone)) throw new Error(`KIT_DB_TIMEZONE مش اسم منطقة زمنية: ${zone}`);
  const c = new PrismaClient({ datasourceUrl: url, log: [{ emit: 'stdout', level: 'error' }] });
  try {
    await c.$executeRawUnsafe(zone ? `ALTER DATABASE "${DB_NAME}" SET timezone = '${zone}'` : `ALTER DATABASE "${DB_NAME}" RESET timezone`);
  } finally {
    await c.$disconnect();
  }
}
if (DB_ZONE) {
  await setDbZone(DB_ZONE);
  console.log(`[delivered-per-product] جلسات القاعدة بمنطقة ${DB_ZONE} (مو UTC).`);
}

const { deliveredPerProduct } = await import('../../src/lib/stock-ledger.ts');
const { db } = await import('../../src/lib/db.ts');
const probe = new PrismaClient({ datasourceUrl: url, log: [{ emit: 'stdout', level: 'error' }] });

const mismatches = [];
let compared = 0;
function check(what, ok, detail = '') {
  if (ok) console.log(`${args.assert ? 'ASSERT OK    ' : 'ok           '}${what}`);
  else {
    console.log(`${args.assert ? 'ASSERT FAIL  ' : 'DIFFERENT    '}${what}${detail ? ` — ${detail}` : ''}`);
    mismatches.push(what);
  }
}

/** The OLD `deliveredPerProduct`, verbatim — the oracle. */
async function oldDelivered(companyId, storeId, since) {
  const lines = await probe.orderItem.findMany({
    where: { order: { companyId, storeId, shippingStatus: 'DELIVERED', deliveredAt: { gte: since } } },
    select: { productId: true, quantity: true, freeQuantity: true, deliveredQty: true, order: { select: { deliveredAt: true } } },
  });
  const out = new Map();
  for (const line of lines) {
    const at = line.order.deliveredAt;
    if (!at) continue;
    const units = line.deliveredQty ?? line.quantity + line.freeQuantity;
    if (units <= 0) continue;
    const seen = out.get(line.productId);
    if (!seen) {
      out.set(line.productId, { units, lines: 1, lastAt: at });
      continue;
    }
    seen.units += units;
    seen.lines += 1;
    if (at > seen.lastAt) seen.lastAt = at;
  }
  return out;
}

const plain = (m) => JSON.stringify([...m].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, v]) => [id, v.units, v.lines, v.lastAt.toISOString()]));

async function compare(label, companyId, storeId, since) {
  const want = await oldDelivered(companyId, storeId, since);
  const have = await deliveredPerProduct(companyId, storeId, since);
  compared += want.size;
  check(label, plain(want) === plain(have), `old=${plain(want)} new=${plain(have)}`);
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

const stores = [];
let exit = 0;
try {
  const company = await probe.company.findFirst({ where: { name: COMPANY_ON } });
  if (!company) throw new Error(`ما لقيت الشركة "${COMPANY_ON}" — شغّل seed.mjs أول.`);
  const country = await probe.country.findFirst({ where: { companyId: company.id, code: 'SY' } });
  const region = await probe.region.findFirst({ where: { countryId: country.id } });
  const stamp = String(Date.now()).slice(-6);
  const mk = async (n) => {
    const s = await probe.store.create({ data: { companyId: company.id, countryId: country.id, name: `KIT-DP-${n}-${stamp}`, slug: `kit-dp-${n}-${stamp}` } });
    stores.push(s);
    return s;
  };
  const store = await mk('A');
  const other = await mk('B');
  const products = [];
  for (let i = 0; i < 4; i++) {
    products.push(await probe.product.create({ data: { companyId: company.id, storeId: store.id, name: `منتج ${i}`, sku: `KIT-DP-${stamp}-${i}`, basePrice: 10, status: 'ACTIVE' } }));
  }
  const otherProduct = await probe.product.create({ data: { companyId: company.id, storeId: other.id, name: 'منتج المتجر التاني', sku: `KIT-DP-${stamp}-X`, basePrice: 10, status: 'ACTIVE' } });

  const DAY = 86_400_000;
  const since = new Date(Date.UTC(2026, 10, 1, 0, 0, 0, 0));
  const at = (d, ms = 0) => new Date(since.getTime() + d * DAY + ms);
  let n = 0;
  async function orderOf({ storeId = store.id, status = 'DELIVERED', deliveredAt, lines }) {
    n += 1;
    const cust = await probe.customer.create({
      data: { companyId: company.id, storeId, fullName: `زبون ${n}`, phone: `94${n}${stamp}`, rawPhone: `94${n}${stamp}`, address: 'عنوان', city: region.name, country: 'SY', totalOrders: 1 },
    });
    const number = `KIT-DP-${stamp}-${n}`;
    const o = await probe.order.create({
      data: {
        companyId: company.id, countryId: country.id, storeId, orderNumber: number, merchantRef: number, regionId: region.id, customerId: cust.id,
        productId: lines[0].productId, quantity: lines[0].quantity, sellingPrice: 10, shippingCost: 0, totalAmount: 10, currency: country.currencyCode, estimatedCostOfGoods: 3,
        source: 'Manual', status: 'CONFIRMED', confirmationStatus: 'CONFIRMED', shippingStatus: status, deliveredAt: deliveredAt ?? null,
      },
    });
    for (const l of lines) {
      await probe.orderItem.create({
        data: {
          companyId: company.id, orderId: o.id, productId: l.productId, productName: 'منتج', quantity: l.quantity, freeQuantity: l.free ?? 0, deliveredQty: l.delivered ?? null,
          unitPrice: 10, lineTotal: 10 * l.quantity,
        },
      });
    }
    return o;
  }
  const [p0, p1, p2, p3] = products.map((p) => p.id);

  // ── hand-made ──
  await orderOf({ deliveredAt: at(3), lines: [{ productId: p0, quantity: 5, delivered: 3 }] }); // a partial delivery: 3 of 5
  await orderOf({ deliveredAt: at(4), lines: [{ productId: p0, quantity: 4, free: 1 }] }); // ordered + gift: 5
  await orderOf({ deliveredAt: at(5), lines: [{ productId: p0, quantity: 2, delivered: 0 }] }); // delivered nothing: no observation, not even its date
  await orderOf({ deliveredAt: at(20), lines: [{ productId: p1, quantity: 2, delivered: 0 }] }); // the only line of p1 and it delivered nothing: p1 is absent, not zero
  await orderOf({ deliveredAt: at(6), lines: [{ productId: p2, quantity: 0, free: 2 }] }); // only a gift
  await orderOf({ deliveredAt: at(7), lines: [{ productId: p2, quantity: 0, free: 0 }] }); // nothing at all
  await orderOf({ deliveredAt: at(8), lines: [{ productId: p3, quantity: 1 }, { productId: p3, quantity: 2, free: 1 }, { productId: p0, quantity: 1 }] }); // two lines of one product in one order
  await orderOf({ deliveredAt: at(9), lines: [{ productId: p3, quantity: 6 }] });
  await orderOf({ deliveredAt: at(2), lines: [{ productId: p3, quantity: 9 }] }); // earlier than the others: the latest date is still day 9
  await orderOf({ deliveredAt: since, lines: [{ productId: p1, quantity: 7 }] }); // exactly at the window's edge: in
  await orderOf({ deliveredAt: at(0, -1), lines: [{ productId: p1, quantity: 100 }] }); // one millisecond before it: out
  await orderOf({ deliveredAt: at(1, 123), lines: [{ productId: p1, quantity: 1 }] }); // a date with milliseconds survives
  for (const status of ['RETURNED', 'SHIPPED', 'NOT_READY', 'FAILED_DELIVERY']) {
    await orderOf({ status, deliveredAt: at(5), lines: [{ productId: p2, quantity: 50 }] }); // not DELIVERED: not sold
  }
  await orderOf({ status: 'DELIVERED', deliveredAt: null, lines: [{ productId: p2, quantity: 60 }] }); // delivered with no date: out of any window
  await orderOf({ storeId: other.id, deliveredAt: at(5), lines: [{ productId: otherProduct.id, quantity: 77 }] }); // another store's
  await compare('يدوي: المتجر الأول', company.id, store.id, since);
  await compare('يدوي: المتجر التاني', company.id, other.id, since);
  await compare('يدوي: نافذة أضيق (يوم 8 وما بعد)', company.id, store.id, at(8));
  await compare('يدوي: نافذة بعد كل شي', company.id, store.id, at(400));
  check('بلا متجر: خريطة فاضية (مو كل الشركة)', (await deliveredPerProduct(company.id, null, since)).size === 0);
  check('شركة تانية بنفس رقم المتجر: ما بيرجع شي', (await deliveredPerProduct('no-such-company', store.id, since)).size === 0);

  // ── 150 random orders ──
  const r = rng(11);
  const int = (k) => Math.floor(r() * k);
  const statuses = ['DELIVERED', 'DELIVERED', 'DELIVERED', 'RETURNED', 'SHIPPED', 'NOT_READY'];
  for (let i = 0; i < 150; i++) {
    const lineCount = 1 + int(3);
    const lines = Array.from({ length: lineCount }, () => ({
      productId: products[int(4)].id,
      quantity: int(6),
      free: int(3) === 0 ? int(3) : 0,
      delivered: int(4) === 0 ? int(7) : undefined,
    }));
    const when = r() < 0.1 ? null : at(int(30) - 2, int(3) * 777);
    await orderOf({ status: statuses[int(statuses.length)], deliveredAt: when, lines });
  }
  await compare('عشوائي: الشركة بالنافذة كاملة', company.id, store.id, since);
  for (const d of [5, 12, 20, 28]) await compare(`عشوائي: من يوم ${d}`, company.id, store.id, at(d));
  console.log(`\nقارنّا ${compared} منتج بدفعات مبيع، رقماً برقم.`);
} catch (e) {
  console.error(`\nوقف الفحص بخطأ قاعدة/Prisma: ${e instanceof Error ? e.stack || e.message : e}`);
  exit = 2;
} finally {
  const ids = stores.map((s) => s.id);
  if (ids.length) {
    try {
      await probe.order.deleteMany({ where: { storeId: { in: ids } } });
      await probe.customer.deleteMany({ where: { storeId: { in: ids } } });
      await probe.product.deleteMany({ where: { storeId: { in: ids } } });
      await probe.store.deleteMany({ where: { id: { in: ids } } });
      console.log('\nانمسح كل اللي كتبو الفحص (المتجران المعزولان، المنتجات، الزباين، الطلبات وبنودها).');
    } catch (e) {
      console.error(`\nما قدرت أمسح بقايا الفحص (القاعدة تجريبية): ${e instanceof Error ? e.message : e}`);
    }
  }
  await probe.$disconnect();
  await db.$disconnect?.();
  if (DB_ZONE) await setDbZone(null).catch((e) => console.error(`ما قدرت أرجّع منطقة القاعدة: ${e instanceof Error ? e.message : e}`));
}

if (exit) process.exit(exit);
if (args.assert && mismatches.length) {
  console.error(`\nفرق (${mismatches.length}): ${mismatches.slice(0, 10).join(' | ')}`);
  process.exit(3);
}
process.exit(0);
