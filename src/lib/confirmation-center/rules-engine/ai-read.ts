import { FRESH_MINUTES_DEFAULT } from '../../fresh-order';
import type { Prisma } from '@prisma/client';
import type { ReturnsMode } from '../../no-answer-returns';
import { db } from '../../db';
import { agentFlowOn } from '../agent-flow';
import type { AiEngineAgent, AiEngineState } from '../ai-limits';
import type { CenterAgent } from '../conflicts';
import type { DeskCountry } from '../desk-context';
import type { CenterSettings, PullBucket } from '../settings-model';
import { candidateOf, poolReadingFor, prepareEngine, resolveFor, WINDOW_SELECT } from './pull';
import { rulesEngineOn } from './engine-switch';
import type { OrderFacts } from './registry';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE AI MODE'S READING OF THE RULES ENGINE (RE2a3). READS ONLY.
 *
 * While the engine is ON for the store, the AI judge (`ai-limits.ts`) must think of an agent exactly what the pull does — so this asks THE SAME `resolve()` through the
 * same functions the pull uses (`prepareEngine` · `resolveFor`), once per agent on duty, on the same queue predicates; there is no second copy of the logic. OFF (the flow
 * off, the engine off, a read that failed) it answers null and the judge is today's, byte for byte.
 *
 * NO CUSTOMER: the order facts are the pull's own `OrderFacts` (ids, counts, times and the order's value in its own currency); the select is the pull's `WINDOW_SELECT`,
 * which holds no name, phone or address, and nothing of this reaches the payload.
 * ═══════════════════════════════════════════════════════════════════════
 */

export interface AiEngineAsk {
  companyId: string;
  storeId: string;
  country: DeskCountry;
  now: Date;
  settings: CenterSettings;
}

export async function readEngineForAi(
  ask: AiEngineAsk,
  onDuty: readonly CenterAgent[],
  queue: readonly { id: string; bucket: PullBucket }[],
  reads: { returns: () => Promise<ReturnsMode | null>; routing: (userId: string) => Promise<Prisma.OrderWhereInput | null> }
): Promise<AiEngineState | null> {
  try {
    // The pull's own gates, in its own order: the flow, then the engine (uncached, fail-closed).
    if (onDuty.length === 0 || !(await agentFlowOn(ask.companyId, ask.storeId)) || !(await rulesEngineOn(ask.companyId, ask.storeId))) return null;
    const scope = { companyId: ask.companyId, storeId: ask.storeId };
    const returns = (await reads.returns()) ?? undefined;
    const agents = new Map<string, AiEngineAgent>();
    let freshMinutes = FRESH_MINUTES_DEFAULT;
    for (const puller of onDuty) {
      const prepared = await prepareEngine({ ...ask, userId: puller.id, onDuty, puller });
      if (!prepared) continue;
      freshMinutes = prepared.freshMinutes;
      const only = (await reads.routing(puller.id)) ?? undefined;
      const pool = prepared.reads.pool ? await poolReadingFor({ ...ask, userId: puller.id, puller }) : undefined;
      const { resolved } = await resolveFor(db, { scope, now: ask.now, forUserId: puller.id, returns, only }, { ...ask, userId: puller.id, pool }, prepared);
      agents.set(puller.id, { buckets: resolved.buckets, filters: resolved.filters, quotaLeft: resolved.quotaLeft });
    }
    if (agents.size === 0) return null;
    const rows = queue.length === 0 ? [] : await db.order.findMany({ where: { ...scope, id: { in: queue.map((r) => r.id) } }, select: WINDOW_SELECT });
    const bucketOf = new Map(queue.map((r) => [r.id, r.bucket]));
    const orders = new Map<string, OrderFacts>();
    for (const row of rows) {
      const bucket = bucketOf.get(row.id);
      if (bucket && bucket !== 'WINBACK' && bucket !== 'NO_ANSWER_EARLY') orders.set(row.id, candidateOf(row, bucket, ask.now, ask.country.timezone, freshMinutes).order);
    }
    return { agents, orders };
  } catch (error) {
    // Fails the way the pull does: the class only, and the judge keeps what it had (the engine's word is then not asked).
    console.warn('[confirmation/ai] the rules engine could not be read for the judge:', error instanceof Error ? error.name : 'unknown');
    return null;
  }
}
