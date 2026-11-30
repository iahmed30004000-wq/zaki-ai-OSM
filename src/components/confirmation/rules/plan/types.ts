/**
 * The plan's shapes AS THIS FOLDER READS THEM. They mirror the rules model's `NoAnswerPlan` field for field (a repo test forbids a
 * component importing that model), so the mount passes the saved plan straight in and gets the same plain object back.
 */
export type PlanWho = 'SAME' | 'NEXT' | 'SECOND_NEXT' | 'ANY';
export type PlanWhen = { kind: 'HANDLER_HOUR' } | { kind: 'AFTER'; minutes: number } | { kind: 'AT'; time: string };

/** One attempt after the first. `day` 1 = the day of the pull. */
export interface PlanAttemptValue {
  day: number;
  when: PlanWhen;
  who: PlanWho;
}

export interface PlanValue {
  minGapMinutes: number;
  attempts: PlanAttemptValue[];
}

/** What the server's validator answered, as much of it as the builder needs. `attempt` is the attempt's own number (2…); without it the text's «المحاولة n» is read. */
export interface PlanConflictView {
  scopeAr: string;
  messageAr: string;
  attempt?: number;
}

export interface PlanLimits {
  /** Attempts AFTER the first. */
  attempts: { min: number; max: number };
  day: { min: number; max: number };
  afterMinutes: { min: number; max: number };
  minGapMinutes: { min: number; max: number };
}

export const PLAN_LIMITS: PlanLimits = {
  attempts: { min: 1, max: 6 },
  day: { min: 1, max: 7 },
  afterMinutes: { min: 10, max: 720 },
  minGapMinutes: { min: 0, max: 720 },
};
