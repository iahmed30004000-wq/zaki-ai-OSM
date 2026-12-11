import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { V1_CODE, V1Fault } from '@/lib/v1/door';
import { idsOf, type WriteAnswer } from './write-door';

/**
 * `PUT /api/v1/erp/mirror` — what the ERP is master of, written into the order system (step S25, 02 §10.2).
 *
 * Countries and warehouses are rows the order system already has: the mirror upserts them BY ID and stamps `erp_managed_at` the first time the ERP touches one.
 * Wallets and expense types are new rows in their own mirror tables (`erp_wallets`, `erp_wallet_stores`, `erp_expense_types`). The whole call is one transaction.
 *
 * THE ORDER SYSTEM NEVER DELETES FROM A MIRROR: a row the ERP leaves out of a call is left as it is, and a row the ERP stops arrives as `is_active: false`. The
 * one list that is replaced is a wallet's stores — for a wallet the call names, its store list is exactly the list sent.
 *
 * WHAT IT REFUSES (422, nothing written): a row whose id belongs to another company; a country whose currency or decimals differ from the one already there (money
 * is never reinterpreted — the orders of that country are written in it); a country code or a warehouse name that another row of the company already holds; a
 * warehouse moved to another country; a country, store or wallet id that is not there. The ids named in a refusal are the ERP's own.
 */

const id = z.string().min(1).max(100);
const name = z.string().trim().min(1).max(200);
const zone = z.string().min(1).max(60).refine((z) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: z });
    return true;
  } catch {
    return false;
  }
}, 'not a time zone');

export const mirrorBody = z.object({
  countries: z
    .array(
      z.object({
        id,
        code: z.string().trim().min(1).max(10),
        name,
        currency: z.string().regex(/^[A-Z]{3,5}$/),
        minor_unit: z.number().int().min(0).max(6),
        timezone: zone,
        is_active: z.boolean(),
      })
    )
    .max(100)
    .optional(),
  warehouses: z.array(z.object({ id, country_id: id, name, is_active: z.boolean() })).max(500).optional(),
  wallets: z
    .array(
      z.object({
        id,
        name,
        currency: z.string().regex(/^[A-Z]{3,5}$/),
        kind: z.enum(['CASH', 'BANK', 'EWALLET', 'CRYPTO', 'AD_ACCOUNT']),
        country_id: id.nullable(),
        store_ids: z.array(id).max(500),
        is_active: z.boolean(),
      })
    )
    .max(500)
    .optional(),
  expense_types: z.array(z.object({ id, name, group: z.string().trim().min(1).max(100), is_active: z.boolean() })).max(500).optional(),
});
export type MirrorBody = z.infer<typeof mirrorBody>;

const refuse = (reason: string, details: Record<string, unknown>) => new V1Fault(422, V1_CODE.VALIDATION_FAILED, reason, details);

function noRepeats(label: string, ids: string[]) {
  const seen = new Set<string>();
  for (const i of ids) {
    if (seen.has(i)) throw refuse(`The same ${label} id is sent twice`, { [`${label}_ids`]: [i] });
    seen.add(i);
  }
}

export async function applyMirror(companyId: string, body: MirrorBody): Promise<WriteAnswer> {
  noRepeats('country', (body.countries ?? []).map((c) => c.id));
  noRepeats('warehouse', (body.warehouses ?? []).map((w) => w.id));
  noRepeats('wallet', (body.wallets ?? []).map((w) => w.id));
  noRepeats('expense_type', (body.expense_types ?? []).map((t) => t.id));

  await db.$transaction(
    async (tx) => {
      const now = new Date();
      await mirrorCountries(tx, companyId, body.countries ?? [], now);
      await mirrorWarehouses(tx, companyId, body.warehouses ?? [], now);
      await mirrorWallets(tx, companyId, body.wallets ?? []);
      for (const t of body.expense_types ?? []) {
        await tx.erpExpenseType.upsert({
          where: { companyId_id: { companyId, id: t.id } },
          create: { companyId, id: t.id, name: t.name, groupName: t.group, isActive: t.is_active },
          update: { name: t.name, groupName: t.group, isActive: t.is_active },
        });
      }
    },
    { timeout: 30_000, maxWait: 10_000 }
  );
  return { status: 200, body: { ok: true } };
}

