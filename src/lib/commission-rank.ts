/**
 * THE DAILY PRIZE OF A COMMISSION RULE (ج٥ of the commission plan).
 *
 * «أعلى مؤكِّدة بالطلبات المؤكَّدة اليوم تاخد ٥٠,٠٠٠»: a rule that pays a stated amount to whoever stood in the first places of the day's ranking among the people of a
 * role. The rule's own numbers, none fixed here: how many places are paid (`rankTop`), what is ranked (`rankMeasure`), what a tie means (`rankTie`), the smallest
 * figure a person needs to be ranked at all (the rule's `minOrders`) and the prize itself (the rule's `value`).
 *
 * Pure: it is given each person's figure for one closed day and says who stood where and what share of the prize each one takes. The money, the rounding by the
 * entry's currency and the ledger are the accrual's (`commission-period.ts`).
 *
 * TIES — the three the owner asked for, on the example «Rawda 18, Salwa 22, Rasha 22»:
 *   SPLIT    the places the tied people cover share one pool — the prize times the places covered — equally: two tied for first of ONE paid place share one prize.
 *   ALL      each of the tied takes the whole prize, whatever the places left.
 *   EARLIEST the tied are told apart by who REACHED the figure first (the time of the confirmation that made her count); the places go to the earliest, a full prize each.
 */
export const RANK_PRIZE = 'RANK_PRIZE';

/** What the day's ranking reads. The delivery rate and the per-order delivered count are not here: a rate is a ratio over weeks, and a delivery is not a day's work of the person. */
export const RANK_MEASURES = ['CONFIRMED_COUNT', 'SOURCED_COUNT', 'CROSS_SELL_UNITS', 'MULTI_UNIT_ORDERS'] as const;
export type RankMeasure = (typeof RANK_MEASURES)[number];

export const RANK_MEASURE_LABEL_AR: Record<RankMeasure, string> = {
  CONFIRMED_COUNT: 'عدد الطلبات المؤكَّدة',
  SOURCED_COUNT: 'عدد الطلبات التي جلبها',
  CROSS_SELL_UNITS: 'القطع التي أضافها بالمكالمة',
  MULTI_UNIT_ORDERS: 'طلبات وصلت بأكثر من قطعة',
};

export const RANK_TIES = ['SPLIT', 'ALL', 'EARLIEST'] as const;
export type RankTie = (typeof RANK_TIES)[number];

export const RANK_TIE_LABEL_AR: Record<RankTie, string> = {
  SPLIT: 'يقتسمونها بالتساوي',
  ALL: 'كل واحدة تاخد الجائزة كاملة',
  EARLIEST: 'للّي وصلت للرقم أول',
};

/** What the form opens with — the owner's numbers, all editable. */
export const DEFAULT_RANK_TOP = 1;
export const DEFAULT_RANK_MEASURE: RankMeasure = 'CONFIRMED_COUNT';
export const DEFAULT_RANK_TIE: RankTie = 'SPLIT';
export const DEFAULT_RANK_MIN_ORDERS = 10;
/** A hard ceiling on the paid places, so a typo cannot pay a whole team. */
export const RANK_TOP_MAX = 50;

/** The only measure that carries the time each order was confirmed — what «EARLIEST» needs. */
export const EARLIEST_MEASURE: RankMeasure = 'CONFIRMED_COUNT';

export interface RankRule {
  metric: string;
  period?: string | null;
  type?: string | null;
  value?: number | null;
  tiers?: unknown;
  appliesToRole?: string | null;
  appliesToUserId?: string | null;
  productId?: string | null;
  gateMinRate?: number | null;
  rankTop?: number | null;
  rankMeasure?: string | null;
  rankTie?: string | null;
  minOrders?: number | null;
}

