import type { Prisma } from '@prisma/client';
import { bookkeepingActor } from '../../../cart-order-stand-down';
import type { db } from '../../../db';
import { duplicateCancelNote } from '../../../duplicate-cancel';
import { TERMINAL_CONFIRMATION_STATUSES } from '../../../confirmation-workflow';
import { createNotification } from '../../../notification';
import { endOrder } from '../../../order-cancel';
import type { DuplicateDecision } from './decide';

type Client = Prisma.TransactionClient | typeof db;

/**
 * ═════════════════════════════════════════════════════════════════
 * THE WRITER THAT REALLY CANCELS (P7) — carries out the plan P4 only recorded.
 *
 * A plan is the owner's rule's answer; this file does what it says and nothing more, under the protections the plan already carries (`plan.ts`) and checks them AGAIN at the moment of the write:
 *   · it skips every decision with `executable: false` (the file import — dated history, alert only) and every plan with nothing to cancel;
 *   · it cancels only an order that is still OPEN and that nobody is working on now — read again here, and the write itself is conditional on the version read (`endOrder`), so a girl who
 *     pulled it, a press that confirmed it or a second cancel that landed first leaves it exactly where it was;
 *   · it ends the order through `endOrder` — the one helper every cancel goes through (stock released, status log, the customer's count, the event for System 7) — as REJECTED with the
 *     code `DUPLICATE_ORDER` and the note «مكرر من طلب #…», by the company's own bookkeeping account, never in a girl's name; the status-log note carries the mark
 *     (`duplicate-cancel.ts`) so the readers of refusal statistics and ad attribution do not count it;
 *   · it tells the girl who held a cancelled order («اندمج طلبك #… بـ#…») — order numbers only — and writes on the order that stays a line with the call-back the cancelled one had promised
 *     (information, never a schedule: nothing here moves the kept order in the queue).
 *
 *   · it does not let a PENDING conversion of the cancelled order reach the ad platform (marked SKIPPED, with the reason) — one already sent cannot be taken back (BACKLOG P7-3).
 *
 * What it does NOT do: hand the kept order to a girl (that writes `claimedById`, a door of the guard's ledger — BACKLOG P7-2), move a call-back date, cancel a confirmed or shipped order,
 * touch a price, a line or the customer. It never throws: a failure is logged by name and the order stays as it was.
 * ═════════════════════════════════════════════════════════════════
 */

export const DUPLICATE_CANCELLED_ACTION = 'DUPLICATE_CANCELLED';
export const DUPLICATE_CALLBACK_NOTED_ACTION = 'DUPLICATE_CALLBACK_NOTED';
/** Why a conversion owed to the ad platform was not sent: the order it was owed for was cancelled as a duplicate. */
export const DUPLICATE_NOT_SENT_AR = 'الطلب مكرر وانلغى بقاعدة المكرر — ما انرسل للإعلان';

export interface CarriedOut {
  /** The orders this call really cancelled. */
  cancelled: string[];
  /** The orders the plan named that were left as they were, with the reason in a code. */
  skipped: { id: string; code: 'NOT_OPEN' | 'ON_IT' | 'REFUSED' | 'GONE' }[];
}

const NOTHING: CarriedOut = { cancelled: [], skipped: [] };

