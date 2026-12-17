import { guardRoute } from '@/lib/page-guard';
import { AuditScreen } from '@/components/screens/AuditScreen';
import { userHasFullAccess } from '@/lib/can';

export default async function Page() {
  const { user } = await guardRoute('/control/audit');
  // The team leader's window asks the owner's full access, as its door does (A-131, F-47).
  return <AuditScreen teamLeaderWindow={userHasFullAccess(user)} />;
}
