import { zonedParts } from '../business-calendar';
import { duePostponedWhere, earlyNoAnswerWhere, pickEarlyNoAnswer, pickPromiseArrived, pickRetryWithDue, readyToPullWhere, type CenterPick, type PullStep } from '../confirmation-queue';
import { db } from '../db';
import type { CenterAgent } from './conflicts';
import { readDeskAgents, type DeskCountry } from './desk-context';
import { agentFlowOn } from './agent-flow';
import { rulesEngineOn, winbackPullOn } from './rules-engine/engine-switch';
import { pickWinback, winbackReadingOf, type WinbackReading } from '../winback-pool-pull';
import { winbackBucketSettings } from './rules-engine/engine-switch';
import { winbackPaused } from '../winback-waiting';
import { enginePickFor, type PullTold } from './rules-engine/pull';
import { RULES_ENGINE_SETTINGS_KEY, engineAt, engineStoreOf } from './rules-engine/storage';
import { allDueFor, firstDueFor, planOf, type PlanOrder } from './no-answer-plan/plan-pull';
import { decidePull, type PullDecision } from './pull-decision';
import { PULL_BUCKETS, type NoAnswerPlan, type PullBucket } from './settings-model';
import { CONFIRMATION_CENTER_SETTINGS_KEY, centerAt, storeCenterOf, type CenterDocument } from './store-settings';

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
const cache = new Map<string, { at: number; doc: CenterDocument | null; engineHint: boolean; winbackHint: boolean }>();

/**
 * The store's saved centre document, and — from the SAME read of the company's settings — whether the rules engine looks switched on for it. The hint is only a hint,
 * cached like the document: it decides whether a store that saved nothing of the centre may still be reached by the engine; the authority is `rulesEngineOn`, uncached.
 */
async function storedDocument(companyId: string, storeId: string, nowMs: number): Promise<{ doc: CenterDocument | null; engineHint: boolean; winbackHint: boolean }> {
  const key = `${companyId}:${storeId}`;
  const held = cache.get(key);
  if (held && nowMs - held.at < CACHE_MS && nowMs >= held.at) return held;
  const company = await db.company.findUnique({ where: { id: companyId }, select: { settings: true } });
  let all: Record<string, unknown> = {};
  let unreadable = false;
  try {
    all = company?.settings ? JSON.parse(company.settings) : {};
  } catch {
    unreadable = true;
  }
  // An unreadable value has no document: today's pull.
  const doc = unreadable ? null : storeCenterOf(all[CONFIRMATION_CENTER_SETTINGS_KEY], storeId).doc;
  const engine = unreadable ? { doc: null, unreadable: true } : engineStoreOf(all[RULES_ENGINE_SETTINGS_KEY], storeId);
  const inForce = engine.unreadable ? null : engineAt(engine.doc, nowMs).inForce;
  const engineHint = inForce?.enabled === true;
  // The win-back pull's own switch, the same kind of hint: the authority is `winbackPullOn`, uncached.
  const winbackHint = inForce?.winback?.pull === true;
  const entry = { at: nowMs, doc, engineHint, winbackHint };
  cache.set(key, entry);
  return entry;
}

