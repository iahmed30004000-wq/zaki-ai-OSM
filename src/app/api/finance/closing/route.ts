import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { blockingClosing, walletBalance } from '@/lib/wallets';
import { roundMinor } from '@/lib/money';
import { zodMessage } from '@/lib/zod-message';
import { dayRange, localDay, zoneOf } from '@/lib/eod-report';

/**
 * Daily closing, per wallet.
 *
 *   GET   /api/finance/closing?date=YYYY-MM-DD   book balance + today's row
 *   POST  /api/finance/closing                   record the counted balance
 *   PATCH /api/finance/closing                   approve one closing
 *
 * Three rules from the contract, all enforced here:
 *   - a non-zero difference needs a written explanation;
 *   - an unexplained difference BLOCKS the next day;
 *   - the person who records movements cannot approve that day's closing.
 *
 * THE DAY IS THE STORE'S DAY (F-37, A-076). The column stays a calendar date (a closing of 6 December is stored at
 * `2026-12-06T00:00Z`, as every row already is); what a day COVERS is the store's own midnight to midnight — the same
 * `dayRange` / `localDay` the profit window reads (`profit-to-date.ts`). Read with the UTC day, a movement at 01:30 in
 * Amman fell in yesterday's closing and one at 01:30 of the next day fell in this one. The zone is the WALLET's own
 * country (`zoneOf`), the same one the closing reminder reads; the screen's «اليوم» is the store's country's.
 */

const recordSchema = z.object({
  walletId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  actualBalance: z.number().min(-1_000_000_000).max(1_000_000_000),
  explanation: z.string().trim().max(500).optional(),
});

const approveSchema = z.object({
  closingId: z.string().uuid(),
  explanation: z.string().trim().max(500).optional(),
});

function dayOf(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}

/** The row already holds exactly the figures this count would write (Decimal columns read through `Number`). */
function holds(
  row: { bookBalance: unknown; actualBalance: unknown; difference: unknown; explanation: string | null; recordedById: string },
  figures: { bookBalance: number; actualBalance: number; difference: number; explanation: string | null; recordedById: string }
) {
  return (
    Number(row.bookBalance) === figures.bookBalance &&
    Number(row.actualBalance) === figures.actualBalance &&
    Number(row.difference) === figures.difference &&
    row.explanation === figures.explanation &&
    row.recordedById === figures.recordedById
  );
}

