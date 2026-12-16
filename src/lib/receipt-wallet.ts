import type { Prisma } from '@prisma/client';

/**
 * THE WALLET A STATEMENT RECEIPT LANDED IN, WHEN IT IS NOT A LOCAL ONE (S30b).
 *
 * A receipt of a country whose money mode is ON has no local wallet (`walletId` is NULL): its money went to an ERP wallet, `erpWalletId`, a row of the ERP's mirror (`erp_wallets`).
 * Every reader of `receipt.wallet` goes through here so a null wallet reads as that ERP wallet — by its mirrored name, or by the general word when the mirror does not hold it (a wallet the
 * ERP stopped, a mirror not yet synced) — and never throws. A receipt that HAS a local wallet (every receipt of an OFF country, and a SHADOW one) reads exactly as before and costs no query.
 */
export const ERP_WALLET_WORD = 'محفظة الإدارة العامة';

type Reader = Pick<Prisma.TransactionClient, 'erpWallet'>;

interface WithWallet {
  wallet: { name: string } | null;
  erpWalletId?: string | null;
}

/** The mirrored names of the ERP wallets of the receipts that have no local wallet — one read for all of them, none when every receipt has a local wallet. */
export async function erpWalletNames(client: Reader, companyId: string, receipts: readonly WithWallet[]): Promise<Map<string, string>> {
  const ids = [...new Set(receipts.filter((r) => !r.wallet && r.erpWalletId).map((r) => r.erpWalletId as string))];
  const names = new Map<string, string>();
  if (ids.length === 0) return names;
  try {
    const rows = await client.erpWallet.findMany({ where: { companyId, id: { in: ids } }, select: { id: true, name: true } });
    for (const w of rows) names.set(w.id, w.name);
  } catch {
    // a name is a label: an unreadable mirror shows the general word, never fails the screen
  }
  return names;
}

/** The wallet's name as a screen shows it: the local wallet's, else the ERP wallet's mirrored name, else the general word. */
export function receiptWalletName(r: WithWallet, names: ReadonlyMap<string, string>): string {
  if (r.wallet) return r.wallet.name;
  return (r.erpWalletId ? names.get(r.erpWalletId) : undefined) ?? ERP_WALLET_WORD;
}
