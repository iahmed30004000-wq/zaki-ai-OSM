import { redirect } from 'next/navigation';
import { guardRoute, requireShellContext } from '@/lib/page-guard';
import { can } from '@/lib/authorization';
import { ConfirmationDistributionScreen } from '@/components/screens/ConfirmationDistributionScreen';

/**
 * «التوزيع»: for whoever holds `confirmation.supervise` and may also read the team (`team.monitor`) or move orders (`confirmation.reassign`) —
 * the keys its doors ask. An agent has no entry here: she is sent to «طلباتي», like on the other supervisor-only screens.
 */
export default async function Page() {
  const { user } = await requireShellContext();
  if (!can(user, 'confirmation.supervise') || !(can(user, 'team.monitor') || can(user, 'confirmation.reassign'))) redirect('/confirmation/mine');
  await guardRoute('/confirmation/distribution');
  return <ConfirmationDistributionScreen />;
}