/** Carries the decision's plan out. Returns what happened; NEVER THROWS. */
export async function carryOutDuplicatePlan(client: Client, ask: { companyId: string; storeId: string; decision: DuplicateDecision }): Promise<CarriedOut> {
  try {
    const { decision } = ask;
    const plan = decision.plan;
    if (!decision.executable || !plan || plan.cancelIds.length === 0 || !plan.keepId) return NOTHING;
    const keep = await client.order.findFirst({ where: { id: plan.keepId, companyId: ask.companyId }, select: { id: true, orderNumber: true } });
    if (!keep) return NOTHING;
    const actor = await bookkeepingActor(ask.companyId);
    if (!actor) return NOTHING;

    const rows = await client.order.findMany({
      where: { id: { in: plan.cancelIds }, companyId: ask.companyId },
      select: { id: true, orderNumber: true, version: true, confirmationStatus: true, shippingStatus: true, claimedById: true, nextFollowUpAt: true },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const out: CarriedOut = { cancelled: [], skipped: [] };
    const told = new Set<string>();
    const promised: Date[] = [];
    for (const id of plan.cancelIds) {
      const o = byId.get(id);
      if (!o) { out.skipped.push({ id, code: 'GONE' }); continue; }
      if ((TERMINAL_CONFIRMATION_STATUSES as string[]).includes(o.confirmationStatus)) { out.skipped.push({ id, code: 'NOT_OPEN' }); continue; }
      // A girl on it now (read again: the plan was made a moment ago) is told, never cancelled from under.
      if (o.claimedById !== null && o.confirmationStatus === 'IN_PROGRESS') {
        out.skipped.push({ id, code: 'ON_IT' });
        told.add(o.claimedById);
        continue;
      }
      const ended = await endOrder({
        orderId: o.id, companyId: ask.companyId, storeId: ask.storeId, by: { id: actor.id, name: 'قاعدة المكرر', role: actor.role }, door: 'CONFIRMATION', kind: 'CANCEL', endAs: 'REJECTED',
        reason: 'DUPLICATE_ORDER', rejectionNote: `مكرر من طلب #${keep.orderNumber}`, logNote: duplicateCancelNote(keep.orderNumber), noteBody: null, expectedVersion: o.version,
      });
      if (!ended.ok) { out.skipped.push({ id, code: 'REFUSED' }); continue; }
      out.cancelled.push(o.id);
      if (o.claimedById) told.add(o.claimedById);
      if (o.nextFollowUpAt) promised.push(o.nextFollowUpAt);
      // A conversion for this order that has not left yet never will: the ad did not sell twice. One already sent cannot be taken back.
      await client.conversionDelivery.updateMany({ where: { companyId: ask.companyId, orderId: o.id, status: 'PENDING' }, data: { status: 'SKIPPED', nextAttemptAt: null, lastError: DUPLICATE_NOT_SENT_AR } });
      await client.orderActivity.create({
        data: { companyId: ask.companyId, orderId: o.id, userId: null, action: DUPLICATE_CANCELLED_ACTION, metadata: JSON.stringify({ keepId: keep.id, keepOrderNumber: keep.orderNumber, verdict: decision.verdict, ruleIds: decision.ruleIds }) },
      });
    }
    if (promised.length > 0 && out.cancelled.length > 0) {
      await client.orderActivity.create({
        data: {
          companyId: ask.companyId, orderId: keep.id, userId: null, action: DUPLICATE_CALLBACK_NOTED_ACTION,
          metadata: JSON.stringify({ promisedAt: promised.map((d) => d.toISOString()).sort(), fromOrderNumbers: out.cancelled.map((id) => byId.get(id)!.orderNumber) }),
        },
      });
    }
    if (told.size > 0) {
      const numbers = [...out.cancelled, ...out.skipped.filter((s) => s.code === 'ON_IT').map((s) => s.id)].map((id) => byId.get(id)?.orderNumber).filter(Boolean).join('، ');
      await createNotification({
        companyId: ask.companyId, storeId: ask.storeId, audience: { userIds: [...told] }, title: 'طلب مكرر', type: 'SYSTEM_ALERT',
        message: out.cancelled.length > 0 ? `الطلب (${numbers}) مكرر من طلب #${keep.orderNumber} وتم إلغاؤه — الطلب الباقي #${keep.orderNumber}` : `الطلب (${numbers}) مكرر من طلب #${keep.orderNumber} — وانتِ شغّالة عليه، ما انلغى`,
      });
    }
    return out;
  } catch (e) {
    console.error('[orders] duplicates carry-out failed:', (e as Error)?.name || 'unknown');
    return NOTHING;
  }
}