/** Those of the desk who pressed «بداية الدوام» today, in the store's day, and have not ended it since. In the desk's turn order. */
export async function checkedInToday(desk: readonly CenterAgent[], companyId: string, timezone: string, now: Date): Promise<CenterAgent[]> {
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

/**
 * THE STORE'S «DEFERRED COMES BACK» LEAD (`deferred.returnLeadDays`), read by the pull: the stored 0/1/2 days, or undefined — nothing saved — which leaves the constant
 * (`POSTPONE_LEAD_DAYS`) in force, byte for byte. The storage had no reader before; the screens' waiting counters still read the constant (BACKLOG_P2).
 */
async function storedLeadDays(ask: CenterAsk): Promise<number | undefined> {
  try {
    const stored = await storedDocument(ask.companyId, ask.storeId, ask.now.getTime());
    return centerAt(stored.doc, ask.now.getTime()).rule.deferred?.returnLeadDays;
  } catch {
    return undefined;
  }
}

/** How this store deals to this puller now — or null: today's pull. A saved `returnLeadDays` rides on the ask of every pick. */
export async function centerPickFor(ask: CenterAsk, told?: PullTold): Promise<CenterPick | null> {
  const pick = await dealerFor(ask, told);
  if (!pick) return null;
  const leadDays = await storedLeadDays(ask);
  return leadDays === undefined ? pick : (tx, got) => pick(tx, { ...got, leadDays: got.leadDays ?? leadDays });
}

async function dealerFor(ask: CenterAsk, told?: PullTold): Promise<CenterPick | null> {
  try {
    const stored = await storedDocument(ask.companyId, ask.storeId, ask.now.getTime());
    const saved = centerAt(stored.doc, ask.now.getTime()).rule;
    // Only the manual mode deals by its own doors (the distribution screen's); the rules and the AI mode both pull by the saved rules.
    if (saved.mode === 'MANUAL') return null;
    const plan = saved.noAnswerPlan;
    // THE RULES ENGINE (RE2a2): a store that saved nothing of the centre is today's pull unless the engine looks on for it (the cached hint above); OFF is exactly the lines below as they were.
    if (!stored.engineHint && !stored.winbackHint && saved.pullOrder === null && saved.forced.noAnswer === null && saved.forced.winback === null && plan === null) return null;
    // FLOW OFF = TODAY: while the agents' new flow is off in this store, no saved setting (order, forced hour, plan, mode) has any effect on a pull.
    if (!(await agentFlowOn(ask.companyId, ask.storeId))) return null;
    const desk = await readDeskAgents(ask.companyId, ask.storeId, ask.country);
    const onDuty = await checkedInToday(desk, ask.companyId, ask.country.timezone, ask.now);
    // Somebody who may pull and is not of the desk (full access) has no seat: no turn, no winback.
    const puller = desk.find((a) => a.id === ask.userId) ?? { id: ask.userId, name: '', workFrom: 0, workTo: 24 * 60, takesWinback: false, noAnswerHour: null, winbackHour: null };
    // The authority is uncached and fail-closed, like the flow: turning the engine OFF reaches the next pull.
    const engineOn = stored.engineHint && (await rulesEngineOn(ask.companyId, ask.storeId));
    // THE WIN-BACK PULL (RE2b): its own switch, uncached and fail-closed like the two above. ON, a store that saved no pull order deals the default four — NEW, DEFERRED_DUE,
    // NO_ANSWER_DUE, then WINBACK — so «the new queue is empty» reaches the pool; a saved order is the store's own and stays. OFF is the lines as they were.
    const winbackOn = stored.winbackHint && (await winbackPullOn(ask.companyId, ask.storeId));
    // «THE WIN-BACK ON THE SAME CARD» has its own switch and settings (`winback-desk-settings.ts`). AUTO-PAUSE: while truly-new orders waiting are above the store's number,
    // the bucket deals nothing; it comes back by itself. Switched off: no list of hers, no price made here, no pause — the bucket as it was before.
    const bucket = winbackOn ? await winbackBucketSettings(ask.companyId, ask.storeId) : null;
    const winback: WinbackReading | null = bucket && !(await winbackPaused(ask.companyId, ask.storeId, ask.now, undefined, bucket))
      ? await winbackReadingOf(ask.companyId, ask.storeId, ask.now, { userId: ask.userId, minorUnit: ask.country.minorUnit, currencyCode: ask.country.currencyCode }, bucket.deskOn)
      : null;
    const settings = winbackOn && saved.pullOrder === null ? { ...saved, pullOrder: [...PULL_BUCKETS] } : saved;
    const local = zonedParts(ask.now, ask.country.timezone);
    // The saved «لا رد» plan speaks on a win-back already rung exactly as on any rung order.
    const winbackNow = winback && plan ? { ...winback, planned: plannedGate(plan, { desk, onDuty, puller, timezone: ask.country.timezone }) } : winback;
    const byWinback = winbackNow ? winbackBucket(winbackNow) : undefined;
    const byPlan = plan ? planBucket(plan, { desk, onDuty, puller, timezone: ask.country.timezone }) : undefined;
    // The saved plan stays the authority on the held-back ones too: whose turn it is, and its own count of attempts (a finished plan is the door's to close).
    const byEarlyPlan = plan ? planEarlyBucket(plan, { desk, onDuty, puller, timezone: ask.country.timezone }) : undefined;
    // ON: the engine deals when a rule of it reaches her (the rules mode and the AI mode alike; never the manual one, which returned above); null (no layer, no rule for her) is today's pull below, unchanged.
    if (engineOn) {
      const dealt = await enginePickFor({
        companyId: ask.companyId, storeId: ask.storeId, userId: ask.userId, country: ask.country, now: ask.now, settings, onDuty, puller,
        today: (bucket) => (bucket === 'NO_ANSWER_DUE' && byPlan ? byPlan : bucket === 'NO_ANSWER_EARLY' && byEarlyPlan ? byEarlyPlan : BUCKET[bucket]), planEarly: plan ? planEarlyIds(plan, { desk, onDuty, puller, timezone: ask.country.timezone }) : undefined, planned: byPlan !== undefined, planDue: plan ? planDueIds(plan, { desk, onDuty, puller, timezone: ask.country.timezone }) : undefined, winback: winbackNow, told,
      });
      if (dealt) return dealt;
    }
    const decision =
      decidePull(settings, { onDuty, puller, minute: local.hour * 60 + local.minute }) ??
      (plan ? { choices: PULL_BUCKETS.map((bucket) => ({ bucket, reason: 'PULL_ORDER' as const })), forced: [], newAhead: null } : null);
    if (!decision) return null;
    return pickByDecision(decision, byPlan, byWinback, byEarlyPlan);
  } catch (error) {
    // The class of the failure only: nothing of a person or an order reaches the log.
    console.warn('[confirmation/pull] the store’s own order could not be read — dealing by the usual order:', error instanceof Error ? error.name : 'unknown');
    return null;
  }
}

type Ask = Parameters<CenterPick>[1];
type Dealt = { id: string; step: PullStep; list?: boolean } | null;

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
    const where = duePostponedWhere(ask.scope, ask.now, ask.returns, ask.leadDays);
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
  // «لا رد قبل موعده» (the optional item of the pull order, absent from today's): the held-back «لا رد» whose next due is nearest. Only under «نظام الجولات» (without it nothing waits).
  NO_ANSWER_EARLY: async (tx, ask) => dealt('RETRY_EARLY', await pickEarlyNoAnswer(tx, ask.scope, ask.now, ask.forUserId, ask.returns, ask.only)),
  // «الاسترجاع» deals nothing unless the store's win-back pull is on (`winbackBucket`, below): the pool is outside the shared queue.
  WINBACK: async () => null,
};

