/**
 * WHERE THE DAY STANDS (ج٦ of the commission plan) — what the screens say about the daily prize and the supervisor's share. Types and sentences only, with no imports
 * from the server: the desk's bundle reads it. Nothing here counts or pays anything — the figures come from the same readers the accrual uses
 * (`commission-standing.ts`), and the day becomes money only when it closes (`commission-period.ts`).
 */
import type { RankMeasure, RankTie } from './commission-rank';

/** One person in the running ranking of a prize rule. `place` is null for somebody not ranked (no figure, or under the rule's minimum). */
export interface PrizeRow {
  userId: string;
  name: string;
  count: number;
  place: number | null;
  /** How many whole prizes she would take were the day to close now (1, a fraction when a pool is split, 0 = none). */
  prizes: number;
}

/** A prize rule in force today and how the day stands under it. Rows run from the leader down. */
export interface PrizeStanding {
  ruleId: string;
  ruleName: string;
  /** The prize, in the rule's currency when it names one (null = each person's own, as the entry will be written). */
  value: number;
  currency: string | null;
  top: number;
  measure: RankMeasure;
  tie: RankTie;
  minOrders: number | null;
  rows: PrizeRow[];
}

/** What ONE person is told about a prize: her own figure and the leader's number — never a colleague's name. */
export interface MyPrize {
  ruleId: string;
  ruleName: string;
  value: number;
  currency: string | null;
  top: number;
  measure: RankMeasure;
  tie: RankTie;
  minOrders: number | null;
  count: number;
  place: number | null;
  prizes: number;
  leaderCount: number;
  /** How many are ranked so far. */
  ranked: number;
}

/** The supervisor's share this month, one figure per currency (two currencies are never added). */
export interface MyTeamShare {
  percent: number | null;
  members: number;
  month: string;
  byCurrency: { currencyCode: string; amount: number }[];
}

/**
 * أب سيل / كروس سيل — HER pieces sold in the span that is still running, and what they are worth if it closed now. One line per kind (the sum of her rules of that kind
 * in force; two currencies are never added). `count` is what the rule counts (every piece, or the delivered orders that have one — `countBy`).
 */
export interface MySales {
  kind: 'UPSELL' | 'CROSS_SELL';
  count: number;
  /** What the rules count — the words of the line change with it. */
  countBy: 'UNIT' | 'ORDER' | 'MIXED';
  byCurrency: { currencyCode: string; amount: number }[];
}

export const SALES_LABEL_AR: Record<MySales['kind'], string> = { UPSELL: 'أب سيل', CROSS_SELL: 'كروس سيل' };

/** Her own line of a prize, in the desk's words. */
export function prizeWords(p: MyPrize): string {
  const below = p.minOrders != null && p.count < p.minOrders;
  if (below) return `عندك ${p.count} — بتدخلي الترتيب من ${p.minOrders}`;
  if (p.place == null) return p.count > 0 ? `عندك ${p.count}` : 'لسا ما في شي محسوب اليوم';
  if (p.prizes > 0) {
    const shared = p.prizes < 1 ? ' (بتقتسميها مع اللي بتعادلك)' : '';
    return `مرتبتك ${p.place} بـ ${p.count} — الجائزة إلك لو انتهى اليوم هلّق${shared}`;
  }
  return `مرتبتك ${p.place} بـ ${p.count} — المتصدّرة عندها ${p.leaderCount}`;
}

/** The label of a place for the table: the leader's «١», or «—» for somebody not ranked. */
export const placeWords = (place: number | null): string => (place == null ? '—' : String(place));

/** «أول N مراتب» in correct Arabic: the first place, two, three to ten, more. */
export function placesWords(top: number): string {
  if (top === 1) return 'المرتبة الأولى';
  if (top === 2) return 'أول مرتبتين';
  return top <= 10 ? `أول ${top} مراتب` : `أول ${top} مرتبة`;
}

/** The same for her own desk, with the preposition: «للأولى» · «لأول اثنتين» · «لأول 3». */
export function placesForWords(top: number): string {
  if (top === 1) return 'للأولى';
  if (top === 2) return 'لأول اثنتين';
  return `لأول ${top}`;
}

/** The prize's currency when the rule names none: each person's own, so the figure is not read as the store's. */
export const OWN_CURRENCY_NOTE = ' (بعملة كل موظفة)';
