import type { Prisma } from '@prisma/client';
import { db } from './db';
import { roundMinor } from './money';
import { checkWallet, recordSpend, type WalletCheck } from './pay-from-wallet';
import type { ErpPayoutPlan } from './erp/payout-money';
import { DEDUCTION_OF_PAID_SHARE, PROMOTABLE_BY_PAYOUT, PROMOTABLE_PERIOD_ENTRY, promoteSettledToPayable } from './commission';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * PAYING COMMISSION OUT — the end of the loop that was missing.
 *
 * An entry used to reach PAYABLE and stop. Nothing turned it into money:
 * no wallet was touched, no expense was recorded, and the person's balance
 * stayed owed for ever while the cash left the drawer by hand.
 *
 * Two currencies meet here, and they are not the same question:
 *
 *   the person's — what they earned, and what they are told they earned.
 *                  An Egyptian moderator counts in pounds.
 *   the wallet's — what actually left the business. There may be no pound
 *                  wallet at all; the money leaves the dollar one.
 *
 * So the rate is entered by the owner AT PAYOUT, not at accrual: which
 * wallet will pay is not known before then, and a rate guessed earlier
 * would be a rate nobody agreed to. It is stored and never recalculated —
 * the same rule as a wallet transfer. A month already paid reads the same
 * next year, whatever the market did since.
 */

export interface PayoutInput {
  companyId: string;
  userId: string;
  /** The local wallet the cash leaves. Required unless the country's money mode is ON (then the ERP wallet in `erp` is the only wallet and none is read). */
  walletId?: string;
  /** The entries being settled. They must all belong to this person. */
  entryIds: string[];
  /** Wallet currency per person currency, as the owner wrote it. */
  exchangeRate: number;
  note?: string | null;
  createdById: string;
  /**
   * S31 — the money swap. ABSENT while the country's money mode is OFF (today's writer, byte for byte). SHADOW: today's writer AND one `payout.requested` fact. ON: the ERP wallet is the only
   * wallet — the payout row and the fact are written, NO local wallet is read and NO movement is made. Worked out by the door (`planErpPayout`) before the transaction.
   */
  erp?: ErpPayoutPlan;
}

export type PayoutRefusal =
  | 'NO_ENTRIES'
  | 'NOT_PAYABLE'
  | 'WRONG_PERSON'
  | 'MIXED_CURRENCY'
  | 'WALLET_NOT_FOUND'
  | 'BAD_RATE'
  | 'NOTHING_OWED'
  | 'ERP_LINK_OFF'
  | 'ERP_WALLET_REFUSED'
  | 'WALLET_CURRENCY_MISMATCH';

export interface PayoutResult {
  payoutId: string;
  /** What the person earned, in their own currency. */
  amount: number;
  currencyCode: string;
  /** What left the wallet, in the wallet's currency. */
  paidAmount: number;
  paidCurrency: string;
  entries: number;
  /** The deductions of paid supervisor shares netted into this payout (count and sum, in the person's currency); the amount above is already net of them. */
  deducted: { count: number; amount: number };
}

const REFUSAL_AR: Record<PayoutRefusal, string> = {
  NO_ENTRIES: 'لم تُحدَّد أي عمولة للصرف',
  NOT_PAYABLE: 'فيها عمولة غير مستحقة بعد — تصير مستحقة عند اعتماد كشف التحصيل',
  WRONG_PERSON: 'العمولات المحدَّدة ليست كلها لهذا الموظف',
  MIXED_CURRENCY: 'العمولات المحدَّدة بعملات مختلفة — اصرف كل عملة على حدة',
  WALLET_NOT_FOUND: 'المحفظة غير موجودة أو غير مفعّلة',
  BAD_RATE: 'سعر الصرف يجب أن يكون أكبر من صفر',
  NOTHING_OWED: 'مجموع العمولات المحدَّدة صفر',
  // S31: the ERP's wallet is the only wallet of a country whose money mode is ON — a payout the ERP never heard of would be money that left nowhere.
  ERP_LINK_OFF: 'الربط مع الإدارة العامة مطفي — ما بنقدر نطلب الصرف بدونه. شغّل الربط من إعدادات النظام.',
  ERP_WALLET_REFUSED: 'محفظة الإدارة العامة ما عادت صالحة لهذا المتجر (موقوفة أو غير مربوطة أو بعملة ثانية) — أعد الاختيار.',
  WALLET_CURRENCY_MISMATCH: 'محفظة الإدارة العامة والمحفظة المحلية بعملتين مختلفتين — اختر محفظتين بنفس العملة.',
};

export class PayoutRefused extends Error {
  constructor(public reason: PayoutRefusal, detail?: string) {
    super(detail ?? REFUSAL_AR[reason]);
  }
}

