import { db } from '../db';
import { revenueOf } from '../delivered-revenue';
import { localDay } from '../eod-report';
import {
  CONFIRMATION_REFUSED,
  DELIVERED_SHIPPING,
  RETURNED_SHIPPING,
  SHIPPING_GONE,
} from '../order-state';
import { profitWindow } from '../profit-to-date';
import { notSuperseded } from '../superseded';
import { realStoresHere } from '../test-store';
import { V1_CODE, V1Fault } from './door';
import { amountString } from './shape';

/**
 * THE REGISTRY, THE DAILY ORDERS AND THE COURIERS — what Zaki Command reads of the sales.
 *
 * ── THE SAME COUNTS THE DASHBOARD PRINTS ──
 *
 * `getCompanyAnalytics` (the dashboard and «الأرباح» both read it) counts the orders CREATED in a window by what they are NOW, with
 * the shared statuses of `order-state.ts`, and adds up the delivered ones' money. This reads the same orders — created in the range,
 * not superseded — and counts them with the SAME statuses and the SAME revenue, so the rows below add up to the dashboard's numbers
 * for the same days, store by store. No status list and no revenue rule is written here.
 *
 *   new          every order received that day            = the dashboard's «كل الطلبات» (`ordersCount.total`)
 *   confirmed    confirmationStatus CONFIRMED             = `ordersCount.confirmed`
 *   cancelled    REJECTED or CANCELLED at confirmation    = `ordersCount.rejected` (`CONFIRMATION_REFUSED`)
 *   no_answer    NO_ANSWER or FOLLOW_UP_REQUIRED          = `ordersCount.noAnswer`
 *   shipped      reached the courier or beyond            = `ordersCount.shipped` (`SHIPPING_GONE`)
 *   delivered    delivered, whole or in part              = `ordersCount.delivered` (`DELIVERED_SHIPPING`)
 *   returned     returned or return requested             = the courier screen's «returned» (`RETURNED_SHIPPING`)
 *   revenue      what was collected where known, else the price, of the delivered ones = `financials.deliveredRevenue`
 *   cogs         `estimatedCostOfGoods` of the delivered ones   = `financials.costOfGoodsSold`
 *   shipping_cost  `shippingCost` of the delivered ones         = `financials.shippingCosts`
 *   cod_fee      null — the OMS records no cash-on-delivery fee at all (`product-figures.ts` says the same of `cod_fee_pct`)
 *
 * An order counts ONCE, under its primary product (`Order.productId`) — the way the order list and the order's own money do. The
 * dashboard's per-product table splits a basket's money across its lines; this does not, so that every column adds back up to the
 * dashboard's total. A basket of several products is the one place a per-product row can differ from that table.
 *
 * ── THE DAY IS THE STORE'S OWN ──
 *
 * The days are cut in the clock of the store's country (`localDay`, `profitWindow`) — the daily closing's and the daily chart's
 * clock — not the server's.
 *
 * ── A BENCH IS NOT THE BUSINESS ──
 *
 * A test bench's orders enter no figure (`a-bench-is-not-the-business.test.ts`). The registry still names it, flagged `is_bench`,
 * so Command can tell a store that is missing from one that is excluded.
 */

/** The most orders one store may hold in one range for this read; past it the answer is refused, never cut short. */
export const COMMAND_ORDER_CAP = 100_000;

/** What the readers need to know of a store, loaded once. */
export interface StoreFacts {
  id: string;
  name: string;
  isBench: boolean;
  countryCode: string;
  currency: string;
  minorUnit: number;
  timezone: string;
}

export async function readStoreFacts(companyId: string): Promise<StoreFacts[]> {
  const rows = await db.store.findMany({
    where: { companyId },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      name: true,
      isTest: true,
      country: { select: { code: true, currencyCode: true, minorUnit: true, timezone: true } },
    },
  });
  return rows.map((s) => ({
    id: s.id,
    name: s.name,
    isBench: s.isTest,
    countryCode: s.country.code,
    currency: s.country.currencyCode,
    minorUnit: s.country.minorUnit,
    timezone: s.country.timezone,
  }));
}

/** The stores whose numbers count: every one that is not a test bench. */
export const realStores = (stores: StoreFacts[]) => stores.filter((s) => !s.isBench);

