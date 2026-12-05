import { hhmmToMinutes } from '../work-hours';
import type { CenterAgent } from './conflicts';
import { forcedSlots } from './conflicts';
import { decidePull } from './pull-decision';
import { matches } from './rules-engine/resolve';
import type { BucketKey, OrderFacts } from './rules-engine/registry';
import type { Selection } from './rules-engine/model';
import type { CenterSettings, DiscountKind, PullBucket } from './settings-model';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * WHAT THE AI CAN NEVER BREAK (the centre's stage 7; the prompt's section 2.8). Pure: no database, no clock, no model.
 *
 * A model's answer is a WISH. This file is the judge of it, with the deterministic engine the rules themselves run on (`decidePull`, `forcedSlots`) and the store's
 * saved plan. Whatever breaks a limit is discarded with its reason; nothing is repaired or «rounded» into a valid decision. The same function judges a proposal when
 * it arrives from the model and again when a person presses «نفّذ الاقتراح», on the state of that moment.
 *
 *   · one person on New          — with two or more on duty, never every one of them on something else;
 *   · the no-answer plan         — its minimum gap, its day, its time and WHO takes the attempt; an order past its last attempt is nobody's to ring;
 *   · forced hours               — whoever is in her forced hour gets that bucket (and «الجديد» only where the pull itself would give it to her);
 *   · work hours                 — now, and at the time the AI named;
 *   · the hand limit             — and the two caps of the pull (no attempt yet, in all);
 *   · the winback discount       — the rule's discount or less, never more; no discount where the rule gives none.
 *   · the rules engine (RE2a3)   — while it is ON for the store the judge reads THE SAME `resolve()` the pull reads (handed in as `state.engine`, never recomputed here): the
 *                                  bucket must be one the rules pull from for her, its quota must not be spent, and the order must pass the rules' filter. OFF, `state.engine`
 *                                  is absent and none of this runs — the judge is exactly what it was.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const AI_REFUSAL_AR = {
  UNKNOWN_ORDER: 'طلب مش من اللي انعرضوا على الذكاء',
  UNKNOWN_AGENT: 'موظفة مش من اللي بالدوام هلق',
  DUPLICATE_ORDER: 'نفس الطلب مرتين بنفس الجواب',
  CANNOT_WORK_IT: 'الموظفة ما بتقدر تشتغل على الطلب (صلاحياتها)',
  NOT_IN_QUEUE: 'الطلب ما عاد بالطابور (انسحب، أو لسا ما استحق، أو عليه إشكال)',
  BAD_TIME: 'الوقت المقترح مش وقت صالح من اليوم',
  OUTSIDE_WORK_HOURS: 'برّا ساعات دوام الموظفة',
  FORCED_HOUR: 'الموظفة بساعتها الإجبارية على سلة تانية',
  NOBODY_ON_NEW: 'ما بيضل حدا على «الجديد»',
  HAND_FULL: 'إيد الموظفة مليانة (حد اليد)',
  CAP_NO_ATTEMPT: 'عندها كتير طلبات بلا محاولة اتصال',
  MIN_GAP: 'أقرب من الفاصل الأدنى بين محاولتين',
  PLAN_DAY: 'يوم المحاولة الجاية بالخطة لسا ما إجا',
  PLAN_TIME: 'وقت المحاولة الجاية بالخطة لسا ما إجا',
  PLAN_WHO: 'خطة «لا رد» بتعطي هالمحاولة لموظفة تانية',
  PLAN_FINISHED: 'خلصت محاولات الخطة لهالطلب',
  NOT_TAKES_WINBACK: 'الموظفة ما بتاخد استرجاع',
  ROUTED: 'قاعدة خاصة بتعطي هالطلب لموظفات تانيات',
  HELD_FOR_OTHER: 'الطلب محجوز لموظفة تانية',
  CUSTOMER_WITH_COLLEAGUE: 'لنفس الزبون طلب مفتوح مع موظفة تانية',
  DISCOUNT_NOT_WINBACK: 'خصم على طلب مش استرجاع',
  DISCOUNT_NOT_ALLOWED: 'القاعدة ما بتعطي خصم على هالعرض',
  DISCOUNT_ABOVE_CEILING: 'خصم أكبر من خصم القاعدة',
  ENGINE_BUCKET: 'قواعد المتجر ما بتسحب هالسلة للموظفة هلق',
  ENGINE_QUOTA: 'الموظفة خلّصت حصتها من هالسلة',
  ENGINE_FILTER: 'الطلب برّا فلتر قواعد المتجر للموظفة',
} as const;
export type AiRefusalCode = keyof typeof AI_REFUSAL_AR;

export interface AiDiscount {
  offerId: string;
  kind: DiscountKind;
  value: number;
}

