import { REJECTION_REASON_AR } from '../confirmation-workflow';
import type { AiLimitState, AiProposal } from './ai-limits';
import { forcedSlots } from './conflicts';
import { DISCOUNT_KINDS, PULL_BUCKETS, type DiscountKind } from './settings-model';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * EVERYTHING THE DISTRIBUTION MODEL EVER SEES, BUILT IN ONE PLACE. Pure.
 *
 * THE OWNER'S RULE: no data of a customer reaches a model. So the payload is built field by field from numbers, fixed words and ids MINTED HERE FOR THIS ONE
 * REQUEST (`o1…` orders · `a1…` agents · `p1…` products · `f1…` offers), in a shuffled order, so an id says nothing and means nothing in the next request.
 *
 *   · no name, phone, address, city or region — of a customer or of an agent;
 *   · no order number, no database id, no product name, no price of an order;
 *   · no note, no free text of anybody's: a cancel reason is one of the system's own codes, anything else is «OTHER».
 *
 * Nothing is spread from a database row into the payload: a column added tomorrow cannot leak through. `ai-payload.test.ts` walks every key and every string of the
 * built value against these lists, and `the-distribution-ai-sends-no-customer.test.ts` reads the body of the real outgoing request.
 *
 * The map back from the ids stays in this process and is never stored.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** What the server counted for one ask. Every id here is real and never leaves: `buildAiPayload` replaces it. */
export interface AiFacts {
  /** Per candidate order. */
  orders: ReadonlyMap<string, { productId: string; ageHours: number; customerDelivered: number; customerReturned: number; cancelReason: string | null }>;
  /** What each agent decided on each product in the window. */
  agentProduct: readonly { agentId: string; productId: string; confirmed: number; refused: number }[];
  /** Calls and answers by the hour of the store's day. */
  answerByHour: readonly { hour: number; calls: number; answered: number }[];
  /** Orders lost in the window, by the system's reason code. */
  cancelReasons: readonly { reason: string | null; count: number }[];
  /** Win-back orders raised in the window, by the reason of the lost order, and how many were confirmed. */
  winbackResults: readonly { reason: string | null; offered: number; confirmed: number }[];
}

export type MintedKind = 'o' | 'a' | 'p' | 'f';

/** The two ways between the ids of one request and the real ones. */
export interface AiIdBook {
  real: ReadonlyMap<string, string>;
  minted: ReadonlyMap<string, string>;
}

/** The system's own reason codes; anything else — an old row, a typed word — is «OTHER». */
export const reasonCode = (raw: string | null | undefined): string => (raw && Object.prototype.hasOwnProperty.call(REJECTION_REASON_AR, raw) ? raw : 'OTHER');

const count = (n: number, max = 100_000): number => (Number.isFinite(n) ? Math.min(max, Math.max(0, Math.floor(n))) : 0);

/** A small number of a person's history: past this it says no more. */
const HISTORY_CAP = 5;
const AGE_CAP_HOURS = 24 * 14;

export const hhmm = (minute: number): string => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

