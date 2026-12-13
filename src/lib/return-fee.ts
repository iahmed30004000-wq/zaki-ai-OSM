import type { Prisma } from '@prisma/client';
import type { db } from './db';
import { roundMinor } from './money';
import { COMING_BACK, returnFeeOf } from './settlement-decisions';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * THE COMPANY'S RETURN FEE, TAKEN FROM ITS STATEMENT LINE (the owner, 13/12 — matching fix 2 of four).
 *
 * The company deducts what it charged to carry a parcel back from its remittance, so its line for that order is BELOW zero («−3.00»).
 * A parcel we hold as RETURNED / RETURN_REQUESTED used to refuse «اعتُمد رقم الشركة» for it (only a line of zero was accepted), and
 * the person could only park the line. Now the figure is accepted AS THE RETURN FEE, through the one path a returned order already
 * has: `ReturnReceipt.courierFeeAmount` — what the returns desk writes and `expectedAmountFor` reads as `−fee`. Nothing new moves
 * money: no wallet movement, no `collectedAmount`, no status change (the order stays returned and the warehouse receives it as usual).
 *
 *   BEFORE  a RETURNED order's line of −3.00 could only be parked; the order's fee stayed what the table said (or 0).
 *   AFTER   accepting it settles the order at ZERO collected with a return fee of 3.00 — the receipt's fee is the company's figure.
 *
 * Two halves, one rule:
 *   · the receipt EXISTS when the matching closes → `recordReturnFees` writes the fee onto it (in the close's own transaction);
 *   · the receipt does NOT exist yet → the close leaves the figure on the order's timeline (`RETURN_FEE_BY_STATEMENT`) and the returns desk, when it makes the receipt, reads it from there (`STATED_FEE_ACTIVITIES`).
 */

export const RETURN_FEE_ACTION = 'RETURN_FEE_BY_STATEMENT';

/**
 * What the receipt door adds to the order's OWN read (no query of its own): the latest «return fee stated by a statement» line on the
 * order's timeline. The close writes it exactly when it accepted a negative line WHILE THE ORDER WAS COMING BACK (`recordReturnFees`), so
 * a negative line accepted for a parcel that was then on the road or delivered never reaches a receipt, and the close and the desk
 * read the very same figure. Scoped by the order itself (its own `activities`), so it can only ever be this company's.
 */
export const STATED_FEE_ACTIVITIES = {
  where: { action: RETURN_FEE_ACTION },
  orderBy: { createdAt: 'desc' },
  take: 1,
  select: { metadata: true },
} as const;

/** The fee the order's timeline states, or null when none does (also when the read did not ask). */
export function statedReturnFee(rows: { metadata: string | null }[] | null | undefined, minorUnit: number): number | null {
  const raw = rows?.[0]?.metadata;
  if (!raw) return null;
  try {
    const fee = roundMinor(Number((JSON.parse(raw) as { fee?: unknown }).fee), minorUnit);
    return Number.isFinite(fee) && fee > 0 ? fee : null;
  } catch {
    return null;
  }
}

interface FeeRow {
  orderId: string | null;
  statementAmount: Prisma.Decimal | number | string | null;
}

/**
 * Called by the close, for the accepted rows whose line is below zero. Returns the ids of the orders that are COMING BACK — for those
 * the figure is a fee and the close writes no `collectedAmount`. An order of any other state is left to the close's usual road.
 */
export async function recordReturnFees(
  tx: Tx,
  p: { companyId: string; userId: string; statement: { id: string; reference: string }; minorUnit: number },
  rows: FeeRow[]
): Promise<Set<string>> {
  const feeOf = new Map<string, number>();
  for (const r of rows) {
    if (!r.orderId || r.statementAmount == null || feeOf.has(r.orderId)) continue;
    const fee = returnFeeOf(Number(r.statementAmount), p.minorUnit);
    if (fee !== null) feeOf.set(r.orderId, fee);
  }
  const taken = new Set<string>();
  if (feeOf.size === 0) return taken;

  const orders = await tx.order.findMany({
    where: { id: { in: [...feeOf.keys()] }, companyId: p.companyId, shippingStatus: { in: [...COMING_BACK] } },
    select: { id: true, returnReceipt: { select: { id: true, courierFeeCharged: true, courierFeeAmount: true } } },
  });
  for (const o of orders) {
    taken.add(o.id);
    const fee = feeOf.get(o.id) as number;
    const receipt = o.returnReceipt;
    const was = receipt?.courierFeeCharged ? roundMinor(Number(receipt.courierFeeAmount), p.minorUnit) : null;
    // A receipt already holding this very fee needs nothing. With NO receipt yet the timeline row is the message to the returns desk.
    if (receipt && was === fee) continue;
    if (receipt) await tx.returnReceipt.update({ where: { id: receipt.id }, data: { courierFeeCharged: true, courierFeeAmount: fee } });
    await tx.orderActivity.create({
      data: {
        companyId: p.companyId,
        orderId: o.id,
        userId: p.userId,
        action: RETURN_FEE_ACTION,
        metadata: JSON.stringify({ statement: p.statement.reference, fee, was, onReceipt: !!receipt }),
      },
    });
  }
  return taken;
}