/** One offer a winback order may be offered, with the most the rule gives on it. `ceiling: null` = the normal price only. */
export interface AiWinbackOffer {
  offerId: string;
  ceiling: { kind: DiscountKind; value: number } | null;
}

/** An agent on duty, in turn order, with what the server knows about her hand now. */
export interface AiAgentState extends CenterAgent {
  /** She may be handed an order at all (`mayBeHandedAnOrder`). */
  mayWork: boolean;
  /** In her hands and held for her (`capLoad`). */
  load: number;
  /** In her hands with no call logged yet. */
  withoutAttempt: number;
  handLimit: number;
  /** She holds an order other than a new one that an AI suggestion gave her and that is still open. */
  givenOtherThanNew: boolean;
}

/** One order of the queue, as the server read it. */
export interface AiOrderState {
  orderId: string;
  bucket: PullBucket;
  /** «لا رد» presses logged on it. */
  noAnswerCount: number;
  /** The first «لا رد»: who made it, and how many of the store's days ago. */
  firstNoAnswerBy: string | null;
  daysSinceFirstNoAnswer: number | null;
  minutesSinceLastNoAnswer: number | null;
  /** Server facts that belong to a person: who may NOT get it, and why. */
  blockedFor: ReadonlyMap<string, 'ROUTED' | 'HELD_FOR_OTHER' | 'CUSTOMER_WITH_COLLEAGUE'>;
  /** Set on a winback order only. */
  winbackOffers: readonly AiWinbackOffer[] | null;
  /** The same for two orders of one customer. Server only: it is never put in a payload. */
  customerKey: string | null;
}

/** What the pull's resolver says of one agent now (`resolve()`): the buckets the rules pull from for her, their filters, and what is left of each quota (`null` = no limit). */
export interface AiEngineAgent {
  buckets: readonly BucketKey[];
  filters: Partial<Record<BucketKey, Selection>>;
  quotaLeft: Partial<Record<BucketKey, number | null>>;
}

/** The engine's side of the state — present only while the engine is ON for the store. An agent not in `agents` is one no rule reaches: today's pull, today's judge. */
export interface AiEngineState {
  agents: ReadonlyMap<string, AiEngineAgent>;
  /** Each order of the queue as the rules read it. No customer: ids, counts, times and the order's own value. Server only — never put in a payload. */
  orders: ReadonlyMap<string, OrderFacts>;
}

export interface AiLimitState {
  /** Present only while the rules engine is ON for the store (RE2a3). */
  engine?: AiEngineState;
  settings: Pick<CenterSettings, 'pullOrder' | 'forced' | 'noAnswerPlan'>;
  /** On duty now, in turn order — the same list the pull counts its rotations among. */
  agents: readonly AiAgentState[];
  orders: readonly AiOrderState[];
  /** The minute of the store's day, now. */
  minute: number;
  caps: { withoutAttempt: number; total: number };
}

/** One decision as the model asked for it, its pseudonyms already turned back into real ids. */
export interface AiProposal {
  orderId: string;
  agentId: string;
  /** Null = now. Else a minute of the store's day, today. */
  atMinute: number | null;
  discount: AiDiscount | null;
}

export type AiVerdict = { ok: true } | { ok: false; code: AiRefusalCode };

/** What the decisions already accepted in this answer have taken. */
export interface AiBatch {
  orders: Set<string>;
  /** Added to a hand by this batch (a winback order is outside the hand limit). */
  hand: Map<string, number>;
  noAttempt: Map<string, number>;
  offNew: Set<string>;
  /** One customer, one agent. */
  customers: Map<string, string>;
  /** Taken from an agent's quota of a bucket by this batch (`agent|bucket`). */
  quota: Map<string, number>;
}

export const emptyBatch = (): AiBatch => ({ orders: new Set(), hand: new Map(), noAttempt: new Map(), offNew: new Set(), customers: new Map(), quota: new Map() });

const quotaKey = (agentId: string, bucket: string) => `${agentId}|${bucket}`;

/**
 * The rules engine's word on this order for this agent — the pull's own: the bucket is one the rules pull from for her, it still has quota, and the order passes the
 * rules' filter for that bucket. Null = the engine does not refuse it (or does not reach her).
 */
export function engineRefusal(state: AiLimitState, order: AiOrderState, agent: AiAgentState, batch: AiBatch): AiRefusalCode | null {
  const view = state.engine?.agents.get(agent.id);
  if (!view || order.bucket === 'WINBACK' || order.bucket === 'NO_ANSWER_EARLY') return null;
  const bucket: BucketKey = order.bucket;
  if (!view.buckets.includes(bucket)) return 'ENGINE_BUCKET';
  const left = view.quotaLeft[bucket];
  if (left !== null && left !== undefined && left - (batch.quota.get(quotaKey(agent.id, bucket)) ?? 0) <= 0) return 'ENGINE_QUOTA';
  const filter = view.filters[bucket];
  const facts = state.engine?.orders.get(order.orderId);
  return filter && facts && !matches(filter, { order: facts }) ? 'ENGINE_FILTER' : null;
}

