import type { Prisma } from '@prisma/client';
import { db } from './db';
import { periodOf } from './commission';
import { roundMinor } from './money';
import { countByOf, earnedBy, entryCurrencyOf, minorUnitOfEntry, parseTiers, type CommissionType, type Earned } from './commission-rules';
import { gateCounts, measure, reachedAt, sampleSize } from './commission-metrics';
import { awardRank, DEFAULT_RANK_MEASURE, DEFAULT_RANK_TIE, RANK_PRIZE, rankLabel, splitMinor, type RankCandidate, type RankTie } from './commission-rank';
import { gateVerdict } from './commission-gate';
import { EVERY_N_DAYS, maturedCycles, ruleCoversCycle } from './commission-cycle';
import { TEAM_PERCENT } from './commission-team-shared';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * COMMISSION THAT ONLY A CLOSED SPAN CAN ANSWER.
 *
 * "150 confirmed orders in a day pays this much each" is not a fact about
 * any one order: the hundred and fiftieth is what makes the first one worth
 * more, and nothing can be known until the day ends. So these rules are not
 * accrued at delivery like the others — they are accrued once, afterwards,
 * by the scheduler, against the span they cover.
 *
 * The entry carries its span, what was counted in it, and which band that
 * fell into, so the figure on a payslip can be read back to the work that
 * earned it. It carries no order id, because no single order earned it.
 *
 * Running twice is safe: one entry per (person, rule, span) is enforced by
 * the database, so a retried job cannot pay twice.
 */

export const SPANS = ['DAILY', 'WEEKLY', 'MONTHLY'] as const;
export type Span = (typeof SPANS)[number];

/**
 * The span that CLOSED most recently before `now`, in the company's own day.
 *
 * Deliberately the previous span, never the running one: accruing a day
 * while it is still being worked would write a figure that the next order
 * changes, and an entry that moves is not a record of anything.
 */
export function lastClosedSpan(span: Span, now: Date): { start: Date; end: Date } {
  const end = new Date(now);
  end.setHours(0, 0, 0, 0);

  if (span === 'DAILY') {
    const start = new Date(end);
    start.setDate(start.getDate() - 1);
    return { start, end };
  }
  if (span === 'WEEKLY') {
    // The working week here starts on Saturday, as the business calendar does.
    const daysSinceSaturday = (end.getDay() + 1) % 7;
    end.setDate(end.getDate() - daysSinceSaturday);
    const start = new Date(end);
    start.setDate(start.getDate() - 7);
    return { start, end };
  }
  const monthEnd = new Date(end.getFullYear(), end.getMonth(), 1);
  const start = new Date(monthEnd.getFullYear(), monthEnd.getMonth() - 1, 1);
  return { start, end: monthEnd };
}

/**
 * The span being worked RIGHT NOW, from its start up to this moment.
 *
 * The opposite decision from `lastClosedSpan`, and for the opposite reason.
 * Money must be final, so it accrues only on a closed span. A SCORE is a
 * measuring tool: a person shown last month's number in the middle of this
 * one cannot act on it, and everybody in a role is compared over the same
 * partial days anyway.
 *
 * Same week — starting Saturday — and same company day, because two
 * calendars in one system is how a Saturday becomes two different weeks.
 */
export function currentSpan(span: Span, now: Date): { start: Date; end: Date } {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);

  if (span === 'WEEKLY') {
    const daysSinceSaturday = (start.getDay() + 1) % 7;
    start.setDate(start.getDate() - daysSinceSaturday);
  } else if (span === 'MONTHLY') {
    start.setDate(1);
  }
  // Exclusive end, as every window in this system is.
  return { start, end: new Date(now) };
}

export interface PeriodRule {
  id: string;
  storeId: string | null;
  appliesToRole: string | null;
  appliesToUserId: string | null;
  type: string;
  value: number | Prisma.Decimal;
  metric: string;
  period: string;
  tiers: unknown;
  minOrders: number | null;
  productId: string | null;
  /** The currency the rule's amounts are written in (null = the person's, else the store's). */
  currency?: string | null;
  /** «كل N يوم» (ج٢): the span is `periodDays` from `periodAnchor`, paid `settleLagDays` after it ends. Null on every other rule. */
  periodDays?: number | null;
  periodAnchor?: Date | null;
  settleLagDays?: number | null;
  /** الحاجز (ج٣): see commission-gate.ts. All null = no gate. `gateMinRate` is a Decimal from the database. */
  gateMinRate?: number | Prisma.Decimal | null;
  gateInclusive?: boolean | null;
  gateMinSample?: number | null;
  gateBelowSample?: string | null;
  /** الجائزة اليومية (ج٥): see commission-rank.ts. All null on every other rule. */
  rankTop?: number | null;
  rankMeasure?: string | null;
  rankTie?: string | null;
  /** أب سيل / كروس سيل: `ORDER` counts once per delivered order that has a piece, anything else counts every piece. */
  countBy?: string | null;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  isActive: boolean;
}

