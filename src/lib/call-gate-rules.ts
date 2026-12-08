import type { Prisma } from '@prisma/client';
import { CUSTOMER_CALLBACK_RESULT } from './confirmation-workflow';

/**
 * THE PURE HALF OF THE CALL-BEFORE-DECISION RULE (`call-before-decision.ts`): which attempt lines count, and «did she log one since her claim». No database, no session, no clock —
 * so the guard, the lists (`callLoggedOf`) and the scorecard («قرّرت بدون مكالمة») all read ONE definition and cannot disagree.
 */

/** A line stamped by the database a moment BEFORE the claim's own stamp (two clocks; the new-order form writes both in one request) still belongs to this claim. */
export const CLAIM_SKEW_MS = 5_000;
export const sinceOf = (claimedAt: Date | string | null | undefined): Date | null => (claimedAt ? new Date(new Date(claimedAt).getTime() - CLAIM_SKEW_MS) : null);

/** One attempt line, as far as the gate reads it. */
export interface GateLine {
  employeeId?: string;
  contactMethod: string;
  result: string;
  createdAt: Date | string;
}

/**
 * THE DECISION'S OWN LINE IS NOT A CONTACT. The order window writes a `PHONE` line with the result `CONFIRMED` / `REJECTED` just before it asks the door for the yes / the no (and the bots
 * write the customer's own word the same way): that line is the decision being recorded, not a call that happened — if it counted, pressing «تأكيد» would satisfy the rule by itself.
 */
export const DECISION_RESULTS = ['CONFIRMED', 'REJECTED'] as const;

/**
 * Does this line count? A call (any result, by phone), a WhatsApp attempt (any result, by WhatsApp — «تواصلت عالواتساب» writes `WHATSAPP · MESSAGE_SENT`), or the customer's own call
 * («الزبون ع الخط»). THE PRESS OF «اتصال» (`OPENED`) COUNTS (coordinator's decision, 8/12, on the live data: the normal flow writes `PHONE · OPENED` and then the decision line — a press in
 * the system is the proof she called through the system). Only the decision's own lines are left out. An SMS or a line of another method does not count.
 */
export function lineCountsForTheGate(l: { contactMethod: string; result: string }): boolean {
  if (l.result === CUSTOMER_CALLBACK_RESULT) return true;
  if ((DECISION_RESULTS as readonly string[]).includes(l.result)) return false;
  return l.contactMethod === 'PHONE' || l.contactMethod === 'WHATSAPP';
}

/** The same question as a database filter (`call-before-decision.test.ts` holds the two together). */
export const COUNTING_LINE_WHERE: Prisma.OrderContactAttemptWhereInput = {
  OR: [{ result: CUSTOMER_CALLBACK_RESULT }, { result: { notIn: [...DECISION_RESULTS] }, contactMethod: { in: ['PHONE', 'WHATSAPP'] } }],
};

/** Did THIS person log a counting line since the claim? `claimedAt` null = the order has no claim: any time counts. A line with no author named is taken as hers (the caller filtered). */
export function loggedSinceClaim(lines: readonly GateLine[], userId: string, claimedAt: Date | string | null | undefined): boolean {
  const since = sinceOf(claimedAt)?.getTime() ?? null;
  return lines.some((l) => (l.employeeId === undefined || l.employeeId === userId) && lineCountsForTheGate(l) && (since === null || new Date(l.createdAt).getTime() >= since));
}
