import type { Prisma } from '@prisma/client';
import { ROLE_LABELS, type UserRole } from '../../types/auth';
import { zonedParts } from '../business-calendar';
import { decimalText, resolveErpWallet, type ErpExpenseRefusal } from './expense-money';
import { erpLinkSwitch } from './switch';
import { recordErpEvent, type OutboxClient } from './outbox';
import type { MoneyMode } from './money-mode';

/**
 * THE STAFF PAYOUTS, ON THE MONEY SWAP (S31) — what the commission payout and the payslip add when a country's money mode is SHADOW or ON.
 *
 *   OFF     none of this runs: today's two writers (`payCommission`, `paySalary`), byte for byte.
 *   SHADOW  today's writers as they are (the local wallet, its movement); in the SAME transaction one `payout.requested` fact is written to the outbox for the ERP to compare.
 *   ON      the payout row (or payslip) is saved with the ERP wallet and its `payout.requested` fact is written in the same transaction; NO local wallet is read, NO `wallet_movements` row
 *           and NO expense is made. The ERP books the money leaving on its own wallet, as an expense tagged with the store.
 *
 * THE FACT CARRIES A ROLE, NEVER A PERSON (`contracts/oms-erp.v1/schemas/event.payout.requested.json`): the role of the person paid — the owner's own label of it («مؤكد طلبات») — plus the
 * payout's id, the kind, the store, the ERP wallet, the amount that LEFT THE WALLET (the person's amount times the rate the owner typed, in the wallet's own currency, cut to its minor unit),
 * the currency and the period. No name, no phone, no note: `pii-guard.ts` reads every key before the INSERT and `the-payout-fact-carries-a-role-and-never-a-person.test.ts` plants a name and reads the body.
 * Its key is `<companyId>:payout.requested:<payoutId>` — per company, once per payout. A payout cannot be made twice (its entries are claimed, its month has one payslip), and a repeated write of
 * the fact is the unique key's refusal, never a second fact.
 *
 * The accrual of commission is not here and is not touched: only the payment of what was accrued.
 */

export type ErpPayoutCode =
  | 'ERP_FIELDS_REQUIRED'
  | 'BAD_ERP_FIELDS'
  | 'ERP_WALLET_NOT_FOUND'
  | 'WALLET_NOT_LINKED_TO_STORE'
  | 'WALLET_CURRENCY_MISMATCH'
  | 'ERP_LINK_OFF';
export type ErpPayoutRefusal = { status: number; code: ErpPayoutCode; error: string };

export const SYNC_SENT = 'SENT';
export const SYNC_NOT_SENT = 'NOT_SENT';

/** What the door worked out for ONE payout and hands to the writer. `null` = today's path with nothing for the ERP (mode OFF). */
export interface ErpPayoutPlan {
  mode: Exclude<MoneyMode, 'OFF'>;
  /** The ERP wallet the money leaves. `null` only in SHADOW with no ERP wallet sent (an old client): today's path, the row says «NOT_SENT». */
  walletId: string | null;
  storeId: string;
  /** The country's currency — the ERP wallet's too (checked). */
  currency: string;
  minorUnit: number;
  timeZone: string;
  /** The company's link switch was on when it was checked: the fact is written. Never true without a wallet. */
  announce: boolean;
}

const idText = (v: unknown): string | null => (typeof v === 'string' && v.trim() && v.trim().length <= 100 ? v.trim() : null);

/** The ERP wallet of a request body. `absent` when none was sent (an old client, a form of a country that is OFF). Never throws. */
export function readErpPayoutWallet(body: unknown): { kind: 'absent' } | { kind: 'wallet'; walletId: string } | { kind: 'refused'; refusal: ErpPayoutRefusal } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const sent = b.erpWalletId !== undefined && b.erpWalletId !== null && b.erpWalletId !== '';
  if (!sent) return { kind: 'absent' };
  const walletId = idText(b.erpWalletId);
  if (!walletId) return { kind: 'refused', refusal: { status: 400, code: 'BAD_ERP_FIELDS', error: 'اختر محفظة الإدارة العامة اللي بينصرف منها المبلغ.' } };
  return { kind: 'wallet', walletId };
}

export const erpPayoutWalletRequired = (): ErpPayoutRefusal => ({
  status: 400,
  code: 'ERP_FIELDS_REQUIRED',
  error: 'اختر محفظة الإدارة العامة اللي بينصرف منها المبلغ.',
});
export const erpPayoutLinkOff = (): ErpPayoutRefusal => ({
  status: 409,
  code: 'ERP_LINK_OFF',
  error: 'الربط مع الإدارة العامة مطفي — ما بنقدر نطلب الصرف بدونه. شغّل الربط من إعدادات النظام.',
});

type Reader = Pick<Prisma.TransactionClient, 'erpWallet' | 'erpWalletStore'> & OutboxClient;

