import type { CourierEvent } from '../couriers/types';
import type { Bucket } from './state';

/**
 * WHERE THE COURIER SAYS A LATE PARCEL IS — read from its own CODE, never from a driver's note (the board's rule: «القرار على رمز
 * الشركة»). Measured on Basha's site 26/12: of 110 parcels our list called «راجع وما وصل» for 10 days and more, only 5 were still
 * with them. So nothing goes on the sheet from our list alone: each parcel is asked first, and only «still with us» goes.
 *
 *   · still with the courier, returning   → AT_COURIER      (the sheet)
 *   · the courier says it handed it to us  → WAREHOUSE_CHECK («المخزن يتأكد»)
 *   · the courier says the customer took it → NEEDS_PERSON   (red, «بدّه شخص»)
 *   · any other code (cancelled, never left, unknown) → REVIEW («بدّه مراجعة»)
 *   · no answer about this parcel          → NO_ANSWER       (counted alone; never on the sheet)
 *
 * The tables are per PLATFORM (the adapter a courier runs on), not per courier: no courier's name is written here. A platform with
 * no table sends nothing — every answer is REVIEW — until somebody writes down what its codes mean.
 */
const PLATFORM_CODES: Record<string, Record<string, Bucket>> = {
  LOGESTECHS: {
    RETURNED_BY_RECIPIENT: 'AT_COURIER',
    DELIVERED_TO_SENDER: 'WAREHOUSE_CHECK',
    DELIVERED_TO_RECIPIENT: 'NEEDS_PERSON',
  },
  // Bosta's numeric states (`bosta.ts`): 46 «Returned to business», 45 «Delivered». Its return-in-progress codes are not mapped
  // yet (BACKLOG LR-2), so a Bosta parcel never reaches the sheet: it waits in «بدّه مراجعة».
  BOSTA: {
    '46': 'WAREHOUSE_CHECK',
    '45': 'NEEDS_PERSON',
  },
};

/** The platform's table key: the adapter code, else the courier's own code. */
export function platformOf(p: { adapterCode?: string | null; code: string }): string {
  return (p.adapterCode || p.code).trim().toUpperCase();
}

export function bucketOf(platform: string, event: CourierEvent | undefined): Bucket {
  if (!event || event.rawStatus === 'ERROR') return 'NO_ANSWER';
  const code = String(event.rawStatus ?? '').trim().toUpperCase();
  return PLATFORM_CODES[platform]?.[code] ?? 'REVIEW';
}
