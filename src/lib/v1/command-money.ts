import { ageOf, daysWaitedOf, sinceOf, type Age } from '../age-piles';
import { countRuns } from '../batch-grade';
import { db } from '../db';
import { revenueOf } from '../delivered-revenue';
import { localDay } from '../eod-report';
import { expensesOf } from '../expense-scope';
import { DELIVERED_SHIPPING } from '../order-state';
import { productCosts } from '../product-cost';
import { reservedForProducts } from '../reservation';
import { RETURN_STATUSES } from '../returns-filters';
import { MAX_WINDOW_DAYS, stockHealth, type StockFacts } from '../stock-health';
import { DAY_MS, deliveredPerProduct, ledgerDepthDays } from '../stock-ledger';
import { inStore } from '../store-filter';
import { realStoresHere, realStoresOnly } from '../test-store';
import { IN_FLIGHT_STATUSES, transitOf } from '../transit';
import { walletBalance } from '../wallets';
import { realStores, windowOf, type StoreFacts } from './command-orders';
import { V1_CODE, V1Fault } from './door';
import { amountString } from './shape';

/**
 * THE MONEY, THE SHELF AND THE QUEUES — what Zaki Command reads of finance, stock and operations.
 *
 * Every block is a figure an OMS screen already prints, read through the same function or the same `where`. Nothing is converted
 * between currencies — the OMS has no rate for it here — so every amount carries the currency it is in, and what has no currency
 * to name is said so (`currency: null`) rather than guessed.
 *
 * ── FINANCE ──
 *
 *   wallets              `walletBalance` of every wallet — the cash box screen's balance (opening + every IN − every OUT), at the
 *                        country's own minor unit. A wallet of a test bench is not the business and is left out.
 *   courier_receivables  the parcels the tracking list calls «بانتظار التحصيل»: delivered, whole or in part, and not SETTLED
 *                        (`priority.ts`'s COLLECT) — what the courier still holds. The amount is the delivered revenue rule
 *                        (`revenueOf`: collected where known, else the price). The age is the returns desk's piles (`age-piles.ts`),
 *                        counted from the delivery. It is as of now, not of the range: a debt has no range.
 *   expenses_daily       the live expenses (`expensesOf`: a cancelled one costs nothing) of the range, by the day they were spent,
 *                        in the store's own clock, and their category. NOTE: the OMS records operating expenses as zero today, so
 *                        this is empty until somebody records one — and it is what exists, not an estimate.
 *   last_closing_date    the latest day any wallet's daily closing was APPROVED, or null when none ever was.
 *
 * ── STOCK ──
 *
 *   on_hand          the units on the shelf — the inventory screen's «remaining», the sum of the batches' remaining quantity
 *   avg_daily_out    the inventory screen's own rate: units delivered per day over the record the store really has (`stockHealth`'s
 *                    `perDay`). null where that screen prints no rate (too thin a record) — never a guess
 *   unit_cost        the weighted cost of what is still on the shelf (`productCosts().average`), in the store's currency; null
 *                    when nothing costed is on the shelf
 *
 * ── OPS ──
 *
 *   late_shipments        the tracking list's «متأخرة» badge: a parcel on its way for longer than its courier's threshold for its
 *                         region (`transitOf` with the delivery fee table's `lateThresholdDays`); a lane with no threshold is never late
 *   returns_not_received  the returns desk's «pending» tab: parcels back or failed whose return receipt is not written yet
 */

/** The most rows one of these reads may take; past it the answer is refused, never cut short. */
const ROW_CAP = 100_000;

const tooMany = (what: string) =>
  new V1Fault(400, V1_CODE.VALIDATION_FAILED, `There are more ${what} than one call may carry`, { field: 'to' });

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** The age piles' words for a machine: whole days waited, 0–1 · 2–3 · 4–7 · 8 and over — `AGE_FROM` in `age-piles.ts`. */
const AGE_BUCKET: Record<Age, string> = { fresh: '0-1', few: '2-3', week: '4-7', old: '8+' };

