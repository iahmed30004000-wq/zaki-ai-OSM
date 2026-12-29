/**
 * «كلفة شحن مقدّرة» — A SEPARATE, LABELLED FIGURE BESIDE THE PROFIT, NEVER INSIDE IT (26/12).
 *
 * The performance board prints a shipping cost of zero: `Order.shippingCost` is filled by nobody for a real parcel (the doors write 0, the
 * shipment writes `deliveryFee`, which is the customer's fee), and the courier's own fee on a statement line or a return receipt never
 * reaches the profit. So the profit shown is higher than the real one. Changing that is a MONEY change and waits for the owner. This is
 * the display that can be said today: the owner types what a delivered parcel and a returned parcel cost the shipping company
 * (from the courier's statements), and the board shows `delivered × that + returned × that` for the period as an ESTIMATE, with the
 * words «تقدير — مش مطروح من الربح». The profit, the revenue and every stored figure stay exactly as they were.
 *
 * Where the two numbers live: `Company.settings.shippingEstimate`, per STORE (a store has one currency, and the numbers are in it) — no column,
 * no migration, the shape `store-day-switch.ts` uses. Nothing is a default in code: no numbers saved = no estimate drawn, and the card says how
 * to enter them. Each number is at least 0 and at most `SHIPPING_ESTIMATE_MAX`; three decimals at most.
 */

export const SHIPPING_ESTIMATE_KEY = 'shippingEstimate';
export const SHIPPING_ESTIMATE_MAX = 10_000;

export interface ShippingEstimateNumbers {
  /** What one parcel recorded as delivered cost the shipping company, in the store's currency. */
  perDelivered: number;
  /** What one parcel that came back cost, in the store's currency. */
  perReturned: number;
}
export interface StoredShippingEstimate extends ShippingEstimateNumbers {
  updatedAt: string;
  updatedById: string | null;
}

const money = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= SHIPPING_ESTIMATE_MAX ? Math.round(v * 1000) / 1000 : null;

/** The two numbers a person typed, or null when either is not a plain number in range. */
export function readEstimateNumbers(raw: unknown): ShippingEstimateNumbers | null {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const perDelivered = money(o.perDelivered);
  const perReturned = money(o.perReturned);
  return perDelivered === null || perReturned === null ? null : { perDelivered, perReturned };
}

/** What this store has saved — anything unreadable is «nothing saved». */
export function estimateOfStore(settings: unknown, storeId: string): StoredShippingEstimate | null {
  const all = (settings && typeof settings === 'object' ? (settings as Record<string, unknown>)[SHIPPING_ESTIMATE_KEY] : null) as Record<string, unknown> | null;
  const mine = all && typeof all === 'object' ? (all[storeId] as Record<string, unknown> | undefined) : undefined;
  const n = readEstimateNumbers(mine);
  if (!n || !mine) return null;
  return { ...n, updatedAt: typeof mine.updatedAt === 'string' ? mine.updatedAt : '', updatedById: typeof mine.updatedById === 'string' ? mine.updatedById : null };
}

/** `delivered × a + returned × b`, rounded to three decimals. Counts that are not whole non-negative numbers count as 0. */
export function estimateShipping(counts: { delivered: number; returned: number }, n: ShippingEstimateNumbers): number {
  const c = (v: number) => (Number.isInteger(v) && v > 0 ? v : 0);
  return Math.round((c(counts.delivered) * n.perDelivered + c(counts.returned) * n.perReturned) * 1000) / 1000;
}
