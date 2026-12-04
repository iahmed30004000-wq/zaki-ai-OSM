import type { PrismaClient } from '@prisma/client';
import { zonedParts } from '../../../business-calendar';
import { BUCKET_KEYS, type BucketKey } from '../registry';
import type { DeliveryState, PulledOrder, RuleResults, Span } from './types';

/**
 * THE READER OF «أداء القاعدة» (RE5b) — read-only, bounded, and blind to the customer.
 *
 * What it reads, and ONLY this (the three SELECT constants below are pinned by a test that no customer field and no amount of money can be added): the pull's history lines (order id,
 * girl's id, time, and the line's own `metadata` — read to take `engine.rules` and `why` out of it and thrown away), the order's status codes (confirmation, shipping, source, product id),
 * and the contact attempts' time and result code. No name, phone, address, note, price or total.
 *
 *  · COHORT   — the orders a pull of the rule dealt (a `PULL_NEXT` line whose `engine.rules` holds the rule), each once, from its first such line.
 *  · BASELINE — the orders pulled by the SAME girls, in the same hour of the same weekday and the same bucket, by a pull that did NOT carry the rule, at a time the rule was NOT active
 *               (`windows`, from the engine document's versions): what would have happened anyway. An order the rule dealt is never in the baseline.
 *
 * The cohort is read from `from`; the baseline may look further back (`baselineFrom`) because its pulls happened when the rule was not dealing. Bounded: at most `LINE_CAP` history lines of the range (the newest are kept; `truncated` says so), and the rest of the reads are by the ids those lines name, in chunks.
 */

export const LINE_CAP = 20_000;
const CHUNK = 500;

export const LINE_SELECT = { orderId: true, userId: true, createdAt: true, metadata: true } as const;
export const ORDER_SELECT = { id: true, confirmationStatus: true, shippingStatus: true, source: true, productId: true } as const;
export const ATTEMPT_SELECT = { orderId: true, createdAt: true, result: true } as const;

type Reads = Pick<PrismaClient, 'orderClaimHistory' | 'order' | 'orderContactAttempt'>;

export interface ReadCtx {
  companyId: string;
  storeId: string;
  timezone: string;
}
export interface ReadAsk {
  ruleId: string;
  from: Date;
  to: Date;
  /** How far back the BASELINE looks (default: `from`): the girls' pulls of the earlier weeks, in the hours the rule dealt in, are what the rule is compared with. The cohort never reaches before `from`. */
  baselineFrom?: Date;
  /** The stretches the rule was active: pulls inside them are never baseline. */
  windows: readonly Span[];
}

/** The results of a call that the customer picked up. */
export const ANSWERED_RESULTS: readonly string[] = ['ANSWERED', 'CONFIRMED', 'REJECTED', 'CALLBACK_REQUESTED'];
const FINISHED_FAIL = ['FAILED_DELIVERY', 'RETURN_REQUESTED', 'RETURNED', 'CANCELLED'];
const DELIVERED = ['DELIVERED', 'PARTIALLY_DELIVERED'];

/** The bucket a pull's `why` belongs to — the same mapping the pull uses to count a girl's quotas. */
const BUCKET_OF_WHY: Partial<Record<string, BucketKey>> = { NEW: 'NEW', PROMISE: 'DEFERRED_DUE', POSTPONED_DUE: 'DEFERRED_DUE', RETRY_DUE: 'NO_ANSWER_DUE', OLDEST: 'NO_ANSWER_DUE', WINBACK_NEW: 'WINBACK_NEW', WINBACK_OLD: 'WINBACK_OLD' };
const isBucket = (v: string): v is BucketKey => (BUCKET_KEYS as readonly string[]).includes(v);

export interface LineFacts {
  rules: string[];
  bucket: BucketKey | null;
}

export function factsOfLine(metadata: string | null): LineFacts {
  try {
    const parsed: unknown = metadata ? JSON.parse(metadata) : null;
    if (!parsed || typeof parsed !== 'object') return { rules: [], bucket: null };
    const { why, engine } = parsed as { why?: unknown; engine?: { rules?: unknown } };
    const rules = Array.isArray(engine?.rules) ? engine.rules.filter((r): r is string => typeof r === 'string') : [];
    const mapped = typeof why === 'string' ? (BUCKET_OF_WHY[why] ?? null) : null;
    return { rules, bucket: mapped && isBucket(mapped) ? mapped : null };
  } catch {
    return { rules: [], bucket: null };
  }
}

const chunks = <T>(items: readonly T[]): T[][] => Array.from({ length: Math.ceil(items.length / CHUNK) }, (_, i) => items.slice(i * CHUNK, (i + 1) * CHUNK));
const inside = (ms: number, windows: readonly Span[]): boolean => windows.some((w) => w.fromMs <= ms && ms < w.toMs);

