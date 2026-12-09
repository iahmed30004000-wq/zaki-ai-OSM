import type { Prisma } from '@prisma/client';
import { logAudit } from './audit';
import { db } from './db';
import { createNotification } from './notification';
import { offTheListIf } from './winback-private-list';

/**
 * «رقم غلط — بانتظار التصحيح»: THE WRONG-NUMBER OUTCOME OF A MODERATOR'S OR THE REPLIES SYSTEM'S ORDER (the owner, 5/12; the issues screen and its
 * door are gone, 9/12). One OPEN `OrderIssue` row of reason WRONG_PHONE is the mark — no screen reads or closes it any more: the order is out of the
 * hand and back to NEW with the same marks cleared, one internal note, and `claimableWhere` skips an order with an OPEN mark, so it stays out of the
 * pull and shows in the orders list as «رقم غلط — بانتظار التصحيح». THE WAY BACK is the ordinary order edit: the save that changes the customer's phone
 * closes the mark (`closeMarksAfterCorrection`, in the same transaction) and the order is claimable again, as a new order. The words carry no
 * phone number, only the order's number.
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
    // The moderator who entered it; an order with none (the replies system) goes to the confirmation supervisors.
    audience: order.moderatorId ? { userIds: [order.moderatorId] } : { permission: 'confirmation.supervise', userIds: [] },
    type: 'SYSTEM_ALERT',
    title: 'رقم غلط — بانتظار التصحيح',
    message: `الطلب ${order.orderNumber} رجع برقم غلط${note ? ` — ${note}` : ''}. صحّح الرقم ليرجع للسحب.`,
    link: `/orders?highlight=${encodeURIComponent(order.id)}`,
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

/**
 * THE WAY BACK: a save that really changes what the mark is about closes it, in the same transaction as the save (the order is already NEW and in
 * nobody's hand, so closing it is all it takes to be claimable again). A WRONG_PHONE mark closes when the customer's PHONE changed; any older mark
 * (another reason, written before 9/12) closes when the name, the address or the city changed. Called BEFORE the customer's row is written (it reads
 * what the row holds now). One read of the OPEN marks on a plain edit — the customer is read only when there is one. Writes the mark's own closing
 * (who, when), one internal note and one activity line; never touches the order. Returns the ids it closed.
 */
export async function closeMarksAfterCorrection(
  tx: Prisma.TransactionClient,
  args: { companyId: string; orderId: string; userId: string; customerId: string; next: { phone?: string; fullName?: string; address?: string; city?: string } }
): Promise<string[]> {
  const { companyId, orderId, userId, customerId, next } = args;
  const open = await tx.orderIssue.findMany({ where: { companyId, orderId, status: 'OPEN' }, select: { id: true, reason: true } });
  if (open.length === 0) return [];
  const held = await tx.customer.findUnique({ where: { id: customerId }, select: { fullName: true, address: true, city: true, phone: true } });
  if (!held) return [];
  const phoneChanged = next.phone !== undefined && next.phone !== held.phone;
  const otherChanged =
    (next.fullName !== undefined && next.fullName !== held.fullName) ||
    (next.address !== undefined && next.address !== held.address) ||
    (next.city !== undefined && next.city !== held.city);
  const closing = open.filter((i) => (i.reason === WRONG_PHONE_REASON ? phoneChanged : phoneChanged || otherChanged));
  if (closing.length === 0) return [];
  const now = new Date();
  await tx.orderIssue.updateMany({
    where: { id: { in: closing.map((i) => i.id) }, status: 'OPEN' },
    data: { status: 'CORRECTED', resolvedById: userId, resolvedAt: now },
  });
  await tx.orderNote.create({
    data: { companyId, orderId, authorId: userId, kind: 'internal', body: 'تم تصحيح الرقم — رجع الطلب للسحب كطلب جديد' },
  });
  await tx.orderActivity.create({
    data: { companyId, orderId, userId, action: 'ORDER_ISSUE_CORRECTED', metadata: JSON.stringify({ issueIds: closing.map((i) => i.id) }) },
  });
  return closing.map((i) => i.id);
}
