import { zonedParts } from './business-calendar';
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
 *     (`ad_spend_days`, `campaignId` = the campaign's `externalId`), over the days of the window the orders are read in. Those rows
 *     are only as fresh as the last pull of the account (`pulledAt`):
 *       – a day after the day of the last pull is NOT pulled: the spend is «—» («لسا ما انسحب بعد يوم …»), never a 0 that reads as
 *         a profit — today before the morning pull, or every day after a pull that stopped;
 *       – the window's last day, when it is the day of the last pull, holds what was spent up to that pull: the figure, «حتى HH:MM»;
 *       – a window that begins before the first day the pull holds reads low and says «منذ …»; a window with nothing pulled is «—».
 *     Two currencies are never one sum: a campaign whose days came in two is «—».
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
  /** The currency the pulled days were reported in, when they were summed. Null for a stored total (the store's, as it always read). */
  currency: string | null;
  /** «منذ …» — the first day the pull holds, when the campaign's part of the window starts before it (the figure reads low). */
  since: string | null;
  /** «حتى HH:MM» — the window's last day was pulled while it was still running: the figure is up to that minute. */
  until: string | null;
  /** «لسا ما انسحب بعد يوم …» — the day of the last pull, when the window goes past it (`spend` is then null). */
  pulledTo: string | null;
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

/** `HH:MM` of an instant, in the same zone. */
export function timeOf(at: Date, timeZone: string | null): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  if (timeZone) {
    const p = zonedParts(at, timeZone);
    return `${pad(p.hour)}:${pad(p.minute)}`;
  }
  return `${pad(at.getHours())}:${pad(at.getMinutes())}`;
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

/** What the pull holds for one account, read inside the window (and the one last day before it). */
export interface AccountPull {
  /** A day before the window is pulled — the window's start is covered. */
  before: boolean;
  /** The first pulled day inside the window, if any. */
  firstInWindow: string | null;
  /** The latest pull seen (`pulledAt`): of the window's rows, else of the last row before the window. Null when it was not read. */
  lastPull: Date | null;
}

export interface PulledSpend {
  /** `pulledKey` → currency → the spend of the window's days in that currency (the database's own sum). */
  sums: Map<string, Map<string, number>>;
  /** Only the accounts the pull holds a day of, in the window or before it. */
  accounts: Map<string, AccountPull>;
}

export const NOTHING_PULLED: PulledSpend = { sums: new Map(), accounts: new Map() };

const blank = { currency: null, since: null, until: null, pulledTo: null };
const known = (spend: number, more: Partial<PeriodSpend> = {}): PeriodSpend => ({ ...blank, spend, unknown: null, ...more });
const notKnown = (unknown: SpendUnknown, more: Partial<PeriodSpend> = {}): PeriodSpend => ({ ...blank, ...more, spend: null, unknown });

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
    // Where the pull does not reach, a campaign whose own dates keep it out of the window spent 0 there; any other is not known.
    const pull = pulled.accounts.get(c.adAccountId as string);
    if (!pull) return ranInWindow ? notKnown('NOT_PULLED') : known(0);
    // How far the pull reached: the day of its last run. Past it nothing is known — not a 0.
    const pulledTo = pull.lastPull ? dayOf(pull.lastPull, timeZone) : null;
    if (pulledTo && pulledTo < days.to) return ranInWindow ? notKnown('NOT_PULLED', { pulledTo }) : known(0);
    const until = pull.lastPull && pulledTo === days.to ? timeOf(pull.lastPull, timeZone) : null;
    const from = maxDay(days.from, dayOf(c.startDate, timeZone));
    const since = !pull.before && pull.firstInWindow && pull.firstInWindow > from ? pull.firstInWindow : null;
    const byCurrency = pulled.sums.get(pulledKey(c.adAccountId as string, c.externalId as string));
    if (!byCurrency || byCurrency.size === 0) return known(0, { since, until });
    if (byCurrency.size > 1) return notKnown('MIXED_CURRENCY', { since, until });
    const [[currency, sum]] = [...byCurrency];
    return known(Math.max(0, sum), { currency, since, until });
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

/** A figure in another currency than the store's: it is said, never set against the store's revenue. */
export function isForeign(s: Pick<PeriodSpend, 'currency'>, storeCurrency: string): boolean {
  return !!s.currency && s.currency !== storeCurrency;
}

export interface SpendTotal {
  /** The sum of the spends that are known, in the store's currency; null when any came in another (never one sum). */
  spend: number | null;
  /** How many campaigns' spend for these days is not known — their «—» is left out of `spend`, so «الفرق» cannot be worked out. */
  missing: number;
  /** The latest «منذ …» among the campaigns: the header's figure reads low before it. */
  since: string | null;
  /** The earliest «حتى HH:MM»: the header's figure is up to then. */
  until: string | null;
  /** The currencies the spends came in, when any is not the store's. */
  currencies: string[] | null;
}

export function spendTotal(list: PeriodSpend[], storeCurrency: string): SpendTotal {
  let sum = 0;
  let missing = 0;
  let since: string | null = null;
  let until: string | null = null;
  const currencies = new Set<string>();
  for (const s of list) {
    if (s.since && (!since || s.since > since)) since = s.since;
    if (s.until && (!until || s.until < until)) until = s.until;
    if (s.spend === null) {
      missing++;
      continue;
    }
    sum += s.spend;
    // A typed figure — or a stored total — carries no currency: it is the store's, as it always read.
    if (s.spend > 0) currencies.add(s.currency ?? storeCurrency);
  }
  const mixed = [...currencies].some((c) => c !== storeCurrency);
  return { spend: mixed ? null : sum, missing, since, until, currencies: mixed ? [...currencies].sort() : null };
}
