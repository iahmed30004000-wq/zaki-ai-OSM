import { FRESH_MINUTES_DEFAULT, freshCreatedWhere, isFreshOrder } from '../../fresh-order';
import { readConfirmationRule } from '../../confirmation-rule-settings';
import type { Prisma } from '@prisma/client';
import { zonedParts, zonedTimeToInstant } from '../../business-calendar';
import { duePostponedWhere, readyToPullWhere, type CenterPick, type PullStep } from '../../confirmation-queue';
import { db } from '../../db';
import { firstReady, laneTurn, winbackPoolWindow, winbackReadingOf, type PoolRow, type WinbackKind, type WinbackLane, type WinbackReading } from '../../winback-pool-pull';
import type { CenterAgent } from '../conflicts';
import type { DeskCountry } from '../desk-context';
import { decidePull } from '../pull-decision';
import type { CenterSettings, PullBucket } from '../settings-model';
import { winbackPaused } from '../../winback-waiting';
import { listRowsWhere } from '../../winback-private-list';
import { winbackBucketSettings, winbackPullOn } from './engine-switch';
import { readEngineDesk, type EngineDeskAgent } from './desk';
import type { EngineDocument, OrderingStack, Selection } from './model';
import { agentContextFor, type ListFacts } from './agent-context';
import { activeFeeds } from './feed';
import { HOUR_MS, bucketOfLine, tally } from './counters';
import { activeCycle, cycleMarkOf, cycleOrder, cyclePosition, twinsFollow, type CycleMark } from './cycle';
export { bucketOfLine };
import { readsTeam, readTeam } from './team';
import { relaxedWhere } from './pull-filter';
import { BUCKET_KEYS, triggerOf, type BucketKey, type OrderFacts, type QueueFacts } from './registry';
import { matches, momentOf, resolve, spentPeriods, type AgentContext, type Counters, type Moment, type Resolved, type RuleRun } from './resolve';
import { activePieces, compareOrders, lateRetryTurn, type SortFacts } from './sort';
import { carryNotices, heldBuckets } from './effects';
import { exhaustedSentence } from './quota-words';
import { readEngineNow } from './storage';
import { baseStateOf } from './today';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE RULES ENGINE'S SIDE OF THE PULL (RE2a2, Phase 2 item 2): `enginePickFor(ask)` hands the pull a `CenterPick` that deals by THE resolver — the same `resolve()`
 * the checker, today's table and «check an agent» read — for the shared buckets «الجديد» · «المؤجّل المستحق» · «لا رد المستحق».
 *
 * WHEN IT ANSWERS: the store's new flow is on, the engine is on (both asked by the caller, uncached and fail-closed), the mode is the rules (never the manual
 * mode; the AI mode keeps today's pull by rules), and a rule of the engine is assigned to her. Every other case answers null — and the caller then runs today's code,
 * statement for statement. With no layer the resolver's answer is exactly the base, which is today's order (the golden of `today.ts`), so null is the same answer.
 *
 * WHAT IT DOES NOT TOUCH: the hand limit, the twenty-minute return, the pace and the caps stay INSIDE `pullNextOrder` and stay the authority — the quotas of the
 * rules are asked first and never replace them. What is held for her is still first; the routing filter (`ask.only`) and the queue priority's boost (`ask.boost`)
 * are ANDed exactly as `center-pull.ts` does. The contract of `CenterPick` is unchanged: one optional `meta`, which only this file fills.
 *
 * A BUCKET WITH NOTHING TO SAY (no filter, no ordering piece on) is dealt by today's own function for it — the promise, the retry that is due, the plan — so a rule
 * that only restricts or adds buckets changes WHICH buckets, never HOW one is dealt. A bucket with a filter or an ordering piece is dealt from a bounded WINDOW of its own
 * pool (the same predicate the waiting number counts), read cheaply in SQL, narrowed by the registry's own operators and ordered by `compareOrders`. With the saved
 * no-answer PLAN running, «لا رد المستحق» stays the plan's on WHAT IS DUE and WHOSE TURN (RE2a3): the rules' filter and ordering apply on top of the plan-due orders, and no rule widens the plan.
 *
 * NO CUSTOMER. The window reads ids, times, counts, the source, the product, the offer, the region and the order's own value — no name, phone or address; a test reads
 * this file to keep it so. The engine's quotas count from the history lines the pulls already write (`why` → bucket); a pick the engine made adds `engine` to its line.
 * ═══════════════════════════════════════════════════════════════════════
 */

type Tx = Parameters<CenterPick>[0];
type PickAsk = Parameters<CenterPick>[1];
type Dealt = { id: string; step: PullStep } | null;
/** One bucket dealt the way today's pull deals it. */
export type TodayDealer = (tx: Tx, ask: PickAsk) => Promise<Dealt>;

export interface EnginePullAsk {
  companyId: string;
  storeId: string;
  userId: string;
  country: DeskCountry;
  now: Date;
  settings: CenterSettings;
  /** Those on duty now, in turn order (the rotations are counted among them), and the one pulling. */
  onDuty: readonly CenterAgent[];
  puller: CenterAgent;
  /** How today's pull deals a bucket (`center-pull.ts`) — the saved plan included. */
  today: (bucket: PullBucket) => TodayDealer;
  /** The no-answer plan runs: «لا رد المستحق» is its own — what is due and whose turn. */
  planned: boolean;
  /** With the plan running: the ids of the orders it calls due for her now, the rules' filter (when asked) narrowing the window in SQL (RE2a3). */
  planDue?: (extra?: Prisma.OrderWhereInput) => (tx: Tx, ask: PickAsk) => Promise<string[]>;
  /** The store's win-back pull is ON (its own switch, asked by the caller) and what it reads; null = the win-back buckets are not dealt, whatever a rule says. */
  winback: WinbackReading | null;
  /** The pull's own note-pad (RE2a3): the engine writes here when her quotas are what stopped her, for the door to say so. Only written to. */
  told?: PullTold;
}

