import { randomUUID } from 'node:crypto';
import { describeRoute } from '../ai-provider';
import { judgeProposals } from './ai-limits';
import { writeAiBatch, type NewAiDecision } from './ai-log';
import { DISTRIBUTION_JOB, askDistributionModel, type AiFailureCode } from './ai-model';
import { buildAiPayload, mapDecision, readableReason } from './ai-payload';
import { limitStateOf, readAiDesk, readAiFacts, readAiLabels, readAiMode, readAiOrderStates, readAiQueue, type AiAsk } from './ai-state';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «اسأل الذكاء» — ONE ASK, FROM A PERSON'S PRESS, TO A LIST OF SUGGESTIONS. NO ORDER MOVES HERE.
 *
 *   1. the store is in AI mode, or nothing else happens and no model is called;
 *   2. somebody is on duty and the queue has an order, or no model is called;
 *   3. the payload: counts and this request's own ids (`ai-payload.ts`);
 *   4. the answer is judged by the deterministic limits (`ai-limits.ts`); what breaks one is stored as discarded, with why;
 *   5. what passes is stored as a SUGGESTION. It reaches an order only through a person's «نفّذ الاقتراح» (`ai-apply.ts`), judged again then.
 *
 * Any failure of the model leaves one «FAILED» line in the log and nothing else: the pull keeps dealing by the rules, as it does all along.
 * ═══════════════════════════════════════════════════════════════════════
 */

export type AiAskResult =
  /** The store is not in AI mode: nothing was read about its queue and nothing was sent. */
  | { status: 'OFF' }
  | { status: 'NOBODY_ON_DUTY' }
  | { status: 'EMPTY_QUEUE' }
  | { status: 'FALLBACK'; code: AiFailureCode }
  | { status: 'ANSWERED'; batchId: string; suggested: number; discarded: number };

export interface AiAskInput extends Omit<AiAsk, 'settings'> {
  userId: string;
}

export async function askAiForSuggestions(input: AiAskInput, clock: () => Date = () => new Date()): Promise<AiAskResult> {
  const settings = await readAiMode(input.companyId, input.storeId, input.now.getTime());
  if (!settings) return { status: 'OFF' };
  const ask: AiAsk = { ...input, settings };
  const scope = { companyId: ask.companyId, storeId: ask.storeId };

  const desk = await readAiDesk(ask);
  if (!desk.agents.some((a) => a.mayWork)) return { status: 'NOBODY_ON_DUTY' };
  const queue = await readAiQueue(ask);
  if (queue.length === 0) return { status: 'EMPTY_QUEUE' };

  const orders = await readAiOrderStates(ask, queue, desk.agents);
  const state = limitStateOf(ask, desk, orders);
  const facts = await readAiFacts(ask, queue, desk.agents);
  const { payload, book } = buildAiPayload(state, facts);

  const answer = await askDistributionModel(ask.companyId, payload);

  // Switched off while the model was thinking: its answer is not offered.
  const after = clock();
  if (!(await readAiMode(ask.companyId, ask.storeId, after.getTime()))) return { status: 'OFF' };

  const batchId = randomUUID();
  const route = await describeRoute(ask.companyId, DISTRIBUTION_JOB).catch(() => null);
  const base = { ...scope, batchId, provider: route?.provider ?? null, model: route?.model ?? null, createdById: input.userId };

  if (!answer.ok) {
    await writeAiBatch(scope, [{ ...base, orderId: null, agentId: null, bucket: null, atMinute: null, discount: null, reason: null, status: 'FAILED', refusalCode: answer.code }], after);
    return { status: 'FALLBACK', code: answer.code };
  }

  const judged = judgeProposals(state, answer.decisions.map((d) => mapDecision(d, book)));
  const nameOf = await readAiLabels(queue, desk.agents, ask.companyId);
  const knownOrders = new Map(queue.map((o) => [o.id, o.bucket]));
  const knownAgents = new Set(desk.agents.map((a) => a.id));
  const row = (p: (typeof judged.accepted)[number], status: 'SUGGESTED' | 'DISCARDED', refusalCode: string | null): NewAiDecision => ({
    ...base,
    // An id the model made up is not kept: only what this ask put in front of it.
    orderId: knownOrders.has(p.orderId) ? p.orderId : null,
    agentId: knownAgents.has(p.agentId) ? p.agentId : null,
    bucket: knownOrders.get(p.orderId) ?? null,
    atMinute: p.atMinute !== null && p.atMinute >= 0 ? p.atMinute : null,
    discount: p.discount && p.discount.offerId ? p.discount : null,
    reason: readableReason(p.reason, book, nameOf) || null,
    status,
    refusalCode,
  });
  await writeAiBatch(
    scope,
    [...judged.accepted.map((p) => row(p, 'SUGGESTED', null)), ...judged.discarded.map((d) => row(d.proposal, 'DISCARDED', d.code))],
    after
  );
  return { status: 'ANSWERED', batchId, suggested: judged.accepted.length, discarded: judged.discarded.length };
}
