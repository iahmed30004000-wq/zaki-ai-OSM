import type { Heatmap, HeatCell } from '@/lib/confirmation-center/rules-engine/analysis/heatmap';
import type { Comparison } from '@/lib/confirmation-center/rules-engine/analysis/compare';
import type { Verdict } from '@/lib/confirmation-center/rules-engine/analysis/experiment';
import type { Experiment } from '@/lib/confirmation-center/rules-engine/model';

/** What the analysis doors answer (RE5c). Counts, percents and minutes only — no customer field and no money in any of it. */
export type HeatCellAnswer = Omit<HeatCell, 'rules'> & { sentenceAr: string; topRuleNameAr: string | null; rules: { ruleId: string; orders: number; nameAr: string }[] };
export interface HeatmapAnswer {
  storeId: string;
  from: string;
  to: string;
  timezone: string;
  heatmap: Omit<Heatmap, 'cells'> & { cells: HeatCellAnswer[] };
  truncated: boolean;
  truncatedAr: string | null;
}
export interface CompareAnswer {
  storeId: string;
  kind: 'rule' | 'plan';
  from: string;
  to: string;
  comparison: Comparison;
  truncated: boolean;
  truncatedAr: string | null;
}
export interface ExperimentAnswer extends Experiment {
  lastDay: string;
  ruleANameAr: string;
  ruleBNameAr: string;
  verdict: Verdict;
}
export interface ExperimentsAnswer {
  storeId: string;
  today: string;
  canEdit: boolean;
  engineEnabled: boolean;
  /** The ordinary rules the creator may pick from (the generated dated ones are left out). */
  rules: { ruleId: string; nameAr: string }[];
  experiments: ExperimentAnswer[];
  truncated: boolean;
}
export interface StartExperiment {
  nameAr: string;
  ruleAId: string;
  ruleBId: string;
  startDate: string;
  days: number;
}
