import type { Prisma } from '@prisma/client';
import { db } from './db';
import { periodOf } from './commission';
import { currentSpan } from './commission-period';
import { measure, reachedAt } from './commission-metrics';
import { awardRank, DEFAULT_RANK_MEASURE, DEFAULT_RANK_TIE, RANK_PRIZE, type RankCandidate, type RankMeasure, type RankTie } from './commission-rank';
import { TEAM_PERCENT } from './commission-team-shared';
import type { MyPrize, MyTeamShare, PrizeStanding } from './commission-standing-shared';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * HOW TODAY STANDS (ج٦) — READ ONLY. It writes nothing and decides nothing: the figures are the accrual's own readers (`measure`, `reachedAt`) and its own ranking
 * (`awardRank`), asked over the day still being worked, so the answer is «what the prize would be if the day closed now». The day is the one the accrual closes
 * (`currentSpan('DAILY')` — the same boundaries as `lastClosedSpan`). Money is made by `accrueRankPrize` once the day has closed, never here.
 */

/** The prize rules in force right now for a store, and the running ranking of each among the people of its role. */
export async function prizeStandings(tx: Tx, params: { companyId: string; storeId: string; now: Date }): Promise<PrizeStanding[]> {
  const rules = await tx.commissionRule.findMany({
    where: {
      companyId: params.companyId,
      storeId: params.storeId,
      isActive: true,
      metric: RANK_PRIZE,
      rankTop: { not: null },
      appliesToRole: { not: null },
      effectiveFrom: { lte: params.now },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: params.now } }],
    },
    orderBy: { effectiveFrom: 'asc' },
  });
  if (rules.length === 0) return [];

  const { start, end } = currentSpan('DAILY', params.now);
  const out: PrizeStanding[] = [];
  for (const rule of rules) {
    const people = await tx.user.findMany({
      where: { companyId: params.companyId, role: rule.appliesToRole as string, status: 'ACTIVE' },
      select: { id: true, name: true },
    });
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
    const ranked = candidates
      .filter((c) => c.count > 0 && c.count >= (minOrders ?? 0))
      .sort((a, b) => b.count - a.count || (a.id < b.id ? -1 : 1));
    const placeOf = new Map<string, number>();
    ranked.forEach((c, i) => placeOf.set(c.id, i > 0 && ranked[i - 1].count === c.count ? placeOf.get(ranked[i - 1].id)! : i + 1));

    const nameOf = new Map(people.map((p) => [p.id, p.name]));
    const rows = [...candidates]
      .sort((a, b) => b.count - a.count || (a.id < b.id ? -1 : 1))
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