/** «الاسترجاع» WITH THE SWITCH ON: her own list, then a win-back that came back, then the oldest of the pool (new and old alike, oldest loss first), under the routing filter. */
function winbackBucket(reading: WinbackReading): Bucket {
  return async (tx, ask) => {
    const row = await pickWinback(tx, { scope: ask.scope, now: ask.now, forUserId: ask.forUserId, only: ask.only, returns: ask.returns }, reading, 'ANY');
    return row ? { id: row.id, step: row.kind === 'NEW' ? 'WINBACK_NEW' : 'WINBACK_OLD', ...(row.lane === 'LIST' ? { list: true } : {}) } : null;
  };
}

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
function planBucket(plan: NoAnswerPlan, ctx: PlanCtx): Bucket {
  const world = { timezone: ctx.timezone, desk: ctx.desk, onDuty: ctx.onDuty };
  const deskOf = deskLookup(ctx);
  return async (tx, ask) => {
    const orders = await planWindow(tx, ask, undefined);
    const due = firstDueFor(orders, plan, world, ctx.puller.id, ask.now, deskOf);
    return due ? { id: due.id, step: 'RETRY_DUE' } : null;
  };
}

interface PlanCtx {
  desk: readonly CenterAgent[];
  onDuty: readonly CenterAgent[];
  puller: CenterAgent;
  timezone: string;
}

const deskLookup = (ctx: PlanCtx) => {
  const known = new Map(ctx.desk.map((a) => [a.id, a]));
  return (id: string): CenterAgent => known.get(id) ?? { id, name: '', workFrom: 0, workTo: 24 * 60, takesWinback: false, noAnswerHour: null, winbackHour: null };
};

/**
 * «لا رد قبل موعده» UNDER THE SAVED PLAN: the held-back orders (the pull's own complement of «ready») for which the plan still has an attempt to make that is HERS (or anyone's) — never an order whose turn is a
 * colleague's, and never one whose plan is finished (the door closes it). The nearest of the plan's own dues first. `extra` narrows the window in SQL when the rules' filter is asked.
 */
async function earlyPlanned(tx: Parameters<CenterPick>[0], ask: Ask, extra: object | undefined, ctx: PlanCtx, plan: NoAnswerPlan): Promise<{ id: string; dueAtMs: number }[]> {
  const pool = earlyNoAnswerWhere(ask.scope, ask.forUserId, ask.now, ask.returns);
  if (!pool) return [];
  const rows = await tx.order.findMany({
    where: { AND: [pool, ...(ask.only ? [ask.only] : []), ...(extra ? [extra] : [])] },
    orderBy: [{ createdAt: 'asc' }],
    take: PLAN_WINDOW,
    select: { id: true, createdAt: true, contactAttempts: { orderBy: { createdAt: 'asc' }, select: { createdAt: true, result: true, employeeId: true } } },
  });
  const world = { timezone: ctx.timezone, desk: ctx.desk, onDuty: ctx.onDuty };
  const deskOf = deskLookup(ctx);
  const out: { id: string; dueAtMs: number; born: number }[] = [];
  for (const r of rows) {
    const planned = planOf({ id: r.id, lines: r.contactAttempts }, plan, world, deskOf);
    if (!planned || planned.next.kind !== 'ATTEMPT') continue;
    const { dueAt, agent, anyAgent } = planned.next;
    if (dueAt.getTime() <= ask.now.getTime()) continue;
    if (anyAgent || agent?.id === ctx.puller.id) out.push({ id: r.id, dueAtMs: dueAt.getTime(), born: r.createdAt.getTime() });
  }
  return out.sort((a, b) => a.dueAtMs - b.dueAtMs || a.born - b.born || (a.id < b.id ? -1 : 1)).map(({ id, dueAtMs }) => ({ id, dueAtMs }));
}

