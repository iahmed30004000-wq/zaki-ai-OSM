import type { BucketKey } from '../registry';

/**
 * THE SHAPES OF «أداء القاعدة» (RE5b). Counts, percents and minutes only: an order is an opaque id's outcome — no customer field, and NO MONEY (no amount, price or total) exists in any
 * type here, and the source-guard test keeps it so. The numbers are computed from the pulls' own history lines, the contact attempts and the order's status codes; no model touches them.
 */

/** A stretch of time, in epoch milliseconds: `from` inclusive, `to` exclusive. */
export interface Span {
  fromMs: number;
  toMs: number;
}

/** What shipping says about a confirmed order, in the words the figures need. */
export type DeliveryState = 'DELIVERED' | 'FAILED' | 'ON_THE_WAY' | 'NONE';

/** One pulled order and what came of it. */
export interface PulledOrder {
  orderId: string;
  agentId: string;
  pulledAtMs: number;
  /** The store's local hour (0–23) and weekday (0 = Sunday) of the pull. */
  hour: number;
  weekday: number;
  /** The store's local calendar day of the pull, `YYYY-MM-DD` — with the agent and the hour it counts a working hour once. */
  dayKey: string;
  bucket: BucketKey | null;
  source: string | null;
  productId: string | null;
  /** A call after the pull was answered. */
  reached: boolean;
  confirmed: boolean;
  delivery: DeliveryState;
  /** Minutes from the pull to the first call after it; null = no call yet. */
  firstCallMinutes: number | null;
}

export type SampleKind = 'OK' | 'SMALL' | 'NONE';
export type Direction = 'UP' | 'DOWN' | 'SAME';

export const FIGURE_KEYS = ['pulled', 'reached', 'confirmed', 'delivered', 'firstCall', 'perHour'] as const;
export type FigureKey = (typeof FIGURE_KEYS)[number];
export type FigureUnit = 'COUNT' | 'PERCENT' | 'MINUTES' | 'PER_HOUR';

/** One figure of the panel with everything needed to trust it: its formula in words, the numbers behind it, the baseline and the verdict. */
export interface Figure {
  key: FigureKey;
  labelAr: string;
  unit: FigureUnit;
  /** Null = nothing to compute from (a zero denominator): the screen says so instead of 0. */
  value: number | null;
  numerator: number | null;
  denominator: number | null;
  /** «قاعدة الاحتساب» — the numerator and the denominator in words. Always present. */
  ruleAr: string;
  baseline: number | null;
  /** value − baseline, in the figure's own unit (percentage points for a percent). Null with no verdict. */
  diff: number | null;
  direction: Direction | null;
  /** The difference is for the better (a lower «minutes to first call» is the better); null with no verdict or no direction to prefer. */
  better: boolean | null;
  /** The sentence that stands where the verdict would: «عيّنة صغيرة», «ما في فترة مقارنة»… Null when the verdict stands. */
  verdictAr: string | null;
  /** Delivered % only: a confirmed order of the cohort has not reached a final shipping state. */
  pending: number;
  noteAr: string | null;
}

export type Dimension = 'agent' | 'hour' | 'weekday' | 'source' | 'product';
export const DIMENSIONS: readonly Dimension[] = ['agent', 'hour', 'weekday', 'source', 'product'];

export interface BreakdownRow {
  key: string;
  labelAr: string;
  pulled: number;
  reachedPct: number | null;
  confirmedPct: number | null;
  deliveredPct: number | null;
  sample: SampleKind;
  verdictAr: string | null;
}

export interface RuleMetrics {
  sample: SampleKind;
  sampleAr: string | null;
  pulled: number;
  baselinePulled: number;
  figures: Figure[];
  breakdowns: Record<Dimension, BreakdownRow[]>;
}

/** What the reader hands the metrics: the rule's own orders, and what the same girls, hours and weekdays did when the rule did not deal. */
export interface RuleResults {
  cohort: PulledOrder[];
  baseline: PulledOrder[];
  /** The reader stopped at its cap: older pulls were left out. */
  truncated: boolean;
}
