import { NextResponse } from 'next/server';
import { DUPLICATE_EXPENSE, PressTwin, holdWallet, pressTwinSince } from '@/lib/press-twin';
import { apiErrorResponse } from '@/lib/api-error';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { logAudit } from '@/lib/audit';
import { requirePermission } from '@/lib/authorization';
import { profitEpoch, profitToDate, profitWindow } from '@/lib/profit-to-date';
import { expensesOf } from '@/lib/expense-scope';
import { cancelExpense } from '@/lib/expense-void';
import { ExpenseRefused, expenseVoidWasAnnounced } from '@/lib/wallets';
import { getCompanyAnalytics, getDateRange, previousRange } from '@/lib/analytics';
import { reportDayZoneOf } from '@/lib/store-day-switch';
import { gradeExpenseTypes, ledgerTrust, resolveExpenseCategory, type ExpenseTypeInput } from '@/lib/expense-grade';
import { z } from 'zod';
import { numeric } from '@/lib/numeric-input';
import { zodMessage } from '@/lib/zod-message';
import { REPORT_TTL_MS, heavyOnce } from '@/lib/heavy-lane';
import { moneyModeOf } from '@/lib/erp/money-mode';
import { erpLinkSwitch } from '@/lib/erp/switch';
import {
  SYNC_NOT_SENT,
  SYNC_SENT,
  erpFieldsRequired,
  erpLinkOff,
  occurredOn,
  readErpExpenseFields,
  resolveErpExpense,
  stageExpenseRecorded,
  tooPrecise,
  type ErpExpenseFields,
  type ErpExpenseRefusal,
} from '@/lib/erp/expense-money';

/**
 * ─── HOW MUCH MONEY LEFT: READ BY THE ONE STRICT READER, NOT BY `parseFloat` ───
 *
 * This line was `const value = parseFloat(amount)`, and this file is the one
 * every other numeric fix in this audit was told to copy — so the weakness
 * was being copied with it. `parseFloat` STOPS at the first character it
 * cannot read and returns what it got:
 *
 *     parseFloat('2,500')  →  2       an Arabic-keyboard decimal comma
 *     parseFloat('12abc')  →  12
 *     parseFloat('1e5')    →  100000  (fine, but by accident)
 *
 * So an API client sending `'2,500'` recorded an expense of **2** — and
 * wrote a wallet movement OUT of 2 beside it, in the same transaction, so
 * the books and the ledger agreed on the wrong number. Nobody is told. The
 * old guard below it (`!Number.isFinite(value) || value <= 0`) could not see
 * it either: 2 is finite and positive.
 *
 * `numeric()` is `numeric-input.ts`'s reader, which this repository already
 * uses on every door that moves money or stock. It is stricter than
 * `Number()` as well as `parseFloat`: it refuses `'2,500'`, `'12abc'`, `''`,
 * `'   '`, `null`, `[]`, `{}`, `true` and — the one a hand-rolled `Number()`
 * reader still lets through — `'0x10'`, which `Number` reads as **16**.
 * Reusing it rather than writing a fourth reader is the point: the rule has
 * one home.
 *
 * ─── AND A ZERO IS REFUSED. THE REASON IS THE COLUMN, NOT TASTE. ───
 *
 * `readBasePrice` deliberately ALLOWS a typed 0, so the two doors differ and
 * the difference is argued from the schema:
 *
 *   · `Product.basePrice` is `@default(0.0)`. The column itself says zero is
 *     a value — a sample, a gift, a price not set yet.
 *   · `Expense.amount` is `Float` with **no default**. Nothing in the schema
 *     nominates 0, and the row does not stand alone: this door writes a
 *     paired `WalletMovement` of the same amount in the same transaction,
 *     and the *other* door onto that table
 *     (`finance/wallets/[id]/movements`) declares `z.number().positive()`.
 *     A 0 expense would therefore mint a 0 movement that the only other way
 *     of making a movement refuses by name — one rule, two answers.
 *
 * An expense of nothing is not an expense: no money left the wallet, so
 * there is nothing to subtract from profit and nothing to tie to a drawer.
 * The refusal says so in words rather than through a falsy check.
 */
const EXPENSE_AMOUNT_MAX = 1_000_000_000;