function planEarlyBucket(plan: NoAnswerPlan, ctx: PlanCtx): Bucket {
  return async (tx, ask) => {
    const [first] = await earlyPlanned(tx, ask, undefined, ctx, plan);
    return first ? { id: first.id, step: 'RETRY_EARLY' } : null;
  };
}

function planEarlyIds(plan: NoAnswerPlan, ctx: PlanCtx): (extra?: object) => (tx: Parameters<CenterPick>[0], ask: Ask) => Promise<{ id: string; dueAtMs: number }[]> {
  return (extra) => (tx, ask) => earlyPlanned(tx, ask, extra, ctx, plan);
}

/** The oldest rung orders of the pool (the engine's own readiness predicate), narrowed by `extra` when the rules' filter is asked on top, with the lines the plan reads. */
async function planWindow(tx: Parameters<CenterPick>[0], ask: Ask, extra: object | undefined): Promise<PlanOrder[]> {
  const where = { ...readyToPullWhere(ask.scope, ask.forUserId, ask.now, ask.returns), contactAttempts: { some: {} } };
  const rows = await tx.order.findMany({
    where: { AND: [where, ...(ask.only ? [ask.only] : []), ...(extra ? [extra] : [])] },
    orderBy: [{ createdAt: 'asc' }],
    take: PLAN_WINDOW,
    select: { id: true, contactAttempts: { orderBy: { createdAt: 'asc' }, select: { createdAt: true, result: true, employeeId: true } } },
  });
  return rows.map((r) => ({ id: r.id, lines: r.contactAttempts }));
}

/**
 * RE2a3 — THE PLAN STAYS THE AUTHORITY ON WHAT IS DUE AND WHOSE TURN IT IS; the engine's filter and ordering are applied ON TOP of it. This hands the engine every order
 * the plan says is due to this puller now (oldest first, within the plan's window, narrowed in SQL by `extra` when the rules' filter is asked), so the rules narrow and order
 * among them — and an order the plan does not call due is never among them.
 */
function planDueIds(plan: NoAnswerPlan, ctx: PlanCtx): (extra?: object) => (tx: Parameters<CenterPick>[0], ask: Ask) => Promise<string[]> {
  const world = { timezone: ctx.timezone, desk: ctx.desk, onDuty: ctx.onDuty };
  const deskOf = deskLookup(ctx);
  return (extra) => async (tx, ask) => allDueFor(await planWindow(tx, ask, extra), plan, world, ctx.puller.id, ask.now, deskOf).map((o) => o.id);
}

/** Of these win-backs, those the saved plan does not hold back: one never rung, or one whose next attempt it says is due and is this puller's. */
function plannedGate(plan: NoAnswerPlan, ctx: PlanCtx): NonNullable<WinbackReading['planned']> {
  const world = { timezone: ctx.timezone, desk: ctx.desk, onDuty: ctx.onDuty };
  const deskOf = deskLookup(ctx);
  return async (tx, ids, now) => {
    const rows = await tx.order.findMany({ where: { id: { in: [...ids] } }, select: { id: true, contactAttempts: { orderBy: { createdAt: 'asc' }, select: { createdAt: true, result: true, employeeId: true } } } });
    const rung = rows.filter((r) => r.contactAttempts.length > 0).map((r) => ({ id: r.id, lines: r.contactAttempts }));
    const due = new Set(allDueFor(rung, plan, world, ctx.puller.id, now, deskOf).map((o) => o.id));
    const held = new Set(rung.filter((o) => !due.has(o.id)).map((o) => o.id));
    return ids.filter((id) => !held.has(id));
  };
}

/** The buckets asked in the decision's order; the first that answers deals. `byPlan` replaces the no-answer bucket when the saved plan runs. */
export function pickByDecision(decision: PullDecision, byPlan?: Bucket, byWinback?: Bucket, byEarlyPlan?: Bucket): CenterPick {
  return async (tx, ask) => {
    for (const choice of decision.choices) {
      const got = await (choice.bucket === 'NO_ANSWER_DUE' && byPlan ? byPlan : choice.bucket === 'WINBACK' && byWinback ? byWinback : choice.bucket === 'NO_ANSWER_EARLY' && byEarlyPlan ? byEarlyPlan : BUCKET[choice.bucket])(tx, ask);
      if (got) return { ...got, forced: choice.reason === 'FORCED_HOUR' };
    }
    return null;
  };
}
