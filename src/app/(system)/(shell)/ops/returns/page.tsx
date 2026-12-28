import { guardRoute } from '@/lib/page-guard';
import { ReturnsScreen } from '@/components/screens/ReturnsScreen';
import { LateReturnsCard } from '@/components/screens/LateReturnsCard';

export default async function Page() {
  await guardRoute('/ops/returns');
  return <ReturnsScreen lateCard={<LateReturnsCard />} />;
}
