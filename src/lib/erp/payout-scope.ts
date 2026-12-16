import type { Prisma } from '@prisma/client';
import { moneyModeOf, type MoneyMode } from './money-mode';

/**
 * WHICH MONEY MODE A COMMISSION PAYOUT FOLLOWS (S31) — the mode of the ENTRIES being paid, never a guess.
 *
 * The commission door is company-level: the payer may stand in any store, and the entries she pays may have been earned in other stores and countries (each entry points at the order that earned it).
 * The money mode is a COUNTRY's, and the ERP wallet is linked to a STORE. So:
 *
 *   · entries that carry an order are read for the country and the store of that order (a PERIOD entry, which no order produced, carries none and is ignored here);
 *   · all of those countries must have the SAME mode, and it must be the payer's own country's mode — else the payout is refused (409 `MIXED_MONEY_MODE`): paying some of it the old way and some of it
 *     through the ERP, or paying through the ERP from a country that is not the payer's, is a guess nobody asked for;
 *   · while the mode is SHADOW or ON the entries must come from ONE store, and it must be the payer's selected store (the ERP wallet the payer picks is linked to it): otherwise refused the same way;
 *   · entries that carry no order at all (period entries only) follow the payer's own store and country — the rule the door had before the entries were read — and that is the only case it applies.
 *
 * Read-only, one query for the entries and at most one setting read per OTHER country. Never throws on an unreadable mode (it reads as OFF); a database error on the entries propagates (fail closed).
 */
export const MIXED_MONEY_MODE = 'MIXED_MONEY_MODE';
export const MIXED_MONEY_MODE_AR = 'العمولات المحدَّدة من متاجر أو بلدان وضع الفلوس فيها مختلف (أو غير بلد المتجر المختار) — اصرف كل متجر على حدة من متجره.';

type Reader = Pick<Prisma.TransactionClient, 'commissionEntry' | 'systemSetting'>;

export type PayoutScope = { ok: true; mode: MoneyMode } | { ok: false; code: typeof MIXED_MONEY_MODE; error: string };

export async function payoutScopeOf(
  client: Reader,
  p: { companyId: string; userId: string; entryIds: string[]; payer: { countryId: string | null; storeId: string | null } | null; payerMode: MoneyMode }
): Promise<PayoutScope> {
  const refused: PayoutScope = { ok: false, code: MIXED_MONEY_MODE, error: MIXED_MONEY_MODE_AR };
  const rows = await client.commissionEntry.findMany({
    where: { id: { in: p.entryIds }, companyId: p.companyId, userId: p.userId },
    select: { order: { select: { countryId: true, storeId: true } } },
  });
  const countries = new Set<string>();
  const stores = new Set<string>();
  for (const r of rows) {
    if (r.order?.countryId) countries.add(r.order.countryId);
    if (r.order?.storeId) stores.add(r.order.storeId);
  }
  // No entry carries a place: the payer's own store and country decide, as the door has always done.
  if (countries.size === 0) return { ok: true, mode: p.payerMode };

  const payerCountry = p.payer?.countryId ?? null;
  const modes = new Set<MoneyMode>();
  await Promise.all(
    [...countries].map(async (c) => {
      modes.add(c === payerCountry ? p.payerMode : await moneyModeOf(client, c));
    })
  );
  if (modes.size !== 1) return refused;
  const mode = [...modes][0];
  // The payer's own mode must be the same one (a payer with no country chosen reads as OFF).
  if (mode !== p.payerMode) return refused;
  if (mode !== 'OFF') {
    // One country (the payer's) and one store (the payer's): the ERP wallet is linked to a store.
    if (countries.size !== 1 || !payerCountry || !countries.has(payerCountry)) return refused;
    if (stores.size > 1 || (stores.size === 1 && !stores.has(p.payer?.storeId ?? ''))) return refused;
  }
  return { ok: true, mode };
}
