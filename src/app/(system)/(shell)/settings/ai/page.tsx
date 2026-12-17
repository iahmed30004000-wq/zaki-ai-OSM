import { guardRoute } from '@/lib/page-guard';
import { AiSettingsScreen } from '@/components/screens/AiSettingsScreen';
import { userHasFullAccess } from '@/lib/can';

export default async function Page() {
  const { user } = await guardRoute('/settings/ai');
  // The installation's card asks the system administrator, as its door does (A-131, F-47).
  return <AiSettingsScreen installationAdmin={userHasFullAccess(user)} />;
}
