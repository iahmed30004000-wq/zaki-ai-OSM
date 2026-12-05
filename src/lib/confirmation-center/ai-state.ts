import type { Prisma } from '@prisma/client';
import { can } from '../authorization';
import { zonedParts } from '../business-calendar';
import { realStoresOnly } from '../test-store';
import { confirmationRuleOnce } from '../confirmation-rule-settings';
import {
  CLAIM_CAPS,
  OPEN_CONFIRMATION,
  capLoad,
  duePostponedWhere,
  mayBeHandedAnOrder,
  ownedCounts,
  readReturnsMode,
  readyToPullWhere,
  type QueueScope,
} from '../confirmation-queue';
import { NO_ANSWER_RESULTS } from '../confirmation-workflow';
import { db } from '../db';
import { confirmationRulesOnce, employeeNumbers } from '../employee-numbers';
import { resolveAudience } from '../notification-audience';
import { reservedWhere } from '../order-reservation';
import type { ReturnsMode } from '../no-answer-returns';
import { routingWhereForPuller } from '../routing-staff';
import { notOnAPrivateList } from '../winback-private-list';
import type { AiAgentState, AiEngineState, AiLimitState, AiOrderState } from './ai-limits';
import type { AiFacts, MintedKind } from './ai-payload';
import type { CenterAgent } from './conflicts';
import { readDeskAgents, type DeskCountry } from './desk-context';
import { readEngineForAi } from './rules-engine/ai-read';
import type { CenterSettings, PullBucket } from './settings-model';
import { centerAt, readStoreCenter } from './store-settings';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * WHAT THE AI MODE READS FROM THE DATABASE. READS ONLY — not one write in this file.
 *
 * Two readings:
 *   · THE STATE the limits are judged on (`ai-limits.ts`): who is on duty and in her hand, and per order of the queue what the rules need. The queue's buckets are
 *     the engine's own predicates — the ones the pull and the waiting number read — so an order the pull would not hand out is never a candidate.
 *   · THE FACTS the model reads beside it: counts. No select here asks for a customer's name, phone, address, city or anybody's note; the orders' history is
 *     counted by the customer's id and the phone never enters this process.
 *
 * The labels (an order's number, an agent's name) are for the screen only: `ai-payload.ts` is never handed them.
 * ═══════════════════════════════════════════════════════════════════════
 */

/**
 * IS THIS STORE IN AI MODE? Fails CLOSED: a value this build cannot read, a read that throws, or any other mode is «off», and then nothing below runs and no
 * model is called. Read fresh every time — a switch-off acts on the very next press.
 */
export async function readAiMode(companyId: string, storeId: string, nowMs: number): Promise<CenterSettings | null> {
  try {
    const stored = await readStoreCenter(db, companyId, storeId);
    if (stored.unreadable) return null;
    const settings = centerAt(stored.doc, nowMs).rule;
    return settings.mode === 'AI' ? settings : null;
  } catch (error) {
    console.warn('[confirmation/ai] the store’s mode could not be read — the rules keep distributing:', error instanceof Error ? error.name : 'unknown');
    return null;
  }
}

export interface AiAsk {
  companyId: string;
  storeId: string;
  country: DeskCountry & { weekendDays?: number[] | null };
  now: Date;
  settings: CenterSettings;
}

const calendarOf = (country: AiAsk['country']) => ({
  workHoursStart: country.workHoursStart as string,
  workHoursEnd: country.workHoursEnd as string,
  weekendDays: country.weekendDays ?? [],
  timezone: country.timezone,
});

const DAY_MS = 86_400_000;

const dayOf = (at: Date, timezone: string): number => {
  const p = zonedParts(at, timezone);
  return Date.UTC(p.year, p.month - 1, p.day) / DAY_MS;
};

export const minuteOf = (at: Date, timezone: string): number => {
  const p = zonedParts(at, timezone);
  return p.hour * 60 + p.minute;
};

export const sameStoreDay = (a: Date, b: Date, timezone: string): boolean => dayOf(a, timezone) === dayOf(b, timezone);

/**
 * Those of the desk who pressed «بداية الدوام» today, in the store's day, and have not ended it since — the pull's own reading of «on duty»
 * (`center-pull.ts`, which does not export it). In the desk's turn order.
 */
