import type { Prisma } from '@prisma/client';
import { zonedParts, zonedTimeToInstant } from '../../../business-calendar';
import type { db } from '../../../db';
import type { EngineDocument } from '../model';
import { DUPLICATE_VERDICTS, DUPLICATE_VERDICT_AR, type DuplicateVerdict, type OrderFacts } from '../registry';
import { momentOf } from '../resolve';
import { decideDuplicates, isDuplicatesRule, windowHoursOf } from './decide';
import { ORDER_SELECT, orderFactsOf, shapeOfRow } from './intake';
import { byAge, inPlay, windowStartOf, type OrderShape } from './shape';

/**
 * ═════════════════════════════════════════════════════════════════
 * «جرّب على أمس» FOR THE DUPLICATES (P4). Yesterday's real orders, replayed one by one under the rules in force (A) and the rules as edited (B): for each order, its twins, the owner's window,
 * the verdict, who would be told. READ ONLY and pure but for the one reader: nothing is cancelled, told or written; the answer is COUNTS and verdict codes — no order id, name, phone or address leaves it.
 *
 * The method's limits are said in words (`LIMITS_AR`): the orders are read as they stand TODAY (a refusal made since is counted as a refusal), the door each order came by is not stored (rules that
 * name a door do not fit), and an order a plan would have cancelled earlier in the day is no longer a twin for the later ones.
 * ═════════════════════════════════════════════════════════════════
 */

export const MAX_DUP_ORDERS = 3000;

export interface DryDuplicateOrder {
  shape: OrderShape;
  facts: OrderFacts;
  customerId: string;
  productIds: string[];
  /** The customer is marked «جملة»: the rule decides nothing about his orders (the live door skips him, so the dry run does too). */
  exempt?: boolean;
}

export interface DuplicatesSide {
  /** Orders of the day that had at least one twin. */
  withTwins: number;
  /** Orders a duplicates rule gave a verdict or an alert for. */
  decided: number;
  byVerdict: Partial<Record<DuplicateVerdict, number>>;
  /** Orders the plans would have cancelled (a plan that could be carried out: not from an alert-only door). */
  wouldCancel: number;
  /** Orders where a girl was on the order the plan would have cancelled: she is told instead. */
  wouldTell: number;
  alerts: number;
}

export interface DuplicatesDryRun {
  orders: number;
  a: DuplicatesSide;
  b: DuplicatesSide;
  differs: boolean;
  sentenceAr: string;
}

export const LIMITS_DUPLICATES_AR = 'التجربة بتقرا طلبات أمس بحالتها اليوم، ما بتعرف من أي باب دخل كل طلب (فالقواعد اللي بتسمّي باب ما بتنطبق)، وطلب كان رح ينلغى بالقرار ما بيعتبر توأم للّي بعده.';

const blank = (): DuplicatesSide => ({ withTwins: 0, decided: 0, byVerdict: {}, wouldCancel: 0, wouldTell: 0, alerts: 0 });

function sideOf(doc: EngineDocument, orders: readonly DryDuplicateOrder[], day: { startMs: number; endMs: number }, timezone: string): DuplicatesSide {
  const side = blank();
  const sorted = [...orders].sort((x, y) => byAge(x.shape, y.shape));
  const gone = new Set<string>();
  for (const o of sorted) {
    if (o.shape.createdAtMs < day.startMs || o.shape.createdAtMs >= day.endMs) continue;
    if (o.exempt) continue;
    const at = new Date(o.shape.createdAtMs);
    const moment = momentOf(at, timezone);
    const hours = windowHoursOf(doc, { intake: { door: '' }, order: o.facts }, moment);
    const from = windowStartOf(at, timezone, hours).getTime();
    const twins = sorted
      .filter((t) => t.shape.id !== o.shape.id && !gone.has(t.shape.id) && t.customerId === o.customerId && t.shape.createdAtMs >= from && t.shape.createdAtMs <= o.shape.createdAtMs)
      .filter((t) => inPlay(t.shape) && t.productIds.some((p) => o.productIds.includes(p)))
      .map((t) => t.shape);
    if (twins.length === 0) continue;
    side.withTwins++;
    const decision = decideDuplicates(doc, { door: '', neo: o.shape, twins, order: o.facts, moment, peopleOfRoles: () => [] });
    if (!decision) continue;
    side.decided++;
    side.alerts += decision.alerts.length;
    if (decision.verdict) side.byVerdict[decision.verdict] = (side.byVerdict[decision.verdict] ?? 0) + 1;
    if (decision.plan && decision.executable) {
      side.wouldCancel += decision.plan.cancelIds.length;
      side.wouldTell += decision.plan.tellUserIds.length;
      decision.plan.cancelIds.forEach((id) => gone.add(id));
    }
  }
  return side;
}

