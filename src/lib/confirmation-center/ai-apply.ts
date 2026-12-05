import { logAudit } from '../audit';
import { authorize, can } from '../authorization';
import { OPEN_CONFIRMATION, PULL_TRANSACTION_OPTIONS, capLoad, mustHoldToWork, ownedCounts } from '../confirmation-queue';
import { db } from '../db';
import { readGameNumbers } from '../game-numbers-store';
import { notHeldForOthersWhere } from '../order-reservation';
import { assertOrderAccess } from '../rbac';
import { holdTwinsForPuller, lockCustomerForPull } from '../twins-follow-the-pull';
import { notAWinbackListOrder } from '../winback-private-list';
import type { SessionUser } from '@/types/auth';
import { AI_REFUSAL_AR, checkProposal, type AiDiscount, type AiRefusalCode } from './ai-limits';
import { settleAiDecision } from './ai-log';
import { limitStateOf, minuteOf, readAiDesk, readAiEngine, readAiMode, readAiOrderStates, readAiQueue, sameStoreDay, type AiAsk, type AiQueueRow } from './ai-state';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «نفّذ الاقتراح» — A PERSON HANDS ONE ORDER TO THE AGENT THE AI SUGGESTED. THIS FILE ASKS NO MODEL AND NEVER RUNS BY ITSELF.
 *
 * «كلّ إجراء ذكاءٍ اصطناعيٍّ اقتراحٌ فقط» (`ai-proposal-only.test.ts`) STAYS: the ask writes suggestions; an order moves only here, from a press of a person who
 * holds `confirmation.reassign`, who saw the suggestion and sends its id. No job, no timer and no model path calls this (a test holds that).
 *
 * Nothing of the suggestion is trusted at the press: the store must still be in AI mode, the order still in the queue by the engine's own predicates, and the whole
 * set of limits is asked again on the desk of THIS moment (`ai-limits.ts`). A suggestion the desk moved under is retired with its reason.
 *
 * What is written is the hand-over the transfer door makes — her name on the order, one history line, one activity line, one audit row — guarded at the write so an
 * order somebody took in between is never taken from her. The confirmation status is not touched, no discount and no price is written, and the history line is a
 * TRANSFERRED one: it is not counted as a pull.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const AI_APPLY_AR = {
  ...AI_REFUSAL_AR,
  OFF: 'الوضع الذكي مطفي — التوزيع ماشي بالقواعد',
  NOT_OPEN: 'الاقتراح ما عاد مفتوح (اتنفّذ، أو إجا جواب أحدث)',
  EXPIRED: 'الاقتراح من يوم سابق — اسأل الذكاء من جديد',
  NOT_YET: 'وقت الاقتراح لسا ما إجا',
  NOT_YOURS_TO_MOVE: 'هالطلب برّا صلاحيتك',
  NOT_TO_HERSELF: 'ما بتحوّلي طلب لحالك — طلباتك بتيجيك من «اسحب الطلب التالي»',
  TAKEN: 'الطلب انسحب أو تغيّر لحظة التنفيذ',
} as const;
export type AiApplyCode = keyof typeof AI_APPLY_AR;

export interface AiApplyResult {
  id: string;
  ok: boolean;
  code: AiApplyCode | null;
  errorAr: string | null;
}

export interface AiApplyInput extends Omit<AiAsk, 'settings'> {
  user: SessionUser;
}

/** The history line's reason, so the timeline says where the hand-over came from. */
export const AI_APPLY_REASON = 'توزيع باقتراح الذكاء';

class Taken extends Error {}

type Decision = NonNullable<Awaited<ReturnType<typeof db.aiDistributionDecision.findFirst>>>;