const amountBody = z.object({
  /*
   * Wrapped in an object SO THAT THE PATH NAMES THE FIELD. `zodMessage`
   * reads `issue.path` to print «المبلغ: …»; a bare schema has an empty
   * path and the reader gets «اكتب رقماً بالأرقام» with no field in it.
   */
  amount: numeric()
    .refine((v) => v > 0, { message: 'المبلغ أكبر من صفر — مصروفٌ بصفرٍ ليس مصروفاً' })
    .refine((v) => v <= EXPENSE_AMOUNT_MAX, { message: `المبلغ ${EXPENSE_AMOUNT_MAX} على الأكثر` }),
});

export async function GET(req: Request) {
  try {
    const { companyId, storeId, country } = await requireContext();
    await requirePermission('finance.view');

    /*
     * THE PROFIT FIGURES — ONE FUNCTION (lib/profit-to-date.ts), THE SAME ONE THE PARTNERS' STATEMENT READS (13/11).
     *
     * The queries and the arithmetic that used to be written out here — this store's expenses (the cancelled ones listed,
     * never counted), its delivered orders, their cost, shipping and commissions, and the `summary` below — moved there
     * unchanged, so that «صافي الربح» on this screen and the partners' shares of it are one number made in one place.
     */
    // An optional span of days of the store (?from=YYYY-MM-DD&to=YYYY-MM-DD). Without it, or with a bad one, the figures are since the store's profit epoch (A1), or since the beginning for a store with no statement.
    const url = new URL(req.url);
    const window = profitWindow(url.searchParams.get('from'), url.searchParams.get('to'), country.timezone);
    /*
     * IN THE REPORTS LANE, ONE ANSWER A MINUTE (H2, cause 6 of the hang — 18/11). `profitToDate` reads every delivered order of the span (since the
     * beginning, without one) on the site's main pool, at every return to the tab. It now runs on the reports' own pool and its answer is kept
     * `REPORT_TTL_MS`, keyed by the company, the store and the span asked — and by the store's LIVE EXPENSES AS THEY STAND (how many, their sum, the
     * newest): the expense list and «does the ledger tie to the wallets» (`ledgerTrust` below) are read from this answer, so an expense recorded or
     * cancelled a second ago makes a new key and is on the screen at once. (One edge, said plainly: an expense recorded AND cancelled within the same
     * minute brings the key back to the one before it, and for the rest of that minute the list lacks that one cancelled row — no figure moves.)
     * Nothing in the arithmetic moves: the same function, the same figures; delivered orders may be up to a minute behind, like every report.
     */
    const stamp = await db.expense.aggregate({
      where: { ...expensesOf(companyId, storeId), ...(window ? { expenseDate: { gte: window.start, lt: window.end } } : {}) },
      _count: { _all: true },
      _sum: { amount: true },
      _max: { createdAt: true },
    });
    /*
     * THE PROFIT EPOCH (25/11, A1): the day of the store's first courier statement. The figures are counted from it — with no span and
     * inside one — and it is part of the kept answer's key, so the day a first statement is uploaded the figures move at once.
     */
    const epoch = await profitEpoch({ companyId, storeId }, country.timezone);
    const profitKey = [
      'finance-profit',
      companyId,
      storeId,
      window ? `${window.start.toISOString()}~${window.end.toISOString()}` : 'all',
      epoch ? `since:${epoch.at.toISOString()}` : 'since:none',
      stamp._count._all,
      stamp._sum.amount ?? 0,
      stamp._max.createdAt?.toISOString() ?? '',
    ].join('|');
    const { expenses, liveExpenses, deliveredOrders, summary } = await heavyOnce(profitKey, REPORT_TTL_MS, () => profitToDate({ companyId, storeId }, window, { epoch }));

    /**
     * ─── WHERE THE MONEY GOES, BY KIND OF SPENDING ───
     *
     * The ledger below lists rows and nothing adds them up per type, so the
     * one question an owner has about spending — «على أيّ بند يذهب مالي،
     * وأيّ بندٍ يكبر من تحتي» — had no answer on any screen in this product.
     *
     * ON ITS OWN WINDOW, DELIBERATELY. Everything else this route returns is
     * «since the beginning»: a lifetime total is the right shape for a
     * profit summary and the wrong shape entirely for a spending habit,
     * because a habit is only visible as a change. So the types are read
     * over THIS MONTH against LAST MONTH, equally long, which is also the
     * period people already think about salaries and rent in. The screen
     * says which window it is showing.
     *
     * THE TWO ANALYTICS CALLS ARE SKIPPED WHEN THERE IS NOTHING TO GRADE.
     * Revenue is the burden's denominator and it must come from the one
     * profit engine — computing it here would be a second definition of
     * «delivered revenue», which is the most expensive kind of duplication
     * in this system. But it is only needed if an expense exists at all, and
     * on this database none does, so the common case pays nothing.
     */
    // «هذا الشهر» starts on the store's first of the month when «يوم التقارير بتوقيت المتجر» is on (F-33); off — the default —
    // the filter is the one field it always was, cut at the server's midnight.
    const monthZone = await reportDayZoneOf({ companyId, country });
    const spendFilter = { period: 'month' as const };
    const thisMonth = getDateRange(spendFilter, monthZone);
    const lastMonth = previousRange(spendFilter, monthZone);

    const [monthRows, priorRows] = await Promise.all([
      db.expense.groupBy({
        by: ['category'],
        where: {
          ...expensesOf(companyId, storeId),
          ...(thisMonth.start && thisMonth.end ? { expenseDate: { gte: thisMonth.start, lte: thisMonth.end } } : {}),
        },
        _count: { _all: true },
        _sum: { amount: true },
      }),
      lastMonth
        ? db.expense.groupBy({
            by: ['category'],
            where: { ...expensesOf(companyId, storeId), expenseDate: { gte: lastMonth.start, lte: lastMonth.end } },
            _count: { _all: true },
            _sum: { amount: true },
          })
        : Promise.resolve([]),
    ]);

    const monthSpend = monthRows.reduce((t, g) => t + Number(g._sum.amount ?? 0), 0);
    const monthCount = monthRows.reduce((t, g) => t + g._count._all, 0);

    let spendByType: ReturnType<typeof gradeExpenseTypes> = [];
    let spendWindow: { deliveredRevenue: number; priorDeliveredRevenue: number | null; totalSpend: number } = {
      deliveredRevenue: 0,
      priorDeliveredRevenue: null,
      totalSpend: 0,
    };

    if (monthCount > 0) {
      // The two revenue readings, in the reports lane and kept a minute (H2): keyed by the company, the store and the window each one reads.
      const span = (r: { start?: Date; end?: Date }) => `${r.start?.toISOString() ?? ''}~${r.end?.toISOString() ?? ''}`;
      const [now, before] = await Promise.all([
        heavyOnce(['finance-month', companyId, storeId, span(thisMonth)].join('|'), REPORT_TTL_MS, () => getCompanyAnalytics({ companyId, storeId }, spendFilter, undefined, monthZone)),
        lastMonth
          ? heavyOnce(['finance-month', companyId, storeId, 'before', span(lastMonth)].join('|'), REPORT_TTL_MS, () => getCompanyAnalytics({ companyId, storeId }, spendFilter, lastMonth))
          : Promise.resolve(null),
      ]);
      spendWindow = {
        totalSpend: Number(monthSpend.toFixed(2)),
        deliveredRevenue: now.financials.deliveredRevenue,
        priorDeliveredRevenue: before ? before.financials.deliveredRevenue : null,
      };

      const priorOf = new Map(priorRows.map((g) => [g.category, g]));
      const inputs: ExpenseTypeInput[] = monthRows.map((g) => {
        const was = priorOf.get(g.category);
        return {
          category: g.category,
          rows: g._count._all,
          amount: Number(g._sum.amount ?? 0),
          // Zero, not null, when last month HAS expenses but none of this
          // kind: «nothing was spent on packaging» and «there was no last
          // month» are different facts, and only the first makes a type NEW.
          priorAmount: was ? Number(was._sum.amount ?? 0) : lastMonth && priorRows.length > 0 ? 0 : null,
          priorRows: was?._count._all ?? 0,
        };
      });
      spendByType = gradeExpenseTypes(inputs, spendWindow);
    }

    // Does the ledger tie to money that actually left a wallet? Asked over
    // the whole ledger, because it is a question about bookkeeping habit
    // rather than about any one month.
    // (S29: an expense the ERP wallet paid has no local wallet and is tied all the same — `erpWalletId` is NULL on every other row, so nothing moves while the money mode is OFF.)
    const withWallet = liveExpenses.filter((e) => !!e.walletId || !!e.erpWalletId).length;

    return NextResponse.json({
      // The country's own currency. The screen printed "$" beside every
      // figure in a system that runs Syrian pounds, dinars and Egyptian
      // pounds side by side.
      currency: country.currencyCode,
      // Where the profit figures start (A1): the first instant of the day of the first statement, and that day as the store writes it.
      // Null for a store with no statement — its figures are since the beginning, as they always were.
      since: epoch ? epoch.at.toISOString() : null,
      sinceDay: epoch ? epoch.day : null,
      summary,
      expenses,
      recentDeliveredOrders: deliveredOrders.slice(0, 20),
      spend: {
        byType: spendByType,
        rows: monthCount,
        totalSpend: spendWindow.totalSpend,
        deliveredRevenue: spendWindow.deliveredRevenue,
        priorDeliveredRevenue: spendWindow.priorDeliveredRevenue,
        hasPrevious: !!lastMonth,
        ledger: ledgerTrust(withWallet, liveExpenses.length),
        window: {
          from: thisMonth.start?.toISOString() ?? null,
          to: thisMonth.end?.toISOString() ?? null,
        },
      },
    });
  } catch (error: any) {
    return apiErrorResponse(error);
  }
}