const sameSide = (x: DuplicatesSide, y: DuplicatesSide): boolean =>
  x.withTwins === y.withTwins && x.decided === y.decided && x.wouldCancel === y.wouldCancel && x.wouldTell === y.wouldTell && x.alerts === y.alerts && DUPLICATE_VERDICTS.every((v) => (x.byVerdict[v] ?? 0) === (y.byVerdict[v] ?? 0));

export function dryRunDuplicates(a: EngineDocument, b: EngineDocument, orders: readonly DryDuplicateOrder[], day: { startMs: number; endMs: number }, timezone: string): DuplicatesDryRun {
  const count = orders.filter((o) => o.shape.createdAtMs >= day.startMs && o.shape.createdAtMs < day.endMs).length;
  const sa = sideOf(a, orders, day, timezone);
  const sb = sideOf(b, orders, day, timezone);
  const differs = !sameSide(sa, sb);
  const verdictsAr = (x: DuplicatesSide) => DUPLICATE_VERDICTS.filter((v) => x.byVerdict[v]).map((v) => `${DUPLICATE_VERDICT_AR[v]} (${x.byVerdict[v]})`).join('، ');
  const sentenceAr =
    count === 0 ? 'ما كان فيه طلبات أمس ننسخها.'
    : !differs ? `من ${count} طلب أمس، ${sa.decided} كان إلهم قرار مكرر — وبالتعديل نفس النتيجة بالضبط.`
    : `من ${count} طلب أمس: بالقواعد الحالية ${sa.decided} طلب إلهم قرار مكرر (كان رح ينلغى ${sa.wouldCancel}${verdictsAr(sa) ? ` — ${verdictsAr(sa)}` : ''})، وبالتعديل ${sb.decided} (رح ينلغى ${sb.wouldCancel}${verdictsAr(sb) ? ` — ${verdictsAr(sb)}` : ''}).`;
  return { orders: count, a: sa, b: sb, differs, sentenceAr };
}

/** The reader: the store's orders of yesterday (store-local) and, for a window longer than the day, the hours before it. Bounded; no name, phone or address is carried out of it. */
export async function readYesterdayDuplicates(
  client: Prisma.TransactionClient | typeof db,
  ctx: { companyId: string; storeId: string; now: Date; timezone: string; lookbackHours: number }
): Promise<{ orders: DryDuplicateOrder[]; day: { startMs: number; endMs: number } }> {
  const today = zonedParts(ctx.now, ctx.timezone);
  const endMs = zonedTimeToInstant(ctx.timezone, today.year, today.month, today.day, 0, 0).getTime();
  const y = zonedParts(new Date(endMs - 3 * 3_600_000), ctx.timezone);
  const startMs = zonedTimeToInstant(ctx.timezone, y.year, y.month, y.day, 0, 0).getTime();
  const rows = await client.order.findMany({
    where: { companyId: ctx.companyId, storeId: ctx.storeId, replacesOrderId: null, createdAt: { gte: new Date(startMs - ctx.lookbackHours * 3_600_000), lt: new Date(endMs) } },
    orderBy: { createdAt: 'asc' },
    take: MAX_DUP_ORDERS,
    select: ORDER_SELECT,
  });
  return {
    day: { startMs, endMs },
    orders: rows.map((r) => ({ shape: shapeOfRow(r), facts: orderFactsOf(r, ctx.timezone), customerId: r.customerId, productIds: [r.productId, ...r.items.map((i) => i.productId)], exempt: r.customer?.duplicatesExemptAt != null })),
  };
}

/** The hours before yesterday's start the twins may reach: the longest window any enabled rule of either document asks for (none = the store-day, which reaches nothing before the day). */
const lookbackOf = (docs: readonly EngineDocument[]): number =>
  Math.max(0, ...docs.flatMap((d) => d.rules.filter((r) => r.enabled && !r.locked).flatMap((r) => r.then.filter((x) => x.action === 'DUPLICATE_WINDOW').map((x) => (typeof x.hours === 'number' ? x.hours : 0)))));

/** What the route answers: null when neither document has a duplicates rule (nothing to compare, and no query made). */
export async function duplicatesDryRun(
  client: Prisma.TransactionClient | typeof db,
  ctx: { companyId: string; storeId: string; now: Date; timezone: string; a: EngineDocument; b: EngineDocument }
): Promise<(DuplicatesDryRun & { limitsAr: string }) | null> {
  if (![ctx.a, ctx.b].some((d) => d.rules.some(isDuplicatesRule))) return null;
  const read = await readYesterdayDuplicates(client, { companyId: ctx.companyId, storeId: ctx.storeId, now: ctx.now, timezone: ctx.timezone, lookbackHours: lookbackOf([ctx.a, ctx.b]) });
  return { ...dryRunDuplicates(ctx.a, ctx.b, read.orders, read.day, ctx.timezone), limitsAr: LIMITS_DUPLICATES_AR };
}
