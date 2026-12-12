import type { Prisma } from '@prisma/client';
import { db } from './db';
import { periodOf } from './commission';
import { currentSpan, SPANS, type Span } from './commission-period';
import { countByOf, earnedBy, entryCurrencyOf, minorUnitOfEntry, parseTiers, type CommissionType } from './commission-rules';
import { measure, reachedAt } from './commission-metrics';
import { awardRank, DEFAULT_RANK_MEASURE, DEFAULT_RANK_TIE, RANK_PRIZE, type RankCandidate, type RankMeasure, type RankTie } from './commission-rank';
import { TEAM_PERCENT } from './commission-team-shared';
import type { MyPrize, MySales, MyTeamShare, PrizeStanding } from './commission-standing-shared';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * HOW TODAY STANDS (ج٦) — READ ONLY. It writes nothing and decides nothing: the figures are the accrual's own readers (`measure`, `reachedAt`) and its own ranking
 * (`awardRank`), asked over the day still being worked, so the answer is «what the prize would be if the day closed now». The day is the one the accrual closes
 * (`currentSpan('DAILY')` — the same boundaries as `lastClosedSpan`). Money is made by `accrueRankPrize` once the day has closed, never here.
 */

/** The prize rules in force right now for a store, and the running ranking of each among the people of its role. */
export async function prizeStandings(tx: Tx, params: { companyId: string; storeId: string; now: Date }): Promise<PrizeStanding[]> {
  const { start, end } = currentSpan('DAILY', params.now);
  // The SAME rules the accrual will take for this day: a daily rule in force for the WHOLE day (started by its first moment, not ended before its last), so a rule written or
  // ended today is not promised on the screen what the accrual will not pay.
  const dayEnd = new Date(start);
  dayEnd.setDate(dayEnd.getDate() + 1);
  const rules = await tx.commissionRule.findMany({
    where: {
      companyId: params.companyId,
      storeId: params.storeId,
      isActive: true,
      metric: RANK_PRIZE,
      period: 'DAILY',
      rankTop: { not: null },
      appliesToRole: { not: null },
      effectiveFrom: { lte: start },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: dayEnd } }],
    },
    orderBy: { effectiveFrom: 'asc' },
  });
  if (rules.length === 0) return [];

  const out: PrizeStanding[] = [];
  // One read of the people per role, however many prize rules name it.
  const byRole = new Map<string, Promise<{ id: string; name: string }[]>>();
  for (const rule of rules) {
    const role = rule.appliesToRole as string;
    if (!byRole.has(role)) {
      byRole.set(role, tx.user.findMany({ where: { companyId: params.companyId, role, status: 'ACTIVE' }, select: { id: true, name: true } }));
    }
    const people = await byRole.get(role)!;
    const metric = (rule.rankMeasure ?? DEFAULT_RANK_MEASURE) as RankMeasure;
    const tie = (rule.rankTie ?? DEFAULT_RANK_TIE) as RankTie;
    const figures = new Map<string, { count: number; orderIds: string[] }>();
    for (const person of people) {
      const result = await measure(tx, metric, { companyId: params.companyId, storeId: params.storeId, userId: person.id, start, end, productId: null });
      figures.set(person.id, { count: result.count, orderIds: result.orderIds });
    }

    const candidates: RankCandidate[] = people.map((p) => ({ id: p.id, count: figures.get(p.id)!.count }));
    if (tie === 'EARLIEST') {
      const level = new Map<number, number>();
      for (const c of candidates) level.set(c.count, (level.get(c.count) ?? 0) + 1);
      for (const c of candidates) if ((level.get(c.count) ?? 0) > 1) c.at = await reachedAt(tx, figures.get(c.id)!.orderIds);
    }
    const top = rule.rankTop as number;
    const minOrders = rule.minOrders ?? null;
    const awards = awardRank(candidates, { top, tie, minOrders });
    const awarded = new Map(awards.map((a) => [a.id, a]));

    // Everybody who is ranked at all (a figure at or above the minimum), best first — also those a full list of places leaves out; the order of equal figures is the id's.
    // Competition ranking (1,1,3) — except under «EARLIEST», where the tie is broken by who reached the figure first and the places are the ones the accrual writes (1,2,…).
    const byTime = (a: RankCandidate, b: RankCandidate) => (a.at ?? Infinity) - (b.at ?? Infinity) || (a.id < b.id ? -1 : 1);
    const order = (a: RankCandidate, b: RankCandidate) => b.count - a.count || (tie === 'EARLIEST' ? byTime(a, b) : a.id < b.id ? -1 : 1);
    const ranked = candidates.filter((c) => c.count > 0 && c.count >= (minOrders ?? 0)).sort(order);
    const placeOf = new Map<string, number>();
    ranked.forEach((c, i) => placeOf.set(c.id, tie !== 'EARLIEST' && i > 0 && ranked[i - 1].count === c.count ? placeOf.get(ranked[i - 1].id)! : i + 1));

    const nameOf = new Map(people.map((p) => [p.id, p.name]));
    const rows = [...candidates]
      .sort(order)
      .map((c) => ({ userId: c.id, name: nameOf.get(c.id) ?? '—', count: c.count, place: placeOf.get(c.id) ?? null, prizes: awarded.get(c.id)?.prizes ?? 0 }));

    out.push({
      ruleId: rule.id,
      ruleName: rule.name,
      value: Number(rule.value),
      currency: rule.currency ?? null,
      top,
      measure: metric,
      tie,
      minOrders,
      rows,
    });
  }
  return out;
}

