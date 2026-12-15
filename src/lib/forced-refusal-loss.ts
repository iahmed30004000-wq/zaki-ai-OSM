import { db } from './db';
import { FORCED_OUTCOME_ACTION } from './matching-force';

/**
 * THE LOSS OF A REFUSED PARCEL, IN PROFIT (the owner, 15/12 — «رفض عند الاستلام» from the matching card).
 *
 * The order the card turned into a refusal is no longer delivered, so profit never saw it: no revenue, no cost of goods — and the courier's
 * return fee it was charged vanished. The owner's word: the statement's total stays what the company sent, but THIS order is counted in profit
 * and its loss is the shipping fee. So the fee the person stated on the press (`MATCHING_FORCED_OUTCOME`, kind REFUSE) is added to the profit's
 * shipping figure, once per order (the newest press of the order wins), only while the order is still RETURNED, inside the same window and the
 * same store as the rest of the figures. No such press ⇒ 0 ⇒ every profit figure is exactly what it was.
 */
export async function forcedRefusalLoss(
  scope: { companyId: string; storeId: string },
  span: { gte?: Date; lt?: Date } | null
): Promise<number> {
  const rows = await db.orderActivity.findMany({
    where: {
      companyId: scope.companyId,
      action: FORCED_OUTCOME_ACTION,
      // The press writes `"kind":"REFUSE"` in its own JSON; the kind is the only thing this reads besides the fee.
      metadata: { contains: '"kind":"REFUSE"', mode: 'insensitive' },
      order: { storeId: scope.storeId, shippingStatus: 'RETURNED' },
      ...(span ? { createdAt: span } : {}),
    },
    select: { orderId: true, metadata: true },
    orderBy: { createdAt: 'desc' },
  });
  const seen = new Set<string>();
  let loss = 0;
  for (const r of rows) {
    if (seen.has(r.orderId)) continue;
    seen.add(r.orderId);
    try {
      const fee = Number((JSON.parse(r.metadata ?? '{}') as { fee?: unknown }).fee);
      if (Number.isFinite(fee) && fee > 0) loss += fee;
    } catch {
      // A row that does not read costs nothing: the loss is never guessed.
    }
  }
  return loss;
}