async function checkedInToday(desk: readonly CenterAgent[], companyId: string, timezone: string, now: Date): Promise<CenterAgent[]> {
  if (desk.length === 0) return [];
  const marks = await db.attendanceMark.findMany({
    where: { companyId, userId: { in: desk.map((a) => a.id) }, kind: { in: ['CHECK_IN', 'CHECK_OUT'] }, at: { gte: new Date(now.getTime() - 26 * 3_600_000), lte: now } },
    orderBy: { at: 'asc' },
    select: { userId: true, kind: true, at: true },
  });
  const last = new Map<string, string>();
  for (const mark of marks) if (sameStoreDay(mark.at, now, timezone)) last.set(mark.userId, mark.kind);
  return desk.filter((a) => last.get(a.id) === 'CHECK_IN');
}

/** How far back an applied suggestion can still be sitting in a hand. */
const GIVEN_WINDOW_MS = 2 * DAY_MS;

/** Who holds, still open, an order other than a new one that an applied suggestion gave her. */
async function givenOtherThanNew(scope: QueueScope, agentIds: string[], now: Date): Promise<Set<string>> {
  const given = await db.aiDistributionDecision.findMany({
    where: { companyId: scope.companyId, storeId: scope.storeId, status: 'APPLIED', bucket: { not: 'NEW' }, agentId: { in: agentIds }, decidedAt: { gte: new Date(now.getTime() - GIVEN_WINDOW_MS) } },
    select: { orderId: true, agentId: true },
    take: 500,
  });
  if (given.length === 0) return new Set();
  const held = await db.order.findMany({
    where: { ...scope, id: { in: given.flatMap((g) => (g.orderId ? [g.orderId] : [])) }, confirmationStatus: { in: OPEN_CONFIRMATION }, claimedById: { in: agentIds } },
    select: { id: true, claimedById: true },
  });
  const holder = new Map(held.map((o) => [o.id, o.claimedById]));
  return new Set(given.filter((g) => g.orderId && g.agentId && holder.get(g.orderId) === g.agentId).map((g) => g.agentId as string));
}

export interface AiDeskReading {
  agents: AiAgentState[];
  minute: number;
}

/**
 * WHO IS ON DUTY NOW, in turn order, with her hand. Her hand limit is the smaller of the rule's for HER (the owner's special rules included) and the store's own
 * number where the centre saved one — held here even where the pull's own hand limit is not switched on: the AI never fills a hand past it.
 */
export async function readAiDesk(ask: AiAsk): Promise<AiDeskReading> {
  const { companyId, storeId, country, now } = ask;
  const scope = { companyId, storeId };
  const desk = await readDeskAgents(companyId, storeId, country);
  const onDuty = await checkedInToday(desk, companyId, country.timezone, now);
  const minute = minuteOf(now, country.timezone);
  if (onDuty.length === 0) return { agents: [], minute };

  const workers = new Set(
    (await resolveAudience({ companyId, storeId, audience: { permission: 'confirmation.work' } }))
      .filter((u) => mayBeHandedAnOrder((key) => can(u, key)))
      .map((u) => u.id)
  );
  const rule = await confirmationRuleOnce(db, companyId, now.getTime())();
  const rules = confirmationRulesOnce(db, companyId, now.getTime());
  const given = await givenOtherThanNew(scope, onDuty.map((a) => a.id), now);

  const agents: AiAgentState[] = [];
  for (const agent of onDuty) {
    const counts = await ownedCounts(db, scope, agent.id, now);
    const mine = await employeeNumbers(db, companyId, now.getTime(), rule, { userId: agent.id, storeId, timezone: country.timezone, rules });
    agents.push({
      ...agent,
      mayWork: workers.has(agent.id),
      load: capLoad(counts),
      withoutAttempt: counts.withoutAttempt,
      handLimit: Math.min(mine.hand.value, ask.settings.numbers?.hand ?? CLAIM_CAPS.total, CLAIM_CAPS.total),
      givenOtherThanNew: given.has(agent.id),
    });
  }
  return { agents, minute };
}

/** How many of each bucket one ask looks at, oldest first. */
export const AI_BATCH: Readonly<Record<Exclude<PullBucket, 'WINBACK' | 'NO_ANSWER_EARLY'>, number>> = { NEW: 15, DEFERRED_DUE: 8, NO_ANSWER_DUE: 12 };

