import { redirect } from 'next/navigation';
import { guardRoute, requireShellContext } from '@/lib/page-guard';
import { can } from '@/lib/authorization';
import { canAccessRoute, findRoute } from '@/lib/route-registry';
import { distributionHref, mayOpenDistribution } from '@/lib/distribution-access';
import { ConfirmationQueueScreen } from '@/components/screens/ConfirmationQueueScreen';

/**
 * The supervisor's view of the pool. An agent used to land here to press one
 * button; the pull is at the top of «طلباتي» now, so an old bookmark, a pasted
 * link or a notification from before this change takes her there instead of
 * to a refusal. Anybody who may open neither is refused by «طلباتي» itself.
 *
 * Part 6: whoever may open «التوزيع» is sent to its «المراحل» view — the counters and the list are this pool's baskets on the one board. A supervisor who may not
 * (she holds `confirmation.supervise` without `team.monitor` or `confirmation.reassign`) keeps this screen exactly as it was.
 */
export default async function Page() {
  const route = findRoute('/confirmation/queue');
  const { user } = await requireShellContext();
  if (!route || !canAccessRoute(user, route, can)) redirect('/confirmation/mine');
  if (mayOpenDistribution((key) => can(user, key))) redirect(distributionHref('stages'));
  await guardRoute('/confirmation/queue');
  return <ConfirmationQueueScreen />;
}
