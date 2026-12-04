import { NO_BASELINE_AR, SMALL_SAMPLE, SMALL_SAMPLE_AR, ruleMetrics, sampleOf } from '../performance/metrics';
import type { Direction, Figure, FigureKey, FigureUnit, SampleKind } from '../performance/types';
import type { HeatOrder } from './heatmap';

/**
 * «قارن قاعدتين أو خطتين» (RE5c) — PURE: two arms over the SAME cohort of pulled orders, counted by RE5b's own `ruleMetrics` (no second copy of a figure's formula).
 *
 * An arm is a rule, or a plan = the union of its rules. Its orders are the ones its rules' layers dealt; an order both arms dealt is in NEITHER (it says nothing about which is better).
 * To compare fairly the two arms are cut to the SAME hours and weekdays: only the (hour, weekday) cells where BOTH dealt at least one order are kept. When those shared cells are too few
 * the answer says so instead of comparing. The figures are side by side with the difference (A − B) and which side is better; each shows its «قاعدة الاحتساب». A verdict sentence stands
 * only when BOTH arms have `SMALL_SAMPLE` orders or more in the shared cells — otherwise «عيّنة صغيرة — ما في حكم». A tie is no winner. No money, no customer field.
 */

export interface Arm {
  /** The rule ids the arm is made of (one for a rule, the plan's rules for a plan). */
  ruleIds: readonly string[];
  labelAr: string;
}

export const MIN_SHARED_CELLS = 3;
export const SMALL_VERDICT_AR = `${SMALL_SAMPLE_AR} — ما في حكم`;
export const LOW_OVERLAP_AR = 'القاعدتين اشتغلوا بساعات وأيام مختلفة تقريباً — التداخل قليل فالمقارنة مش عادلة.';
export const NO_ORDERS_AR = 'وحدة من القاعدتين (أو الاثنتين) ما سحبت طلبات بالفترة.';

export interface ArmFigure {
  value: number | null;
  numerator: number | null;
  denominator: number | null;
  ruleAr: string;
  verdictAr: string | null;
}
export interface CompareRow {
  key: FigureKey;
  labelAr: string;
  unit: FigureUnit;
  a: ArmFigure;
  b: ArmFigure;
  /** a − b in the figure's own unit; null when either side has no value. */
  diff: number | null;
  /** The direction of a relative to b. */
  direction: Direction | null;
  /** Which side is better on this figure; null for a tie, for volume, or with no difference to speak of. */
  better: 'A' | 'B' | null;
}
export interface Comparison {
  a: { labelAr: string; orders: number; sample: SampleKind };
  b: { labelAr: string; orders: number; sample: SampleKind };
  /** The (hour, weekday) cells both arms dealt in — the comparison is made on these only. */
  sharedCells: number;
  /** Orders left out because both arms dealt them. */
  bothDealt: number;
  rows: CompareRow[];
  /** `ok` = the figures are comparable; the others say why they are not (`rows` is then empty). */
  status: 'OK' | 'NO_ORDERS' | 'LOW_OVERLAP';
  /** The verdict, only with both samples ≥ 30 on the shared cells; otherwise null. */
  winner: 'A' | 'B' | 'TIE' | null;
  /** The sentence that stands where the verdict does — «عيّنة صغيرة — ما في حكم» or the verdict itself, or why there is nothing to compare. Always present. */
  verdictAr: string;
}

const cellOf = (o: HeatOrder): string => `${o.hour}|${o.weekday}`;
const BETTER_WHEN: Partial<Record<FigureKey, 'HIGHER' | 'LOWER'>> = { reached: 'HIGHER', confirmed: 'HIGHER', delivered: 'HIGHER', firstCall: 'LOWER', perHour: 'HIGHER' };
const round1 = (n: number): number => Math.round(n * 10) / 10;

const armFigure = (f: Figure): ArmFigure => ({ value: f.value, numerator: f.numerator, denominator: f.denominator, ruleAr: f.ruleAr, verdictAr: f.verdictAr });

