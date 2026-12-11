import { z } from 'zod';
import { Prisma } from '@prisma/client';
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
 * WHAT IT REFUSES (422, nothing written): a row whose id is taken (by another company or by a row it may not become); a country whose currency, decimals, code or time zone
 * differ from the one already there (money and days are never reinterpreted — the orders of that country are written in them); a wallet whose currency differs from the one
 * already there or from its country's; a country code or a warehouse name that another row of the company already holds; a
 * warehouse moved to another country; a country, store or wallet id that is not there. The ids named in a refusal are the ERP's own.
 */

const noNul = (v: string) => !v.includes('\u0000');
const id = z.string().min(1).max(100).refine(noNul);
const name = z.string().trim().min(1).max(200).refine(noNul);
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
        code: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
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
  expense_types: z.array(z.object({ id, name, group: z.string().trim().min(1).max(100).refine(noNul), is_active: z.boolean() })).max(500).optional(),
});
export type MirrorBody = z.infer<typeof mirrorBody>;

const refuse = (reason: string, details: Record<string, unknown>) => new V1Fault(422, V1_CODE.VALIDATION_FAILED, reason, details);
const byId = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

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

  try {
    await db.$transaction(
      async (tx) => {
        const now = new Date();
        const audits: Prisma.AuditLogCreateManyInput[] = [];
        const changed = (entity: string, entityId: string, previousData: unknown, newData: unknown) =>
          audits.push({ companyId, userId: null, action: 'ERP_MIRROR_CHANGED', entity, entityId, previousData: JSON.stringify(previousData), newData: JSON.stringify({ ...(newData as object), via: 'erp' }) });
        const countryCurrency = await mirrorCountries(tx, companyId, [...(body.countries ?? [])].sort(byId), now, changed);
        await mirrorWarehouses(tx, companyId, [...(body.warehouses ?? [])].sort(byId), now, changed);
        await mirrorWallets(tx, companyId, [...(body.wallets ?? [])].sort(byId), countryCurrency);
        await mirrorExpenseTypes(tx, companyId, [...(body.expense_types ?? [])].sort(byId));
        if (audits.length > 0) await tx.auditLog.createMany({ data: audits });
      },
      { timeout: 30_000, maxWait: 10_000 }
    );
  } catch (e) {
    // Two writers raced for a code, a name or an id: the database refused the second — a refusal of the call, not a failure of the door.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw refuse('A row of the mirror clashes with an existing one', {});
    throw e;
  }
  return { status: 200, body: { ok: true } };
}

type Changed = (entity: string, entityId: string, previousData: unknown, newData: unknown) => void;

/** Answers the currency of every country the call or its wallets name, for the wallet check. */
async function mirrorCountries(tx: Prisma.TransactionClient, companyId: string, rows: NonNullable<MirrorBody['countries']>, now: Date, changed: Changed): Promise<Map<string, string>> {
  const currency = new Map<string, string>();
  if (rows.length === 0) return currency;
  const ids = rows.map((c) => c.id);
  const there = new Map((await tx.country.findMany({ where: { id: { in: ids } }, select: { id: true, companyId: true, code: true, name: true, currencyCode: true, minorUnit: true, timezone: true, isActive: true, erpManagedAt: true } })).map((c) => [c.id, c]));
  const codes = await tx.country.findMany({ where: { companyId, code: { in: [...new Set(rows.map((c) => c.code))] } }, select: { id: true, code: true } });
  for (const c of rows) {
    const was = there.get(c.id);
    if (was && was.companyId !== companyId) throw refuse('A country id is not available', { country_ids: [c.id] });
    if (codes.some((k) => k.code === c.code && k.id !== c.id)) throw refuse('A country code is already held by another country', { country_ids: [c.id] });
    if (!was) {
      await tx.country.create({ data: { id: c.id, companyId, code: c.code, name: c.name, currencyCode: c.currency, minorUnit: c.minor_unit, timezone: c.timezone, isActive: c.is_active, erpManagedAt: now } });
      changed('Country', c.id, null, { code: c.code, name: c.name, currency: c.currency, isActive: c.is_active });
      currency.set(c.id, c.currency);
      continue;
    }
    // Money and days are never reinterpreted: the orders of this country are written in its currency, its decimals and its time zone.
    if (was.code !== c.code) throw refuse('A country code cannot be changed', { country_ids: [c.id] });
    if (was.currencyCode !== c.currency || was.minorUnit !== c.minor_unit) throw refuse('A country currency or decimals cannot be changed', { country_ids: [c.id] });
    if (was.timezone !== c.timezone) throw refuse('A country time zone cannot be changed', { country_ids: [c.id] });
    currency.set(c.id, was.currencyCode);
    if (was.name === c.name && was.isActive === c.is_active && was.erpManagedAt) continue; // nothing to write, no row locked
    await tx.country.update({ where: { id: c.id }, data: { name: c.name, isActive: c.is_active, ...(was.erpManagedAt ? {} : { erpManagedAt: now }) } });
    if (was.name !== c.name || was.isActive !== c.is_active) changed('Country', c.id, { name: was.name, isActive: was.isActive }, { name: c.name, isActive: c.is_active });
  }
  return currency;
}

