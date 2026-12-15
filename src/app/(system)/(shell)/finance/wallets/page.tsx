import { guardRoute, requireShellContext } from '@/lib/page-guard';
import { db } from '@/lib/db';
import { moneyModeOf } from '@/lib/erp/money-mode';
import { WalletsScreen } from '@/components/screens/finance/WalletsScreen';
import { StoreMovementsScreen } from '@/components/screens/finance/StoreMovementsScreen';

export default async function Page() {
  await guardRoute('/finance/wallets');
  // S29: for a country whose money mode is ON the wallets of this store live in the ERP, so this tab shows «حركات المتجر» instead of the local wallets list.
  // OFF and SHADOW (and anything unreadable) are today's screen.
  const { store } = await requireShellContext();
  if ((await moneyModeOf(db, store.country.id)) === 'ON') return <StoreMovementsScreen />;
  return <WalletsScreen />;
}
