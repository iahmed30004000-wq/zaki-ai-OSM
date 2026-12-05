import type { PullStep } from './confirmation-queue';
import { db } from './db';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «ليش» IN NUMBERS ONLY — how many pulls of a window each step of the pick dealt, per store.
 *
 * Every pull writes `why` on its history line (`pullNextOrder`: `CLAIMED` / `PULL_NEXT`, metadata). This counts those lines, so that the pick before a deploy and
 * the pick after it can be set side by side. It reads the line's metadata and its order's STORE, and nothing else of an order: no order, no customer, no person.
 * What leaves is counts, under words from the fixed lists below — a value that is not one of them is counted as «OTHER», never repeated.
 * Reading only.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** Every step the pick can name. `satisfies` keeps the list whole: a new step does not compile until it is counted by its name. */
const STEPS = { HELD_FOR_HER: 1, PRIORITY: 1, NEW: 1, PROMISE: 1, POSTPONED_DUE: 1, RETRY_DUE: 1, RETRY_EARLY: 1, OLDEST: 1, WINBACK_NEW: 1, WINBACK_OLD: 1, WINBACK_RETURN: 1 } satisfies Record<PullStep, 1>;
const LANES = { NEW: 1, BACKLOG: 1 };

/** More pulls than a week of this company holds; past it the answer says it is cut, and a narrower window answers whole. */
export const PULL_REASONS_MAX_ROWS = 50_000;

export interface PullTally {
  total: number;
  /** Dealt by a forced hour of the store's centre. */
  forced: number;
  /** By step; «NONE» = the line names none, «OTHER» = a word that is not a step. */
  why: Record<string, number>;
  /** By the lane queue priority wrote, where it wrote one. */
  lane: Record<string, number>;
}

const empty = (): PullTally => ({ total: 0, forced: 0, why: {}, lane: {} });
const bump = (into: Record<string, number>, key: string) => {
  into[key] = (into[key] ?? 0) + 1;
};

/** One line's metadata, as words of the fixed lists. */
function wordsOf(metadata: string | null): { why: string; lane: string | null; forced: boolean } {
  let read: { why?: unknown; lane?: unknown; forced?: unknown } = {};
  try {
    const parsed: unknown = JSON.parse(metadata ?? '{}');
    if (parsed && typeof parsed === 'object') read = parsed as typeof read;
  } catch {
    read = {};
  }
  const known = (list: object, value: unknown) => typeof value === 'string' && Object.hasOwn(list, value);
  return {
    why: read.why === undefined || read.why === null ? 'NONE' : known(STEPS, read.why) ? (read.why as string) : 'OTHER',
    lane: known(LANES, read.lane) ? (read.lane as string) : null,
    forced: read.forced === true,
  };
}

export function tallyPulls(lines: readonly { metadata: string | null; storeId: string | null }[]): { all: PullTally; byStore: Map<string | null, PullTally> } {
  const all = empty();
  const byStore = new Map<string | null, PullTally>();
  for (const line of lines) {
    const { why, lane, forced } = wordsOf(line.metadata);
    const store = byStore.get(line.storeId) ?? empty();
    byStore.set(line.storeId, store);
    for (const tally of [all, store]) {
      tally.total += 1;
      if (forced) tally.forced += 1;
      bump(tally.why, why);
      if (lane) bump(tally.lane, lane);
    }
  }
  return { all, byStore };
}

/** The pulls of `[from, to)` in these stores of the company, counted. */
export async function readPullReasons(args: { companyId: string; stores: readonly { id: string; name: string }[]; from: Date; to: Date }) {
  const rows = await db.orderClaimHistory.findMany({
    where: {
      companyId: args.companyId,
      action: 'CLAIMED',
      reason: 'PULL_NEXT',
      createdAt: { gte: args.from, lt: args.to },
      order: { storeId: { in: args.stores.map((s) => s.id) } },
    },
    select: { metadata: true, order: { select: { storeId: true } } },
    orderBy: { createdAt: 'asc' },
    take: PULL_REASONS_MAX_ROWS + 1,
  });
  const { all, byStore } = tallyPulls(rows.slice(0, PULL_REASONS_MAX_ROWS).map((r) => ({ metadata: r.metadata, storeId: r.order.storeId })));
  return {
    from: args.from.toISOString(),
    to: args.to.toISOString(),
    truncated: rows.length > PULL_REASONS_MAX_ROWS,
    all,
    stores: args.stores.filter((s) => byStore.has(s.id)).map((s) => ({ store: s.name, ...byStore.get(s.id)! })),
  };
}
