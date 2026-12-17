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
 * «استلمت منه» names only the FIRST order of its handover on the movement (`referenceId`). The whole handover is read from the press's
 * own audit row (`MANUAL_COLLECTION`, entity `WalletMovement`, entity id = the movement), which lists the order NUMBERS — one row on
 * the index `(companyId, entity, entityId)`. When that row is missing (an audit write is never allowed to fail a press, so it can be),
 * only the first order is named and the sentence says there may be others (`maybeMore`): the activities that name the movement carry
 * no index the read could use, and a sweep of the company's activities for one dialog is not paid (a full list needs an index — the
 * owner's migration, BACKLOG AU-F27-5).
 */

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
        return { kind, orderNumbers: [...new Set([...said, ...(first ? [first.orderNumber] : [])])].sort(), maybeMore: false };
      }

      // No audit row: the first order only, and «there may be others».
      const first = id ? await client.order.findFirst({ where: { companyId, id }, select: { orderNumber: true } }) : null;
      return { kind, orderNumbers: first ? [first.orderNumber] : [], maybeMore: true };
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
