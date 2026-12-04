import type { BreakdownRow, Dimension, Direction, Figure, FigureKey, PulledOrder, RuleMetrics, SampleKind } from './types';
import { DIMENSIONS } from './types';

/**
 * THE NUMBERS OF «أداء القاعدة» (RE5b) — PURE: the same two cohorts always give the same answer, whatever order their orders come in. No clock, no database, no model.
 *
 * `ruleMetrics(cohort, baseline)`: the rule's own pulled orders against what the SAME girls did in the SAME hours of the SAME weekdays (and buckets) when the rule did not deal
 * (the reader builds that baseline; this file only counts). Six figures, each with its «قاعدة الاحتساب» sentence — the numerator and the denominator in words — its baseline and the
 * ↑/↓ difference, so «أحسن» means better than what would have happened anyway. Under `SMALL_SAMPLE` orders the verdict is replaced by «عيّنة صغيرة» (the figure itself is still shown, with its numbers).
 * A zero denominator is `null` — never 0, never a guess. Nothing here reads or holds money.
 */

export const SMALL_SAMPLE = 30;
export const SMALL_SAMPLE_AR = 'عيّنة صغيرة';
export const NO_BASELINE_AR = 'ما في فترة مقارنة';
export const SMALL_BASELINE_AR = 'المقارنة على عيّنة صغيرة';
export const PENDING_DELIVERY_AR = 'لسا ما كمل (طلبات بالطريق)';
export const NOTHING_TO_COUNT_AR = 'ما في طلبات تنحسب منها';

export const WEEKDAY_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const;

const round1 = (n: number): number => Math.round(n * 10) / 10;
const pct = (num: number, den: number): number | null => (den > 0 ? round1((num / den) * 100) : null);

export const sampleOf = (n: number): SampleKind => (n === 0 ? 'NONE' : n < SMALL_SAMPLE ? 'SMALL' : 'OK');

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return round1(sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2);
}

/** Working hours: the slots (girl × local day × hour) in which she pulled at least one order. */
const workingHours = (orders: readonly PulledOrder[]): number => new Set(orders.map((o) => `${o.agentId}|${o.dayKey}|${o.hour}`)).size;

interface Raw {
  value: number | null;
  numerator: number | null;
  denominator: number | null;
  pending: number;
}

function rawOf(key: FigureKey, orders: readonly PulledOrder[]): Raw {
  const n = orders.length;
  const none: Raw = { value: null, numerator: null, denominator: null, pending: 0 };
  switch (key) {
    case 'pulled':
      return { value: n, numerator: n, denominator: null, pending: 0 };
    case 'reached': {
      const num = orders.filter((o) => o.reached).length;
      return { value: pct(num, n), numerator: num, denominator: n, pending: 0 };
    }
    case 'confirmed': {
      const num = orders.filter((o) => o.confirmed).length;
      return { value: pct(num, n), numerator: num, denominator: n, pending: 0 };
    }
    case 'delivered': {
      const confirmed = orders.filter((o) => o.confirmed);
      const num = confirmed.filter((o) => o.delivery === 'DELIVERED').length;
      return { value: pct(num, confirmed.length), numerator: num, denominator: confirmed.length, pending: confirmed.filter((o) => o.delivery === 'ON_THE_WAY' || o.delivery === 'NONE').length };
    }
    case 'firstCall': {
      const times = orders.flatMap((o) => (o.firstCallMinutes === null ? [] : [o.firstCallMinutes]));
      return times.length === 0 ? none : { value: median(times), numerator: times.length, denominator: n, pending: 0 };
    }
    case 'perHour': {
      const hours = workingHours(orders);
      return hours === 0 ? none : { value: round1(n / hours), numerator: n, denominator: hours, pending: 0 };
    }
  }
}

const LABEL_AR: Record<FigureKey, string> = {
  pulled: 'طلبات انسحبت',
  reached: 'وصلنا للزبون %',
  confirmed: 'تأكدت %',
  delivered: 'انسلّمت %',
  firstCall: 'وسيط الدقائق لأول مكالمة',
  perHour: 'طلبات بالساعة',
};
const UNIT: Record<FigureKey, Figure['unit']> = { pulled: 'COUNT', reached: 'PERCENT', confirmed: 'PERCENT', delivered: 'PERCENT', firstCall: 'MINUTES', perHour: 'PER_HOUR' };
/** Only a lower «minutes to first call» is better; for the rest higher is better. «طلبات انسحبت» has no better or worse: it is volume. */
const BETTER_WHEN: Partial<Record<FigureKey, 'HIGHER' | 'LOWER'>> = { reached: 'HIGHER', confirmed: 'HIGHER', delivered: 'HIGHER', firstCall: 'LOWER', perHour: 'HIGHER' };