const DAY_MINUTES = 24 * 60;

/** The forced hours an agent is in at `minute`, as the pull reads them. */
function forcedAt(state: AiLimitState, agent: AiAgentState, minute: number) {
  return decidePull(state.settings, { onDuty: state.agents, puller: agent, minute });
}

/** Is she kept away from «الجديد» at `minute` by a forced hour? (An hour «الجديد» is ahead of does not keep her away.) */
function forcedAwayFromNew(state: AiLimitState, agent: AiAgentState, minute: number): boolean {
  const decision = forcedAt(state, agent, minute);
  return !!decision && decision.forced.length > 0 && decision.newAhead === null;
}

/** The no-answer plan's word on one more attempt for this order, by this agent, at this minute. Null = the plan does not refuse it. */
export function planRefusal(state: AiLimitState, order: AiOrderState, agent: AiAgentState, minute: number): AiRefusalCode | null {
  const plan = state.settings.noAnswerPlan;
  if (!plan || order.bucket !== 'NO_ANSWER_DUE' || order.noAnswerCount < 1) return null;
  // How long from now the call would be made: a later time of the day has waited longer.
  const later = Math.max(0, minute - state.minute);
  const since = order.minutesSinceLastNoAnswer === null ? null : order.minutesSinceLastNoAnswer + later;
  if (since !== null && since < plan.minGapMinutes) return 'MIN_GAP';
  const next = plan.attempts[order.noAnswerCount - 1];
  if (!next) return 'PLAN_FINISHED';
  const daysIn = (order.daysSinceFirstNoAnswer ?? 0) + 1;
  if (daysIn < next.day) return 'PLAN_DAY';
  // A time of its own binds on the plan's day itself; a day after it, the attempt is simply overdue.
  if (daysIn === next.day) {
    if (next.when.kind === 'AFTER' && since !== null && since < next.when.minutes) return 'PLAN_TIME';
    if (next.when.kind === 'AT' && minute < hhmmToMinutes(next.when.time)!) return 'PLAN_TIME';
    if (next.when.kind === 'HANDLER_HOUR') {
      // «لا رد» is due from her slot on.
      const slot = forcedSlots(state.settings.forced.noAnswer, state.agents, 'noAnswer').find((s) => s.agentId === agent.id);
      if (slot && minute < slot.from) return 'PLAN_TIME';
    }
  }
  // WHO: counted in turns from the one who made the first attempt, among those on duty. Not on duty today, or «أي موظفة» = anybody.
  const turns = next.who === 'SAME' ? 0 : next.who === 'NEXT' ? 1 : next.who === 'SECOND_NEXT' ? 2 : null;
  if (turns === null) return null;
  const first = state.agents.findIndex((a) => a.id === order.firstNoAnswerBy);
  if (first < 0) return null;
  return state.agents[(first + turns) % state.agents.length].id === agent.id ? null : 'PLAN_WHO';
}

/** The discount's own limit: the rule's or less, on an offer the rule knows, of the rule's kind. Never more. */
export function discountRefusal(offers: readonly AiWinbackOffer[] | null, discount: AiDiscount | null): AiRefusalCode | null {
  if (discount === null) return null;
  if (offers === null) return 'DISCOUNT_NOT_WINBACK';
  const offer = offers.find((o) => o.offerId === discount.offerId);
  if (!offer || offer.ceiling === null) return 'DISCOUNT_NOT_ALLOWED';
  if (discount.kind !== offer.ceiling.kind || !Number.isFinite(discount.value) || discount.value <= 0) return 'DISCOUNT_NOT_ALLOWED';
  return discount.value <= offer.ceiling.value ? null : 'DISCOUNT_ABOVE_CEILING';
}

