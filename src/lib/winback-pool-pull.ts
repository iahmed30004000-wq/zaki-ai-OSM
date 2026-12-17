import type { Prisma } from '@prisma/client';
import { db } from './db';
import { LOST_STATUSES } from './winback';
import { AUTO_DROP_GRACE_DAYS } from './winback-auto-drop';
import { customersWithALiveOrder } from './winback-bulk';
import { customerWinbackVerdicts } from './winback-customer';
import { winbackPolicy } from './winback-policy';
import { priceWinbackBeforeDeal } from './winback-price-at-pick';
import { winbackOnHerListWhere, winbackPoolWhere, winbackReturnedWhere } from './winback-private-list';
import { winbackReadyWhere } from './confirmation-queue';
import { NO_ANSWER_RESULTS } from './confirmation-workflow';
import type { ReturnsMode } from './no-answer-returns';
import { winbackRule } from './winback-rule';
import { notFromReturnedParcelWhere, returnedFromCourierWhere } from './returns-from-courier';
import { notHeldForOthersWhere } from './order-reservation';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE WIN-BACK BUCKET, AS THE PULL READS IT (RE2b; the owner's «one screen», 2/12). Server only.
 *
 * WHAT IS PULLED, in this order: 1. HER OWN LIST (`winbackOnHerListWhere`) · 2. A WIN-BACK THAT CAME BACK — a «لا رد», an appointment, a release (`winbackReturnedWhere`) ·
 * 3. THE POOL (`winbackPoolWhere` — let go from a list or never handed, nobody's, NEW). WHEN each may be dealt is the queue's own «ready» (`winbackReadyWhere`). No other bucket and no other
 * door of the pull ever deals a win-back (`notAWinbackOrder`). ONE PER CUSTOMER: two of his in the window are offered as one. After she pulls it it is hers like any pulled
 * order — the hand limit, the twenty-minute return, the pace, the win-back card.
 *
 * NEW AND OLD (decision D7, no order column): classified at pull time from the CANCELLED source order's loss date. «جديد» = lost no longer ago than the store's «after N
 * days» plus the auto-drop's grace plus one day of slack; «قديم» = older. One function (`newSince`) draws the line for the SQL predicate (a superset: a win-back order is
 * born after its source's loss, so «lost after the line» implies «created after the line») and for the exact in-memory check. Oldest loss first inside each.
 *
 * REFUSED AT PICK TIME, whatever the pool said when the row was written: a customer with a LIVE order of his own (`customersWithALiveOrder`, the very function the offer
 * uses, told to leave this win-back order out), a customer the verdict refuses (cancelled twice), and one closed for good (`winbackNeverAt`, in the predicate).
 *
 * NO CUSTOMER LEAVES THIS FILE: the window carries ids, times, counts and the order's own value — never a name, phone or address.
 * ═══════════════════════════════════════════════════════════════════════
 */

const DAY_MS = 86_400_000;
/** How many pool rows are looked at to find the first that passes. */
export const WINBACK_WINDOW = 100;

export type WinbackKind = 'NEW' | 'OLD';

/** What the pull needs of the store, read BEFORE the transaction (a cached read away): the days after which a cancellation drops. */
export interface WinbackReading {
  afterDays: number;
  /**
   * The store's rules give the returns their own wait (`returnsAfterDays`, RET): the win-back buckets then keep only the rows that are NOT a returned parcel's, and the
   * RETURNS bucket deals those that are. Absent = one pool, as before; RETURNS deals nothing.
   */
  returnsSplit?: boolean;
  /** Set while the store's win-back rules act: the price is made here, once, before the order is dealt (`winback-price-at-pick.ts`). False = it is not dealt. */
  ready?: (tx: Tx, orderId: string) => Promise<boolean>;
  /** «The win-back on the same card» is switched off (`winback-desk-settings.ts`): her own list is not dealt by this button, as before the feature. */
  noList?: boolean;
  /** The store's saved «لا رد» plan, where there is one: of these rows, the ones it does not hold back from this puller (`center-pull.ts`). */
  planned?: (tx: Tx, orderIds: readonly string[], now: Date) => Promise<string[]>;
}

/** How many rows of one window are asked «can it be dealt?» before the bucket gives up for this pull. */
const READY_TRIES = 30;

/** Who is pulling and in what money — what the price at the pick needs. */
export interface PricingAsk {
  userId: string;
  minorUnit?: number;
  currencyCode?: string;
}

/**
 * The store's own «after N days» when its rules act; else the company rule's cooling days. With the rules acting, an order is dealt only priced (`ready`). With the feature
 * switched off (`deskOn` false) her list is left to its own screen and nothing is priced here.
 */
export async function winbackReadingOf(companyId: string, storeId: string, now: Date, pricing?: PricingAsk, deskOn = true): Promise<WinbackReading> {
  const policy = await winbackPolicy(db, companyId, storeId, now);
  const off = deskOn ? {} : { noList: true };
  const split = policy?.returnsAfterDays === undefined ? {} : { returnsSplit: true };
  if (!policy) return { afterDays: (await winbackRule(companyId)).coolingDays, ...off };
  if (!pricing || !deskOn) return { afterDays: policy.afterDays, ...split, ...off };
  const { userId, minorUnit, currencyCode } = pricing;
  return {
    afterDays: policy.afterDays,
    ...split,
    // The store's money unknown = nothing is dealt unpriced.
    ready: async (tx, orderId) => minorUnit !== undefined && !!currencyCode && priceWinbackBeforeDeal(tx, { companyId, storeId, userId, policy, minorUnit, currencyCode, now }, orderId),
  };
}

/** THE LINE between new and old: a source lost at or after it is «جديد». */
export const newSince = (now: Date, reading: WinbackReading): Date => new Date(now.getTime() - (reading.afterDays + AUTO_DROP_GRACE_DAYS + 1) * DAY_MS);

/** The exact in-memory check, from the loss date (unknown = old: nothing says it is recent). */
export const kindOf = (lostAt: Date | null, now: Date, reading: WinbackReading): WinbackKind => (lostAt && lostAt >= newSince(now, reading) ? 'NEW' : 'OLD');

type Tx = Prisma.TransactionClient;

export interface PoolAsk {
  scope: { companyId: string; storeId: string };
  now: Date;
  forUserId?: string;
  only?: Prisma.OrderWhereInput;
  /** «الطلب يرجع للطابور فوراً», when the caller read it on — the same readiness every order of the pool is held to. */
  returns?: ReturnsMode | null;
  /** `CAME_BACK`: only the rows of the RETURNS bucket (a returned parcel's replacement). Absent: the win-back buckets' rows (all of them unless the store split the returns). */
  parcel?: 'CAME_BACK';
  /** P3 — the feeds a rule (FEED) lets this girl be dealt from, in the order they are tried. Absent = all three in today's order. Only the pull's own dealing narrows it: the queue's numbers never do. */
  lanes?: readonly WinbackLane[];
}

/** Where a row comes from, and its turn: her list, then what came back, then the pool. */
export const WINBACK_LANES = ['LIST', 'RETURNED', 'POOL'] as const;
export type WinbackLane = (typeof WINBACK_LANES)[number];

export interface PoolRow {
  id: string;
  lane: WinbackLane;
  kind: WinbackKind;
  createdAt: Date;
  /** When the cancelled source was lost (or its return received); null when nothing says. */
  lostAt: Date | null;
  source: string | null;
  productId: string | null;
  offerId: string | null;
  regionId: string | null;
  rejectionReason: string | null;
  /** WHY THE ORIGINAL WAS LOST: the cancelled source's own reason (`replaces.rejectionReason`) — what a rule on `order.cancelReason` means in a win-back basket. `rejectionReason` above is the replacement's own. */
  lostReason: string | null;
  totalAmount: unknown;
  currency: string;
  channelKind: string | null;
}

const SELECT = {
  id: true, createdAt: true, customerId: true, replacesOrderId: true, source: true, productId: true, offerId: true, regionId: true, rejectionReason: true, totalAmount: true,
  currency: true, channel: { select: { kind: true } }, replaces: { select: { rejectionReason: true } },
} satisfies Prisma.OrderSelect;

/** When each cancelled source was lost: the latest «lost» line of its confirmation, or — a parcel that came back — its return receipt. Two flat reads. */
async function lossDates(tx: Tx, sourceIds: readonly string[]): Promise<Map<string, Date>> {
  const out = new Map<string, Date>();
  if (sourceIds.length === 0) return out;
  const [logs, receipts] = await Promise.all([
    tx.orderStatusLog.findMany({ where: { orderId: { in: [...sourceIds] }, statusType: 'CONFIRMATION', newValue: { in: [...LOST_STATUSES] } }, select: { orderId: true, createdAt: true } }),
    tx.returnReceipt.findMany({ where: { orderId: { in: [...sourceIds] } }, select: { orderId: true, inspectedAt: true } }),
  ]);
  for (const { orderId, at } of [...logs.map((l) => ({ orderId: l.orderId, at: l.createdAt })), ...receipts.map((r) => ({ orderId: r.orderId, at: r.inspectedAt }))]) {
    const held = out.get(orderId);
    if (!held || at > held) out.set(orderId, at);
  }
  return out;
}

/** One lane's rows. The routing filter and «held for a colleague» do not touch her own list: it is hers already. */
async function laneRows(tx: Tx, ask: PoolAsk, reading: WinbackReading, kind: WinbackKind | 'ANY', lane: WinbackLane) {
  if (lane === 'LIST' && (!ask.forUserId || reading.noList)) return [];
  const where: Prisma.OrderWhereInput[] = [
    lane === 'LIST' ? winbackOnHerListWhere(ask.scope, ask.forUserId!) : lane === 'RETURNED' ? winbackReturnedWhere(ask.scope) : winbackPoolWhere(ask.scope),
    winbackReadyWhere(ask.scope, ask.now, ask.returns),
    // A list row she already tried stays hers, as a held order does: outside «يرجع للطابور فوراً» the button never takes it again.
    ...(lane === 'LIST' && !ask.returns ? [{ contactAttempts: { none: { result: { in: [...NO_ANSWER_RESULTS] } } } }] : []),
    ...(lane !== 'LIST' && ask.forUserId ? [notHeldForOthersWhere(ask.forUserId, ask.now)] : []),
    // «new» is a superset in SQL; «old» is read from the window and told apart below.
    ...(kind === 'NEW' ? [{ createdAt: { gte: newSince(ask.now, reading) } }] : []),
    ...(lane !== 'LIST' && ask.only ? [ask.only] : []),
    // RET: the returns' own bucket takes a returned parcel's replacement; the win-back buckets leave them to it once the store split them.
    ...(ask.parcel === 'CAME_BACK' ? [returnedFromCourierWhere(ask.scope)] : reading.returnsSplit ? [notFromReturnedParcelWhere(ask.scope)] : []),
  ];
  const rows = await tx.order.findMany({ where: { AND: where }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: WINBACK_WINDOW, select: SELECT });
  return rows.map((row) => ({ ...row, lane }));
}

/**
 * THE WINDOW OF THE BUCKET for one kind (or all of it), refusals applied: her list, then what came back, then the pool — the oldest loss first inside each, one order per
 * customer. `ask.only` is the puller's routing filter, ANDed like in every bucket; a row held for a colleague is not hers. Reads only; the claim is the pull's.
 */
export async function winbackPoolWindow(tx: Tx, ask: PoolAsk, reading: WinbackReading, kind: WinbackKind | 'ANY'): Promise<PoolRow[]> {
  const rows = [];
  for (const lane of ask.lanes ?? WINBACK_LANES) rows.push(...(await laneRows(tx, ask, reading, kind, lane)));
  if (reading.planned && rows.length > 0) {
    const open = new Set(await reading.planned(tx, rows.map((r) => r.id), ask.now));
    rows.splice(0, rows.length, ...rows.filter((r) => open.has(r.id)));
  }
  if (rows.length === 0) return [];
  const lost = await lossDates(tx, rows.flatMap((r) => (r.replacesOrderId ? [r.replacesOrderId] : [])));
  const classified = rows.map((r) => {
    const lostAt = (r.replacesOrderId && lost.get(r.replacesOrderId)) || null;
    return { row: r, lostAt, kind: kindOf(lostAt, ask.now, reading) };
  });
  const wanted = classified.filter((c) => kind === 'ANY' || c.kind === kind);
  if (wanted.length === 0) return [];
  const customerIds = wanted.flatMap((c) => (c.row.customerId ? [c.row.customerId] : []));
  const [live, verdicts] = await Promise.all([
    customersWithALiveOrder(ask.scope, customerIds, wanted.map((c) => c.row.id)),
    customerWinbackVerdicts(tx, ask.scope, customerIds),
  ]);
  const offered = new Set<string>();
  return wanted
    .filter((c) => !c.row.customerId || (!live.has(c.row.customerId) && verdicts.get(c.row.customerId)?.eligible !== false))
    .sort((a, b) => laneTurn(a.row.lane, ask.lanes) - laneTurn(b.row.lane, ask.lanes) || (a.lostAt ?? a.row.createdAt).getTime() - (b.lostAt ?? b.row.createdAt).getTime() || (a.row.id < b.row.id ? -1 : 1))
    // ONE CUSTOMER, ONE WIN-BACK: the first of his in this order stands for him.
    .filter((c) => !c.row.customerId || (!offered.has(c.row.customerId) && !!offered.add(c.row.customerId)))
    .map(({ row, lostAt, kind: k }) => ({
      id: row.id, lane: row.lane, kind: k, createdAt: row.createdAt, lostAt, source: row.source, productId: row.productId, offerId: row.offerId, regionId: row.regionId,
      rejectionReason: row.rejectionReason, lostReason: row.replaces?.rejectionReason ?? null, totalAmount: row.totalAmount, currency: row.currency, channelKind: row.channel?.kind ?? null,
    }));
}

export const laneTurn = (lane: WinbackLane, order: readonly WinbackLane[] = WINBACK_LANES): number => order.indexOf(lane);

/** The first of these that may be dealt: priced when the rules act (`reading.ready`). */
export async function firstReady<T extends { id: string }>(tx: Tx, reading: WinbackReading, rows: readonly T[]): Promise<T | null> {
  if (!reading.ready) return rows[0] ?? null;
  for (const row of rows.slice(0, READY_TRIES)) if (await reading.ready(tx, row.id)) return row;
  return null;
}

/** The first win-back order she may take now — or null. */
export async function pickWinback(tx: Tx, ask: PoolAsk, reading: WinbackReading, kind: WinbackKind | 'ANY'): Promise<PoolRow | null> {
  return firstReady(tx, reading, await winbackPoolWindow(tx, ask, reading, kind));
}
