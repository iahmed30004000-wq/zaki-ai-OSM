import type { Prisma } from '@prisma/client';
import { moneyModeOf, type MoneyMode } from './money-mode';

/**
 * WHAT A PAYOUT SCREEN OFFERS WHEN THE COUNTRY'S MONEY MODE IS SHADOW OR ON (S31) — the commission dialog and the payslip dialog read it from the GET of their own door.
 *
 * `{ mode, currency, minorUnit, wallets }`: the ERP wallets linked to THIS store (`erp_wallet_stores`) that are active and in the country's own currency (the ERP refuses any other), by name. With the
 * mode OFF — or anything unreadable, or no country — the answer is `null` and NOTHING else is read: the door's answer then has no `erp` key at all and the dialog is exactly today's.
 * No balance, no customer, no other store's wallet. A mirror that cannot be read is an empty list (the dialog then says there is no wallet to pay from), never an error that hides the door.
 */
export interface ErpPayoutOptions {
  mode: Exclude<MoneyMode, 'OFF'>;
  currency: string;
  minorUnit: number;
  wallets: { id: string; name: string; currency: string; kind: string }[];
}

type Client = Pick<Prisma.TransactionClient, 'systemSetting' | 'erpWallet' | 'erpWalletStore'>;

export async function erpPayoutOptions(
  client: Client,
  p: { companyId: string; storeId: string; countryId: string | null | undefined; country: { currencyCode: string; minorUnit: number | null } | null | undefined }
): Promise<ErpPayoutOptions | null> {
  const mode = await moneyModeOf(client, p.countryId);
  if (mode === 'OFF' || !p.country) return null;
  let wallets: ErpPayoutOptions['wallets'] = [];
  try {
    const links = await client.erpWalletStore.findMany({ where: { companyId: p.companyId, storeId: p.storeId }, select: { walletRef: true } });
    wallets = links.length
      ? await client.erpWallet.findMany({
          where: { companyId: p.companyId, id: { in: links.map((l) => l.walletRef) }, isActive: true, currency: p.country.currencyCode },
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          select: { id: true, name: true, currency: true, kind: true },
        })
      : [];
  } catch {
    wallets = [];
  }
  return { mode, currency: p.country.currencyCode, minorUnit: p.country.minorUnit ?? 2, wallets };
}