/**
 * Pay a set of entries, from one wallet, at one rate.
 *
 * Everything happens in one transaction: the entries become PAID and point
 * at the payout, the money leaves the wallet as a movement, and the two can
 * never disagree about whether a person was paid.
 *
 * Nothing is deleted, here or ever. A payout made in error is undone by a
 * reversing movement, not by removing a record of money that moved.
 */
export async function payCommission(tx: Tx, input: PayoutInput): Promise<PayoutResult> {
  if (input.entryIds.length === 0) throw new PayoutRefused('NO_ENTRIES');
  if (!(input.exchangeRate > 0)) throw new PayoutRefused('BAD_RATE');

  /**
   * ── FIRST, PROMOTE WHAT IS ALREADY SETTLED ──
   *
   * Statement approval promotes in a MOMENT, and on the normal path the
   * entry is accrued hours AFTER that moment: an order the statement
   * delivered becomes DELIVERED and SETTLED in one transaction, and the
   * accrual job writes its entry that night. The entry is then ACCRUED with
   * its money already in the wallet, and the only writer of PAYABLE has
   * already run — so this door used to refuse it for ever, with a message
   * naming an approval months past. The whole reasoning is beside
   * `PROMOTABLE_BY_PAYOUT` in commission.ts (and, for an entry no order earned — a closed span's, a supervisor's share — `PROMOTABLE_PERIOD_ENTRY` beside it); the rule is that a moment
   * cannot catch what arrives after it, so the door asks the STATE.
   *
   * BEFORE the read, so what is read below is already true, and the four
   * guards underneath keep their full force over it: nothing here loosens
   * them, it only lets an entry whose money is in reach them. An entry whose
   * order is NOT settled is not promoted, is refused by those guards, and
   * NOT_PAYABLE then says something true — the statement really has not been
   * approved yet.
   *
   * Inside the caller's transaction, which is where everything in this
   * function belongs: if any guard below refuses, or the wallet has not got
   * the money, the promotion rolls back with the payment. Nothing is left
   * promoted by a payout that did not happen.
   */
  await promoteSettledToPayable(tx, {
    companyId: input.companyId,
    userId: input.userId,
    entryIds: input.entryIds,
  });

  const requested = await tx.commissionEntry.findMany({
    where: { id: { in: input.entryIds }, companyId: input.companyId },
    select: { id: true, userId: true, status: true, amount: true, currencyCode: true, payoutId: true, reversedBy: { select: { id: true } } },
  });

  if (requested.length !== input.entryIds.length) throw new PayoutRefused('NO_ENTRIES');
  if (requested.some((e) => e.userId !== input.userId)) throw new PayoutRefused('WRONG_PERSON');

  // The deductions of a PAID supervisor's share the dialog sent back (the list `owedTo` gave) are not payments — they are netted, below. Everything else must be payable.
  const deductionIds = new Set(
    (await tx.commissionEntry.findMany({ where: { id: { in: input.entryIds }, companyId: input.companyId, ...DEDUCTION_OF_PAID_SHARE }, select: { id: true } })).map((e) => e.id)
  );
  const entries = requested.filter((e) => !deductionIds.has(e.id));
  if (entries.length === 0) throw new PayoutRefused('NOTHING_OWED');
  // Only what a settlement has already made payable — whether that was the
  // statement's own moment or the promotion above — and never twice. A row that
  // has been REVERSED is not paid even though its own status still says PAYABLE:
  // the negative row cancels it, and a payout only reads positive ones.
  if (entries.some((e) => e.status !== 'PAYABLE' || e.payoutId || e.reversedBy)) throw new PayoutRefused('NOT_PAYABLE');

  const currency = entries[0].currencyCode;
  if (entries.some((e) => e.currencyCode !== currency)) throw new PayoutRefused('MIXED_CURRENCY');

  // WHAT IS OWED BEFORE THIS PAYOUT IS NETTED INTO IT: every open deduction of a paid share this person has, in this currency — not only the ones the caller sent, so
  // leaving them out of the list can never skip the debt.
  const deductions = await tx.commissionEntry.findMany({
    where: { companyId: input.companyId, userId: input.userId, currencyCode: currency, ...DEDUCTION_OF_PAID_SHARE },
    select: { id: true, amount: true },
  });

  // The person's currency uses their own rounding; the wallet's uses its
  // country's. Rounding both by one minor unit would give a Jordanian
  // wallet two decimals or an Egyptian one three.
  const amount = roundMinor(entries.reduce((sum, e) => sum + Number(e.amount), 0) + deductions.reduce((sum, d) => sum + Number(d.amount), 0), 3);
  // Nothing owed once the old share is taken off: the deductions stay open, carried to the next payout.
  if (amount <= 0) {
    const owedBack = roundMinor(deductions.reduce((sum, d) => sum + Number(d.amount), 0), 3) * -1;
    throw new PayoutRefused('NOTHING_OWED', deductions.length > 0
      ? `صافي المستحق صفر أو أقل بعد خصم ${owedBack} من حصة مدفوعة سابقاً انعكست — بيضل الفرق دين وبيتنزّل من الدفعة الجاية`
      : undefined);
  }

  // The wallet, the rate and what would actually leave it — worked out by
  // the one function that knows how money leaves a wallet to pay a person,
  // so a payslip and a commission payout can never round differently.
  const erp = input.erp ?? null;
  let wallet: WalletCheck | null = null;
  let paidAmount: number;
  let paidCurrency: string;
  if (erp?.mode === 'ON') {
    // ON: the ERP wallet is the only wallet. What leaves it is the person's amount at the rate the owner typed, in the wallet's own currency (= the country's) and its minor unit —
    // the same arithmetic `checkWallet` does for a local wallet. No local wallet is read.
    paidAmount = roundMinor(amount * input.exchangeRate, erp.minorUnit);
    if (!(paidAmount > 0)) throw new PayoutRefused('NOTHING_OWED');
    paidCurrency = erp.currency;
  } else {
    if (!input.walletId) throw new PayoutRefused('WALLET_NOT_FOUND');
    const checked = await checkWallet(tx, {
      companyId: input.companyId,
      walletId: input.walletId,
      amount,
      exchangeRate: input.exchangeRate,
    });
    if (typeof checked === 'string') throw new PayoutRefused(checked);
    // SHADOW with an ERP wallet: the two wallets must speak the same currency, or one rate cannot serve both and the fact would not be the movement.
    if (erp?.walletId && checked.currencyCode.trim().toUpperCase() !== erp.currency.trim().toUpperCase()) throw new PayoutRefused('WALLET_CURRENCY_MISMATCH');
    wallet = checked;
    paidAmount = checked.paidAmount;
    paidCurrency = checked.currencyCode;
  }

  // S31 — the ERP wallet is checked AGAIN inside the transaction, just before the row: it may have been switched off or unlinked between the door's check and now.
  if (erp?.walletId) {
    const { resolveErpWallet } = await import('./erp/expense-money');
    const again = await resolveErpWallet(tx, { companyId: input.companyId, storeId: erp.storeId, currency: erp.currency, walletId: erp.walletId });
    if (!again.ok) throw new PayoutRefused('ERP_WALLET_REFUSED', again.refusal.error);
  }

  const payout = await tx.commissionPayout.create({
    data: {
      companyId: input.companyId,
      userId: input.userId,
      walletId: wallet ? wallet.walletId : null,
      amount,
      currencyCode: currency,
      paidAmount,
      paidCurrency,
      exchangeRate: input.exchangeRate,
      note: input.note ?? null,
      createdById: input.createdById,
      // S31 — only for a country whose money mode is SHADOW or ON; absent (not null) otherwise, so the row of an OFF country is today's row.
      ...(erp ? { erpWalletId: erp.walletId, syncState: (await import('./erp/payout-money')).syncStateOf(erp) } : {}),
    },
  });

  /**
   * ── AND THE CLAIM THAT MAKES IT UNREPEATABLE ──
   *
   * `status: 'PAYABLE', payoutId: null` is in the WHERE, not only in the
   * check above. The check reads, and a read is a photograph: two payouts
   * started at once both photograph PAYABLE, both create a payout row, and
   * an unconditional `updateMany` by id lets the second overwrite the first
   * one's `payoutId` — one person paid twice, with the second payment's
   * movement sitting in the wallet and only one payout reachable from the
   * entry. With the condition in the WHERE this becomes a claim: Postgres
   * makes the second transaction wait on the row lock, and when it looks
   * again the status is PAID, so it matches nothing.
   *
   * Hence the count. Matching fewer rows than we are paying for means
   * somebody else claimed them between the read and here, and the whole
   * transaction — payout row, wallet movement and all — must go, which is
   * what throwing inside the caller's transaction does.
   */
  const claimed = await tx.commissionEntry.updateMany({
    where: {
      id: { in: entries.map((e) => e.id) },
      companyId: input.companyId,
      status: 'PAYABLE',
      payoutId: null,
    },
    data: { status: 'PAID', payoutId: payout.id },
  });
  if (claimed.count !== entries.length) throw new PayoutRefused('NOT_PAYABLE');
  // …and the deductions this payout netted: attached (status stays REVERSED), by a claim of their own — one that somebody else's payout got to first matches nothing and rolls this back.
  if (deductions.length > 0) {
    const netted = await tx.commissionEntry.updateMany({
      // SCALAR conditions only, as the claim above: a relation filter inside an UPDATE may be resolved to ids first and then updated by id, which is not atomic. The ids are the
      // ones this transaction read as deductions; `payoutId: null` here is what makes a second payout racing for them match nothing.
      where: { id: { in: deductions.map((d) => d.id) }, companyId: input.companyId, status: 'REVERSED', payoutId: null, amount: { lt: 0 } },
      data: { payoutId: payout.id },
    });
    if (netted.count !== deductions.length) throw new PayoutRefused('NOT_PAYABLE');
  }

  if (wallet) {
    const person = await tx.user.findFirst({ where: { id: input.userId }, select: { name: true } });

    // The money leaving, in the wallet's own currency — an expense of the
    // business, in the one place every other movement is recorded.
    await recordSpend(
      tx,
      {
        companyId: input.companyId,
        walletId: wallet.walletId,
        amount,
        currencyCode: currency,
        exchangeRate: input.exchangeRate,
        personName: person?.name ?? 'موظف',
        category: 'COMMISSION',
        referenceType: 'COMMISSION_PERIOD',
        referenceId: payout.id,
        note: `صرف عمولة — ${entries.length} قيد` + (deductions.length ? ` بعد خصم ${deductions.length} من حصة مدفوعة انعكست` : ''),
        createdById: input.createdById,
      },
      wallet
    );
  }

  // S31 — the fact, in the payout's own transaction: the row and its announcement stand or fall together. A ROLE, never the person (see `payout-money.ts`).
  if (erp?.walletId && erp.announce) {
    const { roleCodeOf, stagePayoutRequested, monthOfInstant } = await import('./erp/payout-money');
    const role = await roleCodeOf(tx, input.companyId, input.userId);
    if (!role) throw new PayoutRefused('WRONG_PERSON');
    const staged = await stagePayoutRequested(tx, input.companyId, {
      payoutId: payout.id,
      kind: 'COMMISSION',
      storeId: erp.storeId,
      walletId: erp.walletId,
      amount: paidAmount,
      currency: erp.currency,
      minorUnit: erp.minorUnit,
      period: monthOfInstant(new Date(), erp.timeZone),
      role,
    });
    if (!staged) {
      // The link was turned off between the check and the write. ON: nothing is saved (the money would leave nowhere). SHADOW: the old books decide; the row says it was not sent.
      if (erp.mode === 'ON') throw new PayoutRefused('ERP_LINK_OFF');
      await tx.commissionPayout.update({ where: { id: payout.id }, data: { syncState: 'NOT_SENT' } });
    }
  }

  return {
    payoutId: payout.id,
    amount,
    currencyCode: currency,
    paidAmount,
    paidCurrency,
    entries: entries.length,
    deducted: { count: deductions.length, amount: roundMinor(deductions.reduce((sum, d) => sum + Number(d.amount), 0), 3) },
  };
}

