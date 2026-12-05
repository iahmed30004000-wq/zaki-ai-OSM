import type { Prisma } from '@prisma/client';
import { COURIER_SAID } from '../couriers/courier-said';
import { readCourierSaid } from '../couriers/courier-said-read';

/**
 * THE COMPANY'S NEWEST WORD AS A CODE-JUDGED STATUS, READ ON THE SERVER.
 *
 * The single «استلم» route hands the answer to `recordPartialDelivery`, which lets a parcel at «بانتظار الاستلام» through
 * only when it is DELIVERED or RETURNED (`pickupOpensBox`). Never taken from the request.
 */
export async function newestSaidStatus(tx: Prisma.TransactionClient, companyId: string, orderId: string, now: Date = new Date()): Promise<string | null> {
  const newest = await tx.orderActivity.findFirst({
    where: { orderId, companyId, action: COURIER_SAID },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { newStatus: true, metadata: true, createdAt: true },
  });
  return newest ? (readCourierSaid(newest, now)?.status ?? null) : null;
}
