import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { DEDUCTION_OF_PAID_SHARE, PROMOTABLE_BY_PAYOUT, PROMOTABLE_PERIOD_ENTRY, accrueForOrder, periodOf } from '@/lib/commission';
import { awaitingCommission, newTally } from '@/lib/commission-candidates';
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

    const period = new URL(req.url).searchParams.get('period') ?? periodOf(new Date());

    const entries = await db.commissionEntry.findMany({
      where: { companyId, periodMonth: period },
      orderBy: { createdAt: 'desc' },
      take: 1000,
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
     * drawn on `payable > 0`, so a zero here hid the only way to pay.
     *
     * THE CONDITION IS NOT RESTATED HERE. `PROMOTABLE_BY_PAYOUT` is a Prisma
     * filter — a reversal reached through a relation, an order's
     * `settlementStatus` reached through another — and re-deciding it over
     * in-memory rows would mean a SECOND copy of it in JavaScript, free to
     * drift from the one the door uses by exactly the amount that makes the
     * screen lie again. So the question is put to the database, with the
     * door's own where-clause, over the very rows this screen is about: the
     * answer is the door's answer because it is the door's filter, evaluated
     * by the same engine, and the `OR` is written as `owedTo` writes it.
     *
     * This is also why the big query above needs no extra `select`: nothing
     * here reads `payoutId`, `reversedBy` or the order's `settlementStatus`
     * off a row, so no omitted field can silently become `undefined` and
     * bucket somebody's money into the wrong column.
     */
    const payableNow = new Set<string>(
      entries.length === 0
        ? []
        : (
            await db.commissionEntry.findMany({
              where: {
                companyId,
                id: { in: entries.map((e) => e.id) },
                payoutId: null,
                OR: [{ status: 'PAYABLE', reversedBy: { is: null } }, PROMOTABLE_BY_PAYOUT, PROMOTABLE_PERIOD_ENTRY, DEDUCTION_OF_PAID_SHARE],
              },
              select: { id: true },
            })
          ).map((e) => e.id)
    );

    const fairness = await fairnessBlocks(companyId, storeId, period);

    // Names for everybody either table mentions — the fairness rows come from
    // the ORDERS, so they include people who earned nothing this month and
    // therefore have no ledger entry to be named by.
    const userIds = [
      ...new Set([
        ...entries.map((e) => e.userId),
        ...fairness.confirmed.map((a) => a.userId),
        ...fairness.sourced.map((a) => a.userId),
      ]),
    ];
    const users = userIds.length
      ? await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, role: true } })
      : [];
    const nameOf = new Map(users.map((u) => [u.id, u.name]));

    // One row per PERSON AND CURRENCY: a rule may carry its own currency (SYP beside a USD store), and two currencies are never added into one figure.
    const byUser = new Map<string, { userId: string; name: string; currencyCode: string; accrued: number; payable: number; paid: number; reversed: number }>();
    for (const entry of entries) {
      const rowKey = `${entry.userId}|${entry.currencyCode}`;
      const row = byUser.get(rowKey) ?? {
        userId: entry.userId,
        name: nameOf.get(entry.userId) ?? '—',
        currencyCode: entry.currencyCode,
        accrued: 0, payable: 0, paid: 0, reversed: 0,
      };
      const amount = Number(entry.amount);
      // Owed first, by the door's answer rather than by the label: an ACCRUED
      // entry on a settled order belongs in «مستحقة» because that is what
      // pressing «صرف» would pay. A PAYABLE row the door would refuse — one
      // that somehow already carries a `payoutId` — keeps its old column
      // rather than vanishing from the table.
      if (payableNow.has(entry.id)) row.payable += amount;
      else if (entry.status === 'ACCRUED') row.accrued += amount;
      // A PAYABLE original that has been REVERSED is not owed (the door does not pay it): it sits with its own negative row, in the reversed column.
      else if (entry.status === 'PAYABLE' && !entry.reversedBy) row.payable += amount;
      else if (entry.status === 'PAID') row.paid += amount;
      else row.reversed += amount;
      byUser.set(rowKey, row);
    }

    const named = (rows: typeof fairness.confirmed) =>
      rows.map((a) => ({ ...a, userName: nameOf.get(a.userId) ?? '—' }));

    return NextResponse.json({
      period,
      currencyCode: country.currencyCode,
      totals: [...byUser.values()],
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
