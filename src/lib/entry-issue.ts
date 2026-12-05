import type { Prisma } from '@prisma/client';
import { logAudit } from './audit';
import { db } from './db';
import { createNotification } from './notification';
import { offTheListIf } from './winback-private-list';

/**
 * THE WRONG-NUMBER OUTCOME RAISES AN ENTRY ISSUE — the same rows, in the same order, as `POST /api/confirmation/issues` writes (that door keeps its own
 * copy: tests read its source): an OPEN `OrderIssue` of reason WRONG_PHONE, the order out of the hand and back to NEW with the same marks cleared, one
 * internal note. `claimableWhere` skips an order with an OPEN issue, and «صحّح البيانات» on the issues screen closes it and returns the order.
 * The words carry no phone number, only the order's number.
 */
export const WRONG_PHONE_REASON = 'WRONG_PHONE' as const;

export interface IssueOrder {
  id: string;
  storeId: string;
  orderNumber: string;
  moderatorId: string | null;
  winbackListUserId?: string | null;
}

export async function raiseEntryIssue(
  tx: Prisma.TransactionClient,
  args: { companyId: string; order: IssueOrder; raisedById: string; reason: typeof WRONG_PHONE_REASON; note?: string | null; noteBody?: string }
) {
  const { companyId, order, raisedById, reason } = args;
  const created = await tx.orderIssue.create({
    data: { companyId, orderId: order.id, raisedById, reason, note: args.note ?? null },
  });
  // The order leaves the agent's hands and waits for the correction; its created_at is untouched, and no cancellation is recorded anywhere.
  await tx.order.update({
    where: { id: order.id },
    data: {
      claimedById: null,
      claimedAt: null,
      currentOwnerId: null,
      // F12: a list row leaving by this door leaves the list WHOLE — all three marks — and rejoins the normal flow.
      ...offTheListIf(order),
      confirmationStatus: 'NEW',
      status: 'NEW',
      signatureStatus: 'UNSIGNED',
      version: { increment: 1 },
    },
  });
  await tx.orderNote.create({
    data: {
      companyId,
      orderId: order.id,
      authorId: raisedById,
      kind: 'internal',
      body: args.noteBody ?? `إشكال إدخال (${reason})${args.note ? `: ${args.note}` : ''}`,
    },
  });
  return created;
}

/** After the commit: the audit line and the message to the people who fix it. A failed message never fails the issue. */
export async function announceEntryIssue(args: {
  companyId: string; userId: string; order: IssueOrder; issueId: string; reason: string; note?: string | null;
}) {
  const { companyId, userId, order, issueId, reason, note } = args;
  await logAudit({
    companyId, userId, action: 'ORDER_ISSUE_RAISED',
    entity: 'Order', entityId: order.id, newData: { issueId, reason },
  });
  await createNotification({
    companyId,
    storeId: order.storeId,
    audience: { permission: 'confirmation.issues', userIds: order.moderatorId ? [order.moderatorId] : [] },
    type: 'SYSTEM_ALERT',
    title: 'إشكال إدخال على طلب',
    message: `الطلب ${order.orderNumber} رجع بإشكال: رقم خاطئ${note ? ` — ${note}` : ''}. صحّح الرقم ليعود إلى الطابور.`,
    link: `/confirmation/issues?order=${order.id}`,
  }).catch(() => {
    /* the issue is recorded either way */
  });
}

/**
 * THE WRONG-NUMBER ISSUE IN ONE TRANSACTION — at the version she read: the OPEN issue, the order out of the hand and back to NEW, the status line.
 * Returns null when the order already has an open issue (nothing written); throws `VERSION_CONFLICT` when the order moved, as the confirmation door does.
 */
export async function raiseWrongNumberIssue(args: {
  companyId: string; order: IssueOrder; raisedById: string; role: string; from: string; expectedVersion: number; noteAr: string;
}) {
  const { companyId, order, raisedById, role, from, expectedVersion, noteAr } = args;
  return db.$transaction(async (tx) => {
    const current = await tx.order.findFirst({ where: { id: order.id, companyId, version: expectedVersion }, select: { id: true } });
    if (!current) throw new Error('VERSION_CONFLICT: This order was updated by another user. Please refresh before saving.');
    const open = await tx.orderIssue.findFirst({ where: { orderId: order.id, status: 'OPEN' }, select: { id: true } });
    if (open) return null;
    const issue = await raiseEntryIssue(tx, { companyId, order, raisedById, reason: WRONG_PHONE_REASON, noteBody: noteAr });
    if (from !== 'NEW') {
      await tx.orderStatusLog.create({
        data: {
          companyId, orderId: order.id, statusType: 'CONFIRMATION',
          previousValue: from, newValue: 'NEW',
          changedById: raisedById, changedByRole: role,
          note: noteAr,
        },
      });
    }
    return issue;
  });
}
