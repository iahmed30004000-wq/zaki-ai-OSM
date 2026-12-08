import type { Prisma } from '@prisma/client';
import type { db } from './db';
import { can } from './authorization';
import { callGateOn } from './call-before-decision-switch';
import { rejectionNeedsConversation } from './confirmation-workflow';
import { CLAIM_SKEW_MS, COUNTING_LINE_WHERE, lineCountsForTheGate, loggedSinceClaim, sinceOf, type GateLine } from './call-gate-rules';
import { CALL_REQUIRED_CODE, CALL_REQUIRED_LOG_ACTIONS, CALL_REQUIRED_MESSAGE } from './call-gate-words';
import type { SessionUser } from '@/types/auth';

export { CLAIM_SKEW_MS, COUNTING_LINE_WHERE, lineCountsForTheGate, loggedSinceClaim, type GateLine };
export { CALL_REQUIRED_CODE, CALL_REQUIRED_LOG_ACTIONS, CALL_REQUIRED_MESSAGE };

type Client = Prisma.TransactionClient | typeof db;

/**
 * ═══════════════════════════════════════════════════════════════════════
 * NO «أكّد» AND NO «ارفض» WITHOUT A LOGGED CONTACT (owner's decision, 2026-12-08, «call logging» C1).
 *
 * Measured in Syria: 231 of the 590 orders human agents decided carried no contact-attempt row — they dialled from a personal phone or WhatsApp, then pressed the button.
 * The owner chose to BLOCK, not to log for them. This file is the ONE guard every door a person decides through asks (`decision-doors.ts` names them, and a source test
 * fails on a new unnamed one):
 *
 *   · the confirmation door (`POST /api/orders/[id]/confirmation` — confirm and reject; the orders list, the call sheet, «شغلي», the win-back card and the new-order form's
 *     «أكّده الآن» all reach it, so they are covered by it);
 *   · the generic order PATCH's audited override (`orders.unlock` + a written reason), which can reach the same two decisions.
 *
 * THE RULE. A human decides only if SHE logged, on this order, SINCE HER CURRENT CLAIM (`claimedAt`; an order with no claim: ever), at least one of:
 *   · a call attempt — answered or not (any result by phone, the press of «اتصال» (`OPENED`) included);
 *   · a WhatsApp attempt (any result by WhatsApp — «تواصلت عالواتساب» writes `WHATSAPP · MESSAGE_SENT`);
 *   · «الزبون ع الخط» (`CUSTOMER_CALLBACK`, the customer rang us — `confirmation-workflow.ts`).
 * A press of «اتصال» alone is not a log: it claims no outcome (`confirmation-workflow.ts`), and it is what a personal phone never produces.
 *
 * WHO IS NOT BOUND — all by mechanisms the code already has, never by a name:
 *   · AUTOMATION. The bots and the system's own writers (the landing chat, the WhatsApp order bot, the duplicates rule, the abandoned-cart stand-down, the API v1 amend) never
 *     come through a session's door: they write under the company's bookkeeping account in their own libraries and are declared `AUTOMATION` in `decision-doors.ts`. A caller that
 *     passes `{ automation: true }` to this guard is exempt without a read.
 *   · THE KEY `orders.decide_without_call`, granted by migration `20261208120000_decide_without_call` to COMPANY_ADMIN roles only (and held by any full-access session).
 *   · THE STORE'S SWITCH (`call-before-decision-switch.ts`), ON by default; the owner turns it off for one store.
 *
 * A REJECTION FOR A REASON THAT NEEDS NO WORD WITH THE CUSTOMER (a duplicate, a wrong number, outside the service area — `rejectionNeedsConversation`, the owner's ruling of
 * 30/10) is not bound: nobody is called to be told «هذا مكرر». Everything else is.
 *
 * It never reads a name, a phone or an address — ids, a method and a result only.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const DECIDE_WITHOUT_CALL = 'orders.decide_without_call';
/** The key, asked with its literal (the permissions screen's guard reads the code for the keys it enforces). */
const holdsTheKey = (user: SessionUser) => can(user, 'orders.decide_without_call');

export type Decision = 'CONFIRM' | 'REJECT';
export type Decider = SessionUser | { automation: true };

export const isAutomation = (d: Decider): d is { automation: true } => 'automation' in d && d.automation === true;

