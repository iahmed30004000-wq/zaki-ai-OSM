import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { listRowsWhere } from '@/lib/winback-private-list';
import { listPolicyFor } from '@/lib/confirmation-center/rules-engine/list-policy';
import { readWinbackPrices, priceOf } from '@/lib/winback-prices';
import { noteCustomersHandedOut } from '@/lib/pii-alert';
import { winbackPolicy } from '@/lib/winback-policy';
import { hasWinbackTerms } from '@/lib/winback-offers';

/**
 * GET /api/confirmation/winback/list — «قايمة الاسترجاع تبعي»: HER private win-back list (`winback-private-list.ts`).
 *
 * The orders handed to her by «وزّع على الموظفات», still open: the order, the product, the option it stands at (1 or 3 pieces) and the
 * two prices, the cancelled order's own quantity (information only), and the day it leaves her list if nobody touches it. She works
 * each order through the doors she works any order she holds through — the order opens where it is listed. Since 26/11 (the owner)
 * each card carries four presses — «اتصال», «تأكيد», «إلغاء نهائي», «واتساب» — so the row also answers the customer's number (for the
 * dialler, counted by `noteCustomersHandedOut`) and its attempts (the reject reasons that need a word with him).
 *
 * Who: `confirmation.work` (her own list). A manager (`orders.assign`) may read an agent's list with `?agentId=`.
 */
export async function GET(req: Request) {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requirePermission('confirmation.work');
    if (!storeId) return NextResponse.json({ error: 'اختار متجر.', errorAr: 'اختار متجر.', code: 'STORE_REQUIRED' }, { status: 400 });
    const asked = new URL(req.url).searchParams.get('agentId');
    const agentId = asked && asked !== user.id ? (can(user, 'orders.assign') ? asked : null) : user.id;
    if (!agentId) return NextResponse.json({ error: 'قايمة موظفة تانية للمدير بس.', errorAr: 'قايمة موظفة تانية للمدير بس.', code: 'NOT_YOURS' }, { status: 403 });

    // P3: the days a hand-out stays are the owner's rule («سياسة قوايم الاسترجاع»), default 3.
    const { expireDays } = await listPolicyFor(companyId, storeId, new Date(), country.timezone);
    const [rows, prices] = await Promise.all([
      db.order.findMany({
        where: listRowsWhere({ companyId, storeId }, agentId),
        orderBy: [{ winbackListAt: 'asc' }, { id: 'asc' }],
        take: 500,
        select: {
          id: true,
          orderNumber: true,
          productId: true,
          productNameSnapshot: true,
          quantity: true,
          totalAmount: true,
          currency: true,
          confirmationStatus: true,
          winbackListAt: true,
          winbackTerms: true,
          version: true,
          customer: { select: { rawPhone: true } },
          _count: { select: { contactAttempts: true } },
          replaces: { select: { orderNumber: true, quantity: true, freeQuantity: true, items: { select: { quantity: true, freeQuantity: true } } } },
        },
      }),
      readWinbackPrices(companyId),
    ]);
    // The customer's number, for «اتصال» on her own list (the owner, 26/11) — counted against her like every list that hands one out.
    await noteCustomersHandedOut({ companyId, storeId, user, where: 'قايمة الاسترجاع', rows: rows.map((o) => ({ phone: o.customer?.rawPhone ?? '' })) });
    // A row made under the store's new win-back rules, while they act, is worked on «كرت طلب الاسترجاع»: its offers, never the 1/3 switch.
    // Asked only when such a row is on the list.
    const newRules = rows.some((o) => hasWinbackTerms(o)) ? await winbackPolicy(db, companyId, storeId) : null;
    return NextResponse.json({
      listDays: expireDays,
      rows: rows.map((o) => {
        const src = o.replaces;
        const oldPieces = src ? (src.items.length ? src.items.reduce((n, l) => n + l.quantity + (l.freeQuantity ?? 0), 0) : (src.quantity ?? 0) + (src.freeQuantity ?? 0)) : null;
        const entry = prices[o.productId];
        return {
          id: o.id,
          orderNumber: o.orderNumber,
          product: o.productNameSnapshot,
          pieces: o.quantity,
          total: o.totalAmount,
          currency: o.currency,
          status: o.confirmationStatus,
          // the confirmation door's optimistic lock — «تأكيد» and «إلغاء نهائي» send it back as `expectedVersion`
          version: o.version,
          phone: o.customer?.rawPhone ?? null,
          attempts: o._count.contactAttempts,
          touched: o._count.contactAttempts > 0 || o.confirmationStatus !== 'NEW',
          oldOrderNumber: src?.orderNumber ?? null,
          oldPieces,
          options: entry && entry.currency === o.currency && !(newRules && hasWinbackTerms(o)) ? { one: priceOf(entry, 1), three: priceOf(entry, 3) } : null,
          leavesAt: o.winbackListAt ? new Date(o.winbackListAt.getTime() + expireDays * 86_400_000).toISOString() : null,
          ...(newRules && hasWinbackTerms(o) ? { offersCard: true } : {}),
        };
      }),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