/** The figures of two cuts of orders side by side (RE5b's own `ruleMetrics`, counted, never re-implemented): difference a − b, which side is better. The experiment's judge reads the same rows. */
export function compareFigures(cutA: readonly HeatOrder[], cutB: readonly HeatOrder[]): CompareRow[] {
  const mA = ruleMetrics(cutA, []).figures;
  const mB = ruleMetrics(cutB, []).figures;
  return mA.map((fa, i) => {
    const fb = mB[i];
    const diff = fa.value !== null && fb.value !== null ? round1(fa.value - fb.value) : null;
    const direction: Direction | null = diff === null ? null : diff > 0 ? 'UP' : diff < 0 ? 'DOWN' : 'SAME';
    const prefer = BETTER_WHEN[fa.key];
    const better = diff === null || diff === 0 || !prefer ? null : (prefer === 'HIGHER') === (diff > 0) ? 'A' : 'B';
    return { key: fa.key, labelAr: fa.labelAr, unit: fa.unit, a: armFigure(fa), b: armFigure(fb), diff, direction, better };
  });
}

export function compareRules(orders: readonly HeatOrder[], a: Arm, b: Arm): Comparison {
  const idsA = new Set(a.ruleIds);
  const idsB = new Set(b.ruleIds);
  const dealtBy = (o: HeatOrder, ids: Set<string>): boolean => o.rules.some((r) => ids.has(r));
  let bothDealt = 0;
  const ownA: HeatOrder[] = [];
  const ownB: HeatOrder[] = [];
  for (const o of orders) {
    const inA = dealtBy(o, idsA);
    const inB = dealtBy(o, idsB);
    if (inA && inB) bothDealt++;
    else if (inA) ownA.push(o);
    else if (inB) ownB.push(o);
  }
  const cellsA = new Set(ownA.map(cellOf));
  const shared = new Set([...new Set(ownB.map(cellOf))].filter((c) => cellsA.has(c)));
  const cutA = ownA.filter((o) => shared.has(cellOf(o)));
  const cutB = ownB.filter((o) => shared.has(cellOf(o)));
  const head = { a: { labelAr: a.labelAr, orders: cutA.length, sample: sampleOf(cutA.length) }, b: { labelAr: b.labelAr, orders: cutB.length, sample: sampleOf(cutB.length) }, sharedCells: shared.size, bothDealt };

  if (ownA.length === 0 || ownB.length === 0) return { ...head, rows: [], status: 'NO_ORDERS', winner: null, verdictAr: NO_ORDERS_AR };
  if (shared.size < MIN_SHARED_CELLS) return { ...head, rows: [], status: 'LOW_OVERLAP', winner: null, verdictAr: LOW_OVERLAP_AR };

  const rows = compareFigures(cutA, cutB);
  const enough = cutA.length >= SMALL_SAMPLE && cutB.length >= SMALL_SAMPLE;
  const main = rows.find((r) => r.key === 'confirmed');
  if (!enough) return { ...head, rows, status: 'OK', winner: null, verdictAr: SMALL_VERDICT_AR };
  if (!main || main.diff === null) return { ...head, rows, status: 'OK', winner: null, verdictAr: NO_BASELINE_AR };
  if (main.diff === 0) return { ...head, rows, status: 'OK', winner: 'TIE', verdictAr: `القاعدتين متساويتين بنسبة التأكيد (${main.a.value}%) — ما في فايز.` };
  const win = main.better === 'A' ? a : b;
  const lose = main.better === 'A' ? b : a;
  const [wv, lv] = main.better === 'A' ? [main.a.value, main.b.value] : [main.b.value, main.a.value];
  return {
    ...head, rows, status: 'OK', winner: main.better,
    verdictAr: `الأفضل بنسبة التأكيد: ${win.labelAr} (${wv}%) على ${lose.labelAr} (${lv}%) — فرق ${Math.abs(main.diff)} نقطة، على ${cutA.length} و${cutB.length} طلب بنفس الساعات والأيام.`,
  };
}
