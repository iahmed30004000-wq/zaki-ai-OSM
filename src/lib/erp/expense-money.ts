import type { Prisma } from '@prisma/client';
import { zonedParts } from '../business-calendar';
import { money as moneyField } from '../numeric-input';
import { roundMinor } from '../money';
import { recordErpEvent, type OutboxClient } from './outbox';

/**
 * THE STORE EXPENSE, ON THE MONEY SWAP (S29) — what the expense door adds when a country's money mode is SHADOW or ON.
 *
 *   OFF     none of this runs: today's door, byte for byte.
 *   SHADOW  today's door as it is (the local wallet, its movement); in the SAME transaction an `expense.recorded` fact is written to the outbox for the ERP to compare.
 *   ON      the expense row is saved with the ERP wallet / type / commission and its `expense.recorded` fact is written in the same transaction; NO local wallet is read, NO
 *           `wallet_movements` row is made. The ERP books it on its own wallet (S14).
 *
 * A fact is about ids, amounts, a currency, a day: never a customer (`pii-guard.ts` reads every payload and every key before the INSERT). The free-text note NEVER travels (a name or a phone typed in it has no shape a program can
 * find): the ERP is sent `note: null`, always.  A fact stands or falls with the expense: the same transaction.
 * Its key is `<companyId>:expense.recorded:<expenseId>` (and `…voided…`): per company, once per expense — a repeated write is the unique key's refusal, never a second fact.
 */

export type ErpExpenseRefusal = { status: number; code: ErpExpenseCode; error: string };
export type ErpExpenseCode =
  | 'ERP_FIELDS_REQUIRED'
  | 'BAD_ERP_FIELDS'
  | 'ERP_WALLET_NOT_FOUND'
  | 'WALLET_NOT_LINKED_TO_STORE'
  | 'WALLET_CURRENCY_MISMATCH'
  | 'ERP_TYPE_NOT_FOUND'
  | 'AMOUNT_TOO_PRECISE'
  | 'ERP_LINK_OFF'
  | 'NOT_ANNOUNCED';

const refusal = (status: number, code: ErpExpenseCode, error: string): ErpExpenseRefusal => ({ status, code, error });

export const SYNC_SENT = 'SENT';
export const SYNC_NOT_SENT = 'NOT_SENT';
export const SYNC_VOIDED = 'VOIDED';

/** What the form sends for the ERP: the ERP wallet, the ERP type and an optional commission. All three absent = the form of today. */
export interface ErpExpenseFields {
  walletId: string;
  typeId: string;
  commission: number | null;
}

export type ErpFieldsRead = { kind: 'absent' } | { kind: 'fields'; fields: ErpExpenseFields } | { kind: 'refused'; refusal: ErpExpenseRefusal };

const EXPENSE_AMOUNT_MAX = 1_000_000_000;
const commissionField = moneyField(EXPENSE_AMOUNT_MAX);
const idText = (v: unknown): string | null => (typeof v === 'string' && v.trim() && v.trim().length <= 100 ? v.trim() : null);

/** The ERP fields of a request body. `absent` when none of the three was sent (an old client, a form of a country that is OFF). Never throws. */
export function readErpExpenseFields(body: unknown): ErpFieldsRead {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const sentWallet = b.erpWalletId !== undefined && b.erpWalletId !== null && b.erpWalletId !== '';
  const sentType = b.erpTypeId !== undefined && b.erpTypeId !== null && b.erpTypeId !== '';
  const sentCommission = b.commission !== undefined && b.commission !== null && b.commission !== '';
  if (!sentWallet && !sentType && !sentCommission) return { kind: 'absent' };
  const walletId = idText(b.erpWalletId);
  const typeId = idText(b.erpTypeId);
  if (!walletId) return { kind: 'refused', refusal: refusal(400, 'BAD_ERP_FIELDS', 'اختر محفظة الإدارة العامة اللي خرج منها المال.') };
  if (!typeId) return { kind: 'refused', refusal: refusal(400, 'BAD_ERP_FIELDS', 'اختر نوع المصروف.') };
  let commission: number | null = null;
  if (sentCommission) {
    const read = commissionField.safeParse(b.commission);
    if (!read.success) return { kind: 'refused', refusal: refusal(400, 'BAD_ERP_FIELDS', 'العمولة لازم تكون رقم، صفر أو أكتر.') };
    commission = read.data as number;
  }
  return { kind: 'fields', fields: { walletId, typeId, commission } };
}

/** The refusal for a mode that needs the ERP fields and did not get them. */
export const erpFieldsRequired = (): ErpExpenseRefusal => refusal(400, 'ERP_FIELDS_REQUIRED', 'اختر نوع المصروف ومحفظة الإدارة العامة.');
export const erpLinkOff = (): ErpExpenseRefusal =>
  refusal(409, 'ERP_LINK_OFF', 'الربط مع الإدارة العامة مطفي — ما بنقدر نسجّل المصروف بدونه. شغّل الربط من إعدادات النظام.');