/** How long a store's standing is reused: the answer is the same for every agent of the store, and the card says its figures move until the day closes. */
const STANDING_TTL_MS = 30_000;
const cache = new Map<string, { at: number; value: Promise<PrizeStanding[]> }>();

/**
 * THE STORE'S STANDING FOR THE DESKS: every agent's desk asks the same question every couple of minutes and after each action, so it is computed once per store per
 * 30 seconds (the promise is kept, so concurrent asks share one computation). A failed computation is not kept. Only the desks use it; the commission screen reads live.
 */
export function cachedPrizeStandings(tx: Tx, params: { companyId: string; storeId: string; now: Date }): Promise<PrizeStanding[]> {
  const key = `${params.companyId}:${params.storeId}`;
  const hit = cache.get(key);
  if (hit && params.now.getTime() - hit.at < STANDING_TTL_MS && params.now.getTime() >= hit.at) return hit.value;
  const value = prizeStandings(tx, params);
  cache.set(key, { at: params.now.getTime(), value });
  value.catch(() => { if (cache.get(key)?.value === value) cache.delete(key); });
  return value;
}

/** What ONE person may be told of a standing: her own row and the leader's number, no colleague's name. Null when she is not among those ranked under it. */
export function myPrizeOf(standing: PrizeStanding, userId: string): MyPrize | null {
  const mine = standing.rows.find((r) => r.userId === userId);
  if (!mine) return null;
  return {
    ruleId: standing.ruleId,
    ruleName: standing.ruleName,
    value: standing.value,
    currency: standing.currency,
    top: standing.top,
    measure: standing.measure,
    tie: standing.tie,
    minOrders: standing.minOrders,
    count: mine.count,
    place: mine.place,
    prizes: mine.prizes,
    leaderCount: standing.rows[0]?.count ?? 0,
    ranked: standing.rows.filter((r) => r.place != null).length,
  };
}

/**
 * A SUPERVISOR'S SHARE THIS MONTH (read from the ledger the accrual wrote): how many people are under her now, her percent, and what her shares add up to per
 * currency. Null for somebody who is nobody's supervisor.
 */
export async function teamShareOf(tx: Tx, params: { companyId: string; storeId: string; userId: string; now: Date }): Promise<MyTeamShare | null> {
  const [members, rule] = await Promise.all([
    tx.commissionSupervision.count({ where: { companyId: params.companyId, storeId: params.storeId, supervisorId: params.userId, validTo: null } }),
    tx.commissionRule.findFirst({
      where: { companyId: params.companyId, storeId: params.storeId, type: TEAM_PERCENT, appliesToUserId: params.userId, isActive: true },
      orderBy: { effectiveFrom: 'desc' },
      select: { value: true },
    }),
  ]);
  if (members === 0 && !rule) return null;

  const month = periodOf(params.now);
  const sums = await tx.commissionEntry.groupBy({
    by: ['currencyCode'],
    where: {
      companyId: params.companyId,
      userId: params.userId,
      periodMonth: month,
      sourceEntryId: { not: null },
      rule: { is: { type: TEAM_PERCENT, storeId: params.storeId } },
      // A share already reversed (its member's order came back) is not money: the reversal is a separate row.
      reversedBy: { is: null },
      status: { in: ['ACCRUED', 'PAYABLE', 'PAID'] },
    },
    _sum: { amount: true },
  });
  return {
    percent: rule ? Number(rule.value) : null,
    members,
    month,
    byCurrency: sums.map((s) => ({ currencyCode: s.currencyCode, amount: Number(s._sum.amount ?? 0) })),
  };
}

