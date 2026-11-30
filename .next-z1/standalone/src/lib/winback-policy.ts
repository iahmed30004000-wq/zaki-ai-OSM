import type { Prisma } from '@prisma/client';
import type { db as Db } from './db';
import { winbackFlowOn } from './winback-flow-gate';
import { centerAt, readStoreCenter } from './confirmation-center/store-settings';
import type { CenterWinback } from './confirmation-center/settings-model';

type Client = Prisma.TransactionClient | typeof Db;

/**
 * ═══════════════════════════════════════════════════════════════════════
 * ARE A STORE'S NEW WIN-BACK RULES ACTING? (the confirmation centre, stage 6) — the ONE question every win-back door asks.
 *
 * Both, or nothing:
 *   1. the store SAVED win-back rules of its own (`CenterSettings.winback`, in force now — a pending save does not act yet), and
 *   2. the girls' new flow is on for it (`winback-flow-gate.ts`: the centre's `agentFlowOn`, which fails closed and is the owner's
 *      one-click OFF — and OFF for every store until that switch is wired in).
 * Null is today, in every door: the company's rule, the typed discount under its ceiling, «أسعار الاسترجاع», the ordinary no-answer plan.
 *
 * The rules are asked FIRST: a store that saved none costs one settings read and the switch is never asked. A settings read that fails
 * throws — a door about to write money refuses with it rather than quietly pricing the old way.
 * ═══════════════════════════════════════════════════════════════════════
 */
export async function winbackPolicy(client: Client, companyId: string, storeId: string | null | undefined, now: Date = new Date()): Promise<CenterWinback | null> {
  if (!storeId) return null;
  const stored = await readStoreCenter(client, companyId, storeId);
  const rules = centerAt(stored.doc, now.getTime()).rule.winback;
  if (!rules) return null;
  return (await winbackFlowOn(companyId, storeId)) ? rules : null;
}