export interface PeriodAccrualResult {
  created: number;
  amount: number;
  /** Why a person earned nothing, for the job's log. */
  skipped: Record<string, number>;
}

/** Everyone a rule applies to: one named person, or everyone in a role. */
async function peopleFor(
  tx: Tx,
  companyId: string,
  rule: PeriodRule
): Promise<{ id: string; role: string; commissionCurrency: string | null }[]> {
  if (rule.appliesToUserId) {
    const one = await tx.user.findFirst({
      where: { id: rule.appliesToUserId, companyId },
      select: { id: true, role: true, commissionCurrency: true },
    });
    return one ? [one] : [];
  }
  if (!rule.appliesToRole) return [];
  return tx.user.findMany({
    where: { companyId, role: rule.appliesToRole, status: 'ACTIVE' },
    select: { id: true, role: true, commissionCurrency: true },
  });
}

/**
 * Accrue every period rule of one store for a span that has closed.
 *
 * A rule is only applied when it was in force for the WHOLE span: a rule
 * that started mid-week did not govern the days before it, and paying it
 * over them would apply an agreement to work done under another.
 */
export async function accrueForPeriod(
  tx: Tx,
  params: {
    companyId: string;
    storeId: string;
    span: Span;
    start: Date;
    end: Date;
    minorUnit: number;
    currencyCode: string;
  }
): Promise<PeriodAccrualResult> {
  const rules = (await tx.commissionRule.findMany({
    where: {
      companyId: params.companyId,
      storeId: params.storeId,
      isActive: true,
      // A supervisor's percent (ج٤) has its own accrual (commission-team.ts): never counted here as a member's own rule.
      type: { not: TEAM_PERCENT },
      period: params.span,
      effectiveFrom: { lte: params.start },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: params.end } }],
    },
  })) as unknown as PeriodRule[];

  const tally: Tally = { created: 0, total: 0, skipped: {} };

  for (const rule of rules) {
    await accrueRuleOverSpan(tx, params, rule, params.start, params.end, tally);
  }

  return { created: tally.created, amount: tally.total, skipped: tally.skipped };
}

/**
 * Accrue every «كل N يوم» rule of one store for the newest span that has closed and matured.
 *
 * Each rule has its own span (its days, its anchor, its lag), so the span is found per rule, in the STORE's calendar, and a rule is applied only when it was in
 * force for the whole of it — the same rule the fixed spans keep. Running twice is safe for the same reason: one entry per (person, rule, span start).
 */
export async function accrueForCycles(
  tx: Tx,
  params: { companyId: string; storeId: string; timeZone: string; now: Date; minorUnit: number; currencyCode: string }
): Promise<PeriodAccrualResult> {
  const rules = (await tx.commissionRule.findMany({
    where: {
      companyId: params.companyId,
      storeId: params.storeId,
      type: { not: TEAM_PERCENT },
      period: EVERY_N_DAYS,
      // An ENDED rule is switched off at once, yet a span that closed before its end may not have matured: its pay is still owed. The whole-span check below decides.
      OR: [{ isActive: true }, { effectiveTo: { not: null } }],
    },
  })) as unknown as PeriodRule[];

  const tally: Tally = { created: 0, total: 0, skipped: {} };
  for (const rule of rules) {
    const cycles = maturedCycles(
      { periodDays: rule.periodDays ?? null, periodAnchor: rule.periodAnchor ?? null, settleLagDays: rule.settleLagDays ?? null },
      params.timeZone,
      params.now
    );
    // Empty is the normal state for most of the time: no span has matured yet. Silent.
    for (const cycle of cycles) {
      if (!ruleCoversCycle(rule, cycle)) { noteOf(tally, 'RULE_NOT_IN_FORCE_ALL_SPAN'); continue; }
      await accrueRuleOverSpan(tx, params, rule, cycle.start, cycle.end, tally);
    }
  }
  return { created: tally.created, amount: tally.total, skipped: tally.skipped };
}

interface Tally { created: number; total: number; skipped: Record<string, number> }
const noteOf = (t: Tally, why: string) => { t.skipped[why] = (t.skipped[why] ?? 0) + 1; };

/** What a closed span is worth for one person under one rule: the gate (ج٣), the count of the metric and the band it falls in. The accrual writes it as an entry; the correction of a returned order (commission-period-correction.ts) asks it again over the same span. */
export type PeriodEarning = { ok: true; earned: Earned; count: number; currencyCode: string } | { ok: false; reason: string };