async function mirrorWarehouses(tx: Prisma.TransactionClient, companyId: string, rows: NonNullable<MirrorBody['warehouses']>, now: Date, changed: Changed) {
  if (rows.length === 0) return;
  const countryIds = [...new Set(rows.map((w) => w.country_id))];
  const countries = await tx.country.findMany({ where: { companyId, id: { in: countryIds } }, select: { id: true } });
  const missing = countryIds.filter((cid) => !countries.some((c) => c.id === cid));
  if (missing.length > 0) throw refuse('A warehouse names a country the order system does not know', { country_ids: idsOf(missing) });
  const there = new Map((await tx.warehouse.findMany({ where: { id: { in: rows.map((w) => w.id) } }, select: { id: true, companyId: true, countryId: true, name: true, isActive: true, erpManagedAt: true } })).map((w) => [w.id, w]));
  const names = await tx.warehouse.findMany({ where: { companyId, countryId: { in: countryIds }, name: { in: [...new Set(rows.map((w) => w.name))] } }, select: { id: true, countryId: true, name: true } });
  for (const w of rows) {
    const was = there.get(w.id);
    if (was && was.companyId !== companyId) throw refuse('A warehouse id is not available', { warehouse_ids: [w.id] });
    if (names.some((k) => k.countryId === w.country_id && k.name === w.name && k.id !== w.id)) throw refuse('A warehouse name is already held in that country', { warehouse_ids: [w.id] });
    if (!was) {
      await tx.warehouse.create({ data: { id: w.id, companyId, countryId: w.country_id, name: w.name, isActive: w.is_active, erpManagedAt: now } });
      changed('Warehouse', w.id, null, { name: w.name, countryId: w.country_id, isActive: w.is_active });
      continue;
    }
    // Stock is counted per warehouse and under its country's rules: a warehouse never changes country.
    if (was.countryId !== w.country_id) throw refuse('A warehouse cannot move to another country', { warehouse_ids: [w.id] });
    if (was.name === w.name && was.isActive === w.is_active && was.erpManagedAt) continue; // nothing to write: the receipts and transfers that share this row are not held up
    await tx.warehouse.update({ where: { id: w.id }, data: { name: w.name, isActive: w.is_active, ...(was.erpManagedAt ? {} : { erpManagedAt: now }) } });
    if (was.name !== w.name || was.isActive !== w.is_active) changed('Warehouse', w.id, { name: was.name, isActive: was.isActive }, { name: w.name, isActive: w.is_active });
  }
}

