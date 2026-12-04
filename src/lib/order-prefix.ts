/**
 * «كل متجر بيعدّ طلباته» (the owner, 3/12/2026): the prefix a store's new orders are numbered under is the STORE's own
 * («SY1», «JO1»), so every store counts from 0001 by itself (`nextOrderNumber` continues from the highest number of
 * that prefix and year). A store without one — none after the 20261203 backfill; a guard, not a path — numbers on its
 * country's prefix, the counter every store shared before.
 *
 * Its own module, with nothing to import: the order doors' tests stand in for `order-ref` (the database), and a
 * stand-in must not take the rule that picks the prefix with it.
 */
export function orderPrefixOf(storePrefix: string | null | undefined, countryPrefix: string): string {
  return storePrefix || countryPrefix;
}
