import { SMALL_SAMPLE_AR, WEEKDAY_AR, sampleOf } from '../performance/metrics';
import type { PulledOrder, SampleKind } from '../performance/types';

/**
 * THE HEATMAP OF «التحليل» (RE5c) — PURE: the same orders always give the same grid, whatever order they come in. No clock, no database, no model, no money.
 *
 * `confirmedHeatmap(orders)`: store-local hour × weekday, each cell with its numerator (orders that became «مؤكدة») and denominator (orders pulled in that hour of that weekday), the
 * percent (null on a zero denominator — never 0), «عيّنة صغيرة» under `SMALL_SAMPLE`, and the RULE OVERLAY: the rule that dealt most of the cell's orders (the smaller id on a tie).
 * An order counts once, in the cell of its pull. The `ruleAr` sentence — «قاعدة الاحتساب» — says what the percent is made of.
 */

/** An order of the cohort and the rules whose layers dealt it. Ids, times and outcomes only. */
export type HeatOrder = PulledOrder & { rules: readonly string[] };

export interface HeatCell {
  hour: number;
  weekday: number;
  pulled: number;
  confirmed: number;
  /** Null = nothing was pulled in this cell. */
  confirmedPct: number | null;
  sample: SampleKind;
  /** The rule that dealt most of the cell's orders, and how many of them — null when no rule dealt any (today's base rules did the work). */
  topRuleId: string | null;
  topRuleOrders: number;
  /** The rules that dealt at least one order of the cell, most orders first. */
  rules: { ruleId: string; orders: number }[];
}

export interface Heatmap {
  /** The store-local hours drawn, ascending. */
  hours: number[];
  /** Weekdays 0 (Sunday) … 6, always all seven. */
  weekdays: number[];
  cells: HeatCell[];
  pulled: number;
  confirmed: number;
  confirmedPct: number | null;
  sample: SampleKind;
  /** «قاعدة الاحتساب» of every percent on the grid. Always present. */
  ruleAr: string;
}

export const HEATMAP_RULE_AR = 'نسبة التأكيد = الطلبات اللي صارت «مؤكدة» ÷ كل الطلبات اللي انسحبت بهالساعة وهاليوم من الأسبوع (كل طلب مرة وحدة، بساعة سحبه بتوقيت المتجر).';
export const WEEKDAYS: readonly number[] = [0, 1, 2, 3, 4, 5, 6];

const round1 = (n: number): number => Math.round(n * 10) / 10;
const pct = (num: number, den: number): number | null => (den > 0 ? round1((num / den) * 100) : null);
const byId = (a: { ruleId: string }, b: { ruleId: string }): number => (a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0);

/** `hours`: the working hours to draw; by default every hour at least one order was pulled in. Orders outside the given hours are left out of the grid (and of its totals). */
export function confirmedHeatmap(orders: readonly HeatOrder[], hours?: readonly number[]): Heatmap {
  const drawn = hours ? [...new Set(hours)].sort((a, b) => a - b) : [...new Set(orders.map((o) => o.hour))].sort((a, b) => a - b);
  const wanted = new Set(drawn);
  const used = orders.filter((o) => wanted.has(o.hour));
  const groups = new Map<string, HeatOrder[]>();
  for (const o of used) {
    const key = `${o.hour}|${o.weekday}`;
    const g = groups.get(key);
    if (g) g.push(o);
    else groups.set(key, [o]);
  }
  const cells: HeatCell[] = [];
  for (const hour of drawn) {
    for (const weekday of WEEKDAYS) {
      const own = groups.get(`${hour}|${weekday}`) ?? [];
      const counts = new Map<string, number>();
      for (const o of own) for (const r of new Set(o.rules)) counts.set(r, (counts.get(r) ?? 0) + 1);
      const rules = [...counts.entries()].map(([ruleId, n]) => ({ ruleId, orders: n })).sort((a, b) => b.orders - a.orders || byId(a, b));
      const confirmed = own.filter((o) => o.confirmed).length;
      cells.push({
        hour, weekday, pulled: own.length, confirmed, confirmedPct: pct(confirmed, own.length), sample: sampleOf(own.length),
        topRuleId: rules[0]?.ruleId ?? null, topRuleOrders: rules[0]?.orders ?? 0, rules,
      });
    }
  }
  const confirmed = used.filter((o) => o.confirmed).length;
  return { hours: drawn, weekdays: [...WEEKDAYS], cells, pulled: used.length, confirmed, confirmedPct: pct(confirmed, used.length), sample: sampleOf(used.length), ruleAr: HEATMAP_RULE_AR };
}

/** The sentence a hover or a focus says: «الأحد 14:00 — 62% تأكيد من 48 طلب — بقاعدة X». A small sample says so; an empty cell says nothing was pulled. */
export function cellSentence(cell: HeatCell, ruleName: (ruleId: string) => string): string {
  const when = `${WEEKDAY_AR[cell.weekday]} ${String(cell.hour).padStart(2, '0')}:00`;
  if (cell.pulled === 0) return `${when} — ما انسحب ولا طلب`;
  const rule = cell.topRuleId === null ? 'بالقواعد الأساسية' : `بقاعدة ${ruleName(cell.topRuleId)}`;
  const small = cell.sample === 'SMALL' ? ` — ${SMALL_SAMPLE_AR}` : '';
  return `${when} — ${cell.confirmedPct}% تأكيد من ${cell.pulled} طلب — ${rule}${small}`;
}