export async function readFinance(companyId: string, stores: StoreFacts[], range: { from: string; to: string }, now: Date) {
  const real = realStores(stores);
  const storeOf = new Map(real.map((s) => [s.id, s]));
  const minorOf = (currency: string, fallback = 2) => real.find((s) => s.currency === currency)?.minorUnit ?? fallback;

  // ── wallets ──
  const wallets = await db.wallet.findMany({
    // The wallets of the real stores — and the ones placed in none yet, which are the company's.
    where: { companyId, OR: [{ storeId: null }, { store: realStoresHere() }] },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true, currencyCode: true, country: { select: { minorUnit: true } } },
  });
  const balances = await Promise.all(wallets.map((w) => walletBalance(db, w.id, w.country.minorUnit)));
  const walletRows = wallets.map((w, i) => ({
    id: w.id,
    name: w.name,
    currency: w.currencyCode,
    balance: amountString(balances[i].balance, w.country.minorUnit),
  }));

  // ── what the couriers still hold ──
  const owed = await db.order.findMany({
    where: {
      companyId,
      ...realStoresOnly(),
      shippingStatus: { in: [...DELIVERED_SHIPPING] },
      settlementStatus: { not: 'SETTLED' },
    },
    select: {
      storeId: true,
      deliveryProviderId: true,
      deliveredAt: true,
      updatedAt: true,
      totalAmount: true,
      collectedAmount: true,
    },
    take: ROW_CAP + 1,
  });
  if (owed.length > ROW_CAP) throw tooMany('parcels waiting to be collected');
  const providers = await db.deliveryProvider.findMany({ where: { companyId }, select: { id: true, code: true } });
  const courierOf = new Map(providers.map((p) => [p.id, p.code]));
  const piles = new Map<string, { courier: string; bucket: string; currency: string; minor: number; amount: number }>();
  for (const o of owed) {
    const store = o.storeId ? storeOf.get(o.storeId) : undefined;
    if (!store) continue;
    const courier = (o.deliveryProviderId && courierOf.get(o.deliveryProviderId)) || 'none';
    // The moment of a delivered parcel: its delivery, or — for an imported one with no date — the last time it was touched.
    const age = ageOf(daysWaitedOf(sinceOf(o, ['deliveredAt', 'updatedAt'] as const), now)) ?? 'fresh';
    const bucket = AGE_BUCKET[age];
    const key = `${courier}|${bucket}|${store.currency}`;
    const pile = piles.get(key) ?? { courier, bucket, currency: store.currency, minor: store.minorUnit, amount: 0 };
    pile.amount += revenueOf({ collectedAmount: o.collectedAmount, totalAmount: o.totalAmount });
    piles.set(key, pile);
  }
  const receivables = [...piles.values()]
    .sort((a, b) => a.courier.localeCompare(b.courier) || a.bucket.localeCompare(b.bucket) || a.currency.localeCompare(b.currency))
    .map((p) => ({ courier: p.courier, age_bucket: p.bucket, amount: amountString(p.amount, p.minor), currency: p.currency }));

  // ── expenses, by the day they were spent ──
  const fallbackZone = real[0]?.timezone ?? 'UTC';
  const windows = real.length ? real.map((s) => windowOf(s, range)) : [];
  const currencies = [...new Set(real.map((s) => s.currency))];
  // A storeless expense has no country to name a currency: it is the only one the company keeps, or none is named.
  const soleCurrency = currencies.length === 1 ? currencies[0] : null;
  let expenseRows: { date: string; category: string; amount: string; currency: string | null }[] = [];
  if (windows.length) {
    const start = new Date(Math.min(...windows.map((w) => w.start.getTime())));
    const end = new Date(Math.max(...windows.map((w) => w.end.getTime())));
    const spent = await db.expense.findMany({
      where: {
        // The profit screen's definition of an expense that counts, for the whole company — the bench's own are not the business.
        ...expensesOf(companyId, null),
        expenseDate: { gte: start, lt: end },
        AND: [{ OR: [{ storeId: null }, { store: realStoresHere() }] }],
      },
      // Category, amount, day and money's place. The title and the notes are free text and are never read.
      select: { category: true, amount: true, expenseDate: true, storeId: true, wallet: { select: { currencyCode: true } } },
      take: ROW_CAP + 1,
    });
    if (spent.length > ROW_CAP) throw tooMany('expenses');
    const sums = new Map<string, { date: string; category: string; currency: string | null; minor: number; amount: number }>();
    for (const e of spent) {
      const store = e.storeId ? storeOf.get(e.storeId) : undefined;
      const date = localDay(e.expenseDate, store?.timezone ?? fallbackZone);
      if (date < range.from || date > range.to) continue;
      const currency = e.wallet?.currencyCode ?? store?.currency ?? soleCurrency;
      const key = `${date}|${e.category}|${currency ?? ''}`;
      const sum = sums.get(key) ?? { date, category: e.category, currency, minor: store?.minorUnit ?? (currency ? minorOf(currency) : 2), amount: 0 };
      sum.amount += Number(e.amount);
      sums.set(key, sum);
    }
    expenseRows = [...sums.values()]
      .sort((a, b) => a.date.localeCompare(b.date) || a.category.localeCompare(b.category) || (a.currency ?? '').localeCompare(b.currency ?? ''))
      .map((s) => ({ date: s.date, category: s.category, amount: amountString(s.amount, s.minor), currency: s.currency }));
  }

  // ── the last closing ──
  const closing = await db.dailyClosing.findFirst({
    where: { companyId, status: 'APPROVED', wallet: { OR: [{ storeId: null }, { store: realStoresHere() }] } },
    orderBy: { date: 'desc' },
    select: { date: true },
  });

  return {
    wallets: walletRows,
    courier_receivables: receivables,
    expenses_daily: expenseRows,
    last_closing_date: closing ? isoDay(closing.date) : null,
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export async function readStock(companyId: string, stores: StoreFacts[], now: Date) {
  const rows: { product: string; store: string; on_hand: number; avg_daily_out: number | null; unit_cost: string | null; currency: string }[] = [];
  const since = new Date(now.getTime() - MAX_WINDOW_DAYS * DAY_MS);

  for (const store of realStores(stores)) {
    const products = await db.product.findMany({
      where: inStore(companyId, store.id),
      orderBy: [{ sku: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        sku: true,
        batches: { select: { id: true, quantityRemaining: true, productionDate: true, splitFromBatchId: true } },
      },
    });
    const stocked = products.filter((p) => p.batches.length > 0);
    if (stocked.length === 0) continue;

    const [ledgerDays, delivered, reserved, costs] = await Promise.all([
      ledgerDepthDays(companyId, store.id, now),
      deliveredPerProduct(companyId, store.id, since),
      reservedForProducts(db, { companyId, storeId: store.id, productIds: stocked.map((p) => p.id) }),
      productCosts(db, companyId, stocked.map((p) => p.id)),
    ]);

    for (const p of stocked) {
      const onHand = p.batches.reduce((sum, b) => sum + b.quantityRemaining, 0);
      const sales = delivered.get(p.id);
      const firstStocked = p.batches.reduce<Date | null>((oldest, b) => (oldest === null || b.productionDate < oldest ? b.productionDate : oldest), null);
      const facts: StockFacts = {
        onHand,
        reserved: reserved.get(p.id) ?? 0,
        batchCount: countRuns(p.batches),
        deliveredUnits: sales?.units ?? 0,
        deliveredLines: sales?.lines ?? 0,
        ledgerDays,
        daysSinceLastSale: sales ? Math.max(0, (now.getTime() - sales.lastAt.getTime()) / DAY_MS) : null,
        daysStocked: firstStocked ? Math.max(0, (now.getTime() - firstStocked.getTime()) / DAY_MS) : null,
      };
      const health = stockHealth(facts, MAX_WINDOW_DAYS);
      const cost = costs.get(p.id);
      rows.push({
        product: p.sku,
        store: store.id,
        on_hand: onHand,
        avg_daily_out: health.perDay === null ? null : round1(health.perDay),
        // No costed stock on the shelf is «unknown», not «free».
        unit_cost: cost && cost.batchCount > 0 ? amountString(cost.average, store.minorUnit) : null,
        currency: store.currency,
      });
    }
  }
  return rows.sort((a, b) => a.product.localeCompare(b.product) || a.store.localeCompare(b.store));
}

export async function readOps(companyId: string, now: Date) {
  const [flying, pendingReturns] = await Promise.all([
    db.order.findMany({
      where: { companyId, ...realStoresOnly(), shippingStatus: { in: [...IN_FLIGHT_STATUSES] } },
      select: { shippingStatus: true, shippedAt: true, deliveredAt: true, returnedAt: true, deliveryProviderId: true, regionId: true },
      take: ROW_CAP + 1,
    }),
    // The returns desk's pending tab (`viewScope('pending', …)`), for the whole company: back or failed, and not counted in yet.
    db.order.count({
      where: { companyId, ...realStoresOnly(), shippingStatus: { in: [...RETURN_STATUSES] }, returnReceipt: null },
    }),
  ]);
  if (flying.length > ROW_CAP) throw tooMany('parcels on their way');

  // One threshold per (courier, governorate) lane, as the tracking list reads it.
  const pairs = [...new Set(flying.filter((o) => o.deliveryProviderId && o.regionId).map((o) => `${o.deliveryProviderId}|${o.regionId}`))];
  const fees = pairs.length
    ? await db.deliveryFee.findMany({
        where: {
          OR: pairs.map((p) => {
            const [deliveryProviderId, regionId] = p.split('|');
            return { deliveryProviderId, regionId };
          }),
        },
        select: { deliveryProviderId: true, regionId: true, lateThresholdDays: true },
      })
    : [];
  const thresholdOf = new Map(fees.map((f) => [`${f.deliveryProviderId}|${f.regionId}`, f.lateThresholdDays]));

  let late = 0;
  for (const o of flying) {
    const threshold = thresholdOf.get(`${o.deliveryProviderId}|${o.regionId}`) ?? null;
    if (transitOf(o, threshold ?? 0, now).late) late += 1;
  }

  return { late_shipments: late, returns_not_received: pendingReturns };
}
