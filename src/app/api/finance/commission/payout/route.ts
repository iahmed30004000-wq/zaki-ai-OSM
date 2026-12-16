import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireCompanyTenant } from '@/lib/auth';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { zodMessage } from '@/lib/zod-message';
import { PayoutRefused, owedTo, payCommission } from '@/lib/commission-payout';
import { requireContext } from '@/lib/geo-context';
import { moneyModeOf } from '@/lib/erp/money-mode';
import { planErpPayout } from '@/lib/erp/payout-money';
import { erpPayoutOptions } from '@/lib/erp/payout-options';
import { payoutScopeOf } from '@/lib/erp/payout-scope';

/**
 *   GET  /api/finance/commission/payout?userId=…  what they are owed
 *   POST /api/finance/commission/payout           pay it, from one wallet
 *
 * Paying commission is money leaving the business, so it needs the
 * permission that moves money — not the one that reads the report. And it
 * happens in ONE transaction with the wallet movement: an entry marked paid
 * while the cash never left, or cash out with nothing marked paid, are both
 * worse than the payment failing.
 */

/**
 * THE STORE THE PAYER STANDS IN, for the money swap (S31). This door is company-level and has always worked with no store chosen, so the context is asked SOFTLY — but ONLY the two answers that say
 * «no country or store is chosen» (`ContextError`) are swallowed (no money mode to read: today's door, exactly). Everything else — the page was drawn for another store (`StoreChangedError`), a selection
 * the person may no longer enter, a database that cannot be read — is thrown to `apiErrorResponse`: the door fails CLOSED, it never falls back to OFF and pays the old way by mistake.
 * (Checked by name: the class lives in `geo-context`, which a test of this door replaces whole.)
 */
async function softContext() {
  try {
    return await requireContext();
  } catch (e) {
    if (e instanceof Error && e.name === 'ContextError') return null;
    throw e;
  }
}

const paySchema = z.object({
  userId: z.string().uuid(),
  walletId: z.string().uuid(),
  entryIds: z.array(z.string().uuid()).min(1).max(500),
  /** Wallet currency per person currency, as the owner writes it. */
  exchangeRate: z.number().positive().max(1_000_000),
  note: z.string().trim().max(200).optional().nullable(),
});

export async function GET(req: Request) {
  try {
    const { companyId } = await requireCompanyTenant();
    await requirePermission('finance.view');

    const userId = new URL(req.url).searchParams.get('userId');
    if (!userId) return NextResponse.json({ error: 'حدّد الموظف' }, { status: 400 });
    const ctx = await softContext();

    const [owed, person, wallets] = await Promise.all([
      owedTo(db, { companyId, userId }),
      db.user.findFirst({
        where: { id: userId, companyId },
        select: { id: true, name: true, commissionCurrency: true },
      }),
      // The wallets the money could come out of — any of them, whatever its
      // currency: the point is that the person's currency may have none.
      db.wallet.findMany({
        where: { companyId, isActive: true },
        // The minor unit travels WITH the code. Sent apart, the dialog
        // printed every figure to three decimals — right for JOD and
        // wrong for the USD wallet the launch store actually uses.
        select: { id: true, name: true, currencyCode: true, country: { select: { minorUnit: true } } },
        orderBy: { name: 'asc' },
      }),
    ]);
    if (!person) return NextResponse.json({ error: 'الموظف غير موجود' }, { status: 404 });

    // S31 — the ERP wallets this store's payout may leave, ONLY for a country whose money mode is SHADOW or ON; with it OFF the answer holds today's three keys and nothing else.
    const erp = ctx ? await erpPayoutOptions(db, { companyId, storeId: ctx.storeId, countryId: ctx.countryId ?? ctx.country?.id, country: ctx.country }) : null;
    return NextResponse.json({ person, owed, wallets, ...(erp ? { erp } : {}) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const { user, companyId } = await requireCompanyTenant();
    // Money leaving the business, not a report being read.
    await requirePermission('finance.create');

    // S31 — the money mode decides which wallet the cash leaves (OFF: today's door below, untouched; a mode that cannot be read is OFF). This door is company-level, so the mode is the one of the
    // ENTRIES being paid (their orders' countries), which must agree with the payer's own country: mixed modes are refused, not guessed (`payout-scope.ts`).
    const ctx = await softContext();
    const payerMode = ctx ? await moneyModeOf(db, ctx.countryId ?? ctx.country?.id) : 'OFF';
    const rawBody = await req.json().catch(() => null);
    let mode = payerMode;
    const pre = paySchema.pick({ userId: true, entryIds: true }).safeParse(rawBody);
    if (pre.success) {
      const scope = await payoutScopeOf(db, {
        companyId, userId: pre.data.userId, entryIds: pre.data.entryIds, payerMode,
        payer: ctx ? { countryId: ctx.countryId ?? ctx.country?.id ?? null, storeId: ctx.storeId } : null,
      });
      if (!scope.ok) return NextResponse.json({ error: scope.error, code: scope.code }, { status: 409 });
      mode = scope.mode;
    }
    // ON: the local wallet is not asked (no local wallet is read); every other field is checked as always.
    const parsed = (mode === 'ON' ? paySchema.extend({ walletId: z.string().uuid().optional() }) : paySchema).safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    }

    // SHADOW and ON: the ERP wallet is checked against the payer's store (active, linked, the country's currency) BEFORE anything is written.
    let erp = null;
    if (ctx && mode !== 'OFF') {
      const planned = await planErpPayout(db, { mode, companyId, storeId: ctx.storeId, country: ctx.country, body: rawBody });
      if (!planned.ok) return NextResponse.json({ error: planned.refusal.error, code: planned.refusal.code }, { status: planned.refusal.status });
      erp = planned.plan;
    }

    const result = await db.$transaction((tx) =>
      payCommission(tx, { ...parsed.data, companyId, createdById: user.id, ...(erp ? { erp } : {}) })
    );

    await logAudit({
      companyId,
      userId: user.id,
      action: 'COMMISSION_PAID',
      entity: 'CommissionPayout',
      entityId: result.payoutId,
      newData: {
        person: parsed.data.userId,
        amount: result.amount,
        currency: result.currencyCode,
        paidAmount: result.paidAmount,
        paidCurrency: result.paidCurrency,
        exchangeRate: parsed.data.exchangeRate,
        entries: result.entries,
        deducted: result.deducted,
        // S31 — which road the money took (the ERP wallet's id is an id, never a person).
        ...(erp ? { moneyMode: erp.mode, erpWalletId: erp.walletId } : {}),
      },
    });

    return NextResponse.json({ payout: result }, { status: 201 });
  } catch (error) {
    // A refusal is a sentence the owner can act on, not a 500.
    if (error instanceof PayoutRefused) {
      return NextResponse.json({ error: error.message, reason: error.reason }, { status: 400 });
    }
    return apiErrorResponse(error);
  }
}
