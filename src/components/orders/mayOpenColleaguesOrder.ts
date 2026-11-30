import type { SessionUser } from '@/types/auth';
import { userCan, userHasFullAccess } from '@/lib/can';

/**
 * WHO MAY OPEN AN ORDER THAT SOME AGENT HOLDS — decided by ROLE, never by name (BK-161).
 *
 * Yes for: the agent who holds it · whoever holds `confirmation.reassign` or `team.monitor`
 * (the confirmation team-lead) · full access (owner/admin). Another agent: no — the number is
 * drawn as plain text instead of a link that ends in «غير موجود».
 *
 * PRESENTATION ONLY. The server still decides who reads an order; this widens nothing.
 */
export function mayOpenColleaguesOrder({
  user,
  order,
}: {
  user: SessionUser | null | undefined;
  /** The order's holder, as the payload already carries it. */
  order: { claimedById?: string | null };
}): boolean {
  if (!user) return false;
  if (userHasFullAccess(user)) return true;
  if (order.claimedById != null && order.claimedById === user.id) return true;
  return userCan(user, 'confirmation.reassign') || userCan(user, 'team.monitor');
}
