import { FRESH_MINUTES_DEFAULT, isFreshOrder } from '../../../fresh-order';
import { activePieces, compareOrders, lateRetryTurn, type SortFacts } from '../sort';
import type { EngineDocument, OrderingStack, Selection } from '../model';
import { BUCKET_KEYS, type BucketKey, type OrderFacts, type QueueFacts } from '../registry';
import { matches, momentOf, resolve, type AgentContext, type BaseState, type Counters, type Moment, type Resolved } from '../resolve';
import { isWorking } from '../segments';
import type { EngineDeskAgent } from '../desk';
import { zonedParts } from '../../../business-calendar';
import { DRY_BUCKETS, type DryBucket, type DryOrder, type DryWorld } from './world';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE SIMULATED PULL (RE5a1; pure — no clock, no database, no randomness). One pull is decided the way `rules-engine/pull.ts` decides it, with THE resolver and THE comparator:
 *
 *   `resolve()` gives her buckets, filters, ordering stacks and quota left → the buckets whose quota is spent are passed over → in each bucket the orders the filter lets through
 *   (`matches`, the registry's own operators) are ordered by `compareOrders` → the first one is hers. A bucket with no filter and no ordering piece is dealt as today deals it:
 *   the oldest first (the promised one first for «المؤجّل»). «حصة الإعادات المتأخرة» mixes «الجديد» and «لا رد» exactly as the pull's `dealWindow` does.
 *
 * What is mirrored and not imported (the pull's own helpers read the database): the counters (`doneToday` / `doneThisHour` / `doneThisRun`, same definitions as `countersOf`), the facts of an
 * order (`candidateOf`) and the late-retry share (`shareOf`). The differential test holds each of them equal to the REAL pull.
 * ═══════════════════════════════════════════════════════════════════════
 */

const HOUR_MS = 3_600_000;
const isDry = (b: BucketKey): b is DryBucket => (DRY_BUCKETS as readonly BucketKey[]).includes(b);
const zeros = (): Record<BucketKey, number> => Object.fromEntries(BUCKET_KEYS.map((b) => [b, 0])) as Record<BucketKey, number>;
const nulls = (): Record<BucketKey, null> => Object.fromEntries(BUCKET_KEYS.map((b) => [b, null])) as Record<BucketKey, null>;
const minutesOf = (ms: number): number => Math.floor(ms / 60_000);

interface Facted {
  order: DryOrder;
  facts: OrderFacts;
  sort: SortFacts;
}

/** The facts the rules and the ordering read for one order at one instant — the same fields `candidateOf` fills. */
export function factsOf(order: DryOrder, nowMs: number, timezone: string, freshMinutes: number = FRESH_MINUTES_DEFAULT): Facted {
  const age = minutesOf(nowMs - order.createdAtMs);
  const local = zonedParts(new Date(order.createdAtMs), timezone);
  const promised = order.promisedAtMs === null ? null : minutesOf(order.promisedAtMs - nowMs);
  const fresh = isFreshOrder({ confirmationStatus: order.confirmationStatus, attempts: order.attempts, createdAtMs: order.createdAtMs }, nowMs, freshMinutes);
  return {
    order,
    facts: {
      bucket: order.bucket, confirmationStatus: order.confirmationStatus, ageMinutes: age, source: order.source, channelKind: order.channelKind, productId: order.productId, offerId: order.offerId,
      cancelReason: null, regionId: order.regionId, attempts: order.attempts, lastOutcome: null, isFresh: fresh, promisedInMinutes: promised, value: order.value, currency: order.currency,
    },
    sort: { id: order.id, createdAtMs: order.createdAtMs, createdMinute: local.hour * 60 + local.minute, ageMinutes: age, source: order.source, attempts: order.attempts, promisedInMinutes: promised, value: order.value, fresh },
  };
}

/** What she has pulled so far, per bucket: the same three counts `countersOf` makes from her history lines. */
export interface PullLine {
  atMs: number;
  bucket: BucketKey;
}

export function countersFrom(lines: readonly PullLine[], nowMs: number, runFromMs: number): Record<BucketKey, Counters> {
  const out = Object.fromEntries(BUCKET_KEYS.map((b) => [b, { doneToday: 0, doneThisHour: 0, doneThisRun: 0, inHand: 0, pullsAtMs: [] as number[] }])) as Record<BucketKey, Counters & { pullsAtMs: number[] }>;
  for (const l of lines) {
    out[l.bucket].pullsAtMs.push(l.atMs);
    out[l.bucket].doneToday++;
    if (l.atMs > nowMs - HOUR_MS) out[l.bucket].doneThisHour++;
    if (l.atMs >= runFromMs) out[l.bucket].doneThisRun++;
  }
  return out;
}

export function contextFor(agent: EngineDeskAgent, m: Moment, counters: Record<BucketKey, Counters>): AgentContext {
  const doneToday = zeros();
  for (const b of BUCKET_KEYS) doneToday[b] = counters[b].doneToday;
  return { id: agent.id, nowMs: m.instantMs, roleIds: agent.jobRoleIds, workFrom: agent.workFrom, workTo: agent.workTo, facts: { role: agent.jobRoleIds[0] ?? '', roles: agent.jobRoleIds, inShift: isWorking(agent, m.weekday, m.minute), inHand: 0, doneToday, quotaLeft: nulls() }, counters };
}

export function queueFactsOf(waiting: readonly DryOrder[], nowMs: number, freshMinutes: number = FRESH_MINUTES_DEFAULT): QueueFacts {
  const count = zeros();
  const oldestAgeMinutes = zeros();
  const freshCount = zeros();
  const newestAgeMinutes = Object.fromEntries(BUCKET_KEYS.map((b) => [b, null])) as Record<BucketKey, number | null>;
  for (const o of waiting) {
    count[o.bucket]++;
    oldestAgeMinutes[o.bucket] = Math.max(oldestAgeMinutes[o.bucket], minutesOf(nowMs - o.createdAtMs));
    if (isFreshOrder({ confirmationStatus: o.confirmationStatus, attempts: o.attempts, createdAtMs: o.createdAtMs }, nowMs, freshMinutes)) freshCount[o.bucket]++;
    const age = minutesOf(nowMs - o.createdAtMs);
    const held = newestAgeMinutes[o.bucket];
    newestAgeMinutes[o.bucket] = held === null ? age : Math.min(held, age);
  }
  return { count, oldestAgeMinutes, freshCount, newestAgeMinutes };
}

const shareOf = (stack: OrderingStack | undefined, pulled: number) => {
  const share = activePieces(stack).find((p) => p.piece === 'LATE_RETRY_SHARE');
  return { share: share !== undefined, turn: share ? lateRetryTurn(Number(share.params.percent), pulled) : false };
};

export interface PickInput {
  document: EngineDocument;
  base: BaseState;
  agent: EngineDeskAgent;
  moment: Moment;
  timezone: string;
  /** Her counters so far. */
  counters: Record<BucketKey, Counters>;
  /** How many she has pulled in all (the late-retry share counts them). */
  pulled: number;
  /** The orders waiting right now — arrived and not taken. */
  waiting: readonly DryOrder[];
  /** The owner's one fresh age (`fresh-order.ts`); absent = the default. */
  freshMinutes?: number;
}

export interface PickResult {
  pick: { orderId: string; bucket: DryBucket } | null;
  resolved: Resolved;
  /** Buckets she was asked, with quota left, that had nothing for her — before the pick (or all of them when she got nothing). */
  dry: DryBucket[];
}

/** One simulated press of «اسحب». */
export function pickOne(input: PickInput): PickResult {
  const { document, agent, moment, timezone, waiting } = input;
  const queue = queueFactsOf(waiting, moment.instantMs, input.freshMinutes);
  const context = contextFor(agent, moment, input.counters);
  const resolved = resolve({ document, base: input.base, queue }, context, moment);
  const open = resolved.buckets.filter((b): b is DryBucket => isDry(b) && resolved.quotaLeft[b] !== 0);
  const facted = waiting.map((o) => factsOf(o, moment.instantMs, timezone, input.freshMinutes));
  const through = (b: DryBucket): Facted[] => {
    const filter: Selection | undefined = resolved.filters[b];
    return facted.filter((f) => f.order.bucket === b && (!filter || matches(filter, { order: f.facts })));
  };
  const dry: DryBucket[] = [];
  for (const bucket of open) {
    const stack = resolved.stack[bucket];
    const share = shareOf(stack, input.pulled);
    const mixed = share.share && (bucket === 'NEW' || bucket === 'NO_ANSWER_DUE') ? (['NEW', 'NO_ANSWER_DUE'] as const).filter((b) => resolved.buckets.includes(b)) : [bucket];
    const found = mixed.flatMap(through);
    if (found.length === 0) {
      dry.push(bucket);
      continue;
    }
    const plain = !resolved.filters[bucket] && activePieces(stack).length === 0;
    // A bucket the rules say nothing about is dealt as today deals it: the promised one first for «المؤجّل المستحق», else the oldest.
    if (plain && bucket === 'DEFERRED_DUE') found.sort((a, b) => (a.order.promisedAtMs ?? a.order.arrivalMs) - (b.order.promisedAtMs ?? b.order.arrivalMs) || (a.order.id < b.order.id ? -1 : 1));
    else found.sort((a, b) => compareOrders(stack, a.sort, b.sort, { lateRetryTurn: share.turn }));
    return { pick: { orderId: found[0].order.id, bucket: found[0].order.bucket as DryBucket }, resolved, dry };
  }
  return { pick: null, resolved, dry };
}

// ───────────────────────── one day under one document ─────────────────────────

export interface HourSide {
  /** What each girl was dealt in this hour, per bucket. */
  byAgent: Record<string, Partial<Record<DryBucket, number>>>;
  pulled: Record<DryBucket, number>;
  /** Orders that arrived in this hour and waited longer than the threshold (or were never taken). */
  waitedOver: number;
  /** Simulated pulls in which a bucket she was asked had nothing for her. */
  dry: Record<DryBucket, number>;
  /** Buckets nobody on shift was asked, though somebody was on shift. */
  uncovered: DryBucket[];
}

export interface WaitStats {
  orders: number;
  medianMin: number | null;
  p90Min: number | null;
  over: number;
  /** Never taken by the end of the day — their wait is counted to the end of the day. */
  untaken: number;
}

export interface DayRun {
  hours: HourSide[];
  wait: WaitStats;
  pulled: Record<DryBucket, number>;
  dry: Record<DryBucket, number>;
  uncoveredHours: Record<DryBucket, number>;
  /** A pull instant that came before any order the girl could be dealt, or after every bucket of hers was closed. */
  nothing: number;
  byAgent: Record<string, Record<DryBucket, number>>;
}

const bucketZeros = (): Record<DryBucket, number> => ({ NEW: 0, DEFERRED_DUE: 0, NO_ANSWER_DUE: 0 });

/** The nearest-rank percentile, in minutes; `null` for nothing. */
export function percentile(sorted: readonly number[], p: number): number | null {
  if (sorted.length === 0) return null;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
}

/** Thrown when the caller's time budget is spent (the caller owns the clock — this file reads none). */
export class DryRunStopped extends Error {
  constructor() {
    super('DRY_RUN_STOPPED');
  }
}

export function simulateDay(world: DryWorld, document: EngineDocument, thresholdMin: number, shouldStop: () => boolean = () => false): DayRun {
  const hourOf = (ms: number): number => Math.min(23, Math.max(0, Math.floor((ms - world.dayStartMs) / HOUR_MS)));
  const hours: HourSide[] = Array.from({ length: 24 }, () => ({ byAgent: {}, pulled: bucketZeros(), waitedOver: 0, dry: bucketZeros(), uncovered: [] }));
  const agents = new Map(world.agents.map((a) => [a.id, a]));
  const orders = [...world.orders].sort((a, b) => a.arrivalMs - b.arrivalMs || (a.id < b.id ? -1 : 1));
  const taken = new Map<string, number>();
  const lines = new Map<string, PullLine[]>();
  const pulls = [...world.pulls].sort((a, b) => a.atMs - b.atMs || (a.agentId < b.agentId ? -1 : 1));
  const byAgent: Record<string, Record<DryBucket, number>> = {};
  const total = bucketZeros();
  const dry = bucketZeros();
  let nothing = 0;

  for (const slot of pulls) {
    if (shouldStop()) throw new DryRunStopped();
    const agent = agents.get(slot.agentId);
    if (!agent) continue;
    const moment = momentOf(new Date(slot.atMs), world.timezone);
    const waiting = orders.filter((o) => o.arrivalMs <= slot.atMs && !taken.has(o.id));
    const mine = lines.get(agent.id) ?? [];
    const runFrom = Math.max(world.dayStartMs, agent.attendance.firstInAtMs ?? 0);
    const got = pickOne({ document, base: world.baseAt(agent.id, moment.minute), agent, moment, timezone: world.timezone, counters: countersFrom(mine, slot.atMs, runFrom), pulled: mine.length, waiting, freshMinutes: world.freshMinutes });
    const h = hours[hourOf(slot.atMs)];
    for (const b of got.dry) {
      h.dry[b]++;
      dry[b]++;
    }
    if (!got.pick) {
      nothing++;
      continue;
    }
    taken.set(got.pick.orderId, slot.atMs);
    lines.set(agent.id, [...mine, { atMs: slot.atMs, bucket: got.pick.bucket }]);
    h.pulled[got.pick.bucket]++;
    total[got.pick.bucket]++;
    (h.byAgent[agent.id] ??= {})[got.pick.bucket] = (h.byAgent[agent.id][got.pick.bucket] ?? 0) + 1;
    (byAgent[agent.id] ??= bucketZeros())[got.pick.bucket]++;
  }

  // The waits: from the moment an order could be pulled to the moment it was taken (or the end of the day).
  const waits: number[] = [];
  let over = 0;
  let untaken = 0;
  for (const o of orders) {
    const at = taken.get(o.id);
    if (at === undefined) untaken++;
    const wait = Math.max(0, minutesOf((at ?? world.dayEndMs) - o.arrivalMs));
    waits.push(wait);
    if (wait > thresholdMin) {
      over++;
      hours[hourOf(o.arrivalMs)].waitedOver++;
    }
  }
  waits.sort((a, b) => a - b);

  // Coverage: at the half hour of each hour, which buckets does anybody on shift get asked? (the resolver, once per girl on shift).
  const uncoveredHours = bucketZeros();
  for (let hour = 0; hour < 24; hour++) {
    const at = new Date(world.dayStartMs + hour * HOUR_MS + 30 * 60_000);
    const moment = momentOf(at, world.timezone);
    const onShift = world.agents.filter((a) => isWorking(a, moment.weekday, moment.minute));
    if (onShift.length === 0) continue;
    const covered = new Set<BucketKey>();
    for (const a of onShift) for (const b of resolve({ document, base: world.baseAt(a.id, moment.minute), queue: queueFactsOf([], moment.instantMs) }, contextFor(a, moment, countersFrom([], moment.instantMs, world.dayStartMs)), moment).buckets) covered.add(b);
    for (const b of DRY_BUCKETS) {
      if (covered.has(b)) continue;
      hours[hour].uncovered.push(b);
      uncoveredHours[b]++;
    }
  }

  return { hours, wait: { orders: orders.length, medianMin: percentile(waits, 50), p90Min: percentile(waits, 90), over, untaken }, pulled: total, dry, uncoveredHours, nothing, byAgent };
}

