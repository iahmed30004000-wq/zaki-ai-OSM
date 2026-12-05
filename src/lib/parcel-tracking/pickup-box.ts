/**
 * «بانتظار الاستلام» + THE COMPANY'S WORD — THE ONE EXTRA WAY TO THE «استلم» BOX. Pure: no imports.
 *
 * A parcel still at READY_FOR_PICKUP has not left us as far as our own status says, so by itself it has no box. But when the
 * company's newest word about it (judged by its CODE — `courierSaid.status`, never the free note) is «تم التوصيل» or «رجع»,
 * the parcel is plainly gone and nobody could otherwise record how it ended. The row, the single door and the page door all
 * ask THIS function, so there is no second list. A silent company (no word) opens nothing.
 */
export const PICKUP_STATE = 'READY_FOR_PICKUP';
export const PICKUP_BOX_WORDS = ['DELIVERED', 'RETURNED'] as const;
export const pickupOpensBox = (shippingStatus: string, saidStatus?: string | null): boolean =>
  shippingStatus === PICKUP_STATE && !!saidStatus && (PICKUP_BOX_WORDS as readonly string[]).includes(saidStatus);
