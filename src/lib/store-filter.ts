/**
 * THE ONE WAY A QUERY ASKS FOR "THIS STORE'S ROWS".
 *
 * A tenant filter that is written by hand at each call site is a tenant
 * filter that is eventually forgotten at one of them, and the one that is
 * forgotten does not fail — it returns MORE rows, which looks like working
 * software. That is exactly how the stock ledger came to show every store's
 * movements to every store: the column was there and populated, and two
 * queries out of dozens simply said `{ companyId }` and stopped.
 *
 * So: a function whose name is the question, used everywhere, and a test
 * that asserts the refusing case rather than the working one.
 *
 * `null` storeId means the user has not selected a store. That must match
 * NOTHING, not everything — "no store chosen" is the state a fresh session
 * is in, and answering it with the whole company is the leak in its most
 * convenient disguise.
 */

export interface StoreFilter {
  companyId: string;
  storeId?: string | { in: string[] };
  id?: { in: string[] };
}

/**
 * Rows belonging to the caller's store.
 *
 * With no store selected this returns a clause that matches nothing, which
 * is the safe answer and the honest one: a screen that needs a store should
 * say so, not quietly widen.
 */
export function inStore(companyId: string, storeId: string | null | undefined): StoreFilter {
  if (!storeId) return { companyId, id: { in: [] as string[] } };
  return { companyId, storeId };
}

/**
 * Rows belonging to the caller's store, plus rows belonging to no store.
 *
 * For tables that predate stores and still hold unassigned rows. Use it
 * only where leaving those rows invisible would hide real history from
 * everyone — never as a convenience to avoid filling the column in.
 */
export function inStoreOrShared(companyId: string, storeId: string | null | undefined) {
  if (!storeId) return { companyId, storeId: null };
  return { companyId, OR: [{ storeId }, { storeId: null }] };
}

/**
 * Does a row the caller already has belong to their store?
 *
 * For the check after a lookup by id, where the filter above cannot be
 * used. A row with no store belongs to no store and so never passes.
 */
export function belongsToStore(
  row: { companyId: string; storeId?: string | null } | null | undefined,
  companyId: string,
  storeId: string | null | undefined
): boolean {
  if (!row) return false;
  if (row.companyId !== companyId) return false;
  if (!storeId) return false;
  if (row.storeId == null) return false;
  return row.storeId === storeId;
}

/**
 * THE WALL OF A DOOR THAT TAKES AN ID — the store she stands in, and a row of
 * no store only for whoever enters every store.
 *
 * D-06 أ (landing chats) / D-07 أ (wallets) — the safest option, built under
 * the owner's standing order of 15/12 to answer open questions with the safest
 * option and continue: a person sees and writes only her own store's rows. A row that belongs to NO store could be about any
 * of them, so it is reachable only by somebody who may enter every store —
 * `seesAllCountries(user)` of geo-context (SUPER_ADMIN or «إدارة البلدان
 * والمتاجر», which the owner and the managers hold). It is the same rule the
 * bell already keeps for a shared notification (`api/notifications`
 * `legacyFor`). Everybody else gets `inStore`, which a storeless row never
 * passes.
 *
 * `seesAll` is a parameter, not a lookup: this file stays pure, and each door
 * already holds it (`requireContext().seesAllStores`). Only `true` opens the
 * storeless rows; absent is the narrow answer.
 */
export function inStoreOrSharedForAll(companyId: string, storeId: string | null | undefined, seesAll: boolean | undefined) {
  return seesAll === true ? inStoreOrShared(companyId, storeId) : inStore(companyId, storeId);
}
