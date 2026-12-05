import type { Prisma } from '@prisma/client';
import { readyToPullWhere, RETRY_SCAN_PAGE, type CenterPick } from '../../confirmation-queue';
import { NO_ANSWER_RESULTS } from '../../confirmation-workflow';
import { datesArrivedAnd } from '../../no-answer-returns';
import type { Effect } from './resolve';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «لما يخلص الجاهز» — THE FALLBACK WHEN NOTHING IS READY (the owner's rule kind `FALLBACK_NO_ANSWER`).
 *
 * WHEN: the engine's pick walked every bucket of hers and dealt NOTHING. That IS «nothing is ready», read from the very same predicates the pull uses
 * (`readyToPullWhere` → `returnsReadyAnd`) — no second definition of ready is made here. Then, and only then, this offers the no-answer order whose next due is
 * NEAREST although it is not due yet.
 *
 * WHAT IT NEVER OVERRIDES — every one is the pull's own predicate or gate, reused:
 *   · an order held for a colleague (`readyToPullWhere`'s `notHeldForOthersWhere`) and the routing filter (`pick.only`);
 *   · a customer's promise / a postponed date that has not arrived (`datesArrivedAnd`, the dates half of `returnsReadyAnd`);
 *   · the hand limit, the pull pace, «الشغل أول» — they refuse BEFORE any pick, inside `pullNextOrder`, and the claim after it is the same compare-and-set;
 *   · her spent quotas, a bucket held for her, a rule's filter on the bucket (the caller does not ask this at all then);
 *   · the attempts: the owner's optional `maxAttempts`, and the saved plan's own count when the plan runs — an order AT the cap is never offered.
 *
 * THE OWNER'S NUMBERS: `minMinutes` (10–180, no default anywhere) — the least minutes since the order's LAST «لا رد» line; `maxAttempts` (optional). Nothing is hard-coded.
 * NO CUSTOMER: the read holds ids, times and counts — never a name, a phone or an address.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const FALLBACK_ACTION = 'FALLBACK_NO_ANSWER';

export interface FallbackSpec {
  ruleId: string;
  minMinutes: number;
  maxAttempts?: number;
}

/** The fallback her layers ask for: the strongest layer that fits has the last word (effects arrive weakest first). */
export function fallbackOf(effects: readonly Effect[]): FallbackSpec | null {
  let spec: FallbackSpec | null = null;
  for (const e of effects) {
    if (e.action.action !== FALLBACK_ACTION) continue;
    const min = Number(e.action.minMinutes);
    if (!Number.isFinite(min)) continue;
    spec = { ruleId: e.ruleId, minMinutes: min, ...(typeof e.action.maxAttempts === 'number' ? { maxAttempts: e.action.maxAttempts } : {}) };
  }
  return spec;
}

type Tx = Parameters<CenterPick>[0];
type PickAsk = Parameters<CenterPick>[1];

/**
 * The no-answer order, not due yet, whose due is nearest — or null. `planAttemptsCap` = the most attempts the saved no-answer plan allows an order (its own count), when it runs.
 * Only called when the pull is under «نظام الجولات» (`pick.returns`): without it nothing waits, so there is nothing to bring forward.
 */
export async function pickFallback(tx: Tx, pick: PickAsk, spec: FallbackSpec, planAttemptsCap?: number): Promise<{ id: string; sinceMinutes: number } | null> {
  const returns = pick.returns;
  if (!returns) return null;
  const noAnswer = { result: { in: [...NO_ANSWER_RESULTS] } };
  const where: Prisma.OrderWhereInput = {
    AND: [
      // The pool of today's pull WITHOUT its «لا يرد» wait: the same base (claimable, open, not held for a colleague), the dates that must have arrived, and an order already rung.
      readyToPullWhere(pick.scope, pick.forUserId, pick.now),
      ...datesArrivedAnd(returns),
      { contactAttempts: { some: noAnswer } },
      ...(pick.only ? [pick.only] : []),
    ],
  };
  const rows = await tx.order.findMany({
    where,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: RETRY_SCAN_PAGE,
    select: { id: true, createdAt: true, _count: { select: { contactAttempts: true } }, contactAttempts: { where: noAnswer, orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true, nextFollowUpAt: true } } },
  });
  const cap = Math.min(spec.maxAttempts ?? Infinity, planAttemptsCap ?? Infinity);
  let best: { id: string; due: number; born: number; since: number } | null = null;
  for (const r of rows) {
    const last = r.contactAttempts[0];
    if (!last) continue;
    if (r._count.contactAttempts >= cap) continue;
    const since = Math.floor((pick.now.getTime() - last.createdAt.getTime()) / 60_000);
    if (since < spec.minMinutes) continue;
    // Nearest due: the plan's written due when the cadence runs, else the last press itself (the wait is the same for everyone, so the oldest press is due first).
    const due = returns.cadence && last.nextFollowUpAt ? last.nextFollowUpAt.getTime() : last.createdAt.getTime();
    const born = r.createdAt.getTime();
    if (best === null || due < best.due || (due === best.due && (born < best.born || (born === best.born && r.id < best.id)))) best = { id: r.id, due, born, since };
  }
  return best ? { id: best.id, sinceMinutes: best.since } : null;
}