const ORDER_SELECT = { id: true, orderNumber: true, customerId: true, productId: true, createdAt: true } as const;
export type AiOrderRow = Prisma.OrderGetPayload<{ select: typeof ORDER_SELECT }>;
export type AiQueueRow = AiOrderRow & { bucket: PullBucket };

/** The engine's predicate of each bucket, the waiting number's own. «الاسترجاع» has no shared queue before its stage: nothing is a candidate in it. */
function bucketWhere(scope: QueueScope, bucket: Exclude<PullBucket, 'WINBACK' | 'NO_ANSWER_EARLY'>, now: Date, returns: ReturnsMode | null): Prisma.OrderWhereInput {
  if (bucket === 'DEFERRED_DUE') return duePostponedWhere(scope, now, returns) as Prisma.OrderWhereInput;
  return { ...readyToPullWhere(scope, undefined, now, returns), contactAttempts: bucket === 'NEW' ? { none: {} } : { some: {} } } as Prisma.OrderWhereInput;
}

/** The waiting orders of the queue now — all of them up to the batch, or (`onlyId`) the one a person is about to hand over, if the queue still has it. */
export async function readAiQueue(ask: AiAsk, onlyId?: string): Promise<AiQueueRow[]> {
  const scope = { companyId: ask.companyId, storeId: ask.storeId };
  const returns = await readReturnsMode(db, ask.companyId, { now: ask.now, calendar: () => calendarOf(ask.country) });
  const out: AiQueueRow[] = [];
  for (const bucket of ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE'] as const) {
    const where = bucketWhere(scope, bucket, ask.now, returns);
    const rows = await db.order.findMany({
      where: onlyId ? { AND: [{ id: onlyId }, where] } : where,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: onlyId ? 1 : AI_BATCH[bucket],
      select: ORDER_SELECT,
    });
    for (const row of rows) if (!out.some((o) => o.id === row.id)) out.push({ ...row, bucket });
  }
  return out;
}

/** What the limits need about each of these orders: its «لا رد» presses, and who may not get it. */
export async function readAiOrderStates(ask: AiAsk, rows: readonly AiQueueRow[], agents: readonly AiAgentState[]): Promise<AiOrderState[]> {
  if (rows.length === 0) return [];
  const { companyId, storeId, now } = ask;
  const scope = { companyId, storeId };
  const ids = rows.map((r) => r.id);

  const [presses, held, colleagues] = await Promise.all([
    db.orderContactAttempt.findMany({
      where: { companyId, orderId: { in: ids }, result: { in: [...NO_ANSWER_RESULTS] } },
      orderBy: { createdAt: 'asc' },
      select: { orderId: true, employeeId: true, createdAt: true },
    }),
    db.order.findMany({ where: { ...scope, id: { in: ids }, ...reservedWhere(now) }, select: { id: true, assignedToId: true } }),
    db.order.findMany({
      where: { ...scope, customerId: { in: [...new Set(rows.map((r) => r.customerId))] }, claimedById: { not: null }, confirmationStatus: { in: OPEN_CONFIRMATION }, ...notOnAPrivateList },
      select: { customerId: true, claimedById: true },
    }),
  ]);

  // «هالطلبات بس لهالموظفات»: the pull's own filter of each agent, asked of these orders.
  const routedAway = new Map<string, Set<string>>();
  for (const agent of agents) {
    const routing = await routingWhereForPuller({ scope, userId: agent.id, cal: calendarOf(ask.country), now });
    if (!routing) continue;
    const may = new Set((await db.order.findMany({ where: { AND: [{ ...scope, id: { in: ids } }, routing] }, select: { id: true } })).map((o) => o.id));
    routedAway.set(agent.id, new Set(ids.filter((id) => !may.has(id))));
  }
  const heldFor = new Map(held.map((o) => [o.id, o.assignedToId]));

  return rows.map((row) => {
    const mine = presses.filter((p) => p.orderId === row.id);
    const first = mine[0];
    const last = mine[mine.length - 1];
    const blockedFor = new Map<string, 'ROUTED' | 'HELD_FOR_OTHER' | 'CUSTOMER_WITH_COLLEAGUE'>();
    for (const agent of agents) {
      if (colleagues.some((c) => c.customerId === row.customerId && c.claimedById !== agent.id)) blockedFor.set(agent.id, 'CUSTOMER_WITH_COLLEAGUE');
      else if (heldFor.has(row.id) && heldFor.get(row.id) !== agent.id) blockedFor.set(agent.id, 'HELD_FOR_OTHER');
      else if (routedAway.get(agent.id)?.has(row.id)) blockedFor.set(agent.id, 'ROUTED');
    }
    return {
      orderId: row.id,
      bucket: row.bucket,
      noAnswerCount: mine.length,
      firstNoAnswerBy: first?.employeeId ?? null,
      daysSinceFirstNoAnswer: first ? dayOf(now, ask.country.timezone) - dayOf(first.createdAt, ask.country.timezone) : null,
      minutesSinceLastNoAnswer: last ? Math.floor((now.getTime() - last.createdAt.getTime()) / 60_000) : null,
      blockedFor,
      // No shared winback queue before stage 6: no order here is a winback offer, so the judge refuses every discount.
      winbackOffers: null,
      customerKey: row.customerId,
    };
  });
}