/**
 * Decide, BEFORE the transaction, which road a payout takes. OFF is not asked here (the door does not call this for OFF). The ERP wallet is checked against the STORE: active, linked to it
 * (`erp_wallet_stores`), in the country's own currency — through `resolveErpWallet`, the one function every ERP-wallet door asks.
 *
 *   SHADOW + no ERP wallet sent → `{ ok, plan: walletId null }`: today's path alone, the row marked «NOT_SENT».
 *   SHADOW + a wallet            → checked; announced when the company's link is on (else the row is marked «NOT_SENT» and today's path decides).
 *   ON     + no wallet           → refused (400 ERP_FIELDS_REQUIRED). ON + a wallet + the link off → refused (409 ERP_LINK_OFF): with no local movement the money would leave nowhere.
 */
export async function planErpPayout(
  client: Reader,
  p: { mode: Exclude<MoneyMode, 'OFF'>; companyId: string; storeId: string; country: { currencyCode: string; minorUnit: number | null; timezone: string }; body: unknown }
): Promise<{ ok: true; plan: ErpPayoutPlan } | { ok: false; refusal: ErpPayoutRefusal }> {
  const base = { mode: p.mode, storeId: p.storeId, currency: p.country.currencyCode, minorUnit: p.country.minorUnit ?? 2, timeZone: p.country.timezone };
  const read = readErpPayoutWallet(p.body);
  if (read.kind === 'refused') return { ok: false, refusal: read.refusal };
  if (read.kind === 'absent') {
    if (p.mode === 'ON') return { ok: false, refusal: erpPayoutWalletRequired() };
    return { ok: true, plan: { ...base, walletId: null, announce: false } };
  }
  const [checked, linked] = await Promise.all([
    resolveErpWallet(client, { companyId: p.companyId, storeId: p.storeId, currency: p.country.currencyCode, walletId: read.walletId }),
    erpLinkSwitch(client, p.companyId),
  ]);
  if (!checked.ok) return { ok: false, refusal: payoutRefusal(checked.refusal) };
  if (p.mode === 'ON' && !linked) return { ok: false, refusal: erpPayoutLinkOff() };
  return { ok: true, plan: { ...base, walletId: checked.wallet.id, announce: linked } };
}

/** `resolveErpWallet`'s refusals, with the one sentence that names «الطلبات» said about the store's currency. */
function payoutRefusal(r: ErpExpenseRefusal): ErpPayoutRefusal {
  const code = r.code as ErpPayoutCode;
  if (code === 'WALLET_CURRENCY_MISMATCH') return { status: r.status, code, error: 'عملة المحفظة غير عملة المتجر — اختر محفظة بعملة المتجر.' };
  return { status: r.status, code, error: r.error };
}

/** The sync state a row is written with, from the plan. */
export const syncStateOf = (plan: ErpPayoutPlan): typeof SYNC_SENT | typeof SYNC_NOT_SENT => (plan.walletId && plan.announce ? SYNC_SENT : SYNC_NOT_SENT);

/** The store's own month of this instant — the period of a commission payout (a payslip's is its salary month). */
export function monthOfInstant(at: Date, timeZone: string): string {
  const p = zonedParts(at, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}`;
}

/** The month a payslip pays for, from its period start (a calendar date stored at UTC midnight). */
export const monthOfPeriodStart = (periodStart: Date): string => periodStart.toISOString().slice(0, 7);

type RoleReader = Pick<Prisma.TransactionClient, 'user'>;

/**
 * The ROLE of the person paid, in the owner's own words: the name of the custom role the person holds, else the label of the built-in role, else its code. Never the person's name; `null` only when
 * the person is not of this company (the caller then refuses the payout).
 */
export async function roleLabelOf(tx: RoleReader, companyId: string, userId: string): Promise<string | null> {
  const u = await tx.user.findFirst({ where: { id: userId, companyId }, select: { role: true, roleRef: { select: { name: true } } } });
  if (!u) return null;
  const custom = u.roleRef?.name?.trim();
  return custom || ROLE_LABELS[u.role as UserRole]?.ar || u.role || null;
}

export interface PayoutFact {
  payoutId: string;
  kind: 'COMMISSION' | 'PAYSLIP';
  storeId: string;
  walletId: string;
  /** What left the ERP wallet, in ITS currency (= the country's). */
  amount: number;
  currency: string;
  minorUnit: number;
  period: string;
  role: string;
}

/** The `data` of `payout.requested` (contracts/oms-erp.v1/schemas/event.payout.requested.json): ids, a decimal text, a currency, a period and a role — nothing else. */
export function payoutFactData(f: PayoutFact): Record<string, unknown> {
  return {
    payout_id: f.payoutId,
    kind: f.kind,
    store_id: f.storeId,
    wallet_id: f.walletId,
    amount: decimalText(f.amount, f.minorUnit),
    currency: f.currency.trim().toUpperCase(),
    period: f.period,
    role: f.role,
  };
}

export const payoutEventKey = (companyId: string, payoutId: string) => `${companyId}:payout.requested:${payoutId}`;

/** Stage `payout.requested` in the caller's transaction. Returns whether anything was staged (false = the company's link is off: nothing was written). */
export async function stagePayoutRequested(tx: OutboxClient, companyId: string, fact: PayoutFact): Promise<boolean> {
  const id = await recordErpEvent(tx, { companyId, type: 'payout.requested', data: payoutFactData(fact), key: payoutEventKey(companyId, fact.payoutId) });
  return id !== null;
}