/** «قاعدة الاحتساب»: the sentence under each figure, with its own numbers when there are any. */
export function ruleOfFigure(key: FigureKey, raw: Raw): string {
  const nums = (n: number | null, d: number | null) => (n !== null && d !== null ? ` (${n} من ${d})` : '');
  switch (key) {
    case 'pulled':
      return 'عدد الطلبات اللي سحبتها القاعدة (كل طلب مرة وحدة) بالفترة اللي كانت شغّالة فيها.';
    case 'reached':
      return `الطلبات اللي انرد عليها بمكالمة بعد السحب ÷ كل الطلبات اللي انسحبت${nums(raw.numerator, raw.denominator)}.`;
    case 'confirmed':
      return `الطلبات اللي صارت «مؤكدة» ÷ كل الطلبات اللي انسحبت${nums(raw.numerator, raw.denominator)}.`;
    case 'delivered':
      return `الطلبات اللي حالة شحنها «تم التسليم» أو «تسليم جزئي» ÷ الطلبات المؤكدة بس${nums(raw.numerator, raw.denominator)}.`;
    case 'firstCall':
      return `الوسيط (النص) لدقائق ما بين السحب وأول مكالمة بعده، للطلبات اللي انعمل عليها مكالمة${nums(raw.numerator, raw.denominator)}.`;
    case 'perHour':
      return `الطلبات اللي انسحبت ÷ ساعات الشغل (كل ساعة سحبت فيها موظفة طلب وحدة على الأقل بيوم، وتنعدّ مرة)${nums(raw.numerator, raw.denominator)}.`;
  }
}

function figureOf(key: FigureKey, cohort: readonly PulledOrder[], baseline: readonly PulledOrder[]): Figure {
  const own = rawOf(key, cohort);
  const base = rawOf(key, baseline);
  const small = cohort.length < SMALL_SAMPLE;
  const baselineSmall = baseline.length < SMALL_SAMPLE;
  let verdictAr: string | null = null;
  let diff: number | null = null;
  let direction: Direction | null = null;
  let better: boolean | null = null;
  if (key === 'pulled') {
    // Volume is not a verdict: no arrow, no better or worse.
    verdictAr = small && cohort.length > 0 ? SMALL_SAMPLE_AR : null;
  } else if (small) {
    verdictAr = SMALL_SAMPLE_AR;
  } else if (baseline.length === 0) {
    verdictAr = NO_BASELINE_AR;
  } else if (baselineSmall) {
    verdictAr = SMALL_BASELINE_AR;
  } else if (own.value === null || base.value === null) {
    verdictAr = own.value === null ? NOTHING_TO_COUNT_AR : NO_BASELINE_AR;
  } else {
    diff = round1(own.value - base.value);
    direction = diff > 0 ? 'UP' : diff < 0 ? 'DOWN' : 'SAME';
    const prefer = BETTER_WHEN[key];
    better = direction === 'SAME' || !prefer ? null : (prefer === 'HIGHER') === (direction === 'UP');
  }
  const noteAr = own.value === null && own.denominator !== null ? NOTHING_TO_COUNT_AR : key === 'delivered' && own.pending > 0 ? PENDING_DELIVERY_AR : null;
  return {
    key, labelAr: LABEL_AR[key], unit: UNIT[key], value: own.value, numerator: own.numerator, denominator: own.denominator, ruleAr: ruleOfFigure(key, own),
    baseline: key === 'pulled' ? null : base.value, diff, direction, better, verdictAr, pending: own.pending, noteAr: key === 'firstCall' && own.value === null ? 'ما في مكالمات بعد السحب' : noteAr,
  };
}

const keyOf: Record<Dimension, (o: PulledOrder) => string> = {
  agent: (o) => o.agentId,
  hour: (o) => String(o.hour).padStart(2, '0'),
  weekday: (o) => String(o.weekday),
  source: (o) => o.source ?? '—',
  product: (o) => o.productId ?? '—',
};

/** How a breakdown key is said: hours and weekdays here, people and products by the reader's `labelOf` (names only where the viewer may see them). */
export type LabelOf = (dimension: Dimension, key: string) => string;
export const defaultLabelOf: LabelOf = (dimension, key) => {
  if (dimension === 'hour') return `${key}:00`;
  if (dimension === 'weekday') return WEEKDAY_AR[Number(key)] ?? key;
  return key;
};

function breakdown(dimension: Dimension, cohort: readonly PulledOrder[], labelOf: LabelOf): BreakdownRow[] {
  const groups = new Map<string, PulledOrder[]>();
  for (const o of cohort) {
    const k = keyOf[dimension](o);
    const g = groups.get(k);
    if (g) g.push(o);
    else groups.set(k, [o]);
  }
  const rows: BreakdownRow[] = [...groups.entries()].map(([key, orders]) => {
    const sample = sampleOf(orders.length);
    return {
      key,
      labelAr: labelOf(dimension, key),
      pulled: orders.length,
      reachedPct: rawOf('reached', orders).value,
      confirmedPct: rawOf('confirmed', orders).value,
      deliveredPct: rawOf('delivered', orders).value,
      sample,
      verdictAr: sample === 'SMALL' ? SMALL_SAMPLE_AR : null,
    };
  });
  // Most orders first; the key breaks the tie, so the order is the same however the cohort came.
  return rows.sort((a, b) => b.pulled - a.pulled || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

const FIGURES: readonly FigureKey[] = ['pulled', 'reached', 'confirmed', 'delivered', 'firstCall', 'perHour'];

export function ruleMetrics(cohort: readonly PulledOrder[], baseline: readonly PulledOrder[], labelOf: LabelOf = defaultLabelOf): RuleMetrics {
  const sample = sampleOf(cohort.length);
  return {
    sample,
    sampleAr: sample === 'SMALL' ? SMALL_SAMPLE_AR : null,
    pulled: cohort.length,
    baselinePulled: baseline.length,
    figures: FIGURES.map((k) => figureOf(k, cohort, baseline)),
    breakdowns: Object.fromEntries(DIMENSIONS.map((d) => [d, breakdown(d, cohort, labelOf)])) as RuleMetrics['breakdowns'],
  };
}
