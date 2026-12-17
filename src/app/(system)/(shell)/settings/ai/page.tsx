import { guardRoute } from '@/lib/page-guard';
import { AiSettingsScreen } from '@/components/screens/AiSettingsScreen';

export default async function Page() {
  const { user } = await guardRoute('/settings/ai');
  // The installation's card asks the platform's SUPER_ADMIN role, exactly as its door does (`refuseUnlessInstallationAdmin`,
  // A-131, F-47): the door reads the role, not full access, so the page reads the same thing.
  return <AiSettingsScreen installationAdmin={user.role === 'SUPER_ADMIN'} />;
}
