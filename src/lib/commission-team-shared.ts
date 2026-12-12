import { roundMinor } from './money';

/**
 * نسبة المشرف (ج٤) — THE PURE PART, safe for the browser: the rule's type and numbers and the two small functions on them. Nothing here reads the database;
 * the accrual that does is in commission-team.ts (server only).
 */

/** The rule type of a supervisor's percent, kept apart from the three types a person's own rule has (`COMMISSION_TYPES`) so no old path can read it. */
export const TEAM_PERCENT = 'TEAM_PERCENT';
/** The metric such a rule carries — a label, never counted: the period accrual of `measure` never sees a rule of this type. */
export const TEAM_METRIC = 'TEAM_COMMISSION';
/** What the editor PRE-FILLS (the owner's decision of 2026-12-11), never what the engine assumes for a rule that names none. */
export const DEFAULT_TEAM_PERCENT = 20;
/** The bounds of the percent a supervisor may be given — at most four decimals (the column's own). The ceiling is a guard against a typo, not the owner's number (the editor pre-fills 20). */
export const TEAM_PERCENT_BOUNDS = { min: 0.01, max: 50, decimals: 4 } as const;

export function isTeamRule(rule: { type?: string | null }): boolean {
  return rule.type === TEAM_PERCENT;
}

/** The supervisor's share of one member entry, rounded by the entry's own currency decimals. */
export function teamShare(entryAmount: number, percent: number, minorUnit: number): number {
  return roundMinor(Math.max(0, (entryAmount * percent) / 100), minorUnit);
}

/** Why the percent may not be saved — null when it may. */
export function teamPercentProblem(percent: unknown): string | null {
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return 'أدخل نسبة المشرف';
  if (percent < TEAM_PERCENT_BOUNDS.min || percent > TEAM_PERCENT_BOUNDS.max) {
    return `نسبة المشرف من ${TEAM_PERCENT_BOUNDS.min} إلى ${TEAM_PERCENT_BOUNDS.max}`;
  }
  if (Math.round(percent * 10 ** TEAM_PERCENT_BOUNDS.decimals) / 10 ** TEAM_PERCENT_BOUNDS.decimals !== percent) {
    return `نسبة المشرف بحد أقصى ${TEAM_PERCENT_BOUNDS.decimals} خانات عشرية`;
  }
  return null;
}

