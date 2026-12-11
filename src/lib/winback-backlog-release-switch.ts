import { db } from './db';
import { winbackFlowOn } from './winback-flow-gate';
import { engineAt, readEngineDocument } from './confirmation-center/rules-engine/storage';

/**
 * «IS THE AUTOMATIC BACKLOG RELEASE ON IN THIS STORE, AND AT WHAT TIME AND AMOUNT?» (RE2e) — `winback.release` in the engine's document AND the store's win-back rules acting
 * (`winbackFlowOn`). Null = OFF (the default, an old document, the rules off, anything unreadable).
 *
 * FAILS CLOSED, NOT CACHED, ON PURPOSE: any failure to read either switch → null (nothing is released), and «إطفاء» reaches the very next job tick. Turning it off touches no order.
 */
export async function backlogReleaseOf(companyId: string, storeId: string): Promise<{ time: string; max: number; order: 'OLDEST' | 'NEWEST' } | null> {
  try {
    if (!companyId || !storeId) return null;
    if (!(await winbackFlowOn(companyId, storeId))) return null;
    const { doc, unreadable } = await readEngineDocument(db, companyId, storeId);
    if (unreadable) return null;
    const release = engineAt(doc, Date.now()).inForce.winback?.release;
    return release?.enabled === true ? { time: release.time, max: release.max, order: release.order ?? 'OLDEST' } : null;
  } catch (error) {
    console.warn('[winback/backlog-release] unreadable — nothing is released:', error instanceof Error ? error.name : 'unknown');
    return null;
  }
}