/** Does this decision need a word with the customer at all? A reject for a duplicate / wrong number / outside the area does not. */
export function decisionNeedsACall(decision: Decision, rejectionReason?: string | null): boolean {
  return decision === 'CONFIRM' || rejectionNeedsConversation(rejectionReason);
}

export type GateVerdict = 'AUTOMATION' | 'BYPASS_KEY' | 'NO_CALL_NEEDED' | 'SWITCH_OFF' | 'LOGGED' | 'BLOCKED';

export interface GateRefusal {
  status: 409;
  body: { error: string; errorAr: string; code: typeof CALL_REQUIRED_CODE; logActions: readonly string[] };
}

export const callRequiredRefusal = (): GateRefusal => ({
  status: 409,
  body: { error: CALL_REQUIRED_MESSAGE, errorAr: CALL_REQUIRED_MESSAGE, code: CALL_REQUIRED_CODE, logActions: CALL_REQUIRED_LOG_ACTIONS },
});

export interface GateAsk {
  decider: Decider;
  companyId: string;
  storeId: string | null | undefined;
  order: { id: string; claimedAt?: Date | string | null };
  decision: Decision;
  rejectionReason?: string | null;
}

/**
 * THE ONE QUESTION. Cheapest answers first, so a bot, an admin, a reject that needs no word and a store with the switch off cost no read of the attempts.
 * Never throws for the switch (it fails ON); a failing read of the attempts propagates — the door's own error answer, nothing written.
 */
export async function callGateVerdict(client: Client, ask: GateAsk): Promise<GateVerdict> {
  if (isAutomation(ask.decider)) return 'AUTOMATION';
  if (holdsTheKey(ask.decider)) return 'BYPASS_KEY';
  if (!decisionNeedsACall(ask.decision, ask.rejectionReason)) return 'NO_CALL_NEEDED';
  if (!(await callGateOn(client, ask.companyId, ask.storeId))) return 'SWITCH_OFF';
  const lines = await client.orderContactAttempt.findMany({
    where: {
      orderId: ask.order.id,
      companyId: ask.companyId,
      employeeId: ask.decider.id,
      AND: [COUNTING_LINE_WHERE, ...(ask.order.claimedAt ? [{ createdAt: { gte: sinceOf(ask.order.claimedAt)! } }] : [])],
    },
    select: { employeeId: true, contactMethod: true, result: true, createdAt: true },
    take: 5,
  });
  return loggedSinceClaim(lines, ask.decider.id, ask.order.claimedAt) ? 'LOGGED' : 'BLOCKED';
}

/** What a door asks: the refusal to answer with, or null to go on. */
export async function assertCallLoggedBeforeDecision(client: Client, ask: GateAsk): Promise<GateRefusal | null> {
  return (await callGateVerdict(client, ask)) === 'BLOCKED' ? callRequiredRefusal() : null;
}

/**
 * FOR A LIST: which of these orders has HER logged call since its claim — one read for all of them. Returns `null` when the gate does not bind this person in this store
 * (a bot, the key, the switch off): the screens then draw exactly what they drew before. Otherwise a map orderId → logged?.
 */
export async function callLoggedOf(
  client: Client,
  args: { decider: Decider; companyId: string; storeId: string | null | undefined; orders: readonly { id: string; claimedAt?: Date | string | null }[] }
): Promise<Map<string, boolean> | null> {
  if (isAutomation(args.decider) || holdsTheKey(args.decider)) return null;
  if (!(await callGateOn(client, args.companyId, args.storeId))) return null;
  const out = new Map<string, boolean>();
  if (args.orders.length === 0) return out;
  const lines = await client.orderContactAttempt.findMany({
    where: { companyId: args.companyId, employeeId: args.decider.id, orderId: { in: args.orders.map((o) => o.id) }, AND: [COUNTING_LINE_WHERE] },
    select: { orderId: true, employeeId: true, contactMethod: true, result: true, createdAt: true },
    take: 50_000,
  });
  const byOrder = new Map<string, GateLine[]>();
  for (const l of lines) {
    const list = byOrder.get(l.orderId);
    if (list) list.push(l);
    else byOrder.set(l.orderId, [l]);
  }
  for (const o of args.orders) out.set(o.id, loggedSinceClaim(byOrder.get(o.id) ?? [], args.decider.id, o.claimedAt));
  return out;
}
