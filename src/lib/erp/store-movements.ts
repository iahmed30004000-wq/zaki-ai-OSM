import { readSystemSetting, updateSystemSetting } from '../system-settings';
import { fetchStoreMovements, readMovementsPage, type ErpMovement, type ErpReadFailure, type MovementsAsk } from './erp-client';

/**
 * «حركات المتجر» — THE STORE'S MOVEMENTS ON ITS ERP WALLETS, with the last page kept for the day the ERP does not answer (S29).
 *
 * The first page (no cursor, no day filter) of every successful read is kept in one row of `system_settings` per store (`erp.store-movements:<company>:<store>`: the ERP's own seven
 * fields per movement and the time it was read — no balance, no name, no customer). When the ERP cannot be reached (or says no, or is not configured, or answers a shape the contract
 * does not have), the screen gets THAT page, marked `stale` with its time, and the reason in a word. A later page, or a day filter, has no kept copy and says the reason alone.
 * Only the movements of the wallets LINKED to this store are ever returned — judged HERE on the ERP's answer and on the kept page alike, wallet filter or not — and the wallet filter narrows them further (the ERP's door has no such parameter); nothing is summed and no balance is made.
 */

export interface MovementsView {
  items: ErpMovement[];
  nextCursor: string | null;
  /** true = the ERP did not answer: this is the last page seen, read at `asOf`. */
  stale: boolean;
  asOf: string | null;
  /** Why the ERP was not read (only with `stale`, or with no page at all). */
  reason: ErpReadFailure | null;
}

interface Kept {
  asOf: string;
  items: ErpMovement[];
  next_cursor: string | null;
}

export const keptKey = (companyId: string, storeId: string) => `erp.store-movements:${companyId}:${storeId}`;
/** An answer that has not changed is not written again until it is this old (a screen opened all day is not a write each time). */
export const KEEP_REFRESH_MS = 10 * 60 * 1000;

export interface MovementsDeps {
  fetchPage?: typeof fetchStoreMovements;
  readKept?: (key: string) => Promise<unknown>;
  keep?: (key: string, value: Kept) => Promise<void>;
  now?: () => Date;
}

const defaultKeep = async (key: string, value: Kept) => {
  await updateSystemSetting<Kept>(key, () => value, null);
};

function readKeptPage(raw: unknown): Kept | null {
  if (!raw || typeof raw !== 'object') return null;
  const k = raw as { asOf?: unknown; items?: unknown; next_cursor?: unknown };
  if (typeof k.asOf !== 'string' || Number.isNaN(Date.parse(k.asOf))) return null;
  const page = readMovementsPage({ items: k.items, next_cursor: k.next_cursor ?? null });
  return page ? { asOf: k.asOf, items: page.items, next_cursor: page.next_cursor } : null;
}

export async function loadStoreMovements(
  p: MovementsAsk & { companyId: string; /** the ids of the wallets linked to this store: nothing else is ever shown, filter or not */ linkedWalletIds: readonly string[]; walletId?: string | null },
  deps: MovementsDeps = {}
): Promise<MovementsView> {
  const fetchPage = deps.fetchPage ?? fetchStoreMovements;
  const readKept = deps.readKept ?? ((k: string) => readSystemSetting<Kept>(k));
  const keep = deps.keep ?? defaultKeep;
  const now = (deps.now ?? (() => new Date()))();
  const firstPage = !p.cursor && !p.from && !p.to;
  const key = keptKey(p.companyId, p.storeId);
  const linked = new Set(p.linkedWalletIds);
  // the store's own wallets only (the ERP's answer and the kept page are both judged here), then the one wallet the screen asked for
  const only = (items: ErpMovement[]) => items.filter((m) => linked.has(m.wallet_id) && (!p.walletId || m.wallet_id === p.walletId));

  const answer = await fetchPage({ storeId: p.storeId, from: p.from, to: p.to, cursor: p.cursor, limit: p.limit });
  if (answer.ok) {
    if (firstPage) {
      try {
        const last = readKeptPage(await readKept(key));
        const same = last && JSON.stringify([last.items, last.next_cursor]) === JSON.stringify([answer.items, answer.next_cursor]);
        if (!same || !last || now.getTime() - Date.parse(last.asOf) > KEEP_REFRESH_MS) await keep(key, { asOf: now.toISOString(), items: answer.items, next_cursor: answer.next_cursor });
      } catch {
        // keeping the page is a courtesy: a database that does not answer never makes a good read look bad
      }
    }
    return { items: only(answer.items), nextCursor: answer.next_cursor, stale: false, asOf: now.toISOString(), reason: null };
  }

  if (firstPage) {
    try {
      const last = readKeptPage(await readKept(key));
      if (last) return { items: only(last.items), nextCursor: last.next_cursor, stale: true, asOf: last.asOf, reason: answer.reason };
    } catch {
      // nothing kept that can be read: the reason alone
    }
  }
  return { items: [], nextCursor: null, stale: false, asOf: null, reason: answer.reason };
}