/** What the engine tells the door about an empty answer. */
export interface PullTold {
  /** Her quotas were all that stood between her and an order that exists: the sentence the door says instead of «no orders». */
  exhaustedAr?: string;
}

/** The shared buckets: the ones the waiting number counts and the queue facts read. */
const SHARED: readonly BucketKey[] = ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE'];
/** The win-back buckets (RE2b), dealt from the pool only while the store's win-back pull is on, and only to a seat that takes win-back. */
const WINBACK_KINDS: Partial<Record<BucketKey, WinbackKind>> = { WINBACK_NEW: 'NEW', WINBACK_OLD: 'OLD' };
/** The buckets this file deals; the others (returns, issues) are not wired. */
const DEALT: readonly BucketKey[] = [...SHARED, 'WINBACK_NEW', 'WINBACK_OLD', 'RETURNS'];
/** The returns' own bucket (RET): the pool rows that are a returned parcel's replacement, dealt only while the store's rules gave the returns their own wait. */
const RETURNS: BucketKey = 'RETURNS';
/** A bucket of the pool: the win-back kinds and the returns. */
const POOL_BUCKETS: readonly BucketKey[] = ['WINBACK_NEW', 'WINBACK_OLD', RETURNS];
const TODAY_BUCKET: Partial<Record<BucketKey, PullBucket>> = { NEW: 'NEW', DEFERRED_DUE: 'DEFERRED_DUE', NO_ANSWER_DUE: 'NO_ANSWER_DUE' };
const STEP: Partial<Record<BucketKey, PullStep>> = { NEW: 'NEW', DEFERRED_DUE: 'POSTPONED_DUE', NO_ANSWER_DUE: 'OLDEST', WINBACK_NEW: 'WINBACK_NEW', WINBACK_OLD: 'WINBACK_OLD', RETURNS: 'WINBACK_RETURN' };

/** How many orders of a bucket are looked at to find the one the rules want first. */
export const PULL_WINDOW = 200;
/** How far back a rule's uses are counted (only for a rule that ends by a count or a duration). */
const USES_LOOKBACK_MS = 30 * 24 * HOUR_MS;

// ───────────────────────── the engine document, cached like the centre's settings ─────────────────────────

const CACHE_MS = 30_000;
const cache = new Map<string, { at: number; doc: EngineDocument | null }>();

async function engineDocument(companyId: string, storeId: string, nowMs: number): Promise<EngineDocument | null> {
  const key = `${companyId}:${storeId}`;
  const held = cache.get(key);
  if (held && nowMs - held.at < CACHE_MS && nowMs >= held.at) return held.doc;
  const read = await readEngineNow(db, companyId, storeId, nowMs);
  const doc = read.unreadable ? null : read.inForce;
  cache.set(key, { at: nowMs, doc });
  return doc;
}

// ───────────────────────── facts ─────────────────────────

const zeros = (): Record<BucketKey, number> => Object.fromEntries(BUCKET_KEYS.map((b) => [b, 0])) as Record<BucketKey, number>;
const nulls = (): Record<BucketKey, null> => Object.fromEntries(BUCKET_KEYS.map((b) => [b, null])) as Record<BucketKey, null>;

const rulesOfLine = (metadata: string | null): string[] => {
  try {
    const parsed: unknown = metadata ? JSON.parse(metadata) : null;
    const engine = parsed && typeof parsed === 'object' ? (parsed as { engine?: { rules?: unknown } }).engine : undefined;
    return Array.isArray(engine?.rules) ? engine.rules.filter((r): r is string => typeof r === 'string') : [];
  } catch {
    return [];
  }
};

/** What she has pulled, per bucket, today / this hour / since she checked in, and what is still in her hand — from the lines the pulls already wrote. Two reads, one more only when something is in her hand. */
export async function countersOf(tx: Tx, ask: { companyId: string; storeId: string; userId: string; now: Date; timezone: string; runFromMs: number | null }): Promise<{ counters: Record<BucketKey, Counters>; cycleMarks: CycleMark[]; inHand: number; pulled: number; lastPullMs: Partial<Record<BucketKey, number>>; dayStart: Date }> {
  const day = zonedParts(ask.now, ask.timezone);
  const dayStart = zonedTimeToInstant(ask.timezone, day.year, day.month, day.day, 0, 0);
  const runFrom = Math.max(dayStart.getTime(), ask.runFromMs ?? 0);
  const store = { storeId: ask.storeId };
  const [lines, held] = await Promise.all([
    tx.orderClaimHistory.findMany({
      where: { companyId: ask.companyId, userId: ask.userId, action: 'CLAIMED', reason: 'PULL_NEXT', createdAt: { gte: dayStart }, order: store },
      select: { createdAt: true, metadata: true },
      orderBy: { createdAt: 'asc' },
    }),
    tx.order.findMany({ where: { companyId: ask.companyId, storeId: ask.storeId, claimedById: ask.userId, confirmationStatus: 'IN_PROGRESS' }, select: { id: true } }),
  ]);
  const { counters, pulled, lastPullMs } = tally(lines, ask.now.getTime(), runFrom);
  if (held.length > 0) {
    const mine = await tx.orderClaimHistory.findMany({
      where: { companyId: ask.companyId, userId: ask.userId, action: 'CLAIMED', reason: 'PULL_NEXT', orderId: { in: held.map((o) => o.id) } },
      orderBy: { createdAt: 'asc' },
      select: { orderId: true, metadata: true },
    });
    const latest = new Map(mine.map((l) => [l.orderId, bucketOfLine(l.metadata)]));
    for (const bucket of latest.values()) if (bucket) counters[bucket].inHand++;
  }
  const cycleMarks = lines.flatMap((l) => cycleMarkOf(l.metadata) ?? []);
  return { counters, cycleMarks, inHand: held.length, pulled, lastPullMs, dayStart };
}