type Reader = Pick<Prisma.TransactionClient, 'erpWallet' | 'erpWalletStore' | 'erpExpenseType'>;

/**
 * Check the ERP wallet and type against the STORE: an active wallet of the ERP mirror, linked to this store (`erp_wallet_stores`), whose currency is the country's own (the ERP
 * refuses an expense in another currency than its wallet's and never guesses a conversion), and an active expense type. Anything else is a coded refusal and nothing is written.
 */
export async function resolveErpExpense(
  client: Reader,
  p: { companyId: string; storeId: string; currency: string; fields: ErpExpenseFields }
): Promise<{ ok: true } | { ok: false; refusal: ErpExpenseRefusal }> {
  // three independent reads, at once (the wallet row, its link to this store, the type); the verdicts below keep the same order
  const [wallet, link, type] = await Promise.all([
    client.erpWallet.findFirst({ where: { companyId: p.companyId, id: p.fields.walletId, isActive: true }, select: { id: true, currency: true } }),
    client.erpWalletStore.findFirst({ where: { companyId: p.companyId, walletRef: p.fields.walletId, storeId: p.storeId }, select: { storeId: true } }),
    client.erpExpenseType.findFirst({ where: { companyId: p.companyId, id: p.fields.typeId, isActive: true }, select: { id: true } }),
  ]);
  if (!wallet) return { ok: false, refusal: refusal(404, 'ERP_WALLET_NOT_FOUND', 'محفظة الإدارة العامة غير موجودة أو موقوفة.') };
  if (!link) return { ok: false, refusal: refusal(403, 'WALLET_NOT_LINKED_TO_STORE', 'هالمحفظة مو مربوطة بهالمتجر — اختر محفظة من محافظ المتجر.') };
  if (wallet.currency.trim().toUpperCase() !== p.currency.trim().toUpperCase()) {
    return { ok: false, refusal: refusal(409, 'WALLET_CURRENCY_MISMATCH', 'عملة المحفظة غير عملة المتجر — اختر محفظة بعملة المتجر.') };
  }
  if (!type) return { ok: false, refusal: refusal(404, 'ERP_TYPE_NOT_FOUND', 'نوع المصروف غير موجود أو موقوف.') };
  return { ok: true };
}

/**
 * An ERP wallet for a hand collection (S30): an active wallet of the ERP mirror, linked to this store, in the currency of the orders it takes in. Same refusals, same words as the expense's.
 */
export async function resolveErpWallet(
  client: Pick<Prisma.TransactionClient, 'erpWallet' | 'erpWalletStore'>,
  p: { companyId: string; storeId: string; currency: string; walletId: string }
): Promise<{ ok: true; wallet: { id: string; name: string; currency: string } } | { ok: false; refusal: ErpExpenseRefusal }> {
  const wallet = await client.erpWallet.findFirst({ where: { companyId: p.companyId, id: p.walletId, isActive: true }, select: { id: true, name: true, currency: true } });
  if (!wallet) return { ok: false, refusal: refusal(404, 'ERP_WALLET_NOT_FOUND', 'محفظة الإدارة العامة غير موجودة أو موقوفة.') };
  const link = await client.erpWalletStore.findFirst({ where: { companyId: p.companyId, walletRef: wallet.id, storeId: p.storeId }, select: { storeId: true } });
  if (!link) return { ok: false, refusal: refusal(403, 'WALLET_NOT_LINKED_TO_STORE', 'هالمحفظة مو مربوطة بهالمتجر — اختر محفظة من محافظ المتجر.') };
  if (wallet.currency.trim().toUpperCase() !== p.currency.trim().toUpperCase()) {
    return { ok: false, refusal: refusal(409, 'WALLET_CURRENCY_MISMATCH', 'عملة المحفظة غير عملة الطلبات — اختر محفظة بعملة الطلبات.') };
  }
  return { ok: true, wallet };
}

/** An amount with more digits than the currency's minor unit would be booked by the ERP as another figure than the one saved: refused, not rounded. */
export function tooPrecise(amount: number, minorUnit: number): ErpExpenseRefusal | null {
  return roundMinor(amount, minorUnit) === amount ? null : refusal(400, 'AMOUNT_TOO_PRECISE', 'المبلغ فيه خانات أكتر من عملة المتجر — قرّبه.');
}

