import type { Prisma } from '@prisma/client';
import { readyToPullWhere, RETRY_SCAN_PAGE, type CenterPick } from '../../confirmation-queue';
import { NO_ANSWER_RESULTS } from '../../confirmation-workflow';
import { datesArrivedAnd } from '../../no-answer-returns';
import { fallbackSourceByKey, type FallbackOrder, type FallbackSource } from './registry';
import type { Effect } from './resolve';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «لما يخلص الجاهز» — THE OWNER'S LIST FOR WHEN NOTHING IS READY (the rule kind `FALLBACK_LIST`). NOTHING about what is offered, or in which order, is written here: the rule carries an
 * ordered list of items (a source from the registry + its own inner order: nearest due / oldest / newest) that the owner builds in the editor. The pull walks it top to bottom and deals
 * the first item that has an order. No list, an empty one, a stopped rule or the engine off = no fallback at all: the pull is exactly what it was before.
 *
 * WHEN: the engine's pick walked every bucket of hers and dealt NOTHING — that IS «nothing is ready», read from the very same predicates the pull uses (`readyToPullWhere` →
 * `returnsReadyAnd`); no second definition of ready is made here.
 *
 * WHAT NO ORDER OF THE LIST EVER OVERRIDES — each is the pull's own predicate or gate, reused:
 *   · an order held for a colleague (`readyToPullWhere`'s `notHeldForOthersWhere`) and the routing filter (`pick.only`);
 *   · a customer's promise / a postponed date that has not arrived (`datesArrivedAnd`, the dates half of `returnsReadyAnd`);
 *   · the hand limit, the pull pace, «الشغل أول» — they refuse BEFORE any pick, inside `pullNextOrder`, and the claim after it is the same compare-and-set;
 *   · a basket that is filtered, moved, held or whose quota is spent for her (`pull.ts` skips the item);
 *   · the attempts: the owner's optional `maxAttempts`, and the saved plan's own count when the plan runs — an order AT the cap is never offered.
 *
 * NO CUSTOMER: the read holds ids, times and counts — never a name, a phone or an address.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const FALLBACK_ACTION = 'FALLBACK_LIST';

export interface FallbackItem {
  source: string;
  order: FallbackOrder;
}
export interface FallbackSpec {
  ruleId: string;
  list: FallbackItem[];
  minMinutes?: number;
  maxAttempts?: number;
}

/** The list her layers ask for: the strongest layer that fits has the last word (effects arrive weakest first). An empty or unreadable list is no fallback. */
export function fallbackOf(effects: readonly Effect[]): FallbackSpec | null {
  let spec: FallbackSpec | null = null;
  for (const e of effects) {
    if (e.action.action !== FALLBACK_ACTION) continue;
    const list = Array.isArray(e.action.list) ? (e.action.list as FallbackItem[]).filter((i) => fallbackSourceByKey(i.source)) : [];
    if (list.length === 0) continue;
    spec = {
      ruleId: e.ruleId,
      list,
      ...(typeof e.action.minMinutes === 'number' ? { minMinutes: e.action.minMinutes } : {}),
      ...(typeof e.action.maxAttempts === 'number' ? { maxAttempts: e.action.maxAttempts } : {}),
    };
  }
  return spec;
}

/** The basket whose filter, move, hold and quota guard an item: the rung orders live in «لا رد المستحق»; a pool source is its own basket. */
export const guardBucketOf = (source: FallbackSource): 'NO_ANSWER_DUE' | 'WINBACK_NEW' | 'WINBACK_OLD' | 'RETURNS' => (source.kind === 'POOL' ? (source.bucket as 'WINBACK_NEW' | 'WINBACK_OLD' | 'RETURNS') : 'NO_ANSWER_DUE');

type Tx = Parameters<CenterPick>[0];
type PickAsk = Parameters<CenterPick>[1];

/**
 * The open rung order that is NOT ready yet, taken from one `NO_ANSWER` / `STATUS` item of the list, in the item's own inner order — or null. `planAttemptsCap` = the most attempts the saved
 * no-answer plan allows an order (its own count), when it runs. Only called under «نظام الجولات» (`pick.returns`): without it nothing waits, so there is nothing to bring forward.
 */
export async function pickFallback(tx: Tx, pick: PickAsk, spec: FallbackSpec, item: FallbackItem, planAttemptsCap?: number): Promise<{ id: string; sinceMinutes: number } | null> {
  const returns = pick.returns;
  const source = fallbackSourceByKey(item.source);
  if (!returns || !source || source.kind === 'POOL') return null;
  const noAnswer = { result: { in: [...NO_ANSWER_RESULTS] } };
  const where: Prisma.OrderWhereInput = {
    AND: [
      // The pool of today's pull WITHOUT its «لا يرد» wait: the same base (claimable, open, not held for a colleague), the dates that must have arrived, and an order already rung.
      readyToPullWhere(pick.scope, pick.forUserId, pick.now),
      ...datesArrivedAnd(returns),
      { contactAttempts: { some: noAnswer } },
      { confirmationStatus: source.kind === 'STATUS' ? source.status : 'NO_ANSWER' },
      ...(pick.only ? [pick.only] : []),
    ],
  };
  const rows = await tx.order.findMany({
    where,
    orderBy: [{ createdAt: item.order === 'NEWEST' ? 'desc' : 'asc' }, { id: 'asc' }],
    take: RETRY_SCAN_PAGE,
    select: { id: true, createdAt: true, _count: { select: { contactAttempts: true } }, contactAttempts: { where: noAnswer, orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true, nextFollowUpAt: true } } },
  });
  const cap = Math.min(spec.maxAttempts ?? Infinity, planAttemptsCap ?? Infinity);
  const minutes = spec.minMinutes ?? 0;
  let best: { id: string; key: number; since: number } | null = null;
  for (const r of rows) {
    const last = r.contactAttempts[0];
    if (!last) continue;
    if (r._count.contactAttempts >= cap) continue;
    if (source.kind === 'NO_ANSWER' && source.attempts !== null && r._count.contactAttempts !== source.attempts) continue;
    const since = Math.floor((pick.now.getTime() - last.createdAt.getTime()) / 60_000);
    if (since < minutes) continue;
    // The item's own inner order. Nearest due: the plan's written due when the cadence runs, else the last press itself (the wait is the same for everyone, so the oldest press is due first).
    const key = item.order === 'NEAREST_DUE' ? (returns.cadence && last.nextFollowUpAt ? last.nextFollowUpAt.getTime() : last.createdAt.getTime()) : item.order === 'OLDEST' ? r.createdAt.getTime() : -r.createdAt.getTime();
    // Rows come in creation order (the inner order's own direction), so the first of an equal key stays: a tie goes to the one the order lists first.
    if (best === null || key < best.key) best = { id: r.id, key, since };
  }
  return best ? { id: best.id, sinceMinutes: best.since } : null;
}
