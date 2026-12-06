import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { OPEN_CONFIRMATION, readReturnsMode } from '@/lib/confirmation-queue';
import { heldFor } from '@/lib/order-reservation';
import { confirmationRuleOnce } from '@/lib/confirmation-rule-settings';
import { readGameNumbers } from '@/lib/game-numbers-store';
import { basketFilter, isBasketKey, narrowing } from '@/lib/queue-baskets';
import { readPage } from '@/lib/numeric-input';

/**
 * GET /api/confirmation/queue/orders?basket=&page=&q=&status=
 *
 * THE SUPERVISOR'S ONE BASKET, ONE PAGE (P6, the queue screen). The queue door (`/api/confirmation/queue`) says the numbers and no longer
 * sends rows; the screen opens a basket and asks for it here. The page size is the owner's (`queuePageSize` in «أرقام اللعبة», 25 by
 * default) and NOT a parameter: a client cannot ask for a hundred rows at once. The rows are the same columns the list always had.
 * Read only. `confirmation.supervise` alone — an agent has no list.
 */
export async function GET(request: Request) {
  try {
    const { companyId, storeId, country } = await requireContext();
    await requirePermission('confirmation.supervise');

    const url = new URL(request.url);
    const basket = url.searchParams.get('basket');
    if (!isBasketKey(basket)) return NextResponse.json({ error: 'سلة غير معروفة' }, { status: 400 });
    const status = url.searchParams.get('status');
    if (status && !OPEN_CONFIRMATION.includes(status)) return NextResponse.json({ error: 'حالة غير معروفة' }, { status: 400 });

    const scope = { companyId, storeId };
    const now = new Date();
    const rule = confirmationRuleOnce(db, companyId, now.getTime());
    const returns = await readReturnsMode(db, companyId, {
      now,
      calendar: () => ({
        workHoursStart: country.workHoursStart,
        workHoursEnd: country.workHoursEnd,
        weekendDays: country.weekendDays,
        timezone: country.timezone,
      }),
      rule,
    });
    const filter = await basketFilter(db, scope, now, returns, basket);
    if (!filter) return NextResponse.json({ error: 'هالسلة مش موجودة بالوضع الحالي' }, { status: 400 });

    const { queuePageSize: pageSize } = await readGameNumbers(db, companyId, now.getTime());
    const where = { AND: [filter, narrowing(url.searchParams.get('q'), status)] };
    const total = await db.order.count({ where });
    // «A request past the end is answered with the last page» (`usePagedList`): the server's word is the page.
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(readPage(url.searchParams), totalPages);
    const rows = await db.order.findMany({
      where,
      orderBy: [{ postponedUntil: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true, orderNumber: true, createdAt: true,
        confirmationStatus: true, postponedUntil: true, postponeCount: true,
        customer: { select: { fullName: true, city: true } },
        claimedById: true, assignedToId: true, assignedAt: true,
        assignee: { select: { id: true, name: true, status: true } },
        _count: { select: { claimHistory: true } },
      },
    });

    return NextResponse.json({
      basket,
      pagination: { total, page, limit: pageSize, totalPages },
      rows: rows.map(({ assignee, claimedById, assignedToId, assignedAt, _count, ...row }) => ({
        ...row,
        reservedFor: heldFor(
          { claimedById, confirmationStatus: row.confirmationStatus, assignedToId, assignedAt, assignee, everClaimed: _count.claimHistory > 0 },
          now
        ),
      })),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