async function mirrorCountries(tx: Prisma.TransactionClient, companyId: string, rows: NonNullable<MirrorBody['countries']>, now: Date) {
  for (const c of rows) {
    const there = await tx.country.findUnique({ where: { id: c.id }, select: { companyId: true, code: true, currencyCode: true, minorUnit: true, erpManagedAt: true } });
    if (there && there.companyId !== companyId) throw refuse('A country id belongs to another company', { country_ids: [c.id] });
    const sameCode = await tx.country.findFirst({ where: { companyId, code: c.code, NOT: { id: c.id } }, select: { id: true } });
    if (sameCode) throw refuse('A country code is already held by another country', { country_ids: [c.id] });
    if (there) {
      if (there.code !== c.code) throw refuse('A country code cannot be changed', { country_ids: [c.id] });
      // Money is never reinterpreted: the orders of this country are written in its currency and its decimals.
      if (there.currencyCode !== c.currency || there.minorUnit !== c.minor_unit) throw refuse('A country currency or decimals cannot be changed', { country_ids: [c.id] });
      await tx.country.update({
        where: { id: c.id },
        data: { name: c.name, timezone: c.timezone, isActive: c.is_active, ...(there.erpManagedAt ? {} : { erpManagedAt: now }) },
      });
    } else {
      await tx.country.create({
        data: { id: c.id, companyId, code: c.code, name: c.name, currencyCode: c.currency, minorUnit: c.minor_unit, timezone: c.timezone, isActive: c.is_active, erpManagedAt: now },
      });
    }
  }
}

async function mirrorWarehouses(tx: Prisma.TransactionClient, companyId: string, rows: NonNullable<MirrorBody['warehouses']>, now: Date) {
  if (rows.length === 0) return;
  const countries = await tx.country.findMany({ where: { companyId, id: { in: [...new Set(rows.map((w) => w.country_id))] } }, select: { id: true } });
  const missing = rows.map((w) => w.country_id).filter((cid) => !countries.some((c) => c.id === cid));
  if (missing.length > 0) throw refuse('A warehouse names a country the order system does not know', { country_ids: idsOf(missing) });
  for (const w of rows) {
    const there = await tx.warehouse.findUnique({ where: { id: w.id }, select: { companyId: true, countryId: true, erpManagedAt: true } });
    if (there && there.companyId !== companyId) throw refuse('A warehouse id belongs to another company', { warehouse_ids: [w.id] });
    const sameName = await tx.warehouse.findFirst({ where: { companyId, countryId: w.country_id, name: w.name, NOT: { id: w.id } }, select: { id: true } });
    if (sameName) throw refuse('A warehouse name is already held in that country', { warehouse_ids: [w.id] });
    if (there) {
      // Stock is counted per warehouse and per country's rules: a warehouse never changes country.
      if (there.countryId !== w.country_id) throw refuse('A warehouse cannot move to another country', { warehouse_ids: [w.id] });
      await tx.warehouse.update({ where: { id: w.id }, data: { name: w.name, isActive: w.is_active, ...(there.erpManagedAt ? {} : { erpManagedAt: now }) } });
    } else {
      await tx.warehouse.create({ data: { id: w.id, companyId, countryId: w.country_id, name: w.name, isActive: w.is_active, erpManagedAt: now } });
    }
  }
}

async function mirrorWallets(tx: Prisma.TransactionClient, companyId: string, rows: NonNullable<MirrorBody['wallets']>) {
  if (rows.length === 0) return;
  const countryIds = [...new Set(rows.flatMap((w) => (w.country_id ? [w.country_id] : [])))];
  const countries = await tx.country.findMany({ where: { companyId, id: { in: countryIds } }, select: { id: true } });
  const noCountry = countryIds.filter((cid) => !countries.some((c) => c.id === cid));
  if (noCountry.length > 0) throw refuse('A wallet names a country the order system does not know', { country_ids: idsOf(noCountry) });
  const storeIds = [...new Set(rows.flatMap((w) => w.store_ids))];
  const stores = storeIds.length > 0 ? await tx.store.findMany({ where: { companyId, id: { in: storeIds } }, select: { id: true } }) : [];
  const noStore = storeIds.filter((sid) => !stores.some((s) => s.id === sid));
  if (noStore.length > 0) throw refuse('A wallet names a store the order system does not know', { store_ids: idsOf(noStore) });

  for (const w of rows) {
    await tx.erpWallet.upsert({
      where: { companyId_id: { companyId, id: w.id } },
      create: { companyId, id: w.id, name: w.name, currency: w.currency, kind: w.kind, countryId: w.country_id, isActive: w.is_active },
      update: { name: w.name, currency: w.currency, kind: w.kind, countryId: w.country_id, isActive: w.is_active },
    });
    const wanted = [...new Set(w.store_ids)];
    // The one list that is replaced: for a wallet the call names, its stores are exactly the stores sent.
    await tx.erpWalletStore.deleteMany({ where: { companyId, walletId: w.id, storeId: { notIn: wanted } } });
    if (wanted.length > 0) await tx.erpWalletStore.createMany({ data: wanted.map((storeId) => ({ companyId, walletId: w.id, storeId })), skipDuplicates: true });
  }
}
