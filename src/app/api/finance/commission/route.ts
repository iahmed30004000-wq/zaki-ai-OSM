import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { DEDUCTION_OF_PAID_SHARE, PROMOTABLE_BY_PAYOUT, PROMOTABLE_PERIOD_ENTRY, accrueForOrder, periodOf } from '@/lib/commission';
import { awaitingCommission, newTally } from '@/lib/commission-candidates';
import { fromMinorUnits, toMinorUnits } from '@/lib/money';
import {
  calendarReadiness,
  fairnessFor,
  rankDisagreements,
  whereCountsTowardCommission,
  type DayWork,
} from '@/lib/commission-fairness';

/**
 * The first moment of a YYYY-MM period and the first moment after it.
 *
 * UTC, to match `periodOf` — which is what decides a commission entry's
 * month. A day bucketed on local midnight while its period is bucketed on
 * UTC would occasionally land the two in different months, and then the
 * fairness table and the money table would be describing different windows
 * under one heading.
 */
function periodWindow(period: string): { start: Date; end: Date } {
  const [year, month] = period.split('-').map(Number);
  const start = new Date(Date.UTC(year, month - 1, 1));
  return { start, end: new Date(Date.UTC(year, month, 1)) };
}

/** The UTC calendar day an instant falls in — the fairness grid's bucket. */
const dayKey = (d: Date) => d.toISOString().slice(0, 10);

/**
 * IS THE VOLUME LEADERBOARD FAIR? — the owner's «البنات جابوا طلبات أكثر».
 *
 * Two populations, because his sentence covers both and they are counted off
 * different columns: a confirmation agent's day is dated by when they
 * confirmed, a moderator's by when the order arrived. Merging them would
 * compare a phone call with a lead.
 *
 * Cancelled orders are out of both, by the one predicate — counting an order
 * that was cancelled would be the very thing he said a correct rule never
 * does, and it would also distort the fairness ratio itself.
 */
async function fairnessBlocks(companyId: string, storeId: string | null, period: string) {
  const { start, end } = periodWindow(period);
  const scope = { companyId, ...(storeId ? { storeId } : {}) };

  const [confirmed, sourced] = await Promise.all([
    db.order.findMany({
      where: {
        AND: [whereCountsTowardCommission(), { ...scope, confirmedById: { not: null }, confirmedAt: { gte: start, lt: end } }],
      },
      select: { confirmedById: true, confirmedAt: true },
    }),
    db.order.findMany({
      where: {
        AND: [whereCountsTowardCommission(), { ...scope, moderatorId: { not: null }, createdAt: { gte: start, lt: end } }],
      },
      select: { moderatorId: true, createdAt: true },
    }),
  ]);

  const confirmRows: DayWork[] = confirmed.map((o) => ({
    day: dayKey(o.confirmedAt as Date),
    userId: o.confirmedById as string,
    count: 1,
  }));
  const sourceRows: DayWork[] = sourced.map((o) => ({
    day: dayKey(o.createdAt),
    userId: o.moderatorId as string,
    count: 1,
  }));

  return {
    confirmed: fairnessFor(confirmRows),
    sourced: fairnessFor(sourceRows),
    /**
     * Whether the month-phase adjustment he asked for can be attempted at
     * all. Measured over the WHOLE record rather than this period, because
     * that is the question: has this business seen enough months?
     */
    calendar: calendarReadiness(
      (
        await db.order.findMany({
          where: { AND: [whereCountsTowardCommission(), scope] },
          select: { createdAt: true },
        })
      ).map((o) => o.createdAt)
    ),
  };
}

/**
 * Commission entries.
 *
 *   GET  /api/finance/commission?period=YYYY-MM   what each person earned
 *   POST /api/finance/commission                  accrue for delivered orders
 *
 * Accrual happens on DELIVERED and is idempotent, so running it twice pays
 * nobody twice. Entries become PAYABLE only when the settlement that covers
 * their order is approved — at the statement's moment if the entry already
 * existed, and otherwise at the payout door, which promotes what is already
 * settled. So the «مستحقة» column is NOT the PAYABLE label: it is what the
 * door would pay, asked of the door. See the comment inside GET.
 */