export async function periodEarning(
  tx: Tx,
  params: { companyId: string; storeId: string; minorUnit: number; currencyCode: string },
  rule: PeriodRule,
  person: { id: string; commissionCurrency: string | null },
  start: Date,
  end: Date
): Promise<PeriodEarning> {
  const scope = { companyId: params.companyId, storeId: params.storeId, userId: person.id, start, end, productId: rule.productId, countBy: countByOf(rule.countBy) };

  // الحاجز (ج٣): a rule with a delivery-rate gate pays nobody who did not clear it over the span — read before the span is counted, from her own confirmed orders.
  if (rule.gateMinRate != null) {
    const counts = await gateCounts(tx, scope);
    const verdict = gateVerdict(
      { gateMinRate: Number(rule.gateMinRate), gateInclusive: rule.gateInclusive, gateMinSample: rule.gateMinSample, gateBelowSample: rule.gateBelowSample },
      counts
    );
    if (!verdict.open) return { ok: false, reason: verdict.reason };
  }

  const result = await measure(tx, rule.metric, scope);
  // The entry's currency (the rule's own, then the person's, then the store's) and its rounding by THAT currency's decimals.
  const currencyCode = entryCurrencyOf(rule.currency, person.commissionCurrency, params.currencyCode);
  const earned = earnedBy({
    type: (rule.type as CommissionType) ?? 'FIXED',
    value: Number(rule.value),
    tiers: parseTiers(rule.tiers),
    count: result.count,
    sample: rule.minOrders != null ? await sampleSize(tx, rule.metric, scope) : undefined,
    amount: result.amount,
    minorUnit: minorUnitOfEntry(currencyCode, params.minorUnit, params.currencyCode),
    minOrders: rule.minOrders,
  });
  if (earned.amount <= 0) return { ok: false, reason: earned.reason ?? 'NOTHING_EARNED' };
  return { ok: true, earned, count: result.count, currencyCode };
}

/** One rule over one CLOSED span, for everyone it applies to: one entry per (person, rule, span start). The same body for the fixed spans and for «كل N يوم». */
async function accrueRuleOverSpan(
  tx: Tx,
  params: { companyId: string; storeId: string; minorUnit: number; currencyCode: string },
  rule: PeriodRule,
  start: Date,
  end: Date,
  tally: Tally
): Promise<void> {
  const note = (why: string) => noteOf(tally, why);
  // The daily prize ranks the people of a role against each other, so it is read across all of them at once rather than person by person.
  if (rule.metric === RANK_PRIZE) return accrueRankPrize(tx, params, rule, start, end, tally);
  for (const person of await peopleFor(tx, params.companyId, rule)) {
    // One entry per person, rule and span — the job may run twice. Asked FIRST: a matured span stays the newest one for its whole length and the job looks at it every hour, so a span already paid costs one read, not a re-count.
    const existing = await tx.commissionEntry.findFirst({
      where: {
        userId: person.id,
        ruleId: rule.id,
        periodStart: start,
        // The original of a corrected span keeps its status and answers this; a replacement (CM-P1) is not looked for — the same partial index serves the read.
        replacesEntryId: null,
        status: { in: ['ACCRUED', 'PAYABLE', 'PAID'] },
      },
      select: { id: true },
    });
    if (existing) {
      note('ALREADY_ACCRUED');
      continue;
    }

    // What the span is worth for this person: the gate, the count and the band, in ONE function that the correction of a returned order reads too (below).
    const worth = await periodEarning(tx, params, rule, person, start, end);
    if (!worth.ok) {
      note(worth.reason);
      continue;
    }
    const { earned, count: counted, currencyCode } = worth;

    await tx.commissionEntry.create({
      data: {
        companyId: params.companyId,
        orderId: null,
        userId: person.id,
        role: person.role,
        ruleId: rule.id,
        amount: earned.amount,
        // The rule's currency where it names one, else the person's own where they have one — they are paid
        // in it, from whatever wallet holds the money.
        currencyCode,
        status: 'ACCRUED',
        // The month the span ENDED in: that is when the work was finished.
        periodMonth: periodOf(end),
        periodStart: start,
        periodEnd: end,
        counted,
        tierLabel: earned.tierLabel,
      },
    });
    tally.created++;
    tally.total += earned.amount;
  }
}

