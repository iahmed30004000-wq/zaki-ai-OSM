import type { Prisma } from '@prisma/client';
import type { db } from './db';
import { ownedKindOf, type MovementOwner } from './reversal-owner';

type Client = Prisma.TransactionClient | typeof db;

/**
 * WHO OWNS THIS WALLET MOVEMENT — read for the «قيد عكسي» dialog (F-27, A-074), so it can say, before the press, what the reversal
 * leaves as it was. Read-only: nothing here writes.
 *
 * Only the four kinds of `reversal-owner.ts` have an owner the reversal leaves behind; every other movement answers null. Each read is
 * scoped to the company of the movement, and none returns a customer: order NUMBERS, a statement's reference, a period, a count.
 *
 * «استلمت منه» names only the FIRST order of its handover on the movement (`referenceId`). The whole handover is read, in this order:
 *   1. the press's own audit row (`MANUAL_COLLECTION`, entity `WalletMovement`, entity id = the movement), which lists the order
 *      NUMBERS — one row on the index `(companyId, entity, entityId)`;
 *   2. when that row is missing (an audit write is never allowed to fail a press, so it can be), the activity `MANUAL_COLLECTION` every
 *      order of the handover carries, whose metadata names the movement's id. Those are written in the movement's own transaction, so
 *      the read is bounded to a few minutes around the movement and never sweeps the history.
 * The first order (`referenceId`) is always counted.
 */
export const HANDOVER_WINDOW_MS = 5 * 60_000;

export interface OwnedMovement {
  id: string;
  companyId: string;
  referenceType: string | null;
  referenceId: string | null;
  createdAt: Date;
}

/** The order numbers the press's audit row lists — or null when there is no row, or it does not say them as a list of strings. */
function numbersOf(newData: string | null | undefined): string[] | null {
  if (!newData) return null;
  try {
    const orders = (JSON.parse(newData) as { orders?: unknown })?.orders;
    if (!Array.isArray(orders) || orders.length === 0 || !orders.every((n) => typeof n === 'string')) return null;
    return orders as string[];
  } catch {
    return null;
  }
}

function isoDay(d: Date | null | undefined): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

export async function readMovementOwner(client: Client, movement: OwnedMovement): Promise<MovementOwner | null> {
  const kind = ownedKindOf(movement.referenceType);
  if (!kind) return null;
  const companyId = movement.companyId;
  const id = movement.referenceId;

  switch (kind) {
    case 'MANUAL_COLLECTION': {
      const audit = await client.auditLog.findFirst({
        where: { companyId, entity: 'WalletMovement', entityId: movement.id, action: 'MANUAL_COLLECTION' },
        select: { newData: true },
      });
      const said = numbersOf(audit?.newData);
      if (said) {
        const first = id ? await client.order.findFirst({ where: { companyId, id }, select: { orderNumber: true } }) : null;
        return { kind, orderNumbers: [...new Set([...said, ...(first ? [first.orderNumber] : [])])].sort() };
      }

      const at = movement.createdAt.getTime();
      const marks = await client.orderActivity.findMany({
        where: {
          companyId,
          action: 'MANUAL_COLLECTION',
          createdAt: { gte: new Date(at - HANDOVER_WINDOW_MS), lte: new Date(at + HANDOVER_WINDOW_MS) },
          // A uuid has one case; «insensitive» only keeps the one rule every text search here follows (a-search-box-is-not-a-password).
          metadata: { contains: movement.id, mode: 'insensitive' },
        },
        select: { orderId: true },
      });
      const orderIds = [...new Set([...marks.map((m) => m.orderId), ...(id ? [id] : [])])];
      const orders = orderIds.length
        ? await client.order.findMany({ where: { companyId, id: { in: orderIds } }, select: { orderNumber: true }, orderBy: { orderNumber: 'asc' } })
        : [];
      return { kind, orderNumbers: orders.map((o) => o.orderNumber) };
    }
    case 'STATEMENT': {
      const statement = id
        ? await client.courierStatement.findFirst({ where: { id, companyId }, select: { reference: true, matchingClosedAt: true } })
        : null;
      return { kind, reference: statement?.reference ?? null, matchingClosed: !!statement?.matchingClosedAt };
    }
    case 'PAYSLIP': {
      const slip = id ? await client.payslip.findFirst({ where: { id, companyId }, select: { periodStart: true, periodEnd: true } }) : null;
      return { kind, periodStart: isoDay(slip?.periodStart), periodEnd: isoDay(slip?.periodEnd) };
    }
    case 'COMMISSION_PERIOD': {
      const entries = id ? await client.commissionEntry.count({ where: { companyId, payoutId: id, status: 'PAID' } }) : 0;
      return { kind, entries: entries > 0 ? entries : null };
    }
  }
}
