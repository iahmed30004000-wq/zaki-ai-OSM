import { db } from '../db';
import { getCompanyAnalytics } from '../analytics';
import { localDay } from '../eod-report';
import { categoryLabel } from '../expense-grade';
import { REPORT_TTL_MS, heavyOnce } from '../heavy-lane';
import { roundMinor } from '../money';
import { MOVEMENT_CATEGORY_AR } from '../movement-category-words';
import { partnerStatement } from '../partner-statement';
import { unitCostsOf } from '../product-fixed-cost';
import { profitEpoch, profitToDate, profitWindow } from '../profit-to-date';
import { bucketsForProducts } from '../stock-buckets';
import { V1_CODE, V1Fault } from '../v1/door';
import { walletBalance } from '../wallets';
import { assertNoCustomer } from './pii-guard';

/**
 * «أرقام نظام الطلبات» — WHAT THE ORDER SYSTEM'S OWN SCREENS SAY, FOR THE ERP TO SHOW (owner, 1/1/2027).
 *
 * The ERP's books start on its launch day: nothing from before is imported, and a wallet opens there once. Until then the owner still wants every
 * figure in one place. So the ERP reads them HERE and shows them as what they are, the order system's figures: it stores none of them, adds none of
 * them to its ledger, and nothing can be counted twice.
 *
 * NOTHING IS CALCULATED A SECOND TIME. Every figure comes from the function its own screen reads:
 *   · a wallet's balance: `walletBalance` (the wallets screen);
 *   · revenue, costs, expenses and net profit, whole and month by month: `profitToDate` (the profit screen), from the store's profit epoch;
 *   · the partners: `partnerStatement` (the partners' statement);
 *   · the order counts: `getCompanyAnalytics` (the finance summary), under that door's own cache key, so one computation answers both;
 *   · the goods: `bucketsForProducts` × `unitCostsOf` (the stock screen and what an order is costed at).
 *
 * AGGREGATES ONLY. No order, no order number, no customer. A wallet movement goes out with its kind, direction, amount and dates; its `party` and `note`
 * are free text a person typed (a customer's name fits in both), so they are never selected.
 */

export const BOOKS_MONTHS_MAX = 12;
export const MOVEMENTS_PAGE_DEFAULT = 50;
export const MOVEMENTS_PAGE_MAX = 200;

const ID_MAX = 80;
const DEFAULT_TIMEZONE = 'Asia/Damascus';

/** Money leaves as text with the currency's own decimals (the contract's `decimal`), never as a JSON number. */
function text(amount: number, minorUnit: number): string {
  const v = roundMinor(Number.isFinite(amount) ? amount : 0, minorUnit);
  return (Object.is(v, -0) ? 0 : v).toFixed(minorUnit);
}

/** An id out of a query string: plain and bounded, or a 400. Never widened to «everything». */
export function readId(value: string | null, field: string): string | null {
  if (value === null) return null;
  if (value.length === 0 || value.length > ID_MAX || value.includes('\u0000')) {
    throw new V1Fault(400, V1_CODE.VALIDATION_FAILED, `\`${field}\` must be an id`, { field });
  }
  return value;
}

const envelope = <T extends Record<string, unknown>>(data: T, now: Date) => {
  assertNoCustomer(data);
  return { system: 'oms' as const, version: '1' as const, generated_at: now.toISOString(), data };
};

/** The real stores of the company and every wallet with its balance: the cheap first page of the screen. Bench stores are not business. */
export async function readBooks(companyId: string, now: Date = new Date()) {
  const data = await heavyOnce(['erp-books', companyId].join('|'), REPORT_TTL_MS, async () => {
    const [stores, wallets] = await Promise.all([
      db.store.findMany({
        where: { companyId, isTest: false },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, countryId: true, country: { select: { currencyCode: true } } },
      }),
      db.wallet.findMany({
        where: { companyId },
        orderBy: [{ isActive: 'desc' }, { name: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, currencyCode: true, storeId: true, isActive: true, country: { select: { minorUnit: true } } },
      }),
    ]);
    const balances = await Promise.all(wallets.map((w) => walletBalance(db, w.id, w.country.minorUnit)));
    return {
      stores: stores.map((s) => ({ id: s.id, name: s.name, country_id: s.countryId, currency: s.country.currencyCode })),
      wallets: wallets.map((w, i) => {
        const b = balances[i];
        // the amounts keep three decimals whatever the country: a wallet may hold another currency than its country's (USDT in Jordan)
        return {
          id: w.id, name: w.name, currency: w.currencyCode, store_id: w.storeId, is_active: w.isActive,
          opening: text(b.opening, 3), in: text(b.in, 3), out: text(b.out, 3), balance: text(b.balance, 3), movements: b.movements,
        };
      }),
    };
  });
  return envelope(data, now);
}

