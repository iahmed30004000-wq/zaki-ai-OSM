import { NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api-error';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { moneyModeOf } from '@/lib/erp/money-mode';

/**
 * GET /api/finance/erp-expense — WHAT THE EXPENSE FORM OFFERS WHEN THE COUNTRY'S MONEY MODE IS SHADOW OR ON (S29).
 *
 * `{ mode, currency, wallets, types }`: the ERP wallets linked to THIS store (`erp_wallet_stores`) that are active and in the store's own currency (the ERP refuses another one), and the
 * active expense types of the ERP mirror (`erp_expense_types`). With the mode OFF — or anything unreadable — the answer is `{ mode: 'OFF' }` and nothing else is read: the form is then exactly
 * today's. Asks the key of the expense door (`finance.create`): whoever may record an expense may see what it is recorded from. No balance, no customer, no other store's wallet.
 */
export async function GET() {
  try {
    const { companyId, storeId, countryId, country } = await requireContext();
    await requirePermission('finance.create');
    const mode = await moneyModeOf(db, countryId ?? country?.id);
    if (mode === 'OFF') return NextResponse.json({ mode });

    const links = await db.erpWalletStore.findMany({ where: { companyId, storeId }, select: { walletRef: true } });
    const wallets = links.length
      ? await db.erpWallet.findMany({
          where: { companyId, id: { in: links.map((l) => l.walletRef) }, isActive: true, currency: country.currencyCode },
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          select: { id: true, name: true, currency: true, kind: true },
        })
      : [];
    const types = await db.erpExpenseType.findMany({
      where: { companyId, isActive: true },
      orderBy: [{ groupName: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, groupName: true },
    });
    return NextResponse.json({
      mode,
      currency: country.currencyCode,
      wallets,
      types: types.map((t) => ({ id: t.id, name: t.name, group: t.groupName })),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