interface Pull {
  orderId: string;
  agentId: string;
  atMs: number;
  hour: number;
  weekday: number;
  dayKey: string;
  bucket: BucketKey | null;
}
const cellOf = (p: Pull): string => `${p.hour}|${p.weekday}|${p.bucket ?? ''}`;

export function deliveryOf(confirmed: boolean, shippingStatus: string): DeliveryState {
  if (!confirmed) return 'NONE';
  if (DELIVERED.includes(shippingStatus)) return 'DELIVERED';
  return FINISHED_FAIL.includes(shippingStatus) ? 'FAILED' : 'ON_THE_WAY';
}

export async function readRuleResults(client: Reads, ctx: ReadCtx, ask: ReadAsk): Promise<RuleResults> {
  const rows = await client.orderClaimHistory.findMany({
    where: { companyId: ctx.companyId, action: 'CLAIMED', reason: 'PULL_NEXT', createdAt: { gte: ask.baselineFrom && ask.baselineFrom < ask.from ? ask.baselineFrom : ask.from, lt: ask.to }, order: { storeId: ctx.storeId } },
    select: LINE_SELECT, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: LINE_CAP + 1,
  });
  const truncated = rows.length > LINE_CAP;
  const lines = rows.slice(0, LINE_CAP).reverse();

  // Each order once: its first line of the rule, or — for an order the rule never dealt — its first line.
  const dealt = new Map<string, Pull>();
  const others = new Map<string, Pull>();
  for (const line of lines) {
    const facts = factsOfLine(line.metadata);
    const local = zonedParts(line.createdAt, ctx.timezone);
    const pull: Pull = {
      orderId: line.orderId, agentId: line.userId, atMs: line.createdAt.getTime(), hour: local.hour, weekday: local.weekday,
      dayKey: `${local.year}-${String(local.month).padStart(2, '0')}-${String(local.day).padStart(2, '0')}`, bucket: facts.bucket,
    };
    if (facts.rules.includes(ask.ruleId)) {
      if (pull.atMs >= ask.from.getTime() && !dealt.has(pull.orderId)) dealt.set(pull.orderId, pull);
    } else if (!others.has(pull.orderId)) {
      others.set(pull.orderId, pull);
    }
  }
  const cohortPulls = [...dealt.values()];
  const agents = new Set(cohortPulls.map((p) => p.agentId));
  const cells = new Set(cohortPulls.map(cellOf));
  const baselinePulls = [...others.values()].filter((p) => !dealt.has(p.orderId) && agents.has(p.agentId) && cells.has(cellOf(p)) && !inside(p.atMs, ask.windows));

  const wanted = [...new Set([...cohortPulls, ...baselinePulls].map((p) => p.orderId))];
  const orders = new Map<string, { confirmationStatus: string; shippingStatus: string; source: string | null; productId: string | null }>();
  const calls = new Map<string, { atMs: number; result: string }[]>();
  for (const ids of chunks(wanted)) {
    for (const o of await client.order.findMany({ where: { id: { in: ids }, companyId: ctx.companyId, storeId: ctx.storeId }, select: ORDER_SELECT })) orders.set(o.id, o);
    const attempts = await client.orderContactAttempt.findMany({ where: { companyId: ctx.companyId, orderId: { in: ids }, contactMethod: 'PHONE' }, select: ATTEMPT_SELECT, orderBy: { createdAt: 'asc' } });
    for (const a of attempts) {
      const list = calls.get(a.orderId);
      const entry = { atMs: a.createdAt.getTime(), result: a.result };
      if (list) list.push(entry);
      else calls.set(a.orderId, [entry]);
    }
  }

  const outcome = (p: Pull): PulledOrder | null => {
    const order = orders.get(p.orderId);
    if (!order) return null;
    const after = (calls.get(p.orderId) ?? []).filter((c) => c.atMs >= p.atMs);
    const confirmed = order.confirmationStatus === 'CONFIRMED';
    return {
      orderId: p.orderId, agentId: p.agentId, pulledAtMs: p.atMs, hour: p.hour, weekday: p.weekday, dayKey: p.dayKey, bucket: p.bucket, source: order.source, productId: order.productId,
      reached: after.some((c) => ANSWERED_RESULTS.includes(c.result)), confirmed, delivery: deliveryOf(confirmed, order.shippingStatus),
      firstCallMinutes: after.length > 0 ? Math.round(((after[0].atMs - p.atMs) / 60_000) * 10) / 10 : null,
    };
  };
  const keep = (p: PulledOrder | null): p is PulledOrder => p !== null;
  return { cohort: cohortPulls.map(outcome).filter(keep), baseline: baselinePulls.map(outcome).filter(keep), truncated };
}
