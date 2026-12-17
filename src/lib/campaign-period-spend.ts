import { localDayKey } from './local-day';
import { storeDayKey } from './store-day';

/**
 * WHAT A CAMPAIGN SPENT IN THE DAYS BEING READ — «أُنفق» over the same days as the orders (F-34 · A-110).
 *
 * The campaigns screen sets a campaign's spend against the orders of the chosen period. It used to put the campaign's spend SINCE IT
 * BEGAN there (`Campaign.spend`: the platform's whole-life figure, or the one figure the seller typed) — so on «اليوم», the screen's
 * first period, a campaign that spent 10 a day for thirty days read «أُنفق 300» against one day of orders and looked like a heavy loss.
 *
 *   • «كل الوقت» — the campaign's whole life: its stored total, exactly as before.
 *   • A linked campaign (pulled from the platform) on any other period — the sum of the per-day rows the 00:10 / 06:00 pulls keep
 *     (`ad_spend_days`, `campaignId` = the campaign's `externalId`), over the days of the window the orders are read in. The pull keeps
 *     what it was given since its first day for the account: a window that begins before that day reads low, and says «منذ …»; a window
 *     entirely before it is not known («—»). Two currencies are never one sum: a campaign whose days came in two is «—».
 *   • A typed campaign (D-28 «أ», the stated default): its total is shown only where the days it covers are known to be inside the
 *     window — «كل الوقت», or a window holding the campaign's whole dated life — and 0 where its own dates say it was not running. Any
 *     other period is «—»: the screen never subtracts a figure it does not know the days of.
 *
 * Pure: no database, no clock. The route reads the rows and hands them here. Display only — nothing stored is read differently or written.
 */

export type SpendUnknown = 'TYPED' | 'NOT_PULLED' | 'MIXED_CURRENCY';

export interface PeriodSpend {
  /** Null = not known for these days: the screen prints «—» and works out no difference, return or cost from it. */
  spend: number | null;
  /** The currency the pulled days were reported in, when they were summed. Null for a stored total (its currency is not recorded). */
  currency: string | null;
  /** «منذ …» — the first day the pull holds, when the campaign's part of the window starts before it (the figure reads low). */
  since: string | null;
  /** Why `spend` is null. */
  unknown: SpendUnknown | null;
}

/** The days of a window (`yyyy-MM-dd`, both ends inside it), cut where the window was cut. Null = no bound: «كل الوقت». */
export interface WindowDays {
  from: string;
  to: string;
}

/**
 * The day an instant falls on, in the zone the orders' window was cut in: the store's when «يوم التقارير بتوقيت المتجر» is on (F-33),
 * else the server's own — the zone `getDateRange` built the window in.
 */
export function dayOf(at: Date, timeZone: string | null): string {
  return timeZone ? storeDayKey(at, timeZone) : localDayKey(at);
}

export function windowDays(window: { start?: Date; end?: Date }, timeZone: string | null): WindowDays | null {
  if (!window.start || !window.end) return null;
  return { from: dayOf(window.start, timeZone), to: dayOf(window.end, timeZone) };
}

export interface SpendCampaign {
  spend: unknown;
  spendSource: string;
  externalId: string | null;
  adAccountId: string | null;
  startDate: Date;
  endDate: Date | null;
}

/** Pulled from a platform: its days are in `ad_spend_days`. Anything else is a figure a person typed. */
export function isLinkedCampaign(c: Pick<SpendCampaign, 'spendSource' | 'externalId' | 'adAccountId'>): boolean {
  return c.spendSource === 'SYNCED' && !!c.externalId && !!c.adAccountId;
}

/** The key a campaign's pulled days are filed under: the account and the platform's campaign id. */
export function pulledKey(adAccountId: string, campaignId: string): string {
  return `${adAccountId}|${campaignId}`;
}

export interface PulledSpend {
  /** `pulledKey` → currency → the spend of the window's days in that currency (the database's own sum). */
  sums: Map<string, Map<string, number>>;
  /** The accounts the pull holds any day of → its first day (`yyyy-MM-dd`), null when it was not read. */
  firstDay: Map<string, string | null>;
}

export const NOTHING_PULLED: PulledSpend = { sums: new Map(), firstDay: new Map() };

const known = (spend: number, currency: string | null = null, since: string | null = null): PeriodSpend => ({
  spend,
  currency,
  since,
  unknown: null,
});
const notKnown = (unknown: SpendUnknown, since: string | null = null): PeriodSpend => ({ spend: null, currency: null, since, unknown });

export function periodSpend(
  c: SpendCampaign,
  days: WindowDays | null,
  pulled: PulledSpend,
  timeZone: string | null,
  /** `wasRunning(c, start, end)`: the campaign's own dates meet the window. */
  ranInWindow: boolean
): PeriodSpend {
  const total = Math.max(0, Number(c.spend) || 0);
  if (!days) return known(total);

  if (isLinkedCampaign(c)) {
    const account = c.adAccountId as string;
    if (!pulled.firstDay.has(account)) return ranInWindow ? notKnown('NOT_PULLED') : known(0);
    const first = pulled.firstDay.get(account) ?? null;
    // The whole window is older than anything the pull holds.
    if (first && first > days.to) return ranInWindow ? notKnown('NOT_PULLED', first) : known(0);
    const byCurrency = pulled.sums.get(pulledKey(account, c.externalId as string));
    const from = maxDay(days.from, dayOf(c.startDate, timeZone));
    const since = first && first > from ? first : null;
    if (!byCurrency || byCurrency.size === 0) return known(0, null, since);
    if (byCurrency.size > 1) return notKnown('MIXED_CURRENCY', since);
    const [[currency, sum]] = [...byCurrency];
    return known(Math.max(0, sum), currency, since);
  }

  // Typed by a person: one figure for the campaign's whole life, its days unknown.
  if (total === 0 || !ranInWindow) return known(0);
  const lifeInside =
    !!c.endDate && dayOf(c.startDate, timeZone) >= days.from && dayOf(c.endDate, timeZone) <= days.to;
  return lifeInside ? known(total) : notKnown('TYPED');
}

function maxDay(a: string, b: string): string {
  return a > b ? a : b;
}

export interface SpendTotal {
  /** The sum of the spends that are known; null when they came in more than one currency (never one sum). */
  spend: number | null;
  /** How many campaigns' spend for these days is not known — their «—» is left out of `spend`, so «الفرق» cannot be worked out. */
  missing: number;
  /** The latest «منذ …» among the campaigns: the header's figure reads low before it. */
  since: string | null;
  /** The currencies the pulled days came in, when more than one. */
  currencies: string[] | null;
}

export function spendTotal(list: PeriodSpend[]): SpendTotal {
  let sum = 0;
  let missing = 0;
  let since: string | null = null;
  const currencies = new Set<string>();
  for (const s of list) {
    if (s.since && (!since || s.since > since)) since = s.since;
    if (s.spend === null) {
      missing++;
      continue;
    }
    sum += s.spend;
    if (s.currency && s.spend > 0) currencies.add(s.currency);
  }
  const mixed = currencies.size > 1;
  return { spend: mixed ? null : sum, missing, since, currencies: mixed ? [...currencies].sort() : null };
}