/** A decimal as the contract writes it: text, never a JSON number, with the currency's own digits. */
export function decimalText(value: number, minorUnit: number): string {
  const digits = Math.max(0, Math.min(6, Math.trunc(minorUnit)));
  return roundMinor(value, digits).toFixed(digits);
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The day the expense was SPENT, as the store writes it: the day the form sent, else the store's own day of the instant. */
export function occurredOn(sent: unknown, at: Date, timeZone: string): string {
  if (typeof sent === 'string' && DAY.test(sent.trim().slice(0, 10)) && sent.trim().length >= 10) return sent.trim().slice(0, 10);
  const p = zonedParts(at, timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export interface ExpenseFact {
  expenseId: string;
  storeId: string;
  countryId: string;
  typeId: string;
  walletId: string;
  amount: number;
  commission: number | null;
  currency: string;
  minorUnit: number;
  day: string;
}

/**
 * The `data` of `expense.recorded` / `expense.voided` (contracts/oms-erp.v1/schemas/event.expense.*.json — the same shape for both). The commission is always a decimal text — «0» when
 * there is none — because the ERP's consumer reads `commission_amount` as a text and not as a null.
 */
export function expenseFactData(f: ExpenseFact): Record<string, unknown> {
  return {
    expense_id: f.expenseId,
    store_id: f.storeId,
    country_id: f.countryId,
    type_id: f.typeId,
    amount: decimalText(f.amount, f.minorUnit),
    currency: f.currency.trim().toUpperCase(),
    wallet_id: f.walletId,
    commission_amount: decimalText(f.commission ?? 0, f.minorUnit),
    occurred_on: f.day,
    // the free-text note stays in the order system: it is typed by staff and may hold a customer's name or phone
    note: null,
  };
}

export const expenseEventKey = (companyId: string, type: 'expense.recorded' | 'expense.voided', expenseId: string) => `${companyId}:${type}:${expenseId}`;

/** Stage `expense.recorded` in the caller's transaction. Returns whether anything was staged (false = the company's link is off: nothing was written). */
export async function stageExpenseRecorded(tx: OutboxClient, companyId: string, fact: ExpenseFact): Promise<boolean> {
  const id = await recordErpEvent(tx, { companyId, type: 'expense.recorded', data: expenseFactData(fact), key: expenseEventKey(companyId, 'expense.recorded', fact.expenseId) });
  return id !== null;
}

type VoidClient = Pick<Prisma.TransactionClient, 'expense' | 'store' | 'erpOutbox' | 'erpOutboxPending'> & OutboxClient;

/**
 * The cancel of an expense the ERP was told about: stage `expense.voided` (once — the key says so) in the cancel's own transaction and mark the row `VOIDED`.
 * An expense the ERP never heard of (`sync_state` not SENT, or no ERP wallet) says nothing. Returns `'NONE'` (nothing to say), `'SENT'`, or `'LINK_OFF'` — an expense the ERP booked
 * cannot be cancelled while the link is off, because the cancel would never reach it (the caller refuses the cancel).
 */
export async function stageExpenseVoided(tx: VoidClient, companyId: string, expenseId: string): Promise<'NONE' | 'SENT' | 'LINK_OFF'> {
  const row = await tx.expense.findFirst({
    where: { id: expenseId, companyId },
    select: { id: true, storeId: true, amount: true, expenseDate: true, erpWalletId: true, erpTypeId: true, commissionAmount: true, syncState: true },
  });
  if (!row || row.syncState !== SYNC_SENT || !row.erpWalletId || !row.erpTypeId || !row.storeId) return 'NONE';
  const store = await tx.store.findFirst({
    where: { id: row.storeId, companyId },
    select: { id: true, countryId: true, country: { select: { currencyCode: true, minorUnit: true, timezone: true } } },
  });
  if (!store) return 'NONE';
  // the day is the one `expense.recorded` already carried (staged or numbered): the cancel never re-derives it, so both facts name the same day
  const key = expenseEventKey(companyId, 'expense.recorded', row.id);
  const told = (await tx.erpOutbox.findFirst({ where: { companyId, key }, select: { payload: true } })) ?? (await tx.erpOutboxPending.findFirst({ where: { companyId, key }, select: { payload: true } }));
  const toldDay = (told?.payload as { occurred_on?: unknown } | null | undefined)?.occurred_on;
  const fact: ExpenseFact = {
    expenseId: row.id,
    storeId: store.id,
    countryId: store.countryId,
    typeId: row.erpTypeId,
    walletId: row.erpWalletId,
    amount: row.amount,
    commission: row.commissionAmount === null ? null : Number(row.commissionAmount),
    currency: store.country.currencyCode,
    minorUnit: store.country.minorUnit,
    day: typeof toldDay === 'string' && DAY.test(toldDay) ? toldDay : occurredOn(null, row.expenseDate, store.country.timezone),
  };
  const staged = await recordErpEvent(tx, { companyId, type: 'expense.voided', data: expenseFactData(fact), key: expenseEventKey(companyId, 'expense.voided', row.id) });
  if (staged === null) return 'LINK_OFF';
  await tx.expense.updateMany({ where: { id: row.id, companyId }, data: { syncState: SYNC_VOIDED } });
  return 'SENT';
}
