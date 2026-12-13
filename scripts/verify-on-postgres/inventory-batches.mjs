/**
 * THE BALANCES' BATCH FIGURES, OLD READ vs NEW READ — on a real PostgreSQL, number for number (F-48 · A-063).
 *
 * `GET /api/inventory` used to read `product.findMany({ include: { batches } })` — every batch of every product — and make seven figures
 * out of the rows in the process. It now asks the database for the figures (`src/lib/inventory-batch-figures.ts › batchFiguresOf`: a grouped
 * `_sum`/`_min`, one `DISTINCT ON` statement, and only the rows that carry a split). The unit tests answer those reads from an in-memory
 * double; whether the SQL means what the double says — `DISTINCT ON … ORDER BY "productionDate" DESC, "createdAt" DESC, "id" DESC` against
 * the old list's order reversed, `MIN`, `SUM` over NULL-less columns — only a real PostgreSQL can say. This asks it.
 *
 * DEFINITION OF DONE:
 *   1. Runs only against the scratch database (`scratchUrl` + `assertScratchUrl`); READ queries on the repo's own tables, and the rows it
 *      writes live in ONE isolated store (products, batches, two warehouses, one transfer) and are DELETED at the end, also when a case failed.
 *   2. The OLD read is kept here as the oracle: the same `include` (with its `orderBy`) and the same loop the route had, `countRuns` and
 *      `placesOf` from the repo. The NEW read is the repo's own `batchFiguresOf`, on a real Prisma client.
 *   3. Cases: hand-made products (plain · a split chain with a root that is a row · a split whose root belongs to another product · two chains · a tie on production date broken by creation
 *      time and then id · costed and zero-cost · a zero-cost run split in two · a product with no batch · units on the road) and 200 random
 *      stores (seeded, so a failure repeats) of 4 products with up to 40 batches each, splits taken from a real earlier row. Per product:
 *      produced · sold · remaining · firstStocked · lastUnitCost · runs · zero-cost runs · the places — all equal.
 *   4. It prints what the change is for: the ROWS the old read brought back against the rows the new read brings back, and the number of
 *      statements the new read costs (a fixed few, whatever the rows).
 *   5. Exit code 0 when it ran to the end (and, with `--assert`, every case matched), 2 when a database/Prisma error stopped it, 3 when `--assert`
 *      found a mismatch.
 *
 *   node scripts/verify-on-postgres/inventory-batches.mjs [--assert]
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

const { batchFiguresOf, NO_BATCHES } = await import('../../src/lib/inventory-batch-figures.ts');
const { countRuns } = await import('../../src/lib/batch-grade.ts');
const { placesOf } = await import('../../src/lib/stock-places.ts');

const statements = [];
const prisma = new PrismaClient({ datasourceUrl: url, log: [{ emit: 'event', level: 'query' }, { emit: 'stdout', level: 'error' }] });
prisma.$on('query', (e) => statements.push(e.query));

const mismatches = [];
let compared = 0;
function check(what, ok, detail = '') {
  if (ok) console.log(`${args.assert ? 'ASSERT OK    ' : 'ok           '}${what}`);
  else {
    console.log(`${args.assert ? 'ASSERT FAIL  ' : 'DIFFERENT    '}${what}${detail ? ` — ${detail}` : ''}`);
    mismatches.push(what);
  }
}

/** The OLD read and loop of `GET /api/inventory`, verbatim — the oracle. */
async function oldRead(productIds) {
  const products = await prisma.product.findMany({
    where: { id: { in: productIds } },
    include: {
      batches: {
        orderBy: [{ productionDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true, batchNumber: true, quantityProduced: true, quantitySold: true, quantityRemaining: true, costPerUnit: true,
          productionDate: true, splitFromBatchId: true, warehouseId: true, inTransitTransferId: true,
        },
      },
    },
  });
  const order = (WAREHOUSES ?? []).map((w) => w.id).sort();
  const out = new Map();
  let rows = 0;
  for (const p of products) {
    rows += p.batches.length;
    out.set(p.id, {
      produced: p.batches.reduce((sum, b) => sum + b.quantityProduced, 0),
      sold: p.batches.reduce((sum, b) => sum + b.quantitySold, 0),
      remaining: p.batches.reduce((sum, b) => sum + b.quantityRemaining, 0),
      lastUnitCost: [...p.batches].reverse().find((b) => b.costPerUnit > 0)?.costPerUnit ?? null,
      firstStocked: p.batches.reduce((oldest, b) => (oldest === null || b.productionDate < oldest ? b.productionDate : oldest), null),
      runs: countRuns(p.batches),
      zeroCostRuns: countRuns(p.batches, p.batches.filter((b) => b.costPerUnit === 0 && b.quantityRemaining > 0)),
      places: placesOf(p.batches, order),
    });
  }
  return { out, rows };
}

const settle = () => new Promise((r) => setTimeout(r, 30)); // Prisma's query events arrive a moment after the call returns

async function newRead(productIds) {
  await settle();
  const before = statements.length;
  const got = await batchFiguresOf(prisma, { companyId: COMPANY_ID, productIds, showCost: true, placed: true });
  await settle();
  const order = (WAREHOUSES ?? []).map((w) => w.id).sort();
  const out = new Map();
  for (const id of productIds) {
    const f = got.get(id);
    if (f) out.set(id, { ...f, places: placesOf(f.placeRows, order) });
  }
  // the pool's own `SELECT 1` probes (one per connection the parallel reads open) are not reads of the batches
  const sql = statements.slice(before).filter((q) => q.includes('production_batches'));
  return { out, statements: sql.length, sql };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function compare(label, productIds) {
  const o = await oldRead(productIds);
  const n = await newRead(productIds);
  for (const id of productIds) {
    const want = o.out.get(id);
    const have = n.out.get(id);
    if (!want?.runs) {
      // a product with no batch: the route reads NO_BATCHES where the grouped read has no row
      check(`${label}: ${NAMES.get(id)} — بلا دفعات`, !have && NO_BATCHES.produced === 0 && NO_BATCHES.runs === 0 && NO_BATCHES.firstStocked === null);
      continue;
    }
    compared += 1;
    const a = { produced: want.produced, sold: want.sold, remaining: want.remaining, lastUnitCost: want.lastUnitCost, firstStocked: want.firstStocked, runs: want.runs, zeroCostRuns: want.zeroCostRuns, places: want.places };
    const b = have && { produced: have.produced, sold: have.sold, remaining: have.remaining, lastUnitCost: have.lastUnitCost, firstStocked: have.firstStocked, runs: have.runs, zeroCostRuns: have.zeroCostRuns, places: have.places };
    check(`${label}: ${NAMES.get(id)}`, same(a, b), `old=${JSON.stringify(a)} new=${JSON.stringify(b)}`);
  }
  return { oldRows: o.rows, newStatements: n.statements, sql: n.sql };
}

const NAMES = new Map();
let WAREHOUSES = null;
let COMPANY_ID = null;
let store = null;
let exit = 0;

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

try {
  const company = await prisma.company.findFirst({ where: { name: COMPANY_ON } });
  if (!company) throw new Error(`ما لقيت الشركة "${COMPANY_ON}" — شغّل seed.mjs أول.`);
  COMPANY_ID = company.id;
  const country = await prisma.country.findFirst({ where: { companyId: company.id, code: 'SY' } });
  const user = await prisma.user.findFirst({ where: { companyId: company.id } });
  const stamp = String(Date.now()).slice(-6);
  store = await prisma.store.create({ data: { companyId: company.id, countryId: country.id, name: `KIT-INV-${stamp}`, slug: `kit-inv-${stamp}` } });
  WAREHOUSES = [];
  for (const n of ['A', 'B']) {
    WAREHOUSES.push(await prisma.warehouse.create({ data: { companyId: company.id, countryId: country.id, name: `KIT-INV-${n}-${stamp}` } }));
  }
  const transfer = await prisma.stockTransfer.create({
    data: { companyId: company.id, storeId: store.id, kind: 'INTERNAL', fromWarehouseId: WAREHOUSES[0].id, toWarehouseId: WAREHOUSES[1].id, status: 'SENT', sentById: user.id },
  });

  const DAY = 86_400_000;
  const base = new Date('2026-06-01T00:00:00Z').getTime();
  const at = (d, ms = 0) => new Date(base + d * DAY + ms);
  let seq = 0;
  const made = [];
  async function product(name) {
    const p = await prisma.product.create({ data: { companyId: company.id, storeId: store.id, name, sku: `KIT-INV-${stamp}-${++seq}`, basePrice: 10, status: 'ACTIVE' } });
    NAMES.set(p.id, name);
    return p;
  }
  async function batch(p, o = {}) {
    const b = await prisma.productionBatch.create({
      data: {
        companyId: company.id,
        storeId: store.id,
        productId: p.id,
        batchNumber: `KIT-INV-${stamp}-${++seq}`,
        quantityProduced: o.produced ?? 10,
        quantitySold: o.sold ?? 0,
        quantityRemaining: o.remaining ?? 10,
        costPerUnit: o.cost ?? 0,
        productionDate: o.date ?? at(0),
        createdAt: o.createdAt ?? at(0),
        splitFromBatchId: o.split ?? null,
        warehouseId: o.warehouse ?? null,
        inTransitTransferId: o.transfer ?? null,
      },
    });
    made.push(b.id);
    return b;
  }

  // ── hand-made products ──
  const plain = await product('عادي: ثلاث دفعات');
  await batch(plain, { produced: 5, sold: 2, remaining: 3, cost: 4, date: at(3) });
  await batch(plain, { produced: 7, sold: 1, remaining: 6, cost: 9, date: at(1) });
  await batch(plain, { produced: 1, remaining: 1, cost: 0, date: at(5) });

  const chain = await product('سلسلة تقسيم: جذر + ثلاثة (مخزنان وطريق)');
  const root = await batch(chain, { cost: 3, date: at(2) });
  const s1 = await batch(chain, { cost: 3, date: at(2), split: root.id, warehouse: WAREHOUSES[0].id, remaining: 4 });
  const s2 = await batch(chain, { cost: 3, date: at(2), split: s1.id, warehouse: WAREHOUSES[1].id, remaining: 3 });
  await batch(chain, { cost: 3, date: at(2), split: s2.id, transfer: transfer.id, remaining: 2 });

  const twoChains = await product('سلسلتان ودفعة وحيدة بلا كلفة');
  const r1 = await batch(twoChains, { cost: 2, date: at(1) });
  await batch(twoChains, { cost: 2, date: at(1), split: r1.id, warehouse: WAREHOUSES[0].id });
  const r2 = await batch(twoChains, { cost: 0, date: at(4) });
  await batch(twoChains, { cost: 0, date: at(4), split: r2.id, warehouse: WAREHOUSES[1].id });
  await batch(twoChains, { cost: 0, date: at(6) });

  const tie = await product('تعادل بتاريخ الإنتاج: يُكسر بوقت الإنشاء ثم بالمعرّف');
  await batch(tie, { cost: 1, date: at(2), createdAt: at(2, 1000) });
  await batch(tie, { cost: 2, date: at(2), createdAt: at(2, 5000) });
  await batch(tie, { cost: 3, date: at(2), createdAt: at(2, 5000) });
  await batch(tie, { cost: 4, date: at(2), createdAt: at(2, 2000) });

  const emptied = await product('دفعات فاضية: بلا كلفة ومنتهية، وسالب');
  await batch(emptied, { cost: 0, remaining: 0, produced: 8, sold: 8, date: at(1) });
  await batch(emptied, { cost: 5, remaining: -2, produced: 3, date: at(2) });
  await batch(emptied, { cost: 0, remaining: 4, produced: 4, date: at(3) });

  // a split whose parent is a batch of ANOTHER product (the old code built its parent map per product, so that parent is outside this product's rows)
  const cross = await product('جذر من منتج تاني');
  const crossRoot = await batch(plain, { cost: 6, date: at(2) });
  await batch(cross, { cost: 6, date: at(2), split: crossRoot.id });
  await batch(cross, { cost: 6, date: at(2), split: crossRoot.id, warehouse: WAREHOUSES[0].id });

  const none = await product('بلا ولا دفعة');
  const handMade = [plain, chain, twoChains, tie, emptied, cross, none].map((p) => p.id);
  await compare('يدوي', handMade);

  // ── 200 random stores of 4 products ──
  let maxOldRows = 0;
  let maxStatements = 0;
  let widest = [];
  for (let seed = 1; seed <= 200; seed++) {
    const r = rng(seed);
    const int = (n) => Math.floor(r() * n);
    const four = [];
    const batches = [];
    for (let k = 0; k < 4; k++) {
      const p = await product(`عشوائي ${seed}.${k}`);
      four.push(p.id);
      const rows = [];
      const count = int(41);
      for (let i = 0; i < count; i++) {
        const mine = rows;
        const from = mine.length && r() < 0.35 ? mine[int(mine.length)] : null;
        rows.push(
          await batch(p, {
            produced: int(30),
            sold: int(10),
            remaining: int(20) - (r() < 0.05 ? 3 : 0),
            cost: r() < 0.4 ? 0 : Math.round(r() * 100) / 10,
            date: at(int(8)),
            createdAt: at(int(8), int(3) * 1000),
            split: from?.id ?? null,
            warehouse: r() < 0.3 ? WAREHOUSES[int(2)].id : null,
            transfer: r() < 0.08 ? transfer.id : null,
          })
        );
      }
      batches.push(...rows);
    }
    const { oldRows, newStatements, sql } = await compare(`عشوائي ${seed}`, four);
    maxOldRows = Math.max(maxOldRows, oldRows);
    if (newStatements > maxStatements) widest = sql;
    maxStatements = Math.max(maxStatements, newStatements);
    // a store this size is not kept: its rows go before the next one, so the next read sees only its own four products
    await prisma.productionBatch.deleteMany({ where: { id: { in: batches.map((b) => b.id) } } });
  }
  console.log(`\nالقراءة القديمة جابت لحد ${maxOldRows} صف دفعات لأربع منتجات؛ القراءة الجديدة: ${maxStatements} استعلامات كحدّ أقصى، بغضّ النظر عن عدد الصفوف.`);
  if (maxStatements > 6) console.log(widest.map((q) => q.replace(/\s+/g, ' ').slice(0, 110)).join('\n'));
  check('القراءة الجديدة بتكلّف عدد استعلامات ثابت (≤ 6) مهما كانت الصفوف', maxStatements <= 6, `max ${maxStatements}`);
  console.log(`قارنّا ${compared} منتج لهم دفعات، رقماً برقم.`);
} catch (e) {
  console.error(`\nوقف الفحص بخطأ قاعدة/Prisma: ${e instanceof Error ? e.stack || e.message : e}`);
  exit = 2;
} finally {
  if (store) {
    try {
      await prisma.productionBatch.deleteMany({ where: { storeId: store.id } });
      await prisma.stockTransfer.deleteMany({ where: { storeId: store.id } });
      await prisma.product.deleteMany({ where: { storeId: store.id } });
      if (WAREHOUSES?.length) await prisma.warehouse.deleteMany({ where: { id: { in: WAREHOUSES.map((w) => w.id) } } });
      await prisma.store.deleteMany({ where: { id: store.id } });
      console.log('\nانمسح كل اللي كتبو الفحص (المتجر المعزول، المنتجات، الدفعات، المخزنان، التحويل).');
    } catch (e) {
      console.error(`\nما قدرت أمسح بقايا الفحص (القاعدة تجريبية): ${e instanceof Error ? e.message : e}`);
    }
  }
  await prisma.$disconnect();
}

if (exit) process.exit(exit);
if (args.assert && mismatches.length) {
  console.error(`\nفرق (${mismatches.length}): ${mismatches.slice(0, 10).join(' | ')}`);
  process.exit(3);
}
process.exit(0);