/** Thrown inside the expense's transaction to roll it back with a coded answer (the ERP fact could not be written). */
class ErpExpenseStop extends Error {
  constructor(readonly refusal: ErpExpenseRefusal) {
    super(refusal.code);
  }
}
const refuse = (r: ErpExpenseRefusal) => NextResponse.json({ error: r.error, code: r.code }, { status: r.status });

export async function POST(req: Request) {
  try {
    const { user, companyId, storeId, countryId, country } = await requireContext();
    // Phase S: writing expenses requires finance.create (not just view)
    await requirePermission('finance.create');

    const body = await req.json();
    const { title, category, amount, expenseDate, notes, walletId } = body;

    /*
     * `!amount` IS GONE FROM THIS LINE, AND THAT IS A FIX, NOT A LOOSENING.
     *
     * It read `!title || !category || !amount`: a falsy check on a NUMBER,
     * the family this audit has been clearing. It did shield the column — a
     * cleared box arriving as `0` got a 400 rather than a silent zero row —
     * but it shielded it by accident and with the wrong sentence: an amount
     * that ARRIVED as a deliberate 0 was told «المبلغ مطلوب», which sends
     * the reader looking for an empty box they had just filled in.
     *
     * The amount is now read below, by name, with «لم يُكتَب» and «كُتِب
     * خطأً» as two different sentences — the distinction `zod-message.ts`
     * carries. Zero is still refused; it is refused for its own reason.
     */
    if (!title || !category) {
      return NextResponse.json({ error: 'العنوان والفئة مطلوبان' }, { status: 400 });
    }
    /*
     * THE TYPE IS ONE OF THE EIGHT, AND IS STORED AS ITS KEY.
     *
     * This stored whatever string arrived — `'rent'`, `'Marketing'` — and the spend-by-type card then printed it
     * as written beside the real eight and grouped it apart. A title that is not a string would also have thrown
     * on `.trim()` below as a 500. Both are 400s with a sentence now, and nothing is written.
     */
    const categoryKey = resolveExpenseCategory(category);
    if (!categoryKey) {
      return NextResponse.json(
        { error: 'نوع المصروف غير معروف — اختر نوعاً من القائمة.', code: 'UNKNOWN_CATEGORY' },
        { status: 400 }
      );
    }
    if (typeof title !== 'string' || !title.trim()) {
      return NextResponse.json({ error: 'العنوان والفئة مطلوبان' }, { status: 400 });
    }

    const amountRead = amountBody.safeParse({ amount });
    if (!amountRead.success) {
      return NextResponse.json({ error: zodMessage(amountRead.error) }, { status: 400 });
    }
    const value = amountRead.data.amount;

    /**
     * THE MONEY SWAP (S29). The country's money mode decides which wallet the money leaves:
     *   OFF     today's door below, untouched (a mode that cannot be read is OFF);
     *   SHADOW  today's door, and the ERP fields — when the form sent them — are checked and announced in the same transaction;
     *   ON      the ERP wallet only: no local wallet is read, no movement is written.
     */
    const mode = await moneyModeOf(db, countryId ?? country?.id);
    let erp: ErpExpenseFields | null = null;
    let announce = false;
    if (mode !== 'OFF') {
      const read = readErpExpenseFields(body);
      if (read.kind === 'refused') return refuse(read.refusal);
      if (read.kind === 'fields') erp = read.fields;
      else if (mode === 'ON') return refuse(erpFieldsRequired());
      if (erp) {
        const precise = tooPrecise(value, country.minorUnit ?? 2);
        if (precise) return refuse(precise);
        const [checked, linked] = await Promise.all([resolveErpExpense(db, { companyId, storeId, currency: country.currencyCode, fields: erp }), erpLinkSwitch(db, companyId)]);
        if (!checked.ok) return refuse(checked.refusal);
        announce = linked;
        // ON writes no local movement: an expense that reached no outbox would be money that left nowhere.
        if (mode === 'ON' && !announce) return refuse(erpLinkOff());
      }
    }

    /**
     * WHICH WALLET THE MONEY LEFT.
     *
     * Required. An expense recorded with no wallet was money that had left
     * the company and existed nowhere in the wallet ledger — so the daily
     * closing, which compares the drawer against the book balance, showed a
     * shortfall nobody could explain, and somebody wrote an explanation for
     * an expense that was already recorded on another screen.
     */
    let wallet: { id: string; name: string; currencyCode: string } | null = null;
    if (mode !== 'ON') {
    if (!walletId) {
      return NextResponse.json({ error: 'اختر المحفظة التي خرج منها المال' }, { status: 400 });
    }
    // This store's wallet or one not placed yet — what the wallets screen
    // offers the expense form (finance/wallets GET). A wallet id of another
    // store of the company used to be enough to spend from it.
    wallet = await db.wallet.findFirst({
      where: { id: walletId, companyId, isActive: true, ...(storeId ? { OR: [{ storeId }, { storeId: null }] } : {}) },
      select: { id: true, name: true, currencyCode: true },
    });
    if (!wallet) {
      return NextResponse.json({ error: 'المحفظة غير موجودة أو موقوفة' }, { status: 404 });
    }
    }

    // Both in one transaction: an expense without its movement is the fault
    // coming back, and a movement without its expense is money leaving with
    // no reason written beside it.
    const expenseDay = expenseDate ? new Date(expenseDate) : new Date();
    let expense;
    try {
      expense = await db.$transaction(async (tx) => {
      // A-078: one press is one expense. The wallet row is held (a second press at the same instant waits, then sees the first), and an
      // expense of the same person, title, type, amount and wallet written in the last half minute — and not cancelled — is this press again.
      // An ERP-only expense (money mode ON) has no local wallet to hold; the twin is still looked for, with no lock.
      if (wallet) await holdWallet(tx, wallet.id);
      const twin = await tx.expense.findFirst({
        where: {
          companyId, storeId: storeId ?? null, createdById: user.id, title: title.trim(), category: categoryKey, amount: value,
          walletId: wallet ? wallet.id : null, voidedAt: null, createdAt: { gte: pressTwinSince() },
          // What else tells two presses apart: the ERP wallet and type the money left by, and the day when the person typed one (an untyped day is
          // "now" and differs by milliseconds, so it is not compared).
          erpWalletId: erp ? erp.walletId : null, erpTypeId: erp ? erp.typeId : null,
          ...(expenseDate ? { expenseDate: expenseDay } : {}),
        },
        select: { id: true },
      });
      if (twin) throw new PressTwin(DUPLICATE_EXPENSE);
      const row = await tx.expense.create({
        data: {
          companyId,
          title: title.trim(),
          category: categoryKey, // checked above: one of the eight keys in expense-grade
          amount: value,
          expenseDate: expenseDay,
          notes: notes?.trim() || null,
          // ON: the money leaves an ERP wallet, never a local one (no wallet, no movement below).
          walletId: wallet ? wallet.id : null,
          // The store this expense is recorded in: its profit alone subtracts it.
          storeId,
          createdById: user.id,
          // S29 — only for a country whose money mode is SHADOW or ON; absent (not null) otherwise, so the row of an OFF country is today's row.
          ...(erp
            ? { erpWalletId: erp.walletId, erpTypeId: erp.typeId, commissionAmount: erp.commission, syncState: announce ? SYNC_SENT : SYNC_NOT_SENT }
            : mode === 'SHADOW'
              ? { syncState: SYNC_NOT_SENT }
              : {}),
        },
      });

      // The ERP fact of this expense, written HERE, in the expense's own transaction: the row and its announcement stand or fall together.
      const announceIt = async () => {
        if (!erp || !announce) return;
        const staged = await stageExpenseRecorded(tx, companyId, {
          expenseId: row.id,
          storeId,
          countryId: countryId ?? country.id,
          typeId: erp.typeId,
          walletId: erp.walletId,
          amount: value,
          commission: erp.commission,
          currency: country.currencyCode,
          minorUnit: country.minorUnit ?? 2,
          day: occurredOn(expenseDate, expenseDay, country.timezone),
        });
        if (staged) return;
        // The link was turned off between the check and the write. ON: nothing is saved (the money would leave nowhere). SHADOW: the old books decide; the row says it was not sent.
        if (mode === 'ON') throw new ErpExpenseStop(erpLinkOff());
        await tx.expense.update({ where: { id: row.id }, data: { syncState: SYNC_NOT_SENT } });
      };

      if (mode === 'ON') {
        await announceIt();
        return row;
      }

      const movement = await tx.walletMovement.create({
        data: {
          companyId,
          walletId: wallet!.id,
          direction: 'OUT',
          amount: value,
          currencyCode: wallet!.currencyCode,
          party: title.trim(),
          category: 'EXPENSE',
          // The movement's note is required (`wallet_movements.note` is NOT NULL) and the expense's is optional:
          // an expense recorded with no notes wrote `null` here and the whole expense failed. The movement says
          // why the money left; with no notes, that is the expense itself.
          note: notes?.trim() || `مصروف: ${title.trim()}`,
          referenceType: 'EXPENSE',
          referenceId: row.id,
          createdById: user.id,
        },
      });

      const saved = await tx.expense.update({ where: { id: row.id }, data: { movementId: movement.id } });
      await announceIt();
      return saved;
      });
    } catch (e) {
      if (e instanceof ErpExpenseStop) return refuse(e.refusal);
      if (e instanceof PressTwin) return NextResponse.json(e.refusal, { status: 409 });
      throw e;
    }

    await logAudit({
      companyId,
      userId: user.id,
      action: 'EXPENSE_RECORDED',
      entity: 'Expense',
      entityId: expense.id,
      newData: expense,
    });

    return NextResponse.json({ success: true, expense });
  } catch (error: any) {
    return apiErrorResponse(error);
  }
}

