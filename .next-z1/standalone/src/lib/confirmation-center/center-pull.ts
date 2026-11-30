import { zonedParts } from '../business-calendar';
import { duePostponedWhere, pickPromiseArrived, pickRetryWithDue, readyToPullWhere, type CenterPick, type PullStep } from '../confirmation-queue';
import { db } from '../db';
import type { CenterAgent } from './conflicts';
import { readDeskAgents, type DeskCountry } from './desk-context';
import { agentFlowOn } from './agent-flow';
import { firstDueFor, type PlanOrder } from './no-answer-plan/plan-pull';
import { decidePull, type PullDecision } from './pull-decision';
import { PULL_BUCKETS, type NoAnswerPlan, type PullBucket } from './settings-model';
import { centerAt, readStoreCenter, type CenterDocument } from './store-settings';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE PULL'S SIDE OF A STORE'S CENTRE SETTINGS (stage 2). Server only: the engine's file reaches client components, so it is handed a function.
 *
 * A STORE THAT SAVED NO PULL ORDER AND NO FORCED HOUR IS UNTOUCHED: the answer is null, the engine runs today's order, and nothing beyond the settings row is
 * read. The same null answers a value this build cannot read, the manual mode (its doors are the distribution screen's, stage 4), the agents' flow being off in the store, and
 * any failure — the pull is never lost to the centre.
 *
 * THE BUCKETS ARE THE ENGINE'S OWN PREDICATES, the ones the waiting number counts: «الجديد» (never rung) · «المؤجل المستحق» (the customer's promise, then a due
 * postponement) · «لا رد المستحق» (the retry whose due came, then the rest that were rung). The first three together are the whole pool, so no order is stranded
 * by any order of them. «الاسترجاع» deals nothing here: its lists are outside the shared queue until stage 6.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** How long a store's saved settings are re-used, like the desk's other switches: a save reaches every pull within this. */
const CACHE_MS = 30_000;
const cache = new Map<string, { at: number; doc: CenterDocument | null }>();

async function storedDocument(companyId: string, storeId: string, nowMs: number): Promise<CenterDocument | null> {
  const key = `${companyId}:${storeId}`;
  const held = cache.get(key);
  if (held && nowMs - held.at < CACHE_MS && nowMs >= held.at) return held.doc;
  // An unreadable value has no document: today's pull.
  const { doc } = await readStoreCenter(db, companyId, storeId);
  cache.set(key, { at: nowMs, doc });
  return doc;
}

/** Those of the desk who pressed «بداية الدوام» today, in the store's day, and have not ended it since. In the desk's turn order. */
async function checkedInToday(desk: readonly CenterAgent[], companyId: string, timezone: string, now: Date): Promise<CenterAgent[]> {
  if (desk.length === 0) return [];
  const marks = await db.attendanceMark.findMany({
    // A local day is never longer than this; the exact day is asked below.
    where: { companyId, userId: { in: desk.map((a) => a.id) }, kind: { in: ['CHECK_IN', 'CHECK_OUT'] }, at: { gte: new Date(now.getTime() - 26 * 3_600_000), lte: now } },
    orderBy: { at: 'asc' },
    select: { userId: true, kind: true, at: true },
  });
  const day = (at: Date) => {
    const p = zonedParts(at, timezone);
    return `${p.year}-${p.month}-${p.day}`;
  };
  const today = day(now);
  const last = new Map<string, string>();
  for (const mark of marks) if (day(mark.at) === today) last.set(mark.userId, mark.kind);
  return desk.filter((a) => last.get(a.id) === 'CHECK_IN');
}

export interface CenterAsk {
  companyId: string;
  storeId: string;
  userId: string;
  country: DeskCountry;
  now: Date;
}

/** How this store deals to this puller now — or null: today's pull. */
export async function centerPickFor(ask: CenterAsk): Promise<CenterPick | null> {
  try {
    const settings = centerAt(await storedDocument(ask.companyId, ask.storeId, ask.now.getTime()), ask.now.getTime()).rule;
    // Only the manual mode deals by its own doors (the distribution screen's); the rules and the AI mode both pull by the saved rules.
    if (settings.mode === 'MANUAL') return null;
    const plan = settings.noAnswerPlan;
    if (settings.pullOrder === null && settings.forced.noAnswer === null && settings.forced.winback === null && plan === null) return null;
    // FLOW OFF = TODAY: while the agents' new flow is off in this store, no saved setting (order, forced hour, plan, mode) has any effect on a pull.
    if (!(await agentFlowOn(ask.companyId, ask.storeId))) return null;
    const desk = await readDeskAgents(ask.companyId, ask.storeId, ask.country);
    const onDuty = await checkedInToday(desk, ask.companyId, ask.country.timezone, ask.now);
    // Somebody who may pull and is not of the desk (full access) has no seat: no turn, no winback.
    const puller = desk.find((a) => a.id === ask.userId) ?? { id: ask.userId, name: '', workFrom: 0, workTo: 24 * 60, takesWinback: false, noAnswerHour: null, winbackHour: null };
    const local = zonedParts(ask.now, ask.country.timezone);
    const decision =
      decidePull(settings, { onDuty, puller, minute: local.hour * 60 + local.minute }) ??
      (plan ? { choices: PULL_BUCKETS.map((bucket) => ({ bucket, reason: 'PULL_ORDER' as const })), forced: [], newAhead: null } : null);
    if (!decision) return null;
    const byPlan = plan ? planBucket(plan, { desk, onDuty, puller, timezone: ask.country.timezone }) : undefined;
    return pickByDecision(decision, byPlan);
  } catch (error) {
    // The class of the failure only: nothing of a person or an order reaches the log.
    console.warn('[confirmation/pull] the store’s own order could not be read — dealing by the usual order:', error instanceof Error ? error.name : 'unknown');
    return null;
  }
}

