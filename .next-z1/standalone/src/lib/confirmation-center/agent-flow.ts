import { db } from '../db';
import { agentFlowOf } from './settings-model';
import { centerAt, readStoreCenter } from './store-settings';

/**
 * «IS THE GIRLS' NEW FLOW ON IN THIS STORE?» — THE ONE QUESTION EVERY DOOR AND SCREEN OF THE NEW FLOW ASKS.
 *
 * FAILS CLOSED: no store, nothing saved, a stored value this build cannot read, or any error at all → `false`, which is today.
 * NOT CACHED, ON PURPOSE: «إطفاء» is the way back when something goes wrong, so it reaches the very next request.
 *
 * It says nothing about the owner and the supervisor: they see each new screen by their permissions as soon as it is deployed.
 * It is what decides whether an AGENT is given the new flow.
 */
export async function agentFlowOn(companyId: string, storeId: string): Promise<boolean> {
  try {
    if (!companyId || !storeId) return false;
    const { doc, unreadable } = await readStoreCenter(db, companyId, storeId);
    if (unreadable) return false;
    return agentFlowOf(centerAt(doc, Date.now()).rule) === 'NEW';
  } catch (error) {
    // The class of the failure only: nothing of a person or an order reaches the log.
    console.warn('[confirmation/agent-flow] unreadable — the agents’ flow stays as before:', error instanceof Error ? error.name : 'unknown');
    return false;
  }
}
