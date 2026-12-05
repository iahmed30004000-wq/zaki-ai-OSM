import { returnedAfterShipping } from './winback';
import { nothingCameBack, type ReceiptCounts } from './written-off';

/**
 * «راجع» / «وصل المخزن» — WHERE A PARCEL THAT WAS CANCELLED AFTER IT SHIPPED IS, ONE READER (shipcard, owner 05:48 item E).
 *
 * No column and no second copy of a rule: the parcel left (`shippedAt`) and the courier is bringing it back
 * (`RETURN_REQUESTED`, or `RETURNED` with no receipt yet) → ON_THE_WAY; the desk received it (a `ReturnReceipt` where something came back — the
 * same sentence as `receiptCameBackWhere`, via `nothingCameBack`, and the same «left and came back» as `returnedAfterShipping`) → RECEIVED with
 * the receipt's own `inspectedAt`. A receipt that says nothing came back is a loss, not an arrival: NONE. An order cancelled before it shipped: NONE.
 */
export type ReturnStateKind = 'NONE' | 'ON_THE_WAY' | 'RECEIVED';

export interface ReturnState {
  kind: ReturnStateKind;
  /** The receipt's `inspectedAt` (ISO) — only on RECEIVED. */
  receivedAt: string | null;
}

export interface ReturnStateSource {
  shippingStatus: string;
  shippedAt: Date | string | null;
  receipt: (ReceiptCounts & { inspectedAt: Date | string }) | null;
}

const NONE: ReturnState = { kind: 'NONE', receivedAt: null };

export function returnStateOf(o: ReturnStateSource): ReturnState {
  if (!o.shippedAt) return NONE;
  if (o.receipt) {
    if (nothingCameBack(o.receipt)) return NONE;
    const at = o.receipt.inspectedAt;
    return { kind: 'RECEIVED', receivedAt: at instanceof Date ? at.toISOString() : at };
  }
  if (o.shippingStatus === 'RETURN_REQUESTED' || returnedAfterShipping({ shippedAt: o.shippedAt, shippingStatus: o.shippingStatus })) {
    return { kind: 'ON_THE_WAY', receivedAt: null };
  }
  return NONE;
}