/** The store's range as the instants it covers in its own clock — the profit screen's window. */
export function windowOf(store: StoreFacts, range: { from: string; to: string }) {
  const win = profitWindow(range.from, range.to, store.timezone);
  if (!win) throw new V1Fault(400, V1_CODE.VALIDATION_FAILED, 'The range is not two real days in order', { field: 'to' });
  return win;
}

// ─────────────────────────────── the registry ───────────────────────────────

export async function readRegistry(companyId: string, stores: StoreFacts[]) {
  const [countries, couriers, products] = await Promise.all([
    db.country.findMany({
      where: { companyId, isActive: true },
      orderBy: [{ code: 'asc' }],
      select: { code: true, name: true, currencyCode: true, timezone: true },
    }),
    // `select` names the two columns: a provider row also holds its API credentials and webhook secret.
    db.deliveryProvider.findMany({ where: { companyId }, orderBy: [{ code: 'asc' }], select: { code: true, name: true } }),
    db.product.findMany({
      where: { companyId, OR: [{ storeId: null }, { store: realStoresHere() }] },
      orderBy: [{ sku: 'asc' }, { name: 'asc' }],
      select: { sku: true, name: true },
    }),
  ]);

  // One entry per code: the same SKU in two stores is one product to the reader, named by the first.
  const seen = new Set<string>();
  const productList: { code: string; name: string }[] = [];
  for (const p of products) {
    if (seen.has(p.sku)) continue;
    seen.add(p.sku);
    productList.push({ code: p.sku, name: p.name });
  }

  return {
    countries: countries.map((c) => ({ code: c.code, name: c.name, currency: c.currencyCode, timezone: c.timezone })),
    stores: stores.map((s) => ({ id: s.id, name: s.name, country: s.countryCode, currency: s.currency, is_bench: s.isBench })),
    couriers: couriers.map((c) => ({ code: c.code, name: c.name })),
    products: productList,
  };
}

// ───────────────────────── the daily orders and the couriers ─────────────────────────

interface Cell {
  date: string;
  country: string;
  store: string;
  product: string;
  source: string;
  currency: string;
  minorUnit: number;
  neu: number;
  confirmed: number;
  cancelled: number;
  noAnswer: number;
  shipped: number;
  delivered: number;
  returned: number;
  revenue: number;
  cogs: number;
  shippingCost: number;
}

interface Lane {
  courier: string;
  region: string | null;
  currency: string;
  minorUnit: number;
  shipped: number;
  delivered: number;
  returned: number;
  daysSum: number;
  daysCount: number;
  fee: number;
}

const among = (list: readonly string[], value: string) => list.includes(value);

