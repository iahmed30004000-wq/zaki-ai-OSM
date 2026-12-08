import type { Prisma } from '@prisma/client';
import { updateCompanySettings } from './company-settings';
import type { db } from './db';

type Client = Prisma.TransactionClient | typeof db;

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «لازم مكالمة مسجّلة قبل التأكيد أو الرفض» — THE STORE'S SWITCH (owner's decision, 2026-12-08, «call logging» C1).
 *
 * WHERE IT LIVES: `Company.settings.callBeforeDecision = { v: 1, stores: { [storeId]: { enabled } } }` — the home of every per-store switch of the desk
 * (see `confirmation-center/store-settings.ts`): no column, no migration for the switch, one key written under the settings row lock (`updateCompanySettings`),
 * cached a few seconds per company in this process; a save replaces the cache at once.
 *
 * ── ON UNLESS IT IS PLAINLY OFF ──
 *
 * The owner chose to BLOCK, so the default is ON: a store with nothing stored, a missing key, a broken document, a store the document does not name and a read that
 * FAILS are all ON. Only a stored `enabled: false` for THIS store turns it off — the owner's own press, and it touches no other store. (Opposite to the call-proof switch
 * on purpose: that one is an experiment and fails OFF; this one is a rule and fails ON.)
 * ═══════════════════════════════════════════════════════════════════════
 */

export const CALL_BEFORE_DECISION_KEY = 'callBeforeDecision';
export const CALL_BEFORE_DECISION_CACHE_MS = 10_000;

interface StoredGate {
  v: 1;
  stores: Record<string, { enabled: boolean; savedAt?: string; byUserId?: string }>;
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** What a stored value says for one store: `false` only for a plain `enabled: false`; anything else (nothing, junk, another store) is ON. */
export function parseCallGate(raw: unknown, storeId: string): boolean {
  if (!isObject(raw) || !isObject(raw.stores)) return true;
  const mine = raw.stores[storeId];
  return !(isObject(mine) && mine.enabled === false);
}

const cache = new Map<string, { value: boolean; at: number }>();
const cacheKey = (companyId: string, storeId: string) => `${companyId}:${storeId}`;

/** Is the rule on for this store? Cached; ON on any failure. */
export async function callGateOn(client: Client, companyId: string, storeId: string | null | undefined, nowMs: number = Date.now()): Promise<boolean> {
  // An order with no store has no store switch to turn it off: the rule stands.
  if (!storeId) return true;
  const key = cacheKey(companyId, storeId);
  const hit = cache.get(key);
  if (hit && nowMs - hit.at < CALL_BEFORE_DECISION_CACHE_MS) return hit.value;
  let value = true;
  try {
    const company = client.company ? await client.company.findUnique({ where: { id: companyId }, select: { settings: true } }) : null;
    value = parseCallGate((company?.settings ? JSON.parse(company.settings) : {})[CALL_BEFORE_DECISION_KEY], storeId);
  } catch {
    value = true;
  }
  cache.set(key, { value, at: nowMs });
  return value;
}

/** Forget what was read — a save does it, and so may a test. */
export function forgetCallGate(companyId?: string, storeId?: string): void {
  if (companyId && storeId) cache.delete(cacheKey(companyId, storeId));
  else cache.clear();
}

/** Turn it on or off for ONE store. Every other store's stored value stays byte for byte. */
export async function saveCallGate(companyId: string, storeId: string, enabled: boolean, byUserId: string, now: Date = new Date()): Promise<boolean> {
  const stored = await updateCompanySettings<StoredGate>(companyId, CALL_BEFORE_DECISION_KEY, (current) => {
    const stores = isObject(current) && isObject((current as { stores?: unknown }).stores) ? ((current as unknown as StoredGate).stores) : {};
    return { v: 1, stores: { ...stores, [storeId]: { enabled, savedAt: now.toISOString(), byUserId } } };
  });
  const value = parseCallGate(stored, storeId);
  cache.set(cacheKey(companyId, storeId), { value, at: Date.now() });
  return value;
}
