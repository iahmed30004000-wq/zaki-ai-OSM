import { guardRoute, requireShellContext } from '@/lib/page-guard';
import { deskLayoutFor } from '@/lib/shughli/screen-layout';
import { ConfirmationMineScreen } from '@/components/screens/ConfirmationMineScreen';

export default async function Page() {
  const { user } = await guardRoute('/confirmation/mine');
  // The store's clock (the shell's own read, cached for the request): «today» of a postponement to today is the store's day (F-14 · A-024).
  const { store } = await requireShellContext();
  // «شغلي» or «طلباتي»: decided here, on the server, for this person and the store she stands in (`screen-layout.ts`); anything wrong is «طلباتي».
  return <ConfirmationMineScreen layout={await deskLayoutFor(user)} timeZone={store.country.timezone} />;
}
