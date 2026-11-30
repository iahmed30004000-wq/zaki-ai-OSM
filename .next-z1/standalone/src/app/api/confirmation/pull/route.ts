import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { requireContext } from '@/lib/geo-context';
import { noteCustomersHandedOut } from '@/lib/pii-alert';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { pullNextOrder } from '@/lib/confirmation-queue';
import { routingWhereForPuller } from '@/lib/routing-staff';
import { centerPickFor } from '@/lib/confirmation-center/center-pull';
import { reserveReturningCustomers } from '@/lib/reserve-returning-customers';
import { sweepIntakeForPull } from '@/lib/intake-filter';
import { db } from '@/lib/db';
import { logDeskRefusal } from '@/lib/desk-refusals';

/**
 * THE PULL RAN OUT OF TIME — SAY SO, AND SAY PRESS AGAIN (RV711).
 *
 * P2028 is Prisma's «transaction API error»: no connection within `maxWait`, or the pull's transaction still running at its
 * `timeout` (`PULL_TRANSACTION_OPTIONS`) — on a busy morning, waiting behind colleagues pulling the same customer. Nothing was
 * written (the transaction is rolled back), so pressing again is safe. Without this it fell to the shared mapper's 500
 * «حدث خطأ داخلي … أبلغ مدير النظام» for a condition that clears by itself.
 */
const QUEUE_BUSY_MESSAGE = 'الطابور مشغول لحظة — اضغط «اسحب» مرة تانية';

function ranOutOfTime(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2028';
}

/**
 * POST /api/confirmation/pull — take the next order.
 *
 * Requires confirmation.pull, which moderators never hold: pulling orders is
 * not the moderator's job. Refusals are explicit (untouched order, caps,
 * a pace over `PULL_PACE`, empty queue) so the screen can say why instead of showing a dead button. Every one of them is
 * a 409 with its code and its sentence — only the empty queue is a 404 — and the screen says the sentence as it came.
 */
export async function POST() {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requirePermission('confirmation.pull');

    // A returning customer's order that has just arrived is held for the agent who worked him last BEFORE the pick — best-effort:
    // if the hold cannot be written the order is simply the shared queue's, as it was before holds existed.
    await reserveReturningCustomers({ companyId, storeId }, new Date(), { timezone: country?.timezone }).catch(() => 0);

    // «فلتر الاستقبال» (step C1): flag a repeat or an oddly-shaped number on what has just arrived — the same best-effort, the same place; off for a company that did not turn it on.
    await sweepIntakeForPull({ companyId, storeId, countryCode: country.code }).catch(() => 0);

    const cal = {
      workHoursStart: country.workHoursStart,
      workHoursEnd: country.workHoursEnd,
      weekendDays: country.weekendDays,
      timezone: country.timezone,
    };
    const now = new Date();
    // «هالطلبات بس لهالموظفات» (request Q5b): who may take which order, asked HERE (server only: it reads people and their grants) and handed to the pull.
    // null — no routing rule in force, every one names her, or a read failed — and the pull is today's.
    const routing = await routingWhereForPuller({ scope: { companyId, storeId }, userId: user.id, cal, now });
    // The store's own pull order and forced hours (the centre). null — nothing saved for this store, or a read failed — and the pull is today's.
    const center = await centerPickFor({ companyId, storeId, userId: user.id, country: cal, now });
    const result = await pullNextOrder({ companyId, storeId }, { id: user.id, role: user.role }, cal, now, { ...(routing ? { routing } : {}), ...(center ? { center } : {}) });

    if (!result.ok) {
      const refusal = result.refusal;
      // «سجل الرفض»: one row for a rule that caught her (an empty queue is not one) — after the pull's transaction, never on its success path.
      await logDeskRefusal({
        companyId, storeId, userId: user.id, door: 'pull', code: refusal?.code,
        orderId: refusal && (refusal.code === 'UNTOUCHED_ORDER' || refusal.code === 'WORK_FIRST') ? refusal.orderId : null,
      });
      return NextResponse.json(
        {
          error: refusal?.message,
          code: refusal?.code,
          autoReleased: result.released,
          // A refusal that is about an order names it, as the claim-by-id door does for `UNTOUCHED_ORDER` — so a screen that
          // reaches it on a stale tab (a pull pressed before she learned she owes calls: «الشغل أول») can open that order.
          ...(refusal && (refusal.code === 'UNTOUCHED_ORDER' || refusal.code === 'WORK_FIRST')
            ? { orderId: refusal.orderId, orderNumber: refusal.orderNumber }
            : {}),
          ...(refusal?.code === 'WORK_FIRST' ? { count: refusal.count } : {}),
        },
        { status: refusal?.code === 'QUEUE_EMPTY' ? 404 : 409 }
      );
    }

    const order = await db.order.findUnique({
      where: { id: result.orderId },
      select: {
        id: true, orderNumber: true, merchantRef: true, totalAmount: true, currency: true,
        confirmationStatus: true, createdAt: true,
        // The street THIS order goes to — see the same select in `mine`.
        deliveryAddress: true,
        customer: { select: { id: true, fullName: true, phone: true, rawPhone: true, city: true, address: true } },
        items: { select: { id: true, productName: true, quantity: true, freeQuantity: true, lineTotal: true, variantSummary: true } },
        // The customer's own additions after the order — see the same select in `mine`.
        addOns: { select: { id: true, productName: true, quantity: true, total: true } },
      },
    });

    // Pulling is the by-one path through the whole queue, so it counts
    // toward the same tally as the lists.
    await noteCustomersHandedOut({
      companyId, storeId, user, where: 'سحب طلب للتأكيد', rows: order ? [order] : [],
    });

    return NextResponse.json({ order, autoReleased: result.released }, { status: 201 });
  } catch (error) {
    if (ranOutOfTime(error)) {
      // 503 + Retry-After: refused for now, not for good — the same press a second later is the answer.
      // Still one line in the server log, so a morning of busy pulls (or a starved pool) is seen, not swallowed.
      console.warn('[confirmation/pull] QUEUE_BUSY (P2028):', error instanceof Error ? error.message : error);
      return NextResponse.json(
        { error: QUEUE_BUSY_MESSAGE, errorAr: QUEUE_BUSY_MESSAGE, code: 'QUEUE_BUSY' },
        { status: 503, headers: { 'Retry-After': '1' } }
      );
    }
    return apiErrorResponse(error);
  }
}