export async function GET(req: Request) {
  try {
    const { companyId, storeId, country } = await requireContext();
    await requirePermission('finance.cashbox_view');

    // «اليوم» is the store's today, not the server's UTC date: between 00:00 and 03:00 in Amman they differ.
    const today = localDay(new Date(), zoneOf(country));
    const dateParam = new URL(req.url).searchParams.get('date') ?? today;
    const date = dayOf(dateParam);

    const wallets = await db.wallet.findMany({
      // This store's wallets only. A closing that counted another store's
      // cash would be wrong for both of them, and neither screen would say so.
      where: { companyId, storeId, isActive: true },
      include: { country: { select: { minorUnit: true } } },
      orderBy: { name: 'asc' },
    });

    const rows = await Promise.all(
      wallets.map(async (w) => {
        const balance = await walletBalance(db, w.id, w.country.minorUnit);
        const [closing, blocker] = await Promise.all([
          db.dailyClosing.findUnique({ where: { walletId_date: { walletId: w.id, date } } }),
          blockingClosing(db, w.id, date),
        ]);
        return {
          walletId: w.id,
          walletName: w.name,
          currencyCode: w.currencyCode,
          // Sent so the screen prints this wallet's own decimals. It was
          // rounding every difference to three, which is right for JOD
          // and wrong for the USD wallet the launch store uses.
          minorUnit: w.country.minorUnit,
          bookBalance: balance.balance,
          closing: closing
            ? {
                ...closing,
                bookBalance: Number(closing.bookBalance),
                actualBalance: Number(closing.actualBalance),
                difference: Number(closing.difference),
              }
            : null,
          // An earlier day with an unexplained difference blocks this one.
          blockedBy: blocker ? { id: blocker.id, date: blocker.date, difference: Number(blocker.difference) } : null,
        };
      })
    );

    // `today` is sent so the screen caps its day picker at the STORE's today, not the browser's UTC date.
    return NextResponse.json({ date: dateParam, today, rows });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('finance.cashbox');

    const parsed = recordSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    }
    const { walletId, actualBalance } = parsed.data;
    const date = dayOf(parsed.data.date);

    const wallet = await db.wallet.findFirst({
      // Closing a wallet is closing a store's till — not one next door's.
      where: { id: walletId, companyId, storeId, isActive: true },
      include: { country: { select: { minorUnit: true, timezone: true } } },
    });
    if (!wallet) return NextResponse.json({ error: 'المحفظة غير موجودة' }, { status: 404 });

    // A count certifies the balance NOW, so it is never recorded for a day that has not come in the wallet's store
    // (A-076): only the browser's `max` stopped it, and `date: '2030-01-15'` was written.
    if (parsed.data.date > localDay(new Date(), zoneOf(wallet.country))) {
      return NextResponse.json({ error: 'لا يُسجَّل جرد ليوم لم يأتِ بعد', code: 'FUTURE_DAY' }, { status: 400 });
    }

    const blocker = await blockingClosing(db, walletId, date);
    if (blocker) {
      return NextResponse.json(
        {
          error: `إغلاق ${new Date(blocker.date).toISOString().slice(0, 10)} فيه فرق ${Number(blocker.difference)} بلا تفسير — فسّره أولاً`,
          code: 'PREVIOUS_CLOSING_UNEXPLAINED',
        },
        { status: 409 }
      );
    }

    const existing = await db.dailyClosing.findUnique({ where: { walletId_date: { walletId, date } } });
    if (existing?.status === 'APPROVED') {
      return NextResponse.json({ error: 'إغلاق هذا اليوم معتمد', code: 'ALREADY_APPROVED' }, { status: 409 });
    }

    const balance = await walletBalance(db, walletId, wallet.country.minorUnit);
    const difference = roundMinor(actualBalance - balance.balance, wallet.country.minorUnit);
    if (difference !== 0 && !parsed.data.explanation) {
      return NextResponse.json(
        { error: `الفرق ${difference} يحتاج تفسيراً مكتوباً`, code: 'EXPLANATION_REQUIRED', difference },
        { status: 400 }
      );
    }

    /*
     * THE WRITE NAMES THE STATE IT READ (F-37, A-077).
     *
     * The upsert's update arm had no status condition: a count that landed at the moment of the approval passed the
     * read above, the approval committed, and the upsert then rewrote the figures of an APPROVED closing — approved by
     * somebody who never saw them. An existing row is now rewritten only while it is not approved; a missing one is
     * created, with the unique index (`walletId, date`) as the backstop — the create arm never touches a row it did not
     * make (`update: {}`), and a row that someone else made in between gets the same conditional write.
     */
    const key = { walletId_date: { walletId, date } };
    const figures = {
      bookBalance: balance.balance,
      actualBalance,
      difference,
      explanation: parsed.data.explanation ?? null,
      recordedById: user.id,
    };
    let closing = null;
    if (!existing) {
      try {
        closing = await db.dailyClosing.upsert({ where: key, create: { companyId, walletId, date, ...figures }, update: {} });
      } catch (error) {
        // Two first counts at once: both found no row, and the database's unique index refused the second create.
        // That count then takes the conditional write below, like any count of an existing row.
        if ((error as { code?: unknown } | null)?.code !== 'P2002') throw error;
      }
    }
    if (!closing || closing.status === 'APPROVED' || !holds(closing, figures)) {
      const written = await db.dailyClosing.updateMany({
        where: { walletId, date, status: { not: 'APPROVED' } },
        data: figures,
      });
      if (written.count === 0) {
        return NextResponse.json({ error: 'إغلاق هذا اليوم معتمد', code: 'ALREADY_APPROVED' }, { status: 409 });
      }
      closing = await db.dailyClosing.findUnique({ where: key });
      if (!closing) return NextResponse.json({ error: 'الإغلاق غير موجود' }, { status: 404 });
    }

    await logAudit({
      companyId, userId: user.id, action: 'DAILY_CLOSING_RECORDED',
      entity: 'DailyClosing', entityId: closing.id,
      newData: { wallet: wallet.name, date: parsed.data.date, book: balance.balance, actual: actualBalance, difference },
    });

    return NextResponse.json({ closing: { ...closing, difference }, bookBalance: balance.balance }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    // Approving a closing is its own key (PR-9). The separation of duties below (whoever recorded the day's movements
    // or the count may not approve) is untouched.
    await requirePermission('finance.closing_approve');

    const parsed = approveSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    }

    const closing = await db.dailyClosing.findFirst({
      // Approving is the same boundary as creating: a closing belongs to
      // the store whose wallet it counts.
      where: { id: parsed.data.closingId, companyId, wallet: { storeId } },
      include: { wallet: { select: { id: true, name: true, createdAt: true, country: { select: { minorUnit: true, timezone: true } } } } },
    });
    if (!closing) return NextResponse.json({ error: 'الإغلاق غير موجود' }, { status: 404 });
    if (closing.status === 'APPROVED') {
      return NextResponse.json({ error: 'معتمد مسبقاً', code: 'ALREADY_APPROVED' }, { status: 409 });
    }

    /*
     * Separation of duties: whoever recorded the movements of this wallet on this day may not approve its closing.
     *
     * The day is the STORE's day (A-076): `dayRange` of the closing's calendar date in the wallet's timezone, so a
     * movement at 01:30 in Amman is a movement of that day and one at 01:30 of the next day is not. And the window
     * reaches back to the previous approved closing of the wallet (`createdAt` from its approval on) — or, for the
     * wallet's first closing, to the wallet's own creation: a movement recorded on a day nobody closed is still
     * somebody's movement, and it is this count that certifies it.
     */
    const day = dayRange(new Date(closing.date).toISOString().slice(0, 10), zoneOf(closing.wallet.country));
    if (!day) return NextResponse.json({ error: 'يوم الإغلاق غير صالح' }, { status: 400 });
    const previous = await db.dailyClosing.findFirst({
      where: { walletId: closing.walletId, status: 'APPROVED', date: { lt: closing.date } },
      orderBy: { date: 'desc' },
      select: { approvedAt: true },
    });
    const since = previous?.approvedAt instanceof Date ? previous.approvedAt : closing.wallet.createdAt;
    const start = since instanceof Date && since < day.start ? since : day.start;
    const end = day.end;
    const ownMovement = await db.walletMovement.findFirst({
      where: { companyId, walletId: closing.walletId, createdById: user.id, createdAt: { gte: start, lt: end } },
      select: { id: true },
    });
    if (ownMovement || closing.recordedById === user.id) {
      return NextResponse.json(
        {
          error: 'من يسجّل الحركات أو الجرد لا يعتمد الإغلاق — يعتمده شخص آخر',
          code: 'SEGREGATION_OF_DUTIES',
        },
        { status: 403 }
      );
    }

    /*
     * THE DIFFERENCE IS RECHECKED, NOT TRUSTED.
     *
     * It was worked out when the cash was counted. Every movement posted
     * between then and now has moved the book balance under it, so the
     * number on the row can say «zero» while the till is short. Approving
     * that signs off a discrepancy nobody ever saw.
     *
     * Refused rather than silently corrected: if the book has moved, the
     * count itself may no longer be the right count either, and only a
     * person standing at the till can say. The recorder re-records, and
     * the approver approves what is true now.
     */
    const minorUnit = closing.wallet.country?.minorUnit ?? 3;
    const now = await walletBalance(db, closing.walletId, minorUnit);
    const nowDifference = roundMinor(Number(closing.actualBalance) - now.balance, minorUnit);
    if (nowDifference !== Number(closing.difference)) {
      return NextResponse.json(
        {
          error: `تحرّك رصيدُ الدفتر بعد الجرد: الفرقُ المسجَّل ${Number(closing.difference)} والفرقُ الآن ${nowDifference} — أعِد تسجيل الجرد قبل الاعتماد`,
          code: 'CLOSING_OUT_OF_DATE',
          recordedDifference: Number(closing.difference),
          currentDifference: nowDifference,
        },
        { status: 409 }
      );
    }

    const explanation = parsed.data.explanation ?? closing.explanation;
    if (Number(closing.difference) !== 0 && !explanation) {
      return NextResponse.json(
        { error: 'لا يمكن اعتماد فرق بلا تفسير', code: 'EXPLANATION_REQUIRED' },
        { status: 409 }
      );
    }

    /*
     * ONE APPROVAL, decided by the row and not by the read above it.
     *
     * Two approvers pressing at once both passed that check and both
     * wrote, and the second one's name and timestamp replaced the first's
     * — a signature quietly overwritten on the record of a money count.
     */
    /*
     * …AND ON THE COUNT IT READ (F-37, A-077). A count re-recorded between the read above and this write changed the
     * figures, the explanation or the person under the approval; the claim names all of them, so it lands only on the
     * count the approver saw, and she is told to open it again.
     */
    const claimed = await db.dailyClosing.updateMany({
      where: {
        id: closing.id,
        status: { not: 'APPROVED' },
        recordedById: closing.recordedById,
        bookBalance: closing.bookBalance,
        actualBalance: closing.actualBalance,
        difference: closing.difference,
        explanation: closing.explanation,
      },
      data: { status: 'APPROVED', approvedById: user.id, approvedAt: new Date(), explanation: explanation ?? null },
    });
    if (claimed.count === 0) {
      const now = await db.dailyClosing.findUnique({ where: { id: closing.id }, select: { status: true } });
      if (now && now.status !== 'APPROVED') {
        return NextResponse.json(
          { error: 'العدّ تغيّر من وقت ما فتحتيه — افتحيه من جديد', code: 'CLOSING_OUT_OF_DATE' },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: 'معتمد مسبقاً', code: 'ALREADY_APPROVED' }, { status: 409 });
    }
    const approved = await db.dailyClosing.findUnique({ where: { id: closing.id } });

    await logAudit({
      companyId, userId: user.id, action: 'DAILY_CLOSING_APPROVED',
      entity: 'DailyClosing', entityId: closing.id,
      newData: { wallet: closing.wallet.name, difference: Number(closing.difference), explanation: explanation ?? null },
    });

    return NextResponse.json({ closing: approved });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
