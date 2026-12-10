import { redirect } from 'next/navigation';
import { guardRoute, requireShellContext } from '@/lib/page-guard';
import { can } from '@/lib/authorization';
import { canAccessRoute, findRoute } from '@/lib/route-registry';
import { distributionHref, mayOpenDistribution } from '@/lib/distribution-access';
import { ConfirmationFollowUpScreen } from '@/components/screens/ConfirmationFollowUpScreen';

/**
 * «المتابعة» — the supervisor's two lists (postponed, and cancelled-before).
 *
 * `/confirmation/postponed` redirects here for everybody (next.config.ts), so an
 * AGENT arrives here too, with a bookmark from before: her postponed orders are a
 * tab of «طلباتي» now, and she is taken there rather than to a refusal.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const route = findRoute('/confirmation/follow-up');
  const { user } = await requireShellContext();
  if (!route || !canAccessRoute(user, route, can)) redirect('/confirmation/mine?tab=postponed');
  // Part 6: the two lists are views of «التوزيع» now («مؤجلة» and «ملغاة سابقاً»); whoever may not open it keeps this screen as it was.
  if (mayOpenDistribution((key) => can(user, key))) redirect(distributionHref((await searchParams).tab === 'winback' ? 'winback' : 'deferred'));
  await guardRoute('/confirmation/follow-up');
  return <ConfirmationFollowUpScreen />;
}
