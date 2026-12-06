import type { Headline } from '@/lib/confirmation-center/rules-engine/dryrun/words';
import type { DryBucket } from '@/lib/confirmation-center/rules-engine/dryrun/world';
import type { DayRun, HourSide } from '@/lib/confirmation-center/rules-engine/dryrun/simulate';

/**
 * WHAT `POST …/rules-engine/dry-run` ANSWERS (RE5a1), as the card reads it. Counts, minutes and bucket keys per opaque seat — no order, no customer. «a» is the document in force, «b» the one as edited.
 */
export type Side = Pick<DayRun, 'pulled' | 'dry' | 'uncoveredHours' | 'nothing' | 'wait'>;

export interface DryRunEmpty {
  empty: true;
  day: string;
  emptyAr: string;
  limitsAr: string[];
}

export interface DryRunReady {
  empty: false;
  day: string;
  comparedWith: 'DRAFT' | 'PENDING';
  thresholdMin: number;
  orders: number;
  pulls: number;
  differs: boolean;
  smallSample: boolean;
  smallSampleAr: string | null;
  truncated: boolean;
  truncatedAr: string | null;
  headlines: Headline[];
  sentencesAr: string[];
  limitsAr: string[];
  seats: { id: string; turn: number; nameAr: string | null }[];
  a: Side;
  b: Side;
  hours: { hour: number; a: HourSide; b: HourSide }[];
  /** «المكرر» (P4): yesterday's orders read under both documents — one sentence of counts; null when neither document holds a duplicates rule. */
  duplicates?: { sentenceAr: string; limitsAr: string; differs: boolean } | null;
}

export type DryRunAnswer = DryRunEmpty | DryRunReady;
export type { DryBucket };