/**
 * THE RULES ENGINE'S WORD (RE2a3): while the engine is ON for the store, what the pull's own resolver says of every agent on duty and the queue's orders as the rules read
 * them — so a suggestion the judge accepts is one the pull would give. Null when it is off: the state, and the judge, are today's.
 */
export async function readAiEngine(ask: AiAsk, desk: AiDeskReading, queue: readonly AiQueueRow[]): Promise<AiEngineState | null> {
  const scope = { companyId: ask.companyId, storeId: ask.storeId };
  return readEngineForAi(ask, desk.agents, queue, {
    returns: () => readReturnsMode(db, ask.companyId, { now: ask.now, calendar: () => calendarOf(ask.country) }),
    routing: (userId) => routingWhereForPuller({ scope, userId, cal: calendarOf(ask.country), now: ask.now }),
  });
}

export function limitStateOf(ask: AiAsk, desk: AiDeskReading, orders: AiOrderState[], engine: AiEngineState | null = null): AiLimitState {
  return {
    ...(engine ? { engine } : {}),
    settings: { pullOrder: ask.settings.pullOrder, forced: ask.settings.forced, noAnswerPlan: ask.settings.noAnswerPlan },
    agents: desk.agents,
    orders,
    minute: desk.minute,
    caps: { withoutAttempt: CLAIM_CAPS.withoutAttempt, total: CLAIM_CAPS.total },
  };
}

/* ─────────────────────────── the facts beside the state ─────────────────────────── */

const WINDOW_DAYS = 30;
const CALL_WINDOW_DAYS = 14;
const WINBACK_WINDOW_DAYS = 60;
const MAX_LINES = 5000;
/** A call that reached a person. */
const ANSWERED: readonly string[] = ['ANSWERED', 'CALLBACK_REQUESTED', 'CONFIRMED', 'REJECTED'];
const RETURNED: readonly string[] = ['RETURNED', 'RETURN_REQUESTED', 'FAILED_DELIVERY'];