export async function readOrdersAndDelivery(companyId: string, stores: StoreFacts[], range: { from: string; to: string }) {
  const [products, providers, regions] = await Promise.all([
    db.product.findMany({ where: { companyId }, select: { id: true, sku: true } }),
    db.deliveryProvider.findMany({ where: { companyId }, select: { id: true, code: true } }),
    db.region.findMany({ where: { country: { companyId } }, select: { id: true, name: true } }),
  ]);
  const skuOf = new Map(products.map((p) => [p.id, p.sku]));
  const courierOf = new Map(providers.map((p) => [p.id, p.code]));
  const regionOf = new Map(regions.map((r) => [r.id, r.name]));

  const cells = new Map<string, Cell>();
  const lanes = new Map<string, Lane>();

  for (const store of realStores(stores)) {
    const win = windowOf(store, range);
    const orders = await db.order.findMany({
      // The company is the token's. The superseded ones are not a second sale (`superseded.ts`), as in every count of the dashboard.
      where: { companyId, storeId: store.id, createdAt: { gte: win.start, lt: win.end }, ...notSuperseded },
      // Columns by name. No customer, no address, no order id and no number is read.
      select: {
        createdAt: true,
        productId: true,
        source: true,
        confirmationStatus: true,
        shippingStatus: true,
        totalAmount: true,
        collectedAmount: true,
        estimatedCostOfGoods: true,
        shippingCost: true,
        deliveryProviderId: true,
        regionId: true,
        shippedAt: true,
        deliveredAt: true,
      },
      orderBy: { createdAt: 'asc' },
      take: COMMAND_ORDER_CAP + 1,
    });
    if (orders.length > COMMAND_ORDER_CAP) {
      throw new V1Fault(400, V1_CODE.VALIDATION_FAILED, 'The range holds more orders than one call may carry; ask a shorter range', {
        field: 'to',
        store: store.id,
        max_orders: COMMAND_ORDER_CAP,
      });
    }

    for (const o of orders) {
      const date = localDay(o.createdAt, store.timezone);
      const product = skuOf.get(o.productId) ?? '';
      const source = o.source;
      const key = `${date}|${store.id}|${product}|${source}`;
      let c = cells.get(key);
      if (!c) {
        c = {
          date, country: store.countryCode, store: store.id, product, source,
          currency: store.currency, minorUnit: store.minorUnit,
          neu: 0, confirmed: 0, cancelled: 0, noAnswer: 0, shipped: 0, delivered: 0, returned: 0, revenue: 0, cogs: 0, shippingCost: 0,
        };
        cells.set(key, c);
      }

      const delivered = among(DELIVERED_SHIPPING, o.shippingStatus);
      const shipped = among(SHIPPING_GONE, o.shippingStatus);
      const returned = among(RETURNED_SHIPPING, o.shippingStatus);

      c.neu += 1;
      if (o.confirmationStatus === 'CONFIRMED') c.confirmed += 1;
      if (among(CONFIRMATION_REFUSED, o.confirmationStatus)) c.cancelled += 1;
      if (o.confirmationStatus === 'NO_ANSWER' || o.confirmationStatus === 'FOLLOW_UP_REQUIRED') c.noAnswer += 1;
      if (shipped) c.shipped += 1;
      if (returned) c.returned += 1;
      if (delivered) {
        c.delivered += 1;
        // The one revenue rule (`delivered-revenue.ts`): what the courier collected where it is known, the price otherwise.
        c.revenue += revenueOf({ collectedAmount: o.collectedAmount, totalAmount: o.totalAmount });
        c.cogs += Number(o.estimatedCostOfGoods ?? 0);
        c.shippingCost += Number(o.shippingCost ?? 0);
      }

      // The couriers: what became of the parcels that left, whichever courier carried them.
      if (shipped) {
        const courier = (o.deliveryProviderId && courierOf.get(o.deliveryProviderId)) || 'none';
        const region = (o.regionId && regionOf.get(o.regionId)) || null;
        const laneKey = `${courier}|${region ?? ''}|${store.currency}`;
        let lane = lanes.get(laneKey);
        if (!lane) {
          lane = { courier, region, currency: store.currency, minorUnit: store.minorUnit, shipped: 0, delivered: 0, returned: 0, daysSum: 0, daysCount: 0, fee: 0 };
          lanes.set(laneKey, lane);
        }
        lane.shipped += 1;
        if (returned) lane.returned += 1;
        if (delivered) {
          lane.delivered += 1;
          // The profit screen's «الشحن»: the shipping cost of the delivered parcels.
          lane.fee += Number(o.shippingCost ?? 0);
          if (o.shippedAt && o.deliveredAt) {
            lane.daysSum += (o.deliveredAt.getTime() - o.shippedAt.getTime()) / 86_400_000;
            lane.daysCount += 1;
          }
        }
      }
    }
  }

  const money = (v: number, minor: number) => amountString(v, minor);
  const ordersDaily = [...cells.values()]
    .sort((a, b) => a.date.localeCompare(b.date) || a.country.localeCompare(b.country) || a.store.localeCompare(b.store) || a.product.localeCompare(b.product) || a.source.localeCompare(b.source))
    .map((c) => ({
      date: c.date,
      country: c.country,
      store: c.store,
      product: c.product,
      source: c.source,
      new: c.neu,
      confirmed: c.confirmed,
      cancelled: c.cancelled,
      no_answer: c.noAnswer,
      shipped: c.shipped,
      delivered: c.delivered,
      returned: c.returned,
      revenue: money(c.revenue, c.minorUnit),
      cogs: money(c.cogs, c.minorUnit),
      shipping_cost: money(c.shippingCost, c.minorUnit),
      cod_fee: null as string | null,
      currency: c.currency,
    }));

  const delivery = [...lanes.values()]
    .sort((a, b) => a.courier.localeCompare(b.courier) || (a.region ?? '').localeCompare(b.region ?? '') || a.currency.localeCompare(b.currency))
    .map((l) => ({
      courier: l.courier,
      region: l.region,
      shipped: l.shipped,
      delivered: l.delivered,
      returned: l.returned,
      avg_days: l.daysCount > 0 ? Math.round((l.daysSum / l.daysCount) * 100) / 100 : null,
      fee: money(l.fee, l.minorUnit),
      currency: l.currency,
    }));

  return { ordersDaily, delivery };
}
