import type { RuleMetrics } from '@/lib/confirmation-center/rules-engine/performance/types';

/** What the performance door answers (RE5b). Counts, percents and minutes only — no customer field and no money in any of it. */
export interface RuleLifeAnswer {
  ruleId: string;
  nameAr: string;
  everActive: boolean;
  activeNow: boolean;
  ended: boolean;
}
export interface RuleListAnswer {
  storeId: string;
  rules: RuleLifeAnswer[];
}
export interface PerformanceAnswer extends RuleLifeAnswer {
  storeId: string;
  from: string | null;
  to: string | null;
  windows: { from: string | null; to: string }[];
  metrics: RuleMetrics | null;
  truncated: boolean;
  truncatedAr: string | null;
  namesHidden: boolean;
}