async function applyOne(input: AiApplyInput, id: string): Promise<AiApplyResult> {
  const { companyId, storeId, user, country, now } = input;
  const scope = { companyId, storeId };
  const refused = (code: AiApplyCode): AiApplyResult => ({ id, ok: false, code, errorAr: AI_APPLY_AR[code] });
  /** Refused for good: the suggestion leaves the list with its reason. */
  const retire = async (code: AiApplyCode) => {
    await settleAiDecision(db, scope, id, { status: 'STALE', refusalCode: code, byUserId: user.id, now });
    return refused(code);
  };

  // Asked fresh for every one: a switch-off acts on the very next decision.
  const settings = await readAiMode(companyId, storeId, now.getTime());
  if (!settings) return refused('OFF');
  const ask: AiAsk = { companyId, storeId, country, now, settings };

  const decision: Decision | null = await db.aiDistributionDecision.findFirst({ where: { id, ...scope, status: 'SUGGESTED' } });
  const orderId = decision?.orderId;
  const agentId = decision?.agentId;
  if (!decision || !orderId || !agentId) return refused('NOT_OPEN');
  if (!sameStoreDay(decision.createdAt, now, country.timezone)) return retire('EXPIRED');
  if (decision.atMinute !== null && decision.atMinute > minuteOf(now, country.timezone)) return refused('NOT_YET');

  // The same two questions the transfer door asks of whoever moves an order: she may open it, and her «تحويل» reaches it.
  const access = await assertOrderAccess(orderId, user, scope, 'orders.view');
  if (!access.allowed || !authorize(user, 'confirmation.reassign', access.order).allowed) return refused('NOT_YOURS_TO_MOVE');
  if (agentId === user.id && mustHoldToWork((key) => can(user, key))) return refused('NOT_TO_HERSELF');

  const desk = await readAiDesk(ask);
  const queue: AiQueueRow[] = await readAiQueue(ask, orderId);
  if (queue.length === 0) return retire('NOT_IN_QUEUE');
  const orders = await readAiOrderStates(ask, queue, desk.agents);
  const discount = (decision.discount as unknown as AiDiscount | null) ?? null;
  const verdict = checkProposal(limitStateOf(ask, desk, orders, await readAiEngine(ask, desk, queue)), { orderId, agentId, atMinute: null, discount });
  if (!verdict.ok) return retire(verdict.code satisfies AiRefusalCode);

  const row = queue[0];
  const agent = desk.agents.find((a) => a.id === agentId)!;
  const previous = access.order;
  try {
    await db.$transaction(async (tx) => {
      // One customer, one agent: the lock the pull itself waits on.
      await lockCustomerForPull(tx, row.customerId);
      const counts = await ownedCounts(tx, scope, agentId, now);
      if (capLoad(counts) >= agent.handLimit) throw new Taken();
      // The decision first: a second press of the same suggestion stops here.
      if (!(await settleAiDecision(tx, scope, id, { status: 'APPLIED', refusalCode: null, byUserId: user.id, now }))) throw new Taken();
      const won = await tx.order.updateMany({
        where: {
          id: orderId,
          ...scope,
          version: previous.version,
          // Nobody's: an order somebody pulled or was handed since is never taken from her.
          claimedById: null,
          confirmationStatus: { in: OPEN_CONFIRMATION },
          shippingStatus: 'NOT_READY',
          issues: { none: { status: 'OPEN' } },
          AND: [notAWinbackListOrder, notHeldForOthersWhere(agentId, now)],
        },
        data: {
          assignedToId: agentId,
          assignedAt: now,
          currentOwnerId: agentId,
          claimedById: agentId,
          claimedAt: now,
          signatureStatus: 'UNSIGNED',
          signedById: null,
          signedAt: null,
          lockedById: null,
          lockedAt: null,
          lockExpiresAt: null,
          version: { increment: 1 },
        },
      });
      if (won.count !== 1) throw new Taken();
      await tx.orderClaimHistory.create({
        data: {
          companyId,
          orderId,
          userId: agentId,
          action: 'TRANSFERRED',
          reason: AI_APPLY_REASON,
          metadata: JSON.stringify({ previousOwnerId: previous.currentOwnerId, previousClaimedById: null, newOwner: agentId, performedBy: user.id, aiDecisionId: id }),
        },
      });
      await tx.orderActivity.create({
        data: {
          companyId,
          orderId,
          userId: user.id,
          action: 'TRANSFERRED',
          metadata: JSON.stringify({ from: previous.currentOwnerId, to: agent.name, by: user.name, reason: AI_APPLY_REASON }),
        },
      });
      await holdTwinsForPuller(tx, { scope, customerId: row.customerId, pulled: { id: orderId, orderNumber: row.orderNumber }, agentId, room: agent.handLimit - capLoad(counts) - 1, now });
    }, PULL_TRANSACTION_OPTIONS);
  } catch (error) {
    if (!(error instanceof Taken)) throw error;
    return refused('TAKEN');
  }

  await logAudit({
    companyId,
    userId: user.id,
    action: 'ORDER_AI_SUGGESTION_APPLIED',
    entity: 'Order',
    entityId: orderId,
    previousData: { previousOwnerId: previous.currentOwnerId, previousClaimedById: null },
    newData: { newOwner: agentId, by: user.id, storeId, aiDecisionId: id, batchId: decision.batchId, bucket: row.bucket, aiReason: decision.reason },
  });
  return { id, ok: true, code: null, errorAr: null };
}

/**
 * «نفّذ الاقتراح» (one id) and «خلّي الذكاء يوزّع» (the ids on her screen): one by one, each judged on the desk the ones before it left behind. Only ids that were
 * sent: nothing she has not seen is ever applied.
 */
export async function applyAiDecisions(input: AiApplyInput, ids: readonly string[]): Promise<AiApplyResult[]> {
  const out: AiApplyResult[] = [];
  // «أرقام اللعبة»: the owner's most per press (the cached reader; the default is the old 40).
  const most = (await readGameNumbers(db, input.companyId, input.now.getTime())).aiApplyMax;
  for (const id of [...new Set(ids)].slice(0, most)) out.push(await applyOne(input, id));
  return out;
}