/**
 * What a person is owed, in their own currency.
 *
 * Grouped by currency on purpose: a person whose currency changed mid-year
 * has two balances, and adding them would invent a number in neither.
 *
 * AND IT COUNTS WHAT THE PAYOUT WOULD PROMOTE, not only what carries the
 * PAYABLE label today. This is the same list the dialog ticks and sends
 * back as `entryIds`, so a figure read here that the door would not accept —
 * or an entry the door would gladly pay that never appears here — is a
 * balance nobody can ever collect. An order the statement delivered is
 * settled with its money in the wallet and its entry still ACCRUED; it is
 * owed, the person is told it is owed on their performance card and their
 * payslip, and leaving it out of this one query was what made it
 * unreachable rather than merely mislabelled. The two arms are the only two
 * things a payout accepts, written where the payout defines them.
 */
export async function owedTo(
  tx: Tx,
  params: { companyId: string; userId: string }
): Promise<{ currencyCode: string; amount: number; entries: string[] }[]> {
  const entries = await tx.commissionEntry.findMany({
    where: {
      companyId: params.companyId,
      userId: params.userId,
      payoutId: null,
      // A PAYABLE original that has been REVERSED is not owed (its negative row cancels it); the deduction of a PAID share is (netted, as a negative).
      OR: [{ status: 'PAYABLE', reversedBy: { is: null } }, PROMOTABLE_BY_PAYOUT, PROMOTABLE_PERIOD_ENTRY, DEDUCTION_OF_PAID_SHARE],
    },
    select: { id: true, amount: true, currencyCode: true },
  });

  const byCurrency = new Map<string, { amount: number; entries: string[] }>();
  for (const e of entries) {
    const row = byCurrency.get(e.currencyCode) ?? { amount: 0, entries: [] };
    row.amount += Number(e.amount);
    row.entries.push(e.id);
    byCurrency.set(e.currencyCode, row);
  }

  return [...byCurrency].map(([currencyCode, row]) => ({
    currencyCode,
    amount: roundMinor(row.amount, 3),
    entries: row.entries,
  }));
}