/**
 * HER أب سيل AND كروس سيل SO FAR (read only): for each of her rules in force on those two metrics — hers by name or by her role, on a daily / weekly / monthly span — the
 * pieces counted in the span still running and what they are worth if it closed now, by the SAME readers and the SAME `earnedBy` the accrual uses. Nothing is written; the span
 * becomes money only when it closes. A rule with a delivery-rate gate shows its figure without the gate (the gate is read when the span closes). «كل N يوم» spans are not drawn here.
 * One line per kind, null kinds left out: with no rule of a kind there is no amount to promise.
 */
export async function mySalesOf(tx: Tx, params: { companyId: string; storeId: string; userId: string; now: Date }): Promise<MySales[]> {
  const me = await tx.user.findFirst({ where: { id: params.userId, companyId: params.companyId }, select: { role: true, commissionCurrency: true } });
  if (!me) return [];
  const rules = await tx.commissionRule.findMany({
    where: {
      companyId: params.companyId,
      storeId: params.storeId,
      isActive: true,
      metric: { in: ['UPSELL_UNITS', 'CROSS_SELL_UNITS'] },
      period: { in: [...SPANS] },
      effectiveFrom: { lte: params.now },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: params.now } }],
      AND: [{ OR: [{ appliesToUserId: params.userId }, { appliesToUserId: null, appliesToRole: me.role }] }],
    },
    orderBy: { effectiveFrom: 'asc' },
  });
  if (rules.length === 0) return [];
  const store = await tx.store.findFirst({ where: { id: params.storeId, companyId: params.companyId }, select: { country: { select: { minorUnit: true, currencyCode: true } } } });
  if (!store) return [];

  const kinds = new Map<MySales['kind'], { count: number; ways: Set<string>; money: Map<string, number> }>();
  for (const rule of rules) {
    const kind: MySales['kind'] = rule.metric === 'UPSELL_UNITS' ? 'UPSELL' : 'CROSS_SELL';
    const way = countByOf(rule.countBy);
    const { start, end } = currentSpan(rule.period as Span, params.now);
    // The accrual pays only a rule in force for the WHOLE span: one that started inside it is promised nothing here.
    if (rule.effectiveFrom > start) continue;
    const result = await measure(tx, rule.metric as 'UPSELL_UNITS' | 'CROSS_SELL_UNITS', {
      companyId: params.companyId, storeId: params.storeId, userId: params.userId, start, end, productId: rule.productId, countBy: way,
    });
    const currencyCode = entryCurrencyOf(rule.currency, me.commissionCurrency, store.country.currencyCode);
    const earned = earnedBy({
      type: (rule.type as CommissionType) ?? 'FIXED',
      value: Number(rule.value),
      tiers: parseTiers(rule.tiers),
      count: result.count,
      amount: result.amount,
      minorUnit: minorUnitOfEntry(currencyCode, store.country.minorUnit, store.country.currencyCode),
      minOrders: rule.minOrders,
    });
    const acc = kinds.get(kind) ?? { count: 0, ways: new Set<string>(), money: new Map<string, number>() };
    acc.count += result.count;
    acc.ways.add(way);
    acc.money.set(currencyCode, (acc.money.get(currencyCode) ?? 0) + earned.amount);
    kinds.set(kind, acc);
  }
  return (['UPSELL', 'CROSS_SELL'] as const)
    .filter((k) => kinds.has(k))
    .map((k) => {
      const acc = kinds.get(k)!;
      return {
        kind: k,
        count: acc.count,
        countBy: acc.ways.size > 1 ? ('MIXED' as const) : (([...acc.ways][0] as 'UNIT' | 'ORDER') ?? 'UNIT'),
        byCurrency: [...acc.money].map(([currencyCode, amount]) => ({ currencyCode, amount })),
      };
    });
}

/** HER sales line for the desk: asked after every action she takes, so it is kept for 30 seconds per (store, person) — the promise is shared by concurrent asks and a failed one is not kept. */
const mySalesCache = new Map<string, { at: number; value: Promise<MySales[]> }>();
export function cachedMySalesOf(tx: Tx, params: { companyId: string; storeId: string; userId: string; now: Date }): Promise<MySales[]> {
  const key = `${params.companyId}:${params.storeId}:${params.userId}`;
  const hit = mySalesCache.get(key);
  if (hit && params.now.getTime() - hit.at < STANDING_TTL_MS && params.now.getTime() >= hit.at) return hit.value;
  const value = mySalesOf(tx, params);
  mySalesCache.set(key, { at: params.now.getTime(), value });
  value.catch(() => { if (mySalesCache.get(key)?.value === value) mySalesCache.delete(key); });
  return value;
}
