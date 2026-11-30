import type { Prisma } from '@prisma/client';
import { db } from '../db';
import type { AiDiscount } from './ai-limits';

type Client = Prisma.TransactionClient | typeof db;

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE DECISION LOG OF THE AI MODE (`ai_distribution_decisions`): every decision the model made, with its order, agent, discount and reason — the ones the limits
 * discarded with why, and every ask that got no answer. The only table asking the AI writes to. Rows are never deleted; a status moves from `SUGGESTED` once.
 *
 *   SUGGESTED  waiting for a person's «نفّذ الاقتراح»
 *   APPLIED    a person pressed it and the order went to her
 *   DISCARDED  broke a limit when it arrived — never offered
 *   STALE      was offered, and the desk moved (or a newer answer replaced it) before anybody applied it
 *   FAILED     an ask with no usable answer: the rules keep distributing
 *
 * No customer data is stored here: ids, a code, and the model's reason — which was made from a payload with no customer in it.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const AI_DECISION_STATUSES = ['SUGGESTED', 'APPLIED', 'DISCARDED', 'STALE', 'FAILED'] as const;
export type AiDecisionStatus = (typeof AI_DECISION_STATUSES)[number];

/** A newer answer replaced it, nobody having applied it. */
export const REPLACED_CODE = 'REPLACED';

export interface NewAiDecision {
  companyId: string;
  storeId: string;
  batchId: string;
  orderId: string | null;
  agentId: string | null;
  bucket: string | null;
  atMinute: number | null;
  discount: AiDiscount | null;
  reason: string | null;
  status: AiDecisionStatus;
  refusalCode: string | null;
  provider: string | null;
  model: string | null;
  createdById: string;
}

const rowOf = ({ discount, ...row }: NewAiDecision) => ({ ...row, ...(discount ? { discount: { ...discount } } : {}) });

/** Write one answer: what was waiting from before is retired in the same transaction, so two answers are never offered side by side. */
export async function writeAiBatch(scope: { companyId: string; storeId: string }, rows: readonly NewAiDecision[], now: Date): Promise<void> {
  await db.$transaction(async (tx) => {
    await tx.aiDistributionDecision.updateMany({
      where: { companyId: scope.companyId, storeId: scope.storeId, status: 'SUGGESTED' },
      data: { status: 'STALE', refusalCode: REPLACED_CODE, decidedAt: now },
    });
    if (rows.length > 0) await tx.aiDistributionDecision.createMany({ data: rows.map((r) => ({ ...rowOf(r), companyId: scope.companyId, storeId: scope.storeId })) });
  });
}

/** Move one waiting decision, once: false = somebody else moved it first. */
export async function settleAiDecision(
  client: Client,
  scope: { companyId: string; storeId: string },
  id: string,
  to: { status: 'APPLIED' | 'STALE'; refusalCode: string | null; byUserId: string; now: Date }
): Promise<boolean> {
  const done = await client.aiDistributionDecision.updateMany({
    where: { id, companyId: scope.companyId, storeId: scope.storeId, status: 'SUGGESTED' },
    data: { status: to.status, refusalCode: to.refusalCode, decidedById: to.byUserId, decidedAt: to.now },
  });
  return done.count === 1;
}

export const AI_LOG_LIMIT = 100;

/** The newest decisions of this store. */
export function readAiLog(scope: { companyId: string; storeId: string }, take: number = AI_LOG_LIMIT) {
  return db.aiDistributionDecision.findMany({
    where: { companyId: scope.companyId, storeId: scope.storeId },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    take: Math.min(AI_LOG_LIMIT, Math.max(1, take)),
  });
}