/**
 * Her private win-back list as a FACT (P3): how many open rows she holds, how many nobody has called yet, and how long ago the oldest was handed to her. One read of HER rows
 * (`listRowsWhere`, the very predicate her list screen uses), counts and times only — no customer. Asked only when a rule reads `agent.list.*`.
 */
export async function listFactsOf(tx: Tx, ask: { companyId: string; storeId: string; userId: string; now: Date }): Promise<ListFacts> {
  const rows = await tx.order.findMany({
    where: listRowsWhere({ companyId: ask.companyId, storeId: ask.storeId }, ask.userId),
    select: { confirmationStatus: true, winbackListAt: true, _count: { select: { contactAttempts: true } } },
    take: 2000,
  });
  const since = rows.reduce((first, r) => (r.winbackListAt ? Math.min(first, r.winbackListAt.getTime()) : first), Infinity);
  return {
    open: rows.length,
    untouched: rows.filter((r) => r.confirmationStatus === 'NEW' && r._count.contactAttempts === 0).length,
    ageMinutes: Number.isFinite(since) ? Math.max(0, minutesOf(ask.now.getTime() - since)) : null,
  };
}

/** The pool of a bucket — the same predicates the waiting number counts and today's pull picks from. */
function poolOf(bucket: BucketKey, pick: PickAsk): Prisma.OrderWhereInput {
  const ready = () => readyToPullWhere(pick.scope, pick.forUserId, pick.now, pick.returns);
  switch (bucket) {
    case 'NEW':
      return { ...ready(), contactAttempts: { none: {} } };
    case 'DEFERRED_DUE':
      return duePostponedWhere(pick.scope, pick.now, pick.returns, pick.leadDays);
    default:
      return { ...ready(), contactAttempts: { some: {} } };
  }
}

const both = (a: Selection | undefined, b: Selection): Selection => (a ? { op: 'AND', items: [a, b] } : b);
const minutesOf = (ms: number): number => Math.floor(ms / 60_000);
const asked = (where: Prisma.OrderWhereInput[]): Prisma.OrderWhereInput => (where.length === 1 ? where[0] : { AND: where });

/** The win-back and returns buckets as a queue fact (RE5a): only the seat that is dealt them, only while the store's win-back pull is on. */
export interface PoolReading {
  winback: WinbackReading | null;
  takesWinback: boolean;
}

/**
 * The queue, only as far as a rule reads it: how many are waiting in each bucket and how old the oldest is. The shared buckets are counted from the pull's own pools; the
 * win-back and returns buckets (RE5a) from the pool's own window — the same rows the pull deals from, so «كم بقي بالسلة» is what she could really pull. The age of a pool
 * order is the age of the LOSS, as the rules read it everywhere. `pool` absent (the ends job) = those buckets count 0, as before.
 */
export async function queueOf(tx: Tx, pick: PickAsk, read: { counts: boolean; oldest: boolean; pool?: boolean; fresh?: number }, pool?: PoolReading): Promise<QueueFacts> {
  const count = zeros();
  const oldestAgeMinutes = zeros();
  // M13: asked only when a rule reads it (`read.fresh` = the one fresh age, in minutes) — otherwise the facts are exactly what they were.
  const fresh = read.fresh === undefined ? null : await freshFactsOf(tx, pick, read.fresh);
  const withFresh = (q: QueueFacts): QueueFacts => (fresh ? { ...q, ...fresh } : q);
  if (!read.counts && !read.oldest && !read.pool) return withFresh({ count, oldestAgeMinutes });
  if (read.pool && pool?.winback && pool.takesWinback) {
    for (const bucket of POOL_BUCKETS) {
      const rows = await poolRows(tx, pick, pool.winback, bucket);
      count[bucket] = rows.length;
      const since = rows.reduce((first, r) => Math.min(first, (r.lostAt ?? r.createdAt).getTime()), Infinity);
      oldestAgeMinutes[bucket] = rows.length > 0 ? Math.max(0, minutesOf(pick.now.getTime() - since)) : 0;
    }
  }
  if (!read.counts && !read.oldest) return withFresh({ count, oldestAgeMinutes });
  for (const bucket of SHARED) {
    const where = asked([poolOf(bucket, pick), ...(pick.only ? [pick.only] : [])]);
    if (read.counts) count[bucket] = await tx.order.count({ where });
    if (read.oldest) {
      const first = await tx.order.findFirst({ where, orderBy: { createdAt: 'asc' }, select: { createdAt: true } });
      oldestAgeMinutes[bucket] = first ? Math.max(0, minutesOf(pick.now.getTime() - first.createdAt.getTime())) : 0;
    }
  }
  return withFresh({ count, oldestAgeMinutes });
}

