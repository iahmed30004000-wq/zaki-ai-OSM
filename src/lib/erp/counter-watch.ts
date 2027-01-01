import type { Prisma } from '@prisma/client';
import { COUNTER_MODE_PREFIX, parseMode, type CounterMode } from './counter-mode';

/**
 * WHAT THE HOURLY COMPARISON LAST FOUND, PER COUNTRY — `erp.counter.watch:<countryId>` in `system_settings`.
 *
 * `compare-counters` compares a watched country's counters with its shelves every hour and used to keep nothing but a line in the jobs log. Before launch the owner needs «so many clean days in a
 * row» (build plan, S35 entry conditions), and «الإدارة العامة» is the screen that shows it, so the job writes here: when it last compared, what it found, and since when nothing was found.
 * The ERP reads it in the registry (`stock_watch`). Figures and dates only; nothing in the order system decides by it.
 *
 * `cleanSince` starts at the first clean comparison and ends at the first one that is not (a difference, or a problem in the shelves' own plan). A day without any comparison proves nothing, so a
 * gap longer than `GAP_MS` starts the count again; so does switching the country OFF (`endCounterWatch`).
 */
export interface CounterWatch {
  checkedAt: string;
  cleanSince: string | null;
  differences: number;
  problems: number;
}

export const COUNTER_WATCH_PREFIX = 'erp.counter.watch:';
export const counterWatchKey = (countryId: string) => `${COUNTER_WATCH_PREFIX}${countryId}`;

/** The longest silence between two comparisons that still reads as «in a row». */
const GAP_MS = 24 * 3_600_000;

const isDate = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** Null for anything that is not a whole record: an unreadable one counts no day. */
export function parseCounterWatch(raw: string | null | undefined): CounterWatch | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<CounterWatch> | null;
    if (!v || !isDate(v.checkedAt) || !isCount(v.differences) || !isCount(v.problems)) return null;
    return { checkedAt: v.checkedAt, cleanSince: isDate(v.cleanSince) ? v.cleanSince : null, differences: v.differences, problems: v.problems };
  } catch {
    return null;
  }
}

export function nextCounterWatch(prev: CounterWatch | null, found: { at: Date; differences: number; problems: number }): CounterWatch {
  const at = found.at.toISOString();
  const clean = found.differences === 0 && found.problems === 0;
  const inARow = !!prev?.cleanSince && found.at.getTime() - Date.parse(prev.checkedAt) <= GAP_MS;
  return { checkedAt: at, cleanSince: !clean ? null : inARow ? prev!.cleanSince : at, differences: found.differences, problems: found.problems };
}

/** Write what one comparison found, under the settings lock. */
export async function recordCounterWatch(countryId: string, found: { at: Date; differences: number; problems: number }): Promise<void> {
  const { updateSystemSetting } = await import('../system-settings');
  await updateSystemSetting<CounterWatch>(counterWatchKey(countryId), (current) => nextCounterWatch(current ? parseCounterWatch(JSON.stringify(current)) : null, found), null);
}

/** The country is no longer watched: its clean days end (the last figures stay for the record). */
export async function endCounterWatch(countryId: string, actorId?: string | null): Promise<void> {
  const { updateSystemSetting } = await import('../system-settings');
  await updateSystemSetting<CounterWatch>(counterWatchKey(countryId), (current) => (current ? { ...current, cleanSince: null } : undefined), actorId ?? null);
}

export interface StockWatchFact {
  country_id: string;
  mode: CounterMode;
  checked_at: string | null;
  clean_since: string | null;
  differences: number | null;
  problems: number | null;
}

/** The registry's `stock_watch`: one entry per country. A country that is OFF is not being watched, so it says nothing of an older watch. */
export async function stockWatchFacts(client: Pick<Prisma.TransactionClient, 'systemSetting'>, countryIds: string[]): Promise<StockWatchFact[]> {
  if (countryIds.length === 0) return [];
  const rows = await client.systemSetting.findMany({
    where: { key: { in: countryIds.flatMap((id) => [`${COUNTER_MODE_PREFIX}${id}`, counterWatchKey(id)]) } },
    select: { key: true, value: true },
  });
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  return countryIds.map((id) => {
    const mode = parseMode(byKey.get(`${COUNTER_MODE_PREFIX}${id}`));
    const w = mode === 'OFF' ? null : parseCounterWatch(byKey.get(counterWatchKey(id)));
    return { country_id: id, mode, checked_at: w?.checkedAt ?? null, clean_since: w?.cleanSince ?? null, differences: w?.differences ?? null, problems: w?.problems ?? null };
  });
}