export interface AiPayload {
  now: string;
  limits: { oneAgentAlwaysOnNew: boolean; minGapMinutes: number; noAnswerAttempts: { day: number; when: string; afterMinutes: number | null; at: string | null; who: string }[] };
  answerRateByHour: { hour: number; calls: number; answered: number }[];
  agents: {
    id: string;
    workFrom: string;
    workTo: string;
    inHand: number;
    handLimit: number;
    takesWinback: boolean;
    forcedHours: { bucket: string; from: string; to: string }[];
    byProduct: { product: string; confirmed: number; refused: number }[];
  }[];
  orders: {
    id: string;
    bucket: string;
    product: string;
    ageHours: number;
    noAnswerCount: number;
    minutesSinceLastNoAnswer: number | null;
    customerDelivered: number;
    customerReturned: number;
    winback: { cancelReason: string; offers: { id: string; maxDiscount: { kind: DiscountKind; value: number } | null }[] } | null;
  }[];
  cancelReasons: { reason: string; count: number }[];
  winbackResults: { reason: string; offered: number; confirmed: number }[];
}

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The payload of one request, with the book that turns its ids back. `random` is only for the order ids are handed out in. */
export function buildAiPayload(state: AiLimitState, facts: AiFacts, random: () => number = Math.random): { payload: AiPayload; book: AiIdBook } {
  const real = new Map<string, string>();
  const minted = new Map<string, string>();
  const next: Record<MintedKind, number> = { o: 0, a: 0, p: 0, f: 0 };
  const mint = (kind: MintedKind, id: string): string => {
    const key = `${kind}:${id}`;
    let out = minted.get(key);
    if (!out) {
      out = `${kind}${++next[kind]}`;
      minted.set(key, out);
      real.set(out, id);
    }
    return out;
  };

  const orders = shuffled(state.orders, random);
  // Orders and agents take their ids in a shuffled order; the agents are still listed in turn order, which «who» is counted in.
  for (const a of shuffled(state.agents, random)) mint('a', a.id);
  const slots = {
    NO_ANSWER_DUE: forcedSlots(state.settings.forced.noAnswer, state.agents, 'noAnswer'),
    WINBACK: forcedSlots(state.settings.forced.winback, state.agents, 'winback'),
  };

  const outOrders: AiPayload['orders'] = orders.map((order) => {
    const fact = facts.orders.get(order.orderId);
    return {
      id: mint('o', order.orderId),
      bucket: (PULL_BUCKETS as readonly string[]).includes(order.bucket) ? (order.bucket as (typeof PULL_BUCKETS)[number]) : 'NEW',
      product: mint('p', fact?.productId ?? 'unknown'),
      ageHours: count(fact?.ageHours ?? 0, AGE_CAP_HOURS),
      noAnswerCount: count(order.noAnswerCount, 20),
      minutesSinceLastNoAnswer: order.minutesSinceLastNoAnswer === null ? null : count(order.minutesSinceLastNoAnswer),
      customerDelivered: count(fact?.customerDelivered ?? 0, HISTORY_CAP),
      customerReturned: count(fact?.customerReturned ?? 0, HISTORY_CAP),
      winback: order.winbackOffers
        ? {
            cancelReason: reasonCode(fact?.cancelReason),
            offers: order.winbackOffers.map((o) => ({
              id: mint('f', o.offerId),
              maxDiscount: o.ceiling && DISCOUNT_KINDS.includes(o.ceiling.kind) ? { kind: o.ceiling.kind, value: Number(o.ceiling.value) } : null,
            })),
          }
        : null,
    };
  });

  // Only the products of the orders asked about: what an agent did on anything else says nothing here.
  const products = new Set([...facts.orders.values()].map((f) => f.productId));
  const plan = state.settings.noAnswerPlan;

  const payload: AiPayload = {
    now: hhmm(state.minute),
    limits: {
      oneAgentAlwaysOnNew: state.agents.length >= 2,
      minGapMinutes: count(plan?.minGapMinutes ?? 0),
      noAnswerAttempts: (plan?.attempts ?? []).map((a) => ({
        day: count(a.day, 7),
        when: a.when.kind,
        afterMinutes: a.when.kind === 'AFTER' ? count(a.when.minutes) : null,
        at: a.when.kind === 'AT' && /^\d{1,2}:\d{2}$/.test(a.when.time) ? a.when.time : null,
        who: a.who,
      })),
    },
    answerRateByHour: facts.answerByHour.map((h) => ({ hour: count(h.hour, 23), calls: count(h.calls), answered: count(h.answered) })),
    agents: state.agents.map((a) => ({
      id: mint('a', a.id),
      workFrom: hhmm(a.workFrom),
      workTo: hhmm(Math.min(a.workTo, 24 * 60 - 1)),
      inHand: count(a.load),
      handLimit: count(a.handLimit),
      takesWinback: a.takesWinback === true,
      forcedHours: (['NO_ANSWER_DUE', 'WINBACK'] as const).flatMap((bucket) =>
        slots[bucket].filter((s) => s.agentId === a.id).map((s) => ({ bucket, from: hhmm(s.from), to: hhmm(Math.min(s.to, 24 * 60 - 1)) }))
      ),
      byProduct: facts.agentProduct
        .filter((r) => r.agentId === a.id && products.has(r.productId))
        .map((r) => ({ product: mint('p', r.productId), confirmed: count(r.confirmed), refused: count(r.refused) })),
    })),
    orders: outOrders,
    cancelReasons: foldReasons(facts.cancelReasons.map((r) => ({ reason: reasonCode(r.reason), count: count(r.count) }))),
    winbackResults: foldResults(facts.winbackResults),
  };

  return { payload, book: { real, minted } };
}

function foldReasons(rows: { reason: string; count: number }[]) {
  const by = new Map<string, number>();
  for (const r of rows) by.set(r.reason, (by.get(r.reason) ?? 0) + r.count);
  return [...by].map(([reason, n]) => ({ reason, count: n }));
}

function foldResults(rows: AiFacts['winbackResults']) {
  const by = new Map<string, { offered: number; confirmed: number }>();
  for (const r of rows) {
    const key = reasonCode(r.reason);
    const held = by.get(key) ?? { offered: 0, confirmed: 0 };
    by.set(key, { offered: held.offered + count(r.offered), confirmed: held.confirmed + count(r.confirmed) });
  }
  return [...by].map(([reason, v]) => ({ reason, ...v }));
}

/* ─────────────────────────── the way back ─────────────────────────── */

/** One decision as the model wrote it, before anything judged it. */
export interface RawDecision {
  order: string;
  agent: string;
  at: string | null;
  discount: { offer: string; kind: string; value: number } | null;
  reason: string;
}

export type MappedProposal = AiProposal & { reason: string };

const REASON_MAX = 300;

/**
 * The model's words, made safe to keep and to read: its ids replaced by what they stand for (`nameOf` — an order's number, an agent's name; the screen is the
 * owner's and the supervisor's), control characters gone, one line, bounded. An id this request never minted is left as it came.
 */
export function readableReason(reason: string, book: AiIdBook, nameOf: (kind: MintedKind, realId: string) => string | null): string {
  return reason
    .replace(/[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]+/g, ' ')
    .replace(/(?<![A-Za-z0-9])([oapf])(\d{1,3})(?![A-Za-z0-9])/g, (whole, kind: MintedKind) => {
      const id = book.real.get(whole);
      return (id && nameOf(kind, id)) || whole;
    })
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, REASON_MAX);
}

/**
 * The model's ids back to real ones. An id this request did not mint — or one of the wrong kind — becomes a real id that matches nothing, so the judge refuses the
 * decision with its own sentence. A time that is not «HH:MM» is kept as an impossible minute (the judge refuses it), never read as «now».
 */
export function mapDecision(raw: RawDecision, book: AiIdBook): MappedProposal {
  const back = (kind: MintedKind, id: string) => (id.startsWith(kind) ? book.real.get(id) : undefined) ?? '';
  const at = raw.at === null ? null : /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(raw.at);
  return {
    orderId: back('o', raw.order),
    agentId: back('a', raw.agent),
    atMinute: raw.at === null ? null : at ? Number(at[1]) * 60 + Number(at[2]) : -1,
    discount: raw.discount
      ? { offerId: back('f', raw.discount.offer), kind: raw.discount.kind as DiscountKind, value: raw.discount.value }
      : null,
    reason: raw.reason,
  };
}