/** A month as the ledger writes it (`periodOf`): YYYY-MM. */
const PERIOD_SHAPE = /^\d{4}-(0[1-9]|1[0-2])$/;
/** How many entries the LIST carries (newest first). The figures are never computed from it (F-25 · A-071). */
const ENTRIES_SHOWN = 1000;
/** The ledger's own scale — `CommissionEntry.amount` is `Decimal(14, 3)`, the scale `owedTo` rounds to — so sums are whole units. */
const LEDGER_SCALE = 3;
/** One line of «عمولات الشهر»: a person in one currency — the month's figures, or (`otherMonths`) what is owed from other months. */
interface TotalsRow {
  userId: string;
  name: string;
  currencyCode: string;
  otherMonths?: true;
  accrued: number;
  payable: number;
  paid: number;
  reversed: number;
}

/** How many orders one press of «احتساب» puts through a transaction — one press stays one short request. */
const ACCRUE_CEILING = 500;
/** How many waiting orders one press may READ (screened rows included) before it stops — so a store full of orders no rule pays cannot hold the request. */
const ACCRUE_READ_CEILING = 5000;
/** Said when the press stopped at its transaction ceiling with delivered orders still waiting. */
const MORE_TO_ACCRUE_AR = `وقف الاحتساب عند ${ACCRUE_CEILING} طلب بهالضغطة، ولسّا في طلبات مسلَّمة بانتظار الاحتساب: اضغط مرة تانية لتكمّل. عدد «بلا قاعدة» بهالجواب للي انقرا لحد ما وقف بس.`;
/** Said when the press stopped at its reading ceiling: the orders read first are the oldest, so another press reads the same ones — the nightly run reads to the end. */
const MORE_TO_READ_AR = `وقفت القراءة عند ${ACCRUE_READ_CEILING} طلب مسلَّم بهالضغطة ولسّا في غيرهم: الباقي بتوصله مهمة الاحتساب الليلية. عدد «بلا قاعدة» بهالجواب للي انقرا لحد ما وقف بس.`;

const accrueSchema = z.object({
  orderIds: z.array(z.string().uuid()).max(500).optional(),
});

