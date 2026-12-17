import type { Prisma } from '@prisma/client';
import { receiptCameBackWhere } from './written-off';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «المرتجع» — A PARCEL THE COURIER BROUGHT BACK, WRITTEN ONCE (RET, the owner 4/12). Imports nothing from the server.
 *
 * WHAT IT IS, in the data model as it is today, with no column added: `shippingStatus = RETURNED` and the parcel really left (`shippedAt` set) — `cameBack` in
 * `winback-filters.ts` — AND the desk has RECEIVED it back (a `ReturnReceipt` that says something came back: `receiptCameBackWhere`). A return nobody received yet, or one
 * written off as a loss, is not in the bucket (nobody holds goods to resend).
 *
 * THE DATE. «أقدم من 3 أيام» counts from the return's own record — the receipt's `inspectedAt` — never from the order's creation. The pull's window reads it as the
 * row's `lostAt` (`lossDates` in `winback-pool-pull.ts`), so the registry's `order.age` means «minutes since the return was received» for this bucket.
 *
 * WHAT IS PULLED is not the returned order (its claim would write `IN_PROGRESS` on a parcel that already left): it is the REPLACEMENT the existing creator raises from it
 * after the store's «returns after N days» (`offerOne`, the same door, the same offers and prices as every win-back). The pool row says it came back through its source.
 * ═══════════════════════════════════════════════════════════════════════
 */

type Where = Prisma.OrderWhereInput;

/**
 * Whose parcels: the company always, the store where the caller knows it. A replacement is raised in its source's own company
 * and store (`winback-creator.ts` copies both), so the answer is the same — the scope only lets the inner set be read through
 * `[companyId, shippingStatus]` instead of every returned parcel of every company (F-49 review).
 */
export interface ParcelScope {
  companyId: string;
  storeId?: string;
}

/** The source of a pool row: a parcel that left and came back and was received. */
export const returnedParcelWhere = (scope: ParcelScope): Where => ({
  companyId: scope.companyId,
  ...(scope.storeId ? { storeId: scope.storeId } : {}),
  shippingStatus: 'RETURNED',
  shippedAt: { not: null },
  returnReceipt: { is: receiptCameBackWhere() },
});

/**
 * A win-back (replacement) order whose source is a returned parcel — the rows the RETURNS bucket deals. Asked of the replacement, through its `replaces` relation.
 * The source's own refusals (a reason that never drops, no receipt) are the creator's, at the offer: such a row is never raised.
 */
export const fromReturnedParcelWhere = (scope: ParcelScope): Where => ({ replaces: { is: returnedParcelWhere(scope) } });

/** Every win-back order that is NOT a returned parcel's — what the win-back buckets keep dealing once the returns have their own. `replaces` null reads as «not». */
export const notFromReturnedParcelWhere = (scope: ParcelScope): Where => ({
  OR: [{ replacesOrderId: null }, { NOT: { replaces: { is: returnedParcelWhere(scope) } } }],
});

/**
 * THE ROWS OF THE RETURNS BUCKET, in one place: a replacement raised from a returned parcel (`fromReturnedParcelWhere`), in this store, whose customer is not closed for good
 * (`winbackNeverAt`) and with no open issue on it. «Already re-sent» is the row's own existence (`replacesOrderId` is unique, so a parcel has at most one replacement);
 * «held by somebody» is the pull's, asked beside this (`notHeldForOthersWhere`, `claimedById`), the same as for every pool row.
 */
export function returnedFromCourierWhere(scope: { companyId: string; storeId: string }): Where {
  return {
    ...scope,
    ...fromReturnedParcelWhere(scope),
    issues: { none: { status: 'OPEN' } },
    customer: { is: { winbackNeverAt: null } },
  };
}