/** May this one decision stand beside the ones in `batch`? Reads, never changes. */
export function checkProposal(state: AiLimitState, proposal: AiProposal, batch: AiBatch = emptyBatch()): AiVerdict {
  const no = (code: AiRefusalCode): AiVerdict => ({ ok: false, code });
  const order = state.orders.find((o) => o.orderId === proposal.orderId);
  if (!order) return no('UNKNOWN_ORDER');
  if (batch.orders.has(order.orderId)) return no('DUPLICATE_ORDER');
  const agent = state.agents.find((a) => a.id === proposal.agentId);
  if (!agent) return no('UNKNOWN_AGENT');
  if (!agent.mayWork) return no('CANNOT_WORK_IT');

  if (proposal.atMinute !== null && !(Number.isInteger(proposal.atMinute) && proposal.atMinute >= state.minute && proposal.atMinute < DAY_MINUTES)) return no('BAD_TIME');
  const minute = proposal.atMinute ?? state.minute;
  // Her work hours, now and at the time named: an order is not given to somebody who is not working.
  for (const at of [state.minute, minute]) if (at < agent.workFrom || at >= agent.workTo) return no('OUTSIDE_WORK_HOURS');

  const blocked = order.blockedFor.get(agent.id);
  if (blocked) return no(blocked);
  const colleague = order.customerKey === null ? undefined : batch.customers.get(order.customerKey);
  if (colleague !== undefined && colleague !== agent.id) return no('CUSTOMER_WITH_COLLEAGUE');
  if (order.bucket === 'WINBACK' && !agent.takesWinback) return no('NOT_TAKES_WINBACK');

  // Forced hours: the pull's own decision, asked at the minute of the call.
  const decision = forcedAt(state, agent, minute);
  if (decision && decision.forced.length > 0) {
    const forced = decision.forced.map((f) => f.bucket as PullBucket);
    const nothingForHer = !state.orders.some((o) => forced.includes(o.bucket) && !o.blockedFor.has(agent.id));
    const allowed = forced.includes(order.bucket) || (order.bucket === 'NEW' && decision.newAhead !== null) || nothingForHer;
    if (!allowed) return no('FORCED_HOUR');
  }

  const plan = planRefusal(state, order, agent, minute);
  if (plan) return no(plan);
  const engine = engineRefusal(state, order, agent, batch);
  if (engine) return no(engine);

  // The hand limit and the pull's two caps. A winback order is outside the hand limit (the prompt's 2.6, rule 4).
  const taken = batch.hand.get(agent.id) ?? 0;
  if (order.bucket !== 'WINBACK' && agent.load + taken >= agent.handLimit) return no('HAND_FULL');
  if (agent.load + taken >= state.caps.total) return no('HAND_FULL');
  if (order.bucket === 'NEW' && agent.withoutAttempt + (batch.noAttempt.get(agent.id) ?? 0) >= state.caps.withoutAttempt) return no('CAP_NO_ATTEMPT');

  // One on «الجديد», at every moment: with two or more on duty, this decision may not leave every one of them on something else.
  if (order.bucket !== 'NEW' && state.agents.length >= 2) {
    const someoneLeft = state.agents.some(
      (a) => a.id !== agent.id && !a.givenOtherThanNew && !batch.offNew.has(a.id) && !forcedAwayFromNew(state, a, minute)
    );
    if (!someoneLeft) return no('NOBODY_ON_NEW');
  }

  const discount = discountRefusal(order.winbackOffers, proposal.discount);
  return discount ? no(discount) : { ok: true };
}

/** Count an accepted decision, so the next one is judged beside it. */
export function takeIntoBatch(state: AiLimitState, proposal: AiProposal, batch: AiBatch): void {
  const order = state.orders.find((o) => o.orderId === proposal.orderId)!;
  batch.orders.add(order.orderId);
  if (order.customerKey !== null) batch.customers.set(order.customerKey, proposal.agentId);
  if (order.bucket !== 'WINBACK') batch.hand.set(proposal.agentId, (batch.hand.get(proposal.agentId) ?? 0) + 1);
  if (order.bucket !== 'WINBACK') batch.quota.set(quotaKey(proposal.agentId, order.bucket), (batch.quota.get(quotaKey(proposal.agentId, order.bucket)) ?? 0) + 1);
  if (order.bucket === 'NEW') batch.noAttempt.set(proposal.agentId, (batch.noAttempt.get(proposal.agentId) ?? 0) + 1);
  else batch.offNew.add(proposal.agentId);
}

export interface AiJudged<P extends AiProposal = AiProposal> {
  accepted: P[];
  discarded: { proposal: P; code: AiRefusalCode }[];
}

/** A whole answer, decision by decision in the order given: each is judged beside those accepted before it. */
export function judgeProposals<P extends AiProposal>(state: AiLimitState, proposals: readonly P[]): AiJudged<P> {
  const batch = emptyBatch();
  const out: AiJudged<P> = { accepted: [], discarded: [] };
  for (const proposal of proposals) {
    const verdict = checkProposal(state, proposal, batch);
    if (!verdict.ok) {
      out.discarded.push({ proposal, code: verdict.code });
      continue;
    }
    takeIntoBatch(state, proposal, batch);
    out.accepted.push(proposal);
  }
  return out;
}
