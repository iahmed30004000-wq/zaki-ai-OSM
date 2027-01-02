import { NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api-error';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { moneyModeOf } from '@/lib/erp/money-mode';
import { loadStoreMovements } from '@/lib/erp/store-movements';
import { erpOpenLink } from '@/lib/erp/erp-open-link';

/**
 * GET /api/finance/store-movements?wallet=&from=&to=&cursor= — «حركات المتجر» (S29): this store's movements on its ERP wallets, read from the ERP (`erp-oms.v1`).
 *
 * Only for a country whose money mode is ON (409 `MONEY_MODE_NOT_ON` otherwise — the wallets screen is today's). It asks the key of the wallets screen it replaces (`finance.cashbox_view`),
 * reads for the store of the SESSION (a store named in the query is never read), and answers `{ items, nextCursor, stale, asOf, reason, wallets }`: the movements, the page's cursor, whether
 * this is the last page seen because the ERP did not answer (and when it was read), and the store's linked wallets by NAME for the filter. NO balance of any wallet is read or returned.
 */
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: Request) {
  try {
    const { companyId, storeId, countryId, country } = await requireContext();
    await requirePermission('finance.cashbox_view');
    if ((await moneyModeOf(db, countryId ?? country?.id)) !== 'ON') {
      return NextResponse.json({ error: 'حركات المتجر بتشتغل لما يكون وضع الفلوس شغّال لهالبلد.', code: 'MONEY_MODE_NOT_ON' }, { status: 409 });
    }
    const q = new URL(req.url).searchParams;
    const day = (v: string | null) => (v && DAY.test(v) ? v : null);

    const links = await db.erpWalletStore.findMany({ where: { companyId, storeId }, select: { walletRef: true } });
    const wallets = links.length
      ? await db.erpWallet.findMany({ where: { companyId, id: { in: links.map((l) => l.walletRef) } }, orderBy: [{ name: 'asc' }, { id: 'asc' }], select: { id: true, name: true, currency: true } })
      : [];
    const asked = q.get('wallet');
    // a wallet the store is not linked to is not a filter: it reads as «all», never as another store's wallet
    const walletId = asked && wallets.some((w) => w.id === asked) ? asked : null;

    const view = await loadStoreMovements({ companyId, storeId, linkedWalletIds: links.map((l) => l.walletRef), walletId, from: day(q.get('from')), to: day(q.get('to')), cursor: q.get('cursor') });
    // where the ERP is (origin only): «افتح بالإدارة العامة» — the money screen here only shows; how it was received is said there
    return NextResponse.json({ ...view, erpUrl: await erpOpenLink(), currency: country.currencyCode, wallets: wallets.map((w) => ({ id: w.id, name: w.name, currency: w.currency })) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
