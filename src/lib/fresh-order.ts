import { CONFIRMATION_RULE } from './confirmation-rule';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «طازج» — THE ONE DEFINITION OF A FRESH ORDER, FOR THE WHOLE SYSTEM (owner's decision, 5/12 05:48).
 *
 * A FRESH order is a NEW order, never pulled, whose age is UNDER one owner setting: `freshMinutes` of the confirmation rule («الأرقام الأساسية», default
 * 120 minutes, `Company.settings.confirmationRule` — additive, no migration). Every screen and reader of «fresh» asks THIS file — the queue's priority pick, the
 * rules engine (`order.isFresh`, `bucket.<basket>.freshCount`, `bucket.<basket>.newestAgeMinutes`, the «الطازج أول» ordering piece), the no-answer board — and no
 * one types a number of its own. What was NOT unified, because it means something else: `late retry hours` of the queue priority (a retry that waited), the call
 * helper's 15-minute reading window, the stock health's «fresh sale» days.
 *
 * No imports but the rule's constants (the confirmation desk's bundle reads this file). No clock, no database, no customer field.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** The setting's default — read from the rule's constant, so the two cannot drift apart. */
export const FRESH_MINUTES_DEFAULT: number = CONFIRMATION_RULE.freshMinutes;

/** An order created AFTER this instant is young enough to be fresh (strictly younger than the setting: the owner's «أقل من N دقيقة»). */
export function freshSince(now: Date, freshMinutes: number = FRESH_MINUTES_DEFAULT): Date {
  return new Date(now.getTime() - freshMinutes * 60_000);
}

/** The young-enough half of the definition, as a database condition (the other half — NEW, never pulled — is the pool the caller already reads). */
export function freshCreatedWhere(now: Date, freshMinutes: number = FRESH_MINUTES_DEFAULT): { createdAt: { gt: Date } } {
  return { createdAt: { gt: freshSince(now, freshMinutes) } };
}

/** The whole definition on one order's facts: still NEW, never pulled (no attempt), age under the setting. */
export function isFreshOrder(
  order: { confirmationStatus: string; attempts: number; createdAtMs: number },
  nowMs: number,
  freshMinutes: number = FRESH_MINUTES_DEFAULT
): boolean {
  return order.confirmationStatus === 'NEW' && order.attempts === 0 && nowMs - order.createdAtMs < freshMinutes * 60_000;
}

/** The sentence every screen that says «fresh» reads — the number comes from the setting, never retyped. */
export function freshSentenceAr(freshMinutes: number = FRESH_MINUTES_DEFAULT): string {
  return `طازج = طلب جديد ما انسحب، عمره أقل من ${freshMinutes} دقيقة`;
}