export async function readAiFacts(ask: AiAsk, rows: readonly AiQueueRow[], agents: readonly AiAgentState[]): Promise<AiFacts> {
  const { companyId, storeId, now, country } = ask;
  const scope = { companyId, storeId };
  const since = (days: number) => new Date(now.getTime() - days * DAY_MS);
  const customerIds = [...new Set(rows.map((r) => r.customerId))];
  const agentIds = agents.map((a) => a.id);
  const productIds = [...new Set(rows.map((r) => r.productId))];

  const [history, confirmed, refused, calls, lost, winbacks] = await Promise.all([
    db.order.groupBy({
      by: ['customerId', 'shippingStatus'],
      where: { companyId, ...realStoresOnly(), customerId: { in: customerIds }, shippingStatus: { in: ['DELIVERED', ...RETURNED] } },
      _count: { _all: true },
    }),
    db.order.groupBy({
      by: ['confirmedById', 'productId'],
      where: { ...scope, confirmedById: { in: agentIds }, productId: { in: productIds }, confirmedAt: { gte: since(WINDOW_DAYS) } },
      _count: { _all: true },
    }),
    db.order.groupBy({
      by: ['currentOwnerId', 'productId'],
      where: { ...scope, currentOwnerId: { in: agentIds }, productId: { in: productIds }, confirmationStatus: 'REJECTED', updatedAt: { gte: since(WINDOW_DAYS) } },
      _count: { _all: true },
    }),
    db.orderContactAttempt.findMany({
      where: { companyId, createdAt: { gte: since(CALL_WINDOW_DAYS) }, result: { in: [...ANSWERED, ...NO_ANSWER_RESULTS] }, order: { storeId } },
      orderBy: { createdAt: 'desc' },
      take: MAX_LINES,
      select: { createdAt: true, result: true },
    }),
    db.order.groupBy({
      by: ['rejectionReason'],
      where: { ...scope, confirmationStatus: { in: ['REJECTED', 'CANCELLED'] }, updatedAt: { gte: since(WINDOW_DAYS) } },
      _count: { _all: true },
    }),
    db.order.findMany({
      where: { ...scope, replacesOrderId: { not: null }, createdAt: { gte: since(WINBACK_WINDOW_DAYS) } },
      orderBy: { createdAt: 'desc' },
      take: MAX_LINES,
      select: { confirmationStatus: true, replaces: { select: { rejectionReason: true } } },
    }),
  ]);

  const orders: AiFacts['orders'] = new Map(
    rows.map((row) => {
      const theirs = history.filter((h) => h.customerId === row.customerId);
      const sum = (keep: (status: string) => boolean) => theirs.filter((h) => keep(h.shippingStatus)).reduce((n, h) => n + h._count._all, 0);
      return [
        row.id,
        {
          productId: row.productId,
          ageHours: Math.floor((now.getTime() - row.createdAt.getTime()) / 3_600_000),
          customerDelivered: sum((s) => s === 'DELIVERED'),
          customerReturned: sum((s) => RETURNED.includes(s)),
          cancelReason: null,
        },
      ];
    })
  );

  const agentProduct = new Map<string, { agentId: string; productId: string; confirmed: number; refused: number }>();
  const slot = (agentId: string, productId: string) => {
    const key = `${agentId}|${productId}`;
    let held = agentProduct.get(key);
    if (!held) agentProduct.set(key, (held = { agentId, productId, confirmed: 0, refused: 0 }));
    return held;
  };
  for (const r of confirmed) if (r.confirmedById) slot(r.confirmedById, r.productId).confirmed += r._count._all;
  for (const r of refused) if (r.currentOwnerId) slot(r.currentOwnerId, r.productId).refused += r._count._all;

  const hours = new Map<number, { hour: number; calls: number; answered: number }>();
  for (const call of calls) {
    const hour = zonedParts(call.createdAt, country.timezone).hour;
    const held = hours.get(hour) ?? { hour, calls: 0, answered: 0 };
    held.calls += 1;
    if (ANSWERED.includes(call.result)) held.answered += 1;
    hours.set(hour, held);
  }

  return {
    orders,
    agentProduct: [...agentProduct.values()],
    answerByHour: [...hours.values()].sort((a, b) => a.hour - b.hour),
    cancelReasons: lost.map((r) => ({ reason: r.rejectionReason, count: r._count._all })),
    winbackResults: winbacks.map((w) => ({ reason: w.replaces?.rejectionReason ?? null, offered: 1, confirmed: w.confirmationStatus === 'CONFIRMED' ? 1 : 0 })),
  };
}

/** What the ids of a request stand for, for the words the SCREEN reads. Never handed to the payload. */
export async function readAiLabels(
  rows: readonly AiQueueRow[],
  agents: readonly AiAgentState[],
  companyId: string
): Promise<(kind: MintedKind, realId: string) => string | null> {
  const productIds = [...new Set(rows.map((r) => r.productId))];
  const products = productIds.length ? await db.product.findMany({ where: { companyId, id: { in: productIds } }, select: { id: true, name: true } }) : [];
  const names: Record<MintedKind, Map<string, string>> = {
    o: new Map(rows.map((r) => [r.id, r.orderNumber])),
    a: new Map(agents.map((a) => [a.id, a.name])),
    p: new Map(products.map((p) => [p.id, p.name])),
    f: new Map(),
  };
  return (kind, id) => names[kind].get(id) ?? null;
}
