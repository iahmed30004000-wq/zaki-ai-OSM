import { can, hasFullAccess } from '../authorization';
import { agentFlowOn } from '../confirmation-center/agent-flow';
import { requireContext } from '../geo-context';
import type { SessionUser } from '@/types/auth';

/**
 * WHICH DESK `/confirmation/mine` DRAWS: «شغلي» (the confirmation centre's stage 3) or «طلباتي» as it was.
 *
 *   · whoever oversees the desk (full access, or `confirmation.reassign` / `team.monitor` — keys no confirmation agent holds) AND pulls (`confirmation.pull`) gets
 *     «شغلي» by her permissions, the store's switch not asked;
 *   · an overseer who does not pull keeps «طلباتي»: her use of the page is reading a colleague's desk;
 *   · an agent WITH `confirmation.pull` gets «شغلي» only while the agents' new flow is ON in the store she is standing in (`agentFlowOn(companyId, storeId)` —
 *     OFF by default, fails closed, not cached: «إطفاء» reaches her very next page). An agent without the pull key keeps «طلباتي» whatever the switch says.
 *
 * `confirmation.supervise` is NOT asked: an agent's role has held it before (`mustHoldToWork`), and it would open the new desk to her with the switch off.
 * Anything that goes wrong — no session, no store picked, the store not hers, the switch unreadable or throwing — is «طلباتي»: the old desk is never lost to this
 * question. It opens no door — every press on either desk is judged by its own route.
 */
export type DeskLayout = 'classic' | 'shughli';

export async function deskLayoutFor(user: SessionUser): Promise<DeskLayout> {
  try {
    if (!can(user, 'confirmation.pull')) return 'classic';
    const oversees = hasFullAccess(user) || can(user, 'confirmation.reassign') || can(user, 'team.monitor');
    if (oversees) return 'shughli';
    // An agent: only where the switch is ON for the store she works in now (the validated selection, the same one every door of the new flow uses).
    const { companyId, storeId } = await requireContext();
    return (await agentFlowOn(companyId, storeId)) ? 'shughli' : 'classic';
  } catch {
    return 'classic';
  }
}