/** Why a rule may not be written as a daily prize (or may not carry prize fields) — null when it may. */
export function rankProblem(rule: RankRule): string | null {
  const any = rule.rankTop != null || rule.rankMeasure != null || rule.rankTie != null;
  if (rule.metric !== RANK_PRIZE) return any ? 'خانات الترتيب لقاعدة «الجائزة اليومية» فقط' : null;

  if (rule.rankTop == null || !Number.isInteger(rule.rankTop) || rule.rankTop < 1 || rule.rankTop > RANK_TOP_MAX) {
    return `عدد المراتب اللي بتاخد الجائزة من 1 إلى ${RANK_TOP_MAX}`;
  }
  const measure = rule.rankMeasure ?? DEFAULT_RANK_MEASURE;
  if (!(RANK_MEASURES as readonly string[]).includes(measure)) return 'مقياس الترتيب غير معروف';
  const tie = rule.rankTie ?? DEFAULT_RANK_TIE;
  if (!(RANK_TIES as readonly string[]).includes(tie)) return 'طريقة التعادل غير معروفة';
  if (tie === 'EARLIEST' && measure !== EARLIEST_MEASURE) return '«للّي وصلت أول» تصلح مع عدد الطلبات المؤكَّدة فقط (هي اللي لها وقت تأكيد)';
  if (rule.period !== 'DAILY') return 'الجائزة يومية: اختر الفترة «يومي»';
  if (rule.type !== 'FIXED') return 'الجائزة مبلغ ثابت';
  if (!rule.value || !(rule.value > 0)) return 'أدخل مبلغ الجائزة';
  if (Array.isArray(rule.tiers) && rule.tiers.length > 0) return 'الجائزة مبلغ واحد — ما فيها شرائح';
  if (rule.appliesToUserId || !rule.appliesToRole) return 'الجائزة بين أفراد دور — اختر الدور ولا تحدّد موظفاً بعينه';
  if (rule.productId) return 'الجائزة على كل الطلبات — ما بتنحصر بمنتج';
  if (rule.gateMinRate != null) return 'الجائزة ما بتاخد حاجز نسبة التسليم';
  if (rule.minOrders != null && (!Number.isInteger(rule.minOrders) || rule.minOrders < 0)) return 'الحدّ الأدنى عدد صحيح';
  return null;
}

/** One person's figure for the day. `at` = when she reached it (epoch ms), read only when a tie is settled by `EARLIEST`. */
export interface RankCandidate {
  id: string;
  count: number;
  at?: number | null;
}

export interface RankAward {
  id: string;
  /** The place she stands on (a tie shares the best place it covers). */
  place: number;
  /** How many whole prizes she takes (1, or a fraction when a pool is split). */
  prizes: number;
  /** Whether others stood level with her. */
  tied: boolean;
}

/**
 * Who stands where and what share of the prize each takes. A person with nothing counted, or fewer than `minOrders`, is not ranked at all — she neither takes a
 * place nor pushes anybody down. The answer is the same whatever order the candidates come in.
 */
export function awardRank(candidates: RankCandidate[], o: { top: number; tie: RankTie; minOrders: number | null }): RankAward[] {
  const ranked = candidates
    .filter((c) => c.count > 0 && c.count >= (o.minOrders ?? 0))
    .sort((a, b) => b.count - a.count || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const awards: RankAward[] = [];
  let place = 1;
  for (let i = 0; i < ranked.length && place <= o.top; ) {
    let j = i;
    while (j + 1 < ranked.length && ranked[j + 1].count === ranked[i].count) j++;
    const group = ranked.slice(i, j + 1);
    // The paid places this group covers: from its first place to the last paid one.
    const slots = Math.min(o.top, place + group.length - 1) - place + 1;
    const tied = group.length > 1;

    if (!tied) awards.push({ id: group[0].id, place, prizes: 1, tied });
    else if (o.tie === 'ALL') group.forEach((c) => awards.push({ id: c.id, place, prizes: 1, tied }));
    else if (o.tie === 'SPLIT') group.forEach((c) => awards.push({ id: c.id, place, prizes: slots / group.length, tied }));
    else {
      const byTime = [...group].sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity) || (a.id < b.id ? -1 : 1));
      byTime.slice(0, slots).forEach((c, k) => awards.push({ id: c.id, place: place + k, prizes: 1, tied }));
    }
    place += group.length;
    i = j + 1;
  }
  return awards;
}

/** The label an entry carries, so a payslip reads back to the day's ranking. */
export function rankLabel(place: number, tied: boolean): string {
  return tied ? `المرتبة ${place} (تعادل)` : `المرتبة ${place}`;
}

/**
 * A pool shared by `n` people in whole minor units, summing EXACTLY to the pool: everybody takes the floor and the first `remainder` (in the order given — the callers
 * keep it by id) take one more. Three people sharing 50,000.00 get 16,666.67 / 16,666.67 / 16,666.66, never 3 × 16,666.67.
 */
export function splitMinor(poolMinor: number, n: number): number[] {
  const base = Math.floor(poolMinor / n);
  const extra = poolMinor - base * n;
  return Array.from({ length: n }, (_, k) => base + (k < extra ? 1 : 0));
}