const cancelSchema = z.object({
  expenseId: z.string().min(1, 'اختر المصروف'),
  reason: z.string().trim().min(5, 'سبب الإلغاء إلزامي').max(300),
});

/**
 * CANCEL AN EXPENSE (not delete). Its money goes back to the wallet it left, by a reversing entry, and it leaves
 * every profit figure; the row stays on the list, marked, with who and why. See expense-void.ts.
 */
export async function PATCH(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('finance.update');

    const parsed = cancelSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });

    try {
      // One transaction: the cancelled mark and the reversing movement are one fact.
      const out = await db.$transaction((tx) =>
        cancelExpense(tx, { companyId, storeId, expenseId: parsed.data.expenseId, reason: parsed.data.reason, userId: user.id })
      );
      const erpVoided = await expenseVoidWasAnnounced(db, companyId, parsed.data.expenseId);
      await logAudit({
        companyId,
        userId: user.id,
        action: 'EXPENSE_VOIDED',
        entity: 'Expense',
        entityId: parsed.data.expenseId,
        newData: { reason: parsed.data.reason, moneyReturned: out.moneyReturned, reversalId: out.reversalId, ...(erpVoided ? { erpVoided: true } : {}) },
      });
      return NextResponse.json({ success: true, ...out });
    } catch (e) {
      if (e instanceof ExpenseRefused) {
        const status = e.code === 'NOT_FOUND' ? 404 : e.code === 'OTHER_STORE' || e.code === 'NOT_ALLOWED' ? 403 : 409;
        return NextResponse.json({ error: e.message, code: e.code }, { status });
      }
      throw e;
    }
  } catch (error: any) {
    return apiErrorResponse(error);
  }
}