export async function GET(req: Request) {
  try {
    const { companyId, storeId, country } = await requireContext();
    await requirePermission('finance.view');

    const asked = new URL(req.url).searchParams.get('period');
    if (asked !== null && !PERIOD_SHAPE.test(asked)) {
      return NextResponse.json({ error: 'الشهر يُكتب سنة-شهر، مثل 2026-12.' }, { status: 400 });
    }
    const period = asked ?? periodOf(new Date());

    /**
     * ── THE MONTH'S FIGURES ARE EVERY ENTRY OF THE MONTH (F-25 · A-071) ──
     *
     * The totals used to be summed from the list below, which stops at the newest 1000 entries of the whole company: a month with
     * more than that read short for whoever's entries were older, and a person whose payables all fell outside the slice lost the
     * «صرف» button. So the figures come from their own read of the WHOLE month — only the columns they need — and the list alone
     * is cut, and says it is (`entriesCut`, `entriesTotal`).
     */
    const monthRead = db.commissionEntry.findMany({
      where: { companyId, periodMonth: period },
      select: { id: true, userId: true, currencyCode: true, amount: true, status: true, reversedBy: { select: { id: true } } },
    });

    const entriesRead = db.commissionEntry.findMany({
      where: { companyId, periodMonth: period },
      orderBy: { createdAt: 'desc' },
      take: ENTRIES_SHOWN,
      include: { order: { select: { orderNumber: true, merchantRef: true, deliveredAt: true } }, reversedBy: { select: { id: true } } },
    });

    /**
     * ── WHAT THE PAYOUT DOOR WOULD ACTUALLY PAY, asked of the door ──
     *
     * The «مستحقة» column used to be the status string: `status === 'PAYABLE'`
     * and nothing else. But PAYABLE is no longer the whole of what is owed.
     * Since the payout door promotes what is already settled
     * (`PROMOTABLE_BY_PAYOUT` in commission.ts), an entry on a SETTLED order
     * sits at ACCRUED at rest and is turned into money the moment somebody
     * pays it. The payout dialog, the payslip and the performance card all
     * read `owedTo`, which counts both arms — so they said «300 owed, ready
     * to pay» while this screen said «300 محتسبة, 0 مستحقة». One of those two
     * numbers is wrong, and it is this one: the money IS payable.
     *
     * And it was not merely a mislabel. The «صرف» button on this table is
     * drawn on what is owed, so a zero here hid the only way to pay.
     *
     * THE CONDITION IS NOT RESTATED HERE. `PROMOTABLE_BY_PAYOUT` is a Prisma
     * filter — a reversal reached through a relation, an order's
     * `settlementStatus` reached through another — and re-deciding it over
     * in-memory rows would mean a SECOND copy of it in JavaScript, free to
     * drift from the one the door uses by exactly the amount that makes the
     * screen lie again. So the question is put to the database, with the
     * door's own where-clause: the answer is the door's answer because it is
     * the door's filter, evaluated by the same engine, and the `OR` is
     * written as `owedTo` writes it.
     *
     * F-25 · A-070: asked of EVERY month, not only the one on the screen. An entry belongs to the month its order was delivered in
     * and becomes payable when the courier's statement closes — often in the next month. `owedTo` pays it whatever month it carries,
     * so the screen that has the only «صرف» shows it too: the month's own rows below, and what is owed from other months in a row
     * of its own (`otherMonths`), never added to the month's figures.
     */
    const owedRead = db.commissionEntry.findMany({
      where: {
        companyId,
        payoutId: null,
        OR: [{ status: 'PAYABLE', reversedBy: { is: null } }, PROMOTABLE_BY_PAYOUT, PROMOTABLE_PERIOD_ENTRY, DEDUCTION_OF_PAID_SHARE],
      },
      select: { id: true, userId: true, currencyCode: true, amount: true, periodMonth: true },
    });

    // The four reads depend on nothing but the month: asked together.
    const [monthRows, entries, owedRows, fairness] = await Promise.all([
      monthRead,
      entriesRead,
      owedRead,
      fairnessBlocks(companyId, storeId, period),
    ]);
    const payableNow = new Set<string>(owedRows.filter((e) => e.periodMonth === period).map((e) => e.id));

    // Names for everybody either table mentions — the fairness rows come from
    // the ORDERS, so they include people who earned nothing this month and
    // therefore have no ledger entry to be named by.
    const userIds = [
      ...new Set([
        ...monthRows.map((e) => e.userId),
        ...owedRows.map((e) => e.userId),
        ...fairness.confirmed.map((a) => a.userId),
        ...fairness.sourced.map((a) => a.userId),
      ]),
    ];
    const users = userIds.length
      ? await db.user.findMany({ where: { companyId, id: { in: userIds } }, select: { id: true, name: true, role: true } })
      : [];
    const nameOf = new Map(users.map((u) => [u.id, u.name]));

    /**
     * One row per PERSON AND CURRENCY: a rule may carry its own currency (SYP beside a USD store), and two currencies are never
     * added into one figure (F-25 · A-072 · D-18 by its default: the company's table, a line per currency). Summed in whole
     * minor units of the ledger (`Decimal(14, 3)`), never in floats.
     */
    type Units = { accrued: number; payable: number; paid: number; reversed: number };
    const zero = (): Units => ({ accrued: 0, payable: 0, paid: 0, reversed: 0 });
    const units = (amount: unknown) => toMinorUnits(Number(amount), LEDGER_SCALE);
    const monthOf = new Map<string, { userId: string; currencyCode: string; units: Units }>();
    for (const entry of monthRows) {
      const rowKey = `${entry.userId}|${entry.currencyCode}`;
      const row = monthOf.get(rowKey) ?? { userId: entry.userId, currencyCode: entry.currencyCode, units: zero() };
      const amount = units(entry.amount);
      // Owed first, by the door's answer rather than by the label: an ACCRUED
      // entry on a settled order belongs in «مستحقة» because that is what
      // pressing «صرف» would pay. A PAYABLE row the door would refuse — one
      // that somehow already carries a `payoutId` — keeps its old column
      // rather than vanishing from the table.
      if (payableNow.has(entry.id)) row.units.payable += amount;
      else if (entry.status === 'ACCRUED') row.units.accrued += amount;
      // A PAYABLE original that has been REVERSED is not owed (the door does not pay it): it sits with its own negative row, in the reversed column.
      else if (entry.status === 'PAYABLE' && !entry.reversedBy) row.units.payable += amount;
      else if (entry.status === 'PAID') row.units.paid += amount;
      else row.units.reversed += amount;
      monthOf.set(rowKey, row);
    }

    // What the door owes, per person and currency, every month — and the part of it that is not this month's.
    const owedOf = new Map<string, { userId: string; currencyCode: string; all: number; otherMonths: number }>();
    for (const entry of owedRows) {
      const rowKey = `${entry.userId}|${entry.currencyCode}`;
      const row = owedOf.get(rowKey) ?? { userId: entry.userId, currencyCode: entry.currencyCode, all: 0, otherMonths: 0 };
      const amount = units(entry.amount);
      row.all += amount;
      if (entry.periodMonth !== period) row.otherMonths += amount;
      owedOf.set(rowKey, row);
    }

    const money = (n: number) => fromMinorUnits(n, LEDGER_SCALE);
    const nameFor = (userId: string) => nameOf.get(userId) ?? '—';
    // The month's rows, then — right under the same person's — what is owed to her from other months.
    const byPerson = new Map<string, TotalsRow[]>();
    const place = (userId: string, row: TotalsRow) => {
      const rows = byPerson.get(userId);
      if (rows) rows.push(row);
      else byPerson.set(userId, [row]);
    };
    for (const r of monthOf.values()) {
      place(r.userId, {
        userId: r.userId, name: nameFor(r.userId), currencyCode: r.currencyCode,
        accrued: money(r.units.accrued), payable: money(r.units.payable), paid: money(r.units.paid), reversed: money(r.units.reversed),
      });
    }
    for (const r of owedOf.values()) {
      if (r.otherMonths === 0) continue;
      place(r.userId, {
        userId: r.userId, name: nameFor(r.userId), currencyCode: r.currencyCode, otherMonths: true,
        accrued: 0, payable: money(r.otherMonths), paid: 0, reversed: 0,
      });
    }
    // One order whatever order the rows were read in: by name, and inside a person her currencies — the month's, then the other months'.
    const byCurrency = (x: TotalsRow, y: TotalsRow) =>
      Number(!!x.otherMonths) - Number(!!y.otherMonths) || x.currencyCode.localeCompare(y.currencyCode);
    const totals = [...byPerson.entries()]
      .sort(([a], [b]) => nameFor(a).localeCompare(nameFor(b), 'ar') || a.localeCompare(b))
      .flatMap(([, rows]) => rows.sort(byCurrency));
    const owed = [...owedOf.values()].map((r) => ({ userId: r.userId, currencyCode: r.currencyCode, amount: money(r.all) }));

    const named = (rows: typeof fairness.confirmed) =>
      rows.map((a) => ({ ...a, userName: nameOf.get(a.userId) ?? '—' }));

    return NextResponse.json({
      period,
      currencyCode: country.currencyCode,
      totals,
      /** What the payout door would pay each person now, per currency, whatever month the entries carry (`owedTo`'s answer). */
      owed,
      /**
       * The list below stops at the newest ENTRIES_SHOWN of the month; the figures above never do. API only: no screen reads the
       * list today (the commission screen draws `totals` and `owed`), so these two say it to whoever reads the answer.
       */
      entriesTotal: monthRows.length,
      entriesCut: monthRows.length > entries.length,
      entries: entries.map(({ reversedBy: _reversedBy, ...e }) => ({
        ...e,
        amount: Number(e.amount),
        userName: nameOf.get(e.userId) ?? null,
        /**
         * Would the payout door pay this row today? Shipped beside `status`
         * so a reader of this list never has to work it out from the label —
         * which is the mistake the totals above used to make.
         */
        payableNow: payableNow.has(e.id),
      })),
      /**
       * WHETHER THE VOLUME TABLE ABOVE IS FAIR.
       *
       * Every agent compared only against the colleagues who worked the same
       * days, which removes the payday effect without needing to model it.
       * `calendar` says whether the month-phase curve the owner asked for can
       * be fitted yet, and `swaps` names the pairs whose ranking flips once
       * the calendar is controlled for — the evidence for changing how a rule
       * is banded, rather than another opinion about it.
       */
      fairness: {
        confirmed: named(fairness.confirmed),
        sourced: named(fairness.sourced),
        calendar: fairness.calendar,
        swaps: {
          confirmed: rankDisagreements(fairness.confirmed),
          sourced: rankDisagreements(fairness.sourced),
        },
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requirePermission('finance.create');

    const parsed = accrueSchema.safeParse(await req.json().catch(() => ({})));
    const explicitIds = parsed.success ? parsed.data.orderIds : undefined;

    let orders: { id: string }[];
    let more: 'ACCRUE' | 'READ' | null = null;
    const skipped: Record<string, number> = {};
    if (explicitIds && explicitIds.length > 0) {
      // The orders a caller names: read as they always were.
      orders = await db.order.findMany({
        where: { companyId, storeId, shippingStatus: 'DELIVERED', id: { in: explicitIds } },
        select: { id: true },
        take: ACCRUE_CEILING,
      });
    } else {
      // Default: the nightly job's own read (F-07, `awaitingCommission` — the same question, bound, pages and screen, the legacy-import
      // exclusion included), stopped at the ceilings of one press: ACCRUE_READ_CEILING rows read, ACCRUE_CEILING orders through a transaction.
      // Either stop says that more is waiting.
      const tally = newTally();
      orders = [];
      for await (const id of awaitingCommission({ id: storeId, companyId }, tally, { maxRows: ACCRUE_READ_CEILING })) {
        if (orders.length === ACCRUE_CEILING) {
          more = 'ACCRUE';
          break;
        }
        orders.push({ id });
      }
      if (!more && tally.cut) more = 'READ';
      if (tally.noRule > 0) skipped.NO_RULE = tally.noRule;
    }

    let created = 0;
    for (const order of orders) {
      const result = await db.$transaction((tx) =>
        accrueForOrder(tx, { companyId, orderId: order.id, minorUnit: country.minorUnit })
      );
      created += result.created;
      if (result.skipped) skipped[result.skipped] = (skipped[result.skipped] ?? 0) + 1;
    }

    await logAudit({
      companyId, userId: user.id, action: 'COMMISSION_ACCRUED',
      entity: 'CommissionEntry', entityId: 'batch',
      newData: { orders: orders.length, created, skipped, ...(more ? { more: true } : {}) },
    });

    // `more` and `note` are additive: an answer without them is the answer it always was.
    const note = more === 'ACCRUE' ? MORE_TO_ACCRUE_AR : MORE_TO_READ_AR;
    return NextResponse.json({ orders: orders.length, created, skipped, ...(more ? { more: true, note } : {}) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
