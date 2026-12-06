import type { PulledOrder } from '../performance/types';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE STORE'S OWN NUMBERS FOR THE RULE-WRITING MODEL (P5b) — AGGREGATES ONLY. Pure.
 *
 * Counts per bucket, per hour and per weekday of the store's last days: how many orders were pulled, how many of them were reached, how many became «مؤكدة», and the median minutes to the
 * first call. Nothing else: no order, no agent, no customer, no product, no source, no money — the input is read from `PulledOrder`, and only these counters leave it. A column added to a
 * row tomorrow cannot leak through, because nothing is spread: every field below is written out.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const FACTS_DAYS = 14;
/** Past this the numbers say no more (a count is a count, not a ledger). */
const COUNT_CAP = 1_000_000;

export interface Tally {
  pulled: number;
  reached: number;
  confirmed: number;
}
export interface RulesFacts {
  days: number;
  /** How many girls were on the desk (a number, never who). */
  agents: number;
  total: Tally;
  byBucket: ({ bucket: string } & Tally)[];
  byHour: ({ hour: number } & Tally)[];
  byWeekday: ({ weekday: number } & Tally)[];
  firstCallMedianMinutes: number | null;
}

const clamp = (n: number): number => (Number.isFinite(n) ? Math.min(COUNT_CAP, Math.max(0, Math.floor(n))) : 0);
const blank = (): Tally => ({ pulled: 0, reached: 0, confirmed: 0 });
const add = (t: Tally, o: PulledOrder): void => {
  t.pulled++;
  if (o.reached) t.reached++;
  if (o.confirmed) t.confirmed++;
};
const tidy = (t: Tally): Tally => ({ pulled: clamp(t.pulled), reached: clamp(t.reached), confirmed: clamp(t.confirmed) });

export function rulesFactsOf(orders: readonly PulledOrder[], agents: number, days: number): RulesFacts {
  const total = blank();
  const buckets = new Map<string, Tally>();
  const hours = new Map<number, Tally>();
  const weekdays = new Map<number, Tally>();
  const firstCalls: number[] = [];
  const into = <K,>(m: Map<K, Tally>, key: K, o: PulledOrder): void => {
    const t = m.get(key) ?? blank();
    add(t, o);
    m.set(key, t);
  };
  for (const o of orders) {
    add(total, o);
    if (o.bucket) into(buckets, o.bucket, o);
    if (Number.isInteger(o.hour) && o.hour >= 0 && o.hour <= 23) into(hours, o.hour, o);
    if (Number.isInteger(o.weekday) && o.weekday >= 0 && o.weekday <= 6) into(weekdays, o.weekday, o);
    if (o.firstCallMinutes !== null && Number.isFinite(o.firstCallMinutes)) firstCalls.push(o.firstCallMinutes);
  }
  firstCalls.sort((a, b) => a - b);
  const median = firstCalls.length === 0 ? null : firstCalls[Math.floor((firstCalls.length - 1) / 2)];
  return {
    days: clamp(days),
    agents: clamp(agents),
    total: tidy(total),
    byBucket: [...buckets].sort(([a], [b]) => (a < b ? -1 : 1)).map(([bucket, t]) => ({ bucket, ...tidy(t) })),
    byHour: [...hours].sort(([a], [b]) => a - b).map(([hour, t]) => ({ hour, ...tidy(t) })),
    byWeekday: [...weekdays].sort(([a], [b]) => a - b).map(([weekday, t]) => ({ weekday, ...tidy(t) })),
    firstCallMedianMinutes: median === null ? null : clamp(median),
  };
}