/**
 * M13 — the basket's fresh figures: how many fresh orders it holds and how old its newest order is. Fresh = the one definition (`fresh-order.ts`): NEW, never pulled (the
 * NEW pool holds exactly those), young enough — so only the NEW basket can hold any, the others answer 0. The newest age of an empty basket is null (nothing to compare).
 */
async function freshFactsOf(tx: Tx, pick: PickAsk, freshMinutes: number): Promise<Pick<QueueFacts, 'freshCount' | 'newestAgeMinutes'>> {
  const freshCount = zeros();
  const newestAgeMinutes = Object.fromEntries(BUCKET_KEYS.map((b) => [b, null])) as Record<BucketKey, number | null>;
  for (const bucket of SHARED) {
    const where = (extra: Prisma.OrderWhereInput[] = []) => asked([poolOf(bucket, pick), ...(pick.only ? [pick.only] : []), ...extra]);
    if (bucket === 'NEW') freshCount[bucket] = await tx.order.count({ where: where([freshCreatedWhere(pick.now, freshMinutes)]) });
    const newest = await tx.order.findFirst({ where: where(), orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
    newestAgeMinutes[bucket] = newest ? Math.max(0, minutesOf(pick.now.getTime() - newest.createdAt.getTime())) : null;
  }
  return { freshCount, newestAgeMinutes };
}

/** How far the rules that end by a count or a duration have got: the engine's own history lines. One read, only when such a rule exists. */
export async function runsOf(tx: Tx, doc: EngineDocument, ask: { companyId: string; storeId: string; now: Date }): Promise<Record<string, RuleRun>> {
  const counted = new Set(doc.rules.filter((r) => r.limits.count !== undefined || r.end?.count !== undefined || r.end?.durationMinutes !== undefined).map((r) => r.id));
  if (counted.size === 0) return {};
  const lines = await tx.orderClaimHistory.findMany({
    where: {
      companyId: ask.companyId, action: 'CLAIMED', reason: 'PULL_NEXT', createdAt: { gte: new Date(ask.now.getTime() - USES_LOOKBACK_MS) },
      metadata: { contains: '"engine"', mode: 'insensitive' }, order: { storeId: ask.storeId },
    },
    select: { createdAt: true, metadata: true },
  });
  const runs: Record<string, RuleRun> = {};
  // A one-off counts its duration from the instant it came into force (RE2f), not from its first pull — a rule nobody pulled through still runs out.
  for (const rule of doc.rules) if (counted.has(rule.id) && rule.startedAt) runs[rule.id] = { uses: 0, startedAtMs: Date.parse(rule.startedAt) };
  for (const line of lines) {
    for (const id of rulesOfLine(line.metadata)) {
      if (!counted.has(id)) continue;
      const at = line.createdAt.getTime();
      const run = runs[id] ?? (runs[id] = { uses: 0, startedAtMs: at });
      run.uses = (run.uses ?? 0) + 1;
      run.startedAtMs = Math.min(run.startedAtMs ?? at, at);
    }
  }
  return runs;
}

// ───────────────────────── the window of one bucket ─────────────────────────

interface Candidate {
  id: string;
  bucket: BucketKey;
  order: OrderFacts;
  sort: SortFacts;
}

export const WINDOW_SELECT = {
  id: true, createdAt: true, source: true, productId: true, offerId: true, regionId: true, rejectionReason: true, totalAmount: true, currency: true,
  confirmationStatus: true, postponedUntil: true, nextFollowUpAt: true,
  /** MAT-1: the postponement count, in the same one read. */
  postponeCount: true,
  channel: { select: { kind: true } },
  _count: { select: { contactAttempts: true } },
  /** The outcome CODE, the instant and the measured seconds of the last contact attempt (`order.lastOutcome`, `order.sinceLastCall`, `order.lastCallSeconds`) — never the note. */
  contactAttempts: { orderBy: { attemptNumber: 'desc' }, take: 1, select: { result: true, createdAt: true, durationSeconds: true } },
} satisfies Prisma.OrderSelect;

type Row = Prisma.OrderGetPayload<{ select: typeof WINDOW_SELECT }>;

export function candidateOf(row: Row, bucket: BucketKey, now: Date, timezone: string, freshMinutes: number = FRESH_MINUTES_DEFAULT): Candidate {
  const when = row.postponedUntil ?? row.nextFollowUpAt;
  const age = minutesOf(now.getTime() - row.createdAt.getTime());
  const local = zonedParts(row.createdAt, timezone);
  const promised = when ? minutesOf(when.getTime() - now.getTime()) : null;
  const value = Number(row.totalAmount);
  const last = row.contactAttempts[0];
  const fresh = isFreshOrder({ confirmationStatus: row.confirmationStatus, attempts: row._count.contactAttempts, createdAtMs: row.createdAt.getTime() }, now.getTime(), freshMinutes);
  return {
    id: row.id,
    bucket,
    order: {
      bucket, confirmationStatus: row.confirmationStatus, ageMinutes: age, source: row.source, channelKind: row.channel?.kind ?? null, productId: row.productId, offerId: row.offerId,
      cancelReason: row.rejectionReason, regionId: row.regionId, attempts: row._count.contactAttempts, lastOutcome: last?.result ?? null, isFresh: fresh, promisedInMinutes: promised, value, currency: row.currency,
      createdOn: momentOf(row.createdAt, timezone).date, today: momentOf(now, timezone).date,
      sinceLastCallMinutes: last ? Math.max(0, minutesOf(now.getTime() - last.createdAt.getTime())) : null,
      // A live order (the new, the postponed, the no-answer) was never cancelled: no loss date to count from.
      sinceCancelMinutes: null,
      postponements: row.postponeCount, lastCallSeconds: last?.durationSeconds ?? null,
    },
    sort: { id: row.id, createdAtMs: row.createdAt.getTime(), createdMinute: local.hour * 60 + local.minute, ageMinutes: age, source: row.source, attempts: row._count.contactAttempts, promisedInMinutes: promised, value, fresh },
  };
}

/** The window is cut from the end the first ordering piece wants: the newest ones for «الأحدث» and «الطازج», else the oldest. */
const newestFirst = (stack: OrderingStack | undefined): boolean => {
  const top = activePieces(stack)[0]?.piece;
  return top === 'NEWEST' || top === 'FRESH_UNDER';
};

interface Shape {
  filter?: Selection;
  stack?: OrderingStack;
}

async function windowOf(tx: Tx, pick: PickAsk, bucket: BucketKey, shape: Shape, leadStack: OrderingStack | undefined, timezone: string, freshMinutes: number): Promise<Candidate[]> {
  const narrow = shape.filter ? relaxedWhere(shape.filter, pick.now, timezone) : null;
  const base = [poolOf(bucket, pick), ...(narrow ? [narrow] : []), ...(pick.only ? [pick.only] : [])];
  const boost = bucket === 'NEW' ? pick.boost?.NEW : bucket === 'DEFERRED_DUE' ? pick.boost?.ANY : undefined;
  const sql: Prisma.OrderOrderByWithRelationInput[] =
    bucket === 'DEFERRED_DUE' ? [{ postponedUntil: 'asc' }, { nextFollowUpAt: 'asc' }] : [{ createdAt: newestFirst(leadStack) ? 'desc' : 'asc' }];
  const read = async (extra: Prisma.OrderWhereInput[]): Promise<Candidate[]> => {
    const rows = await tx.order.findMany({ where: asked([...base, ...extra]), orderBy: sql, take: PULL_WINDOW, select: WINDOW_SELECT });
    const all = rows.map((r) => candidateOf(r, bucket, pick.now, timezone, freshMinutes));
    return shape.filter ? all.filter((c) => matches(shape.filter as Selection, { order: c.order })) : all;
  };
  // «هالطلبات أول» of the owner's rules ahead inside the bucket, as `firstOf` does it: the boosted ones first, then the whole pool.
  const boosted = boost ? await read([boost]) : [];
  return boosted.length > 0 ? boosted : read([]);
}

/** A win-back order as the rules read it: its age is the age of the LOSS (when the source was cancelled), never the pool row's own. */
function poolCandidate(row: PoolRow, bucket: BucketKey, now: Date, timezone: string): Candidate {
  const since = row.lostAt ?? row.createdAt;
  const age = minutesOf(now.getTime() - since.getTime());
  const local = zonedParts(since, timezone);
  const value = Number(row.totalAmount);
  return {
    id: row.id,
    bucket,
    order: {
      bucket, confirmationStatus: 'NEW', ageMinutes: age, source: row.source ?? '', channelKind: row.channelKind, productId: row.productId, offerId: row.offerId,
      cancelReason: row.lostReason, regionId: row.regionId, attempts: 0, lastOutcome: null, promisedInMinutes: null, value, currency: row.currency,
      // Its creation DAY is the order's own; the time since the loss is the same «age» the rules read everywhere for this basket.
      createdOn: momentOf(row.createdAt, timezone).date, today: momentOf(now, timezone).date, sinceLastCallMinutes: null, sinceCancelMinutes: age,
    },
    sort: { id: row.id, createdAtMs: since.getTime(), createdMinute: local.hour * 60 + local.minute, ageMinutes: age, source: row.source ?? '', attempts: 0, promisedInMinutes: null, value },
  };
}

type PoolCandidate = Candidate & { lane: WinbackLane };

/** The pool's rows of a win-back or returns bucket, after every refusal — the one read the pull's window and the queue facts share. */
async function poolRows(tx: Tx, pick: PickAsk, winback: WinbackReading, bucket: BucketKey, lanes?: readonly WinbackLane[]): Promise<PoolRow[]> {
  const kind = bucket === RETURNS ? 'ANY' : WINBACK_KINDS[bucket];
  if (!kind) return [];
  if (bucket === RETURNS && !winback.returnsSplit) return [];
  return winbackPoolWindow(tx, { scope: pick.scope, now: pick.now, forUserId: pick.forUserId, only: pick.only, returns: pick.returns, ...(lanes ? { lanes } : {}), ...(bucket === RETURNS ? { parcel: 'CAME_BACK' as const } : {}) }, winback, kind);
}

/** The window of a win-back bucket: its rows after every refusal, narrowed by the rule's filter here (the window is small — no SQL narrowing). Her own list is not narrowed: it is hers. */
async function poolWindowOf(tx: Tx, pick: PickAsk, ask: EnginePullAsk, bucket: BucketKey, filter: Selection | undefined, lanes?: readonly WinbackLane[]): Promise<PoolCandidate[]> {
  if (!ask.winback) return [];
  const rows = await poolRows(tx, pick, ask.winback, bucket, lanes);
  const all = rows.map((r) => ({ ...poolCandidate(r, bucket, pick.now, ask.country.timezone), lane: r.lane }));
  return filter ? all.filter((c) => c.lane === 'LIST' || matches(filter, { order: c.order })) : all;
}

// ───────────────────────── dealing ─────────────────────────

const shareOf = (stack: OrderingStack | undefined, pulled: number) => {
  const share = activePieces(stack).find((p) => p.piece === 'LATE_RETRY_SHARE');
  return { share: share !== undefined, turn: share ? lateRetryTurn(Number(share.params.percent), pulled) : false };
};

interface Walk {
  tx: Tx;
  pick: PickAsk;
  ask: EnginePullAsk;
  buckets: readonly BucketKey[];
  filters: Partial<Record<BucketKey, Selection>>;
  stacks: Partial<Record<BucketKey, OrderingStack>>;
  /** P3 — the feeds a rule lets her win-back baskets be dealt from (the breaker); absent for a basket = all three. */
  feeds?: Partial<Record<BucketKey, readonly WinbackLane[]>>;
  pulled: number;
  /** The owner's one fresh age (`fresh-order.ts`). */
  freshMinutes: number;
}

/**
 * The window of «لا رد المستحق» UNDER THE SAVED PLAN (RE2a3): the plan's due orders for her (the plan decides WHAT IS DUE and WHOSE TURN — an order it does not call due is
 * never here), read with the rules' filter narrowing the window, then narrowed exactly by the registry's operators like any other window.
 */
async function plannedWindow(w: Walk, shape: Shape, timezone: string): Promise<Candidate[]> {
  if (!w.ask.planDue) return [];
  const narrow = (shape.filter && relaxedWhere(shape.filter, w.pick.now, timezone)) || undefined;
  const ids = await w.ask.planDue(narrow)(w.tx, w.pick);
  if (ids.length === 0) return [];
  const rows = await w.tx.order.findMany({ where: { id: { in: ids } }, select: WINDOW_SELECT });
  const all = rows.map((r) => candidateOf(r, 'NO_ANSWER_DUE', w.pick.now, timezone, w.freshMinutes));
  return shape.filter ? all.filter((c) => matches(shape.filter as Selection, { order: c.order })) : all;
}

/** «حصة الإعادات المتأخرة» mixes the new orders and the retries in one window, ordered by the stack that holds the piece. */
async function dealWindow(w: Walk, bucket: BucketKey): Promise<Candidate | null> {
  const stack = w.stacks[bucket];
  const share = shareOf(stack, w.pulled);
  const shared: readonly BucketKey[] = share.share && (bucket === 'NEW' || bucket === 'NO_ANSWER_DUE') ? (['NEW', 'NO_ANSWER_DUE'] as const).filter((b) => w.buckets.includes(b)) : [bucket];
  const mixed = shared;
  const timezone = w.ask.country.timezone;
  const windowFor = (b: BucketKey) => {
    const shape = { filter: w.filters[b], stack: w.stacks[b] };
    return b === 'NO_ANSWER_DUE' && w.ask.planned ? plannedWindow(w, shape, timezone) : windowOf(w.tx, w.pick, b, shape, stack, timezone, w.freshMinutes);
  };
  const found = (await Promise.all(mixed.map(windowFor))).flat();
  found.sort((a, b) => compareOrders(stack, a.sort, b.sort, { lateRetryTurn: share.turn }));
  return found[0] ?? null;
}

/** `peek` asks only whether the bucket has anything: nothing is priced for an order that will not be dealt. */
async function dealBucket(w: Walk, bucket: BucketKey, peek = false): Promise<{ id: string; step: PullStep; bucket: BucketKey; list?: boolean } | null> {
  const stack = w.stacks[bucket];
  if (POOL_BUCKETS.includes(bucket)) {
    // The bucket is dealt through its own window: her list, what came back, the pool — the rule's pieces order inside each.
    const lanes = w.feeds?.[bucket];
    const found = await poolWindowOf(w.tx, w.pick, w.ask, bucket, w.filters[bucket], lanes);
    found.sort((a, b) => laneTurn(a.lane, lanes) - laneTurn(b.lane, lanes) || compareOrders(stack, a.sort, b.sort, { lateRetryTurn: false }));
    const first = peek || !w.ask.winback ? found[0] : await firstReady(w.tx, w.ask.winback, found);
    return first ? { id: first.id, step: STEP[bucket] as PullStep, bucket, ...(first.lane === 'LIST' ? { list: true } : {}) } : null;
  }
  const plain = !w.filters[bucket] && activePieces(stack).length === 0;
  // A bucket the rules say nothing about is dealt by today's own function — the plan's, for «لا رد المستحق» when it runs. With a filter or an ordering piece the rules narrow and order ON TOP of the plan (above).
  if (plain) {
    const today = TODAY_BUCKET[bucket];
    const got = today ? await w.ask.today(today)(w.tx, w.pick) : null;
    return got && { ...got, bucket };
  }
  const got = await dealWindow(w, bucket);
  return got && { id: got.id, step: STEP[got.bucket] as PullStep, bucket: got.bucket };
}

// ───────────────────────── the adapter ─────────────────────────

/** A rule of another trigger (intake, periodic) tells people; it does not deal to her — only the PULL rules bind her to the engine. */
const assignedTo = (doc: EngineDocument, agent: EngineDeskAgent): boolean => {
  const pulling = new Set(doc.rules.filter((r) => triggerOf(r) === 'PULL').map((r) => r.id));
  return doc.assignments.some((a) => pulling.has(a.ruleId) && (a.userIds.includes(agent.id) || a.roleIds.some((r) => agent.jobRoleIds.includes(r))));
};

/** The text of the rules is read once to know which facts the resolver may ask for — a store with no rule on the queue never pays for counting it. */
export function readsOf(doc: EngineDocument): { counts: boolean; oldest: boolean; pool: boolean; team: boolean; fresh: boolean; list: boolean } {
  const text = JSON.stringify(doc.rules);
  const pool = POOL_BUCKETS.some((b) => text.includes(`queue.count.${b}`) || text.includes(`queue.oldest.${b}`));
  // M13: the fresh age is read (one cached read of the rule in force) only when a rule speaks of «طازج» — a store with no such rule never pays for it.
  const fresh = ['order.isFresh', '.freshCount', '.newestAgeMinutes', 'FRESH_UNDER'].some((k) => text.includes(k));
  return { counts: text.includes('queue.count') || text.includes('NEW_EMPTY') || text.includes('QUEUE_OVER'), oldest: text.includes('queue.oldest'), pool, team: readsTeam(doc), fresh, list: text.includes('agent.list.') };
}

function contextOf(agent: EngineDeskAgent, m: Moment, counted: { counters: Record<BucketKey, Counters>; inHand: number }, forcedHoursNow: boolean, list?: ListFacts): AgentContext {
  return agentContextFor(agent, m, counted, { forcedHoursNow, ...(list ? { list } : {}) });
}

/**
 * The win-back reading of one puller as the pull reads it (the switch, the store's own pause, the desk settings) — for the doors that ask the resolver WITHOUT dealing
 * («افحص موظفة», the AI mode's judge), so a rule that reads the win-back queue is judged on the same numbers the pull would see. The saved no-answer plan's gate is not
 * applied here (it needs the whole desk): such a door may count a pool order the plan would still hold back.
 */
export async function poolReadingFor(ask: Pick<EnginePullAsk, 'companyId' | 'storeId' | 'userId' | 'country' | 'now' | 'puller'>): Promise<PoolReading> {
  const settings = (await winbackPullOn(ask.companyId, ask.storeId)) ? await winbackBucketSettings(ask.companyId, ask.storeId) : null;
  const winback = settings && !(await winbackPaused(ask.companyId, ask.storeId, ask.now, undefined, settings))
    ? await winbackReadingOf(ask.companyId, ask.storeId, ask.now, { userId: ask.userId, minorUnit: ask.country.minorUnit, currencyCode: ask.country.currencyCode }, settings.deskOn)
    : null;
  return { winback, takesWinback: ask.puller.takesWinback };
}

/** What is read once for a puller before any transaction: the engine's document, her seat, the base state and what the rules read. Null = the engine does not deal to her (today's code). */
export interface Prepared {
  doc: EngineDocument;
  agent: EngineDeskAgent;
  moment: Moment;
  base: ReturnType<typeof baseStateOf>;
  forcedHours: ReadonlySet<PullBucket>;
  reads: { counts: boolean; oldest: boolean; pool: boolean; team: boolean; fresh: boolean; list: boolean };
  /** The owner's one fresh age in minutes — the rule in force's; the default when no rule of the engine speaks of «طازج». */
  freshMinutes: number;
}

/** The rules mode and the AI mode both pull by the rules (the manual mode never reaches the engine); a rule of the engine must be assigned to her. */
export async function prepareEngine(ask: Pick<EnginePullAsk, 'companyId' | 'storeId' | 'userId' | 'country' | 'now' | 'settings' | 'onDuty' | 'puller'>): Promise<Prepared | null> {
  if (ask.settings.mode === 'MANUAL') return null;
  const doc = await engineDocument(ask.companyId, ask.storeId, ask.now.getTime());
  if (!doc || !doc.enabled || !doc.rules.some((r) => triggerOf(r) === 'PULL')) return null;
  const timezone = ask.country.timezone;
  const [agent] = await readEngineDesk(db, {
    companyId: ask.companyId, storeId: ask.storeId, userIds: [ask.userId], now: ask.now,
    country: { timezone, workHoursStart: ask.country.workHoursStart ?? '00:00', workHoursEnd: ask.country.workHoursEnd ?? '23:59', weekendDays: ask.country.weekendDays },
  });
  if (!agent || !assignedTo(doc, agent)) return null;
  const moment = momentOf(ask.now, timezone);
  const base = baseStateOf(ask.settings, ask.onDuty, null, { puller: ask.puller, minute: moment.minute });
  const forcedHours = new Set(decidePull(ask.settings, { onDuty: ask.onDuty, puller: ask.puller, minute: moment.minute })?.choices.filter((c) => c.reason === 'FORCED_HOUR').map((c) => c.bucket));
  const reads = readsOf(doc);
  const freshMinutes = reads.fresh ? (await readConfirmationRule(db, ask.companyId, ask.now.getTime())).freshMinutes : FRESH_MINUTES_DEFAULT;
  return { doc, agent, moment, base, forcedHours, reads, freshMinutes };
}

/** THE ONE RESOLVER, asked for one puller on one queue: the pull and the AI mode's judge both read this — never a copy of it. */
export async function resolveFor(tx: Tx, pick: PickAsk, ask: Pick<EnginePullAsk, 'companyId' | 'storeId' | 'userId' | 'country' | 'now'> & { pool?: PoolReading }, p: Prepared): Promise<{ resolved: Resolved; counted: Awaited<ReturnType<typeof countersOf>>; context: AgentContext }> {
  const counted = await countersOf(tx, { companyId: ask.companyId, storeId: ask.storeId, userId: ask.userId, now: ask.now, timezone: ask.country.timezone, runFromMs: p.agent.attendance.firstInAtMs });
  const queue = await queueOf(tx, pick, { ...p.reads, fresh: p.reads.fresh ? p.freshMinutes : undefined }, ask.pool);
  const runs = await runsOf(tx, p.doc, ask);
  const list = p.reads.list ? await listFactsOf(tx, { companyId: ask.companyId, storeId: ask.storeId, userId: ask.userId, now: ask.now }) : undefined;
  const context = contextOf(p.agent, p.moment, counted, p.forcedHours.size > 0, list);
  const team = p.reads.team ? await readTeam(tx, { companyId: ask.companyId, storeId: ask.storeId, now: ask.now, country: ask.country, document: p.doc, base: p.base, queue, runs, moment: p.moment }) : undefined;
  return { resolved: resolve({ document: p.doc, base: p.base, queue, runs, team }, context, p.moment), counted, context };
}

/**
 * How the engine deals to this puller now — or null: today's pull (the flow, the engine or the mode is not the one that deals by rules, nobody's rule reaches her,
 * or anything could not be read). The reads that need a transaction run INSIDE the pick, so the answer is one consistent look at the queue.
 */
export async function enginePickFor(ask: EnginePullAsk): Promise<CenterPick | null> {
  const prepared = await prepareEngine(ask);
  if (!prepared) return null;
  const { forcedHours } = prepared;

  return async (tx, pick) => {
    if (ask.told) ask.told.exhaustedAr = undefined;
    const { resolved, counted, context } = await resolveFor(tx, pick, { ...ask, pool: { winback: ask.winback, takesWinback: ask.puller.takesWinback } }, prepared);
    const applied = resolved.why.filter((w) => w.code === 'APPLIED').map((w) => w.ruleId);
    // A bucket whose quota is spent for her is passed over; every spent: nothing for her now.
    const winbackOpen = ask.winback !== null && ask.puller.takesWinback;
    const reachable = resolved.buckets.filter((b) => DEALT.includes(b) && (winbackOpen || !POOL_BUCKETS.includes(b)) && (b !== RETURNS || ask.winback?.returnsSplit === true));
    // «تأجيل السحب»: a bucket held for her is passed over, as one whose quota is spent. «تنبيه»: told to her alone, once a day.
    const held = heldBuckets(resolved.effects, counted.lastPullMs, ask.now.getTime());
    await carryNotices(tx, { companyId: ask.companyId, storeId: ask.storeId, userId: ask.userId, dayStart: counted.dayStart }, resolved.effects);
    const buckets = reachable.filter((b) => resolved.quotaLeft[b] !== 0 && !held.has(b));
    const walk: Walk = { tx, pick, ask, buckets: resolved.buckets, filters: resolved.filters, stacks: resolved.stack, feeds: activeFeeds(resolved.effects), pulled: counted.pulled, freshMinutes: prepared.freshMinutes };
    // «دورة بين المسارات»: the lanes of the strongest cycle, from where her day has got to, each a basket narrowed by the lane's own condition; no cycle = the baskets in order.
    const cycle = activeCycle(resolved.effects);
    const turns: { bucket: BucketKey; slot?: number; filter?: Selection }[] = cycle
      ? cycleOrder(cycle.slots.length, cyclePosition(counted.cycleMarks, cycle).slot).map((slot) => ({ bucket: cycle.slots[slot].bucket, slot, filter: cycle.slots[slot].filter }))
      : buckets.map((bucket) => ({ bucket }));
    const twins = twinsFollow(resolved.effects);
    for (const turn of turns) {
      if (!buckets.includes(turn.bucket)) continue;
      const lane = turn.filter ? { ...walk, filters: { ...walk.filters, [turn.bucket]: both(walk.filters[turn.bucket], turn.filter) } } : walk;
      const got = await dealBucket(lane, turn.bucket);
      if (!got) continue;
      const today = TODAY_BUCKET[got.bucket];
      const meta: Record<string, unknown> = { bucket: got.bucket, rules: applied, ...(cycle && turn.slot !== undefined ? { cycle: { rule: cycle.ruleId, slot: turn.slot } } : {}), ...(twins ? {} : { twins: false }) };
      return { id: got.id, step: got.step, forced: applied.length === 0 && today !== undefined && forcedHours.has(today), meta, ...(got.list ? { list: true } : {}) };
    }
    // Nothing dealt. If her quotas are what stopped her — a bucket closed for her has an order waiting — the door says so (RE2a3); an empty queue stays the plain «no orders».
    if (ask.told) {
      const spent = reachable.filter((b) => resolved.quotaLeft[b] === 0);
      let waiting = false;
      for (const bucket of spent) if (!waiting && (await dealBucket(walk, bucket, true))) waiting = true;
      if (waiting) ask.told.exhaustedAr = exhaustedSentence(spent.map((b) => spentPeriods(resolved.caps[b], b, context)));
    }
    return null;
  };
}