type Ask = Parameters<CenterPick>[1];
type Dealt = { id: string; step: PullStep } | null;

const BUCKET: Record<PullBucket, (tx: Parameters<CenterPick>[0], ask: Ask) => Promise<Dealt>> = {
  NEW: async (tx, ask) => {
    const where = { ...readyToPullWhere(ask.scope, ask.forUserId, ask.now, ask.returns), contactAttempts: { none: {} } };
    return dealt('NEW', await firstOf(tx, ask, where, [{ createdAt: 'asc' }], ask.boost?.NEW));
  },
  DEFERRED_DUE: async (tx, ask) => {
    if (ask.returns?.cadence) {
      const promised = await pickPromiseArrived(tx, ask.scope, ask.now, ask.forUserId, ask.returns, ask.only);
      if (promised) return { id: promised, step: 'PROMISE' };
    }
    const where = duePostponedWhere(ask.scope, ask.now, ask.returns);
    return dealt('POSTPONED_DUE', await firstOf(tx, ask, where, [{ postponedUntil: 'asc' }, { nextFollowUpAt: 'asc' }], ask.boost?.ANY));
  },
  NO_ANSWER_DUE: async (tx, ask) => {
    if (ask.returns?.cadence) {
      const boosted = ask.boost?.RETRY ? await pickRetryWithDue(tx, ask.scope, ask.now, ask.forUserId, ask.returns, ask.boost.RETRY, ask.only) : null;
      const retry = boosted ?? (await pickRetryWithDue(tx, ask.scope, ask.now, ask.forUserId, ask.returns, undefined, ask.only));
      if (retry) return { id: retry.id, step: 'RETRY_DUE' };
    }
    const where = { ...readyToPullWhere(ask.scope, ask.forUserId, ask.now, ask.returns), contactAttempts: { some: {} } };
    return dealt('OLDEST', await firstOf(tx, ask, where, [{ createdAt: 'asc' }]));
  },
  WINBACK: async () => null,
};

const dealt = (step: PullStep, id: string | null): Dealt => (id === null ? null : { id, step });

/** The first of a bucket under the puller's routing filter — «هالطلبات أول» of the owner's rules ahead inside the bucket, as the usual order does inside its tiers. */
async function firstOf(
  tx: Parameters<CenterPick>[0],
  ask: Ask,
  where: NonNullable<Parameters<typeof db.order.findFirst>[0]>['where'] & object,
  orderBy: NonNullable<Parameters<typeof db.order.findFirst>[0]>['orderBy'],
  boosted?: Ask['only']
): Promise<string | null> {
  const find = async (filters: object[]) =>
    (await tx.order.findFirst({ where: filters.length === 1 ? filters[0] : { AND: filters }, orderBy, select: { id: true } }))?.id ?? null;
  const base = [where, ...(ask.only ? [ask.only] : [])];
  return (boosted ? await find([where, boosted, ...(ask.only ? [ask.only] : [])]) : null) ?? find(base);
}

/** How many of the oldest rung orders the plan looks at to find the one that is due and hers. */
const PLAN_WINDOW = 60;

type Bucket = (typeof BUCKET)[PullBucket];

/**
 * «لا رد المستحق» UNDER THE SAVED PLAN: the same pool as the usual bucket (the engine's own readiness predicate, orders already rung), but an order is dealt only when
 * the plan says its next attempt is due and it is this puller's (`no-answer-plan/`). The history is read from the lines the order already has.
 */
function planBucket(plan: NoAnswerPlan, ctx: { desk: readonly CenterAgent[]; onDuty: readonly CenterAgent[]; puller: CenterAgent; timezone: string }): Bucket {
  const world = { timezone: ctx.timezone, desk: ctx.desk, onDuty: ctx.onDuty };
  const known = new Map(ctx.desk.map((a) => [a.id, a]));
  const deskOf = (id: string): CenterAgent => known.get(id) ?? { id, name: '', workFrom: 0, workTo: 24 * 60, takesWinback: false, noAnswerHour: null, winbackHour: null };
  return async (tx, ask) => {
    const where = { ...readyToPullWhere(ask.scope, ask.forUserId, ask.now, ask.returns), contactAttempts: { some: {} } };
    const rows = await tx.order.findMany({
      where: ask.only ? { AND: [where, ask.only] } : where,
      orderBy: [{ createdAt: 'asc' }],
      take: PLAN_WINDOW,
      select: { id: true, contactAttempts: { orderBy: { createdAt: 'asc' }, select: { createdAt: true, result: true, employeeId: true } } },
    });
    const orders: PlanOrder[] = rows.map((r) => ({ id: r.id, lines: r.contactAttempts }));
    const due = firstDueFor(orders, plan, world, ctx.puller.id, ask.now, deskOf);
    return due ? { id: due.id, step: 'RETRY_DUE' } : null;
  };
}

/** The buckets asked in the decision's order; the first that answers deals. `byPlan` replaces the no-answer bucket when the saved plan runs. */
export function pickByDecision(decision: PullDecision, byPlan?: Bucket): CenterPick {
  return async (tx, ask) => {
    for (const choice of decision.choices) {
      const got = await (choice.bucket === 'NO_ANSWER_DUE' && byPlan ? byPlan : BUCKET[choice.bucket])(tx, ask);
      if (got) return { ...got, forced: choice.reason === 'FORCED_HOUR' };
    }
    return null;
  };
}