/**
 * THE DAILY PRIZE OF ONE CLOSED DAY (ج٥): the people of the rule's role are ranked by what the rule says (`rankMeasure`, default the orders they confirmed), and the
 * first `rankTop` places take the rule's stated amount — ties by `rankTie`. One entry per (person, rule, day): the same key the other period rules keep, so a
 * retried job cannot pay twice. It is an ordinary period entry (no order, a span, no source), nothing else — whatever the ledger does with those, it does with this.
 */
async function accrueRankPrize(
  tx: Tx,
  params: { companyId: string; storeId: string; minorUnit: number; currencyCode: string },
  rule: PeriodRule,
  start: Date,
  end: Date,
  tally: Tally
): Promise<void> {
  // A prize rule with no places is not one the door could have written: it pays nothing rather than guess.
  if (rule.rankTop == null) {
    noteOf(tally, 'PRIZE_WITHOUT_PLACES');
    return;
  }
  const people = await peopleFor(tx, params.companyId, rule);
  if (people.length === 0) return;

  // Asked FIRST and once: a day already ranked costs one read, not a recount of the whole team every hour.
  const done = await tx.commissionEntry.findMany({
    // By her people, so the read rides the (userId, ruleId, period_start) index instead of scanning the entries.
    where: { userId: { in: people.map((p) => p.id) }, ruleId: rule.id, periodStart: start, status: { in: ['ACCRUED', 'PAYABLE', 'PAID'] } },
    select: { userId: true },
  });
  if (done.length > 0) {
    // A prize is decided once for the day; a person added later must not change a ranking already paid.
    noteOf(tally, 'ALREADY_ACCRUED');
    return;
  }

  const metric = rule.rankMeasure ?? DEFAULT_RANK_MEASURE;
  const tie = (rule.rankTie ?? DEFAULT_RANK_TIE) as RankTie;
  const figures = new Map<string, { count: number; orderIds: string[] }>();
  for (const person of people) {
    const result = await measure(tx, metric, {
      companyId: params.companyId, storeId: params.storeId, userId: person.id, start, end, productId: null,
    });
    figures.set(person.id, { count: result.count, orderIds: result.orderIds });
  }

  const candidates: RankCandidate[] = people.map((p) => ({ id: p.id, count: figures.get(p.id)!.count }));
  // «Who reached it first» is read only for the people a tie would have to separate.
  if (tie === 'EARLIEST') {
    const level = new Map<number, number>();
    for (const c of candidates) level.set(c.count, (level.get(c.count) ?? 0) + 1);
    for (const c of candidates) {
      if ((level.get(c.count) ?? 0) > 1) c.at = await reachedAt(tx, figures.get(c.id)!.orderIds);
    }
  }

  const awards = awardRank(candidates, { top: rule.rankTop ?? 1, tie, minOrders: rule.minOrders ?? null });
  if (awards.length === 0) {
    noteOf(tally, 'NO_ONE_RANKED');
    return;
  }

  const byId = new Map(people.map((p) => [p.id, p]));
  // A split pool is shared in whole minor units so the entries add up to the pool exactly (the rounding of each share alone could be a minor unit over or under).
  const splitShare = new Map<string, number>();
  if (tie === 'SPLIT') {
    const groups = new Map<number, typeof awards>();
    for (const a of awards) groups.set(a.place, [...(groups.get(a.place) ?? []), a]);
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      const person = byId.get(group[0].id)!;
      const code = entryCurrencyOf(rule.currency, person.commissionCurrency, params.currencyCode);
      const minor = minorUnitOfEntry(code, params.minorUnit, params.currencyCode);
      const pool = Math.round(roundMinor(Number(rule.value) * group.reduce((s, a) => s + a.prizes, 0), minor) * 10 ** minor);
      splitMinor(pool, group.length).forEach((m, k) => splitShare.set(group[k].id, m / 10 ** minor));
    }
  }
  for (const award of awards) {
    const person = byId.get(award.id)!;
    const currencyCode = entryCurrencyOf(rule.currency, person.commissionCurrency, params.currencyCode);
    const amount = splitShare.get(award.id) ?? roundMinor(Number(rule.value) * award.prizes, minorUnitOfEntry(currencyCode, params.minorUnit, params.currencyCode));
    if (amount <= 0) {
      noteOf(tally, 'NOTHING_EARNED');
      continue;
    }
    await tx.commissionEntry.create({
      data: {
        companyId: params.companyId,
        orderId: null,
        userId: person.id,
        role: person.role,
        ruleId: rule.id,
        amount,
        currencyCode,
        status: 'ACCRUED',
        periodMonth: periodOf(end),
        periodStart: start,
        periodEnd: end,
        counted: figures.get(person.id)!.count,
        tierLabel: rankLabel(award.place, award.tied),
      },
    });
    tally.created++;
    tally.total += amount;
  }
}