async function mirrorWallets(tx: Prisma.TransactionClient, companyId: string, rows: NonNullable<MirrorBody['wallets']>, countryCurrency: Map<string, string>) {
  if (rows.length === 0) return;
  const countryIds = [...new Set(rows.flatMap((w) => (w.country_id ? [w.country_id] : [])))];
  const countries = countryIds.length > 0 ? await tx.country.findMany({ where: { companyId, id: { in: countryIds } }, select: { id: true, currencyCode: true } }) : [];
  const noCountry = countryIds.filter((cid) => !countries.some((c) => c.id === cid));
  if (noCountry.length > 0) throw refuse('A wallet names a country the order system does not know', { country_ids: idsOf(noCountry) });
  for (const c of countries) if (!countryCurrency.has(c.id)) countryCurrency.set(c.id, c.currencyCode);
  const storeIds = [...new Set(rows.flatMap((w) => w.store_ids))];
  const stores = storeIds.length > 0 ? await tx.store.findMany({ where: { companyId, id: { in: storeIds } }, select: { id: true } }) : [];
  const noStore = storeIds.filter((sid) => !stores.some((s) => s.id === sid));
  if (noStore.length > 0) throw refuse('A wallet names a store the order system does not know', { store_ids: idsOf(noStore) });

  const ids = rows.map((w) => w.id);
  const there = new Map((await tx.erpWallet.findMany({ where: { companyId, id: { in: ids } } })).map((w) => [w.id, w]));
  const links = await tx.erpWalletStore.findMany({ where: { companyId, walletRef: { in: ids } }, select: { walletRef: true, storeId: true } });

  const wrongCurrency = rows.filter((w) => (w.country_id && countryCurrency.get(w.country_id) !== w.currency) || (there.get(w.id) && there.get(w.id)!.currency !== w.currency)).map((w) => w.id);
  if (wrongCurrency.length > 0) throw refuse('A wallet’s currency is not its country’s, or cannot be changed', { wallet_ids: idsOf(wrongCurrency) });

  const drop: { walletRef: string; storeId: string }[] = [];
  const add: { companyId: string; walletRef: string; storeId: string }[] = [];
  for (const w of rows) {
    const was = there.get(w.id);
    if (!was) {
      await tx.erpWallet.create({ data: { companyId, id: w.id, name: w.name, currency: w.currency, kind: w.kind, countryId: w.country_id, isActive: w.is_active } });
    } else if (was.name !== w.name || was.kind !== w.kind || was.countryId !== w.country_id || was.isActive !== w.is_active) {
      await tx.erpWallet.update({ where: { companyId_id: { companyId, id: w.id } }, data: { name: w.name, kind: w.kind, countryId: w.country_id, isActive: w.is_active } });
    }
    // The one list that is replaced: for a wallet the call names, its stores are exactly the stores sent.
    const wanted = new Set(w.store_ids);
    const has = new Set(links.filter((l) => l.walletRef === w.id).map((l) => l.storeId));
    for (const sid of has) if (!wanted.has(sid)) drop.push({ walletRef: w.id, storeId: sid });
    for (const sid of wanted) if (!has.has(sid)) add.push({ companyId, walletRef: w.id, storeId: sid });
  }
  if (drop.length > 0) await tx.erpWalletStore.deleteMany({ where: { companyId, OR: drop } });
  if (add.length > 0) await tx.erpWalletStore.createMany({ data: add.map((a) => ({ companyId: a.companyId, walletRef: a.walletRef, storeId: a.storeId })), skipDuplicates: true });
}

async function mirrorExpenseTypes(tx: Prisma.TransactionClient, companyId: string, rows: NonNullable<MirrorBody['expense_types']>) {
  if (rows.length === 0) return;
  const there = new Map((await tx.erpExpenseType.findMany({ where: { companyId, id: { in: rows.map((t) => t.id) } } })).map((t) => [t.id, t]));
  for (const t of rows) {
    const was = there.get(t.id);
    if (!was) await tx.erpExpenseType.create({ data: { companyId, id: t.id, name: t.name, groupName: t.group, isActive: t.is_active } });
    else if (was.name !== t.name || was.groupName !== t.group || was.isActive !== t.is_active) {
      await tx.erpExpenseType.update({ where: { companyId_id: { companyId, id: t.id } }, data: { name: t.name, groupName: t.group, isActive: t.is_active } });
    }
  }
}
