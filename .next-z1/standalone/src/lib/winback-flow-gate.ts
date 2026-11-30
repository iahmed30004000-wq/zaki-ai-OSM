/**
 * ═══════════════════════════════════════════════════════════════════════
 * IS THE GIRLS' NEW FLOW ON FOR THIS STORE? — as the win-back asks it.
 *
 * The switch itself is the confirmation centre's foundation (`confirmation-center/agent-flow.ts` → `agentFlowOn(companyId, storeId)`,
 * per store, default OFF, fails closed). That file is not in this tree yet, and this one is NOT a copy of it: until it lands, the
 * answer here is OFF for every store, so a store's new win-back rules act for NOBODY and every win-back door is today's.
 *
 * WIRING IT IN is this file's only job from then on — replace the function below with:
 *
 *     export { agentFlowOn as winbackFlowOn } from './confirmation-center/agent-flow';
 *
 * and replace `the-win-back-flow-gate-is-off-until-wired.test.ts`, which holds the answer to OFF until that is done.
 * ═══════════════════════════════════════════════════════════════════════
 */
export async function winbackFlowOn(_companyId: string, _storeId: string): Promise<boolean> {
  return false;
}
