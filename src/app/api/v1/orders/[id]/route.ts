import { db } from '@/lib/db';
import { requireSystemToken } from '@/lib/v1/system-token';
import { REPLIES_DOOR, ordersInScope, scopeOf } from '@/lib/v1/landing-country';
import { V1_CODE, V1Fault, requestIdOf, v1ErrorResponse, v1Ok } from '@/lib/v1/door';
import { isoWithOffset } from '@/lib/v1/shape';
import { orderEditable } from '@/lib/order-editable';

/**
 * GET /api/v1/orders/{id} — «where has this got to?»
 *
 * Five fields and no more: the number, the two statuses that move, whether it can still be amended, and when
 * they last moved. The calling system is following up a conversation, not
 * running a dashboard — and a status read is the one call a replies system
 * makes most often, so it stays one row and one query.
 *
 * ── THE TENANT IS THE TOKEN'S, AND THE 404 IS DELIBERATE ──
 *
 * `companyId` is in the WHERE, from the token. An id belonging to another
 * company answers 404 and not 403: 403 would confirm that the id exists
 * somewhere, which is an existence oracle over every order in the product
 * for anyone holding any valid key.
 *
 * ── AND NOTHING ABOUT THE CUSTOMER IS IN IT ──
 *
 * No name, no phone, no address, no total. A status endpoint that carried
 * the customer would put contact details into every poll of a loop the
 * seller set to run every minute.
 */

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const requestId = requestIdOf(req);
  try {
    const caller = await requireSystemToken(req, 'orders.read', REPLIES_DOOR);
    const { id } = await params;

    const order = await db.order.findFirst({
      where: { id, companyId: caller.companyId, ...ordersInScope(scopeOf(caller)) },
      select: {
        id: true,
        orderNumber: true,
        confirmationStatus: true,
        shippingStatus: true,
        shippingBatchId: true,
        trackingNumber: true,
        labelPrintedAt: true,
        updatedAt: true,
        store: { select: { country: { select: { timezone: true } } } },
      },
    });
    if (!order) {
      throw new V1Fault(404, V1_CODE.NOT_FOUND, 'No such order');
    }

    return v1Ok(requestId, {
      order_id: order.id,
      order_number: order.orderNumber,
      status: order.confirmationStatus,
      shipping_status: order.shippingStatus,
      // Whether the replies system may still amend or cancel it — the one answer the landing chat asks too (`order-editable.ts`), so
      // the customer is told the truth without an attempt. A state, not a permission: whose order it is, is the write's own question.
      editable: orderEditable(order),
      // With the offset, in the zone the order happened in — «ISO 8601
      // بإزاحة المنطقة». A bare `Z` reads three hours early to anybody in
      // Amman putting two logs side by side.
      updated_at: isoWithOffset(order.updatedAt, order.store?.country?.timezone ?? 'UTC'),
    });
  } catch (error) {
    return v1ErrorResponse(requestId, error);
  }
}
