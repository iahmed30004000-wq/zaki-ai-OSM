import { NO_ANSWER_RESULTS } from '../../confirmation-workflow';
import type { CenterAgent } from '../conflicts';
import type { NoAnswerPlan } from '../settings-model';
import { nextAttemptFor, type NextAttempt, type PlanWorld } from './next-attempt';

/**
 * THE PLAN READ AT THE PULL (pure part). An order's history is the lines it already has — nothing new is stored, so every order in hand, every counter and every due
 * it has today survive the flow being switched on or off.
 *
 * WHAT COUNTS AS AN ATTEMPT: a no-answer-class line (`NO_ANSWER_RESULTS`). The first always counts (attempt 1, the puller's); a later one counts only when it comes at
 * least the plan's minimum gap after the last counted one — a press closer than that is kept on the order and shown, but is not an attempt.
 */

export interface PlanLine {
  createdAt: Date;
  result: string;
  employeeId: string;
}

export interface PlanOrder {
  id: string;
  lines: readonly PlanLine[];
}

export function planFactsOf(lines: readonly PlanLine[], plan: NoAnswerPlan) {
  const ordered = [...lines].filter((l) => (NO_ANSWER_RESULTS as readonly string[]).includes(l.result)).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const counted: PlanLine[] = [];
  for (const line of ordered) {
    const last = counted[counted.length - 1];
    if (!last || line.createdAt.getTime() >= last.createdAt.getTime() + plan.minGapMinutes * 60_000) counted.push(line);
  }
  if (counted.length === 0) return null;
  return {
    attemptsMade: counted.length,
    firstAttemptAt: counted[0].createdAt,
    lastAttemptAt: counted[counted.length - 1].createdAt,
    pullerId: counted[0].employeeId,
  };
}

export interface PlannedOrder {
  id: string;
  next: NextAttempt;
}

/** What the plan says of one order now; null when it has no attempt yet (a NEW order is not the plan's). */
export function planOf(order: PlanOrder, plan: NoAnswerPlan, world: PlanWorld, deskOf: (id: string) => CenterAgent): PlannedOrder | null {
  const facts = planFactsOf(order.lines, plan);
  return facts ? { id: order.id, next: nextAttemptFor(plan, facts, world, deskOf(facts.pullerId)) } : null;
}

/**
 * The first order, in the given order, that the plan hands to this puller NOW: its attempt is due and it is hers (or anyone's). An order whose plan is finished is the
 * door's to close, never dealt; one whose agent is somebody else, or nobody yet, is left for her.
 */
export function firstDueFor(orders: readonly PlanOrder[], plan: NoAnswerPlan, world: PlanWorld, pullerId: string, now: Date, deskOf: (id: string) => CenterAgent): PlannedOrder | null {
  for (const order of orders) {
    const planned = planOf(order, plan, world, deskOf);
    if (!planned || planned.next.kind !== 'ATTEMPT') continue;
    const { dueAt, agent, anyAgent } = planned.next;
    if (dueAt.getTime() > now.getTime()) continue;
    if (anyAgent || agent?.id === pullerId) return planned;
  }
  return null;
}
