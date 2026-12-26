/**
 * The few words and numbers of «المنطقة» that the confirmation box itself needs (`AreaField`).
 *
 * Kept apart from `delivery-area.ts` because that file reads the couriers' own place lists (Basha's, Bosta's — thousands
 * of rows), and a browser component that imported two constants from it would carry those lists in its bundle.
 */
export const AREA_SUGGESTION_MIN_CHARS = 2;
export const PICK_GOVERNORATE_FIRST_AR = 'اختاري المحافظة أول';
