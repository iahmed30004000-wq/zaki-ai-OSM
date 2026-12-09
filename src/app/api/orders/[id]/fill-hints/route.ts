import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { ORDER_ACCESS_STATUS, assertOrderReadable } from '@/lib/rbac';
import { ORDER_WORK_DOOR } from '@/lib/order-work-door';
import { apiErrorResponse } from '@/lib/api-error';
import { areaSuggestions, NO_AREA_BY_THAT_NAME_AR, PICK_GOVERNORATE_FIRST_AR } from '@/lib/delivery-area';
import { areaListForStore } from '@/lib/store-confirm-settings';
import { noteCustomersHandedOut } from '@/lib/pii-alert';

/**
 * GET /api/orders/[id]/fill-hints — WHAT A GIRL IS OFFERED UNDER THE «المنطقة» AND «العنوان» BOXES OF A CARD (card v2, Part 5). Reads only; the order window's own read rule.
 *
 *   ?kind=area&q=<text> → { rows: [{ name, ref }], notice }  — after 2 characters, at most 8 rows. Syria: Basha's cities and villages under the order's governorate. Jordan: the store's
 *                         list when it has one, else the areas this store's earlier orders used in the same governorate (most used first). `notice` says «اختاري المحافظة أول» when the
 *                         order has no governorate, and «ما في منطقة بهالاسم عند شركة الشحن» when a list does not hold what she typed.
 *   ?kind=address       → { suggestion: { orderNumber, address } | null } — the address of the latest DELIVERED order of the same customer (same phone) in the same store, this order excluded.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId } = await requireContext();
    const access = await assertOrderReadable(id, user, { companyId, storeId }, ORDER_WORK_DOOR);
    if (!access.allowed) return NextResponse.json({ error: 'الطلب غير موجود أو ليس بين يديك' }, { status: ORDER_ACCESS_STATUS[access.reason] });

    const url = new URL(req.url);
    const kind = url.searchParams.get('kind');
    const order = await db.order.findFirst({
      where: { id, companyId },
      select: { id: true, storeId: true, countryId: true, regionId: true, customer: { select: { phone: true } }, region: { select: { name: true } } },
    });
    if (!order) return NextResponse.json({ error: 'الطلب غير موجود' }, { status: 404 });
    const orderStore = order.storeId ?? storeId;

    if (kind === 'address') {
      const prior = await db.order.findFirst({
        where: {
          companyId,
          storeId: orderStore,
          id: { not: order.id },
          shippingStatus: 'DELIVERED',
          customer: { phone: order.customer.phone },
          deliveryAddress: { not: null },
        },
        orderBy: { createdAt: 'desc' },
        select: { orderNumber: true, deliveryAddress: true },
      });
      const address = prior?.deliveryAddress?.trim();
      // An address leaves the building: it counts toward this person's tally like any list that hands one out.
      if (prior && address) await noteCustomersHandedOut({ companyId, storeId, user, where: 'تعبئة العنوان', rows: [{ phone: order.customer.phone }] });
      return NextResponse.json({ suggestion: prior && address ? { orderNumber: prior.orderNumber, address } : null });
    }

    if (kind === 'area') {
      const country = order.countryId ? await db.country.findUnique({ where: { id: order.countryId }, select: { code: true } }) : null;
      const used = order.regionId
        ? await db.order.groupBy({
            by: ['deliveryArea'],
            where: { companyId, storeId: orderStore, regionId: order.regionId, deliveryArea: { not: null } },
            _count: { _all: true },
            orderBy: { _count: { deliveryArea: 'desc' } },
            take: 200,
          })
        : [];
      const result = areaSuggestions(
        {
          countryCode: country?.code ?? '',
          governorate: order.region?.name ?? null,
          storeList: await areaListForStore(companyId, orderStore),
          used: used.map((u) => u.deliveryArea).filter((a): a is string => !!a),
        },
        url.searchParams.get('q') ?? ''
      );
      return NextResponse.json({
        rows: result.rows,
        notice: result.notice,
        noticeAr: result.notice === 'PICK_GOVERNORATE' ? PICK_GOVERNORATE_FIRST_AR : result.notice === 'NO_MATCH' ? NO_AREA_BY_THAT_NAME_AR : null,
      });
    }

    return NextResponse.json({ error: 'نوع الاقتراح غير معروف', errorAr: 'نوع الاقتراح غير معروف' }, { status: 400 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