/** The months between two days of the store, «YYYY-MM», oldest first — the last `max` of them. */
export function monthsBetween(firstDay: string, lastDay: string, max = BOOKS_MONTHS_MAX): string[] {
  const out: string[] = [];
  let [y, m] = firstDay.slice(0, 7).split('-').map(Number);
  const last = lastDay.slice(0, 7);
  for (let guard = 0; guard < 1200; guard++) {
    const month = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
    if (month > last) break;
    out.push(month);
    if (m === 12) { y += 1; m = 1; } else m += 1;
  }
  return out.slice(-max);
}

/** The last day of a «YYYY-MM». */
function lastDayOf(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
}

/** One store's figures. Null when the store is not a real store of this company (the door answers 404). */
export async function readStoreBooks(companyId: string, storeId: string, now: Date = new Date()) {
  const store = await db.store.findFirst({
    where: { id: storeId, companyId, isTest: false },
    select: { id: true, name: true, countryId: true, country: { select: { currencyCode: true, minorUnit: true, timezone: true } } },
  });
  if (!store) return null;
  const { currencyCode: currency, minorUnit } = store.country;
  const zone = store.country.timezone ?? DEFAULT_TIMEZONE;
  const scope = { companyId, storeId };
  const money = (n: number) => text(n, minorUnit);

  const data = await heavyOnce(['erp-books-store', companyId, storeId].join('|'), REPORT_TTL_MS, async () => {
    const epoch = await profitEpoch(scope, zone);
    // `finance-analytics|…|all` is the finance summary's own key and question, so the two doors share one computation a minute
    const [profit, partners, analytics, products] = await Promise.all([
      profitToDate(scope, null, { epoch }),
      partnerStatement({ ...scope, currency, minorUnit }),
      heavyOnce(['finance-analytics', companyId, storeId, 'all'].join('|'), REPORT_TTL_MS, () => getCompanyAnalytics(scope, { period: 'all' })),
      db.product.findMany({ where: scope, orderBy: [{ name: 'asc' }, { id: 'asc' }], select: { id: true, name: true, sku: true, erpItemId: true } }),
    ]);

    const figures = (s: typeof profit.summary) => ({
      revenue: money(s.totalRevenue), goods_cost: money(s.totalCOGS), shipping: money(s.totalShipping), commissions: money(s.totalCommissions),
      expenses: money(s.totalOperationalExpenses), net: money(s.netProfit),
    });

    /*
     * Month by month, by the same function over each month. An expense may carry a day that has not come yet; the whole figure counts it, so the
     * list runs to the newest expense's month when that is later than this one — the months then add up to the whole.
     */
    const today = localDay(now, zone);
    const newest = profit.liveExpenses.reduce((d, e) => { const x = localDay(e.expenseDate, zone); return x > d ? x : d; }, today);
    const first = epoch?.day ?? `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
    const months: Record<string, unknown>[] = [];
    for (const month of monthsBetween(first, newest)) {
      const window = profitWindow(`${month}-01`, lastDayOf(month), zone);
      if (!window) continue;
      const p = await profitToDate(scope, window, { epoch });
      months.push({ month, delivered: p.deliveredOrders.length, ...figures(p.summary) });
    }

    const types = new Map<string, { amount: number; count: number }>();
    for (const e of profit.liveExpenses) {
      const t = types.get(e.category) ?? { amount: 0, count: 0 };
      types.set(e.category, { amount: t.amount + e.amount, count: t.count + 1 });
    }

    const ids = products.map((p) => p.id);
    const [buckets, costs] = await Promise.all([bucketsForProducts(db, { companyId, storeId, productIds: ids }), unitCostsOf(db, companyId, ids)]);
    let heldValue = 0;
    let roadValue = 0;
    let heldPieces = 0;
    let roadPieces = 0;
    const goods: Record<string, unknown>[] = [];
    for (const p of products) {
      const b = buckets.get(p.id);
      if (!b || (b.inWarehouse === 0 && b.shipped.total === 0)) continue;
      const cost = costs.get(p.id) ?? 0;
      heldPieces += b.inWarehouse;
      roadPieces += b.shipped.total;
      heldValue += b.inWarehouse * cost;
      roadValue += b.shipped.total * cost;
      goods.push({ product_id: p.id, erp_item_id: p.erpItemId, name: p.name, sku: p.sku || null, in_warehouse: b.inWarehouse, reserved: b.booked, on_road: b.shipped.total, cost: text(cost, 4) });
    }

    const n = analytics.ordersCount;
    return {
      store: { id: store.id, name: store.name, country_id: store.countryId, currency },
      since: epoch?.day ?? null,
      orders: { total: n.total, confirmed: n.confirmed, delivered: n.delivered },
      profit: figures(profit.summary),
      months,
      expense_types: [...types].sort((a, b) => b[1].amount - a[1].amount).map(([code, t]) => ({ code, label: categoryLabel(code), amount: money(t.amount), count: t.count })),
      partners: {
        split: partners.state === 'OK',
        uncounted: partners.uncounted,
        rows: partners.lines.map((l) => ({
          id: l.id, name: l.name, share_percent: l.sharePercent.toFixed(2), is_active: l.isActive, draws: money(l.draws),
          entitlement: l.entitlement === null ? null : money(l.entitlement), balance: l.balance === null ? null : money(l.balance),
        })),
      },
      goods: { rows: goods, pieces_in_warehouse: heldPieces, pieces_on_road: roadPieces, value_in_warehouse: money(heldValue), value_on_road: money(roadValue) },
    };
  });
  return envelope(data, now);
}

/** One wallet's movements, newest registration first. Null when the wallet is not this company's. */
export async function readWalletMovements(companyId: string, p: { walletId: string; after: string | null; limit: number }, now: Date = new Date()) {
  const wallet = await db.wallet.findFirst({ where: { id: p.walletId, companyId }, select: { id: true, name: true, currencyCode: true } });
  if (!wallet) return null;
  if (p.after && !(await db.walletMovement.findFirst({ where: { id: p.after, walletId: wallet.id, companyId }, select: { id: true } }))) {
    throw new V1Fault(400, V1_CODE.VALIDATION_FAILED, '`after` must be the id the previous page ended with', { field: 'after' });
  }
  const rows = await db.walletMovement.findMany({
    where: { walletId: wallet.id, companyId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: p.limit + 1,
    ...(p.after ? { cursor: { id: p.after }, skip: 1 } : {}),
    select: { id: true, direction: true, amount: true, category: true, createdAt: true, occurredAt: true, reversalOfId: true },
  });
  const page = rows.slice(0, p.limit);
  const undone = page.length
    ? await db.walletMovement.findMany({ where: { companyId, reversalOfId: { in: page.map((m) => m.id) } }, select: { reversalOfId: true } })
    : [];
  const reversed = new Set(undone.map((r) => r.reversalOfId));
  return envelope(
    {
      wallet: { id: wallet.id, name: wallet.name, currency: wallet.currencyCode },
      movements: page.map((m) => ({
        id: m.id,
        direction: m.direction === 'IN' ? 'IN' : 'OUT',
        amount: text(Number(m.amount), 3),
        kind: m.category,
        label: MOVEMENT_CATEGORY_AR[m.category] ?? MOVEMENT_CATEGORY_AR.OTHER,
        at: (m.occurredAt ?? m.createdAt).toISOString(),
        recorded_at: m.createdAt.toISOString(),
        reversed: reversed.has(m.id),
        is_reversal: m.reversalOfId !== null,
      })),
      next_after: rows.length > p.limit ? page[page.length - 1].id : null,
    },
    now
  );
}
