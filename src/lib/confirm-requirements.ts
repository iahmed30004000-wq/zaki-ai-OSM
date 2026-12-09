import type { Prisma } from '@prisma/client';
import type { db } from './db';
import type { SessionUser } from '@/types/auth';
import { callGateVerdict } from './call-before-decision';
import { variantRefusalOf } from './variant-required';
import { missingOf, type RequiredField } from './required-before-confirm';
import { readStoreConfirm } from './store-confirm-settings';

type Client = Prisma.TransactionClient | typeof db;

/**
 * WHAT A STORE'S «لازم قبل التأكيد» LIST STILL LACKS ON AN ORDER — asked by the two doors that can turn an order into a yes (the confirmation door and the edit door's override).
 *
 * Returns null while the owner never wrote a list for the store: those doors then refuse exactly as they always did (the call, the governorate and the pieces each have their own
 * refusal and their own sentence). Once he has, the answer is the whole list of what is missing, which the door says in one sentence («ما بينأكد — ناقص: A، B»).
 *
 * The facts are the ORDER AS IT WILL BE: the edit door passes the governorate, area and address the same request sets.
 */
export async function missingForConfirm(
  client: Client,
  ask: {
    companyId: string;
    storeId: string | null | undefined;
    decider: SessionUser;
    order: { id: string; claimedAt?: Date | string | null; regionId: string | null; deliveryArea: string | null; address: string | null | (() => Promise<string | null>) };
  }
): Promise<RequiredField[] | null> {
  if (!ask.storeId) return null;
  const { required, explicit } = await readStoreConfirm(ask.companyId, ask.storeId);
  if (!explicit) return null;
  const wants = (f: RequiredField) => required.includes(f);

  const hasCall = wants('CALL')
    ? (await client.orderContactAttempt.count({ where: { orderId: ask.order.id }, take: 1 })) > 0 &&
      (await callGateVerdict(client, {
        decider: ask.decider,
        companyId: ask.companyId,
        storeId: ask.storeId,
        order: { id: ask.order.id, claimedAt: ask.order.claimedAt ?? null },
        decision: 'CONFIRM',
      })) !== 'BLOCKED'
    : true;
  const piecesMissing = wants('PIECES') ? (await variantRefusalOf(client, ask.companyId, ask.order.id)) !== null : false;

  return missingOf(required, {
    hasCall,
    regionId: ask.order.regionId,
    area: ask.order.deliveryArea,
    address: wants('ADDRESS') ? (typeof ask.order.address === 'function' ? await ask.order.address() : ask.order.address) : null,
    piecesMissing,
  });
}
