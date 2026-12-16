import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { ORDER_ACCESS_STATUS, assertOrderAccess, assertOrderReadable } from '@/lib/rbac';
import { DELIVERY_ATTEMPT_RESULTS, type DeliveryAttemptResult } from '@/lib/shipping-workflow';
import { logAudit } from '@/lib/audit';
import { can, authorize } from '@/lib/authorization';
import { appendDeliveryAttempt } from '@/lib/delivery-attempts';
import { courierScope } from '@/lib/couriers/scope';
import { ORDER_NOT_FOUND } from '@/lib/order-refusals';

/**
 * GET  /api/orders/[id]/delivery-attempts — chronological attempt history
 * POST /api/orders/[id]/delivery-attempts — record one attempt (append-only)
 *
 * Server derives: companyId, attemptNumber, createdAt, actor.
 * Client can NEVER forge attemptNumber/employeeId/timestamps.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId } = await requireContext();
    const access = await assertOrderReadable(id, user, { companyId, storeId }, 'orders.view');
    if (!access.allowed) {
      return NextResponse.json({ error: 'Order not found', errorAr: ORDER_NOT_FOUND }, { status: ORDER_ACCESS_STATUS[access.reason] });
    }

    const attempts = await db.deliveryAttempt.findMany({
      where: { orderId: id, companyId },
      orderBy: { attemptNumber: 'asc' },
      include: {
        agent: { select: { id: true, name: true } },
        provider: { select: { id: true, name: true, code: true } },
      },
    });

    return NextResponse.json({ attempts, total: attempts.length });
  } catch (error: any) {
    return NextResponse.json({ error: 'حدث خطأ داخلي' }, { status: 400 });
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId } = await requireContext();

    const access = await assertOrderAccess(id, user, { companyId, storeId }, 'orders.view');
    if (!access.allowed) {
      return NextResponse.json({ error: 'Order not found or not assigned to you', errorAr: ORDER_NOT_FOUND }, { status: ORDER_ACCESS_STATUS[access.reason] });
    }
    const order = access.order;

    // Shipping authority — scope evaluated against the loaded order
    if (!authorize(user, 'orders.change_status', order).allowed) {
      return NextResponse.json({ error: 'Forbidden: cannot record delivery attempts', errorAr: 'لا تملك صلاحية تسجيل محاولات التوصيل.' }, { status: 403 });
    }

    const body = await req.json();
    const { result, failureReason, note, deliveryProviderId } = body as {
      result?: string; failureReason?: string; note?: string; deliveryProviderId?: string;
    };

    if (!result || !(DELIVERY_ATTEMPT_RESULTS as readonly string[]).includes(result)) {
      return NextResponse.json({ error: 'Invalid delivery attempt result', errorAr: 'نتيجة محاولة التوصيل غير معروفة. اختر واحدة من القائمة.' }, { status: 400 });
    }
    if (result === 'FAILED' && (!failureReason || failureReason.length > 60)) {
      return NextResponse.json({ error: 'A failure reason is required for failed attempts', errorAr: 'محاولة فاشلة تحتاج سبباً — هو ما يُقرأ حين يُسأل عن الطرد.' }, { status: 400 });
    }

    let providerId: string | null = order.deliveryProviderId;
    if (deliveryProviderId !== undefined) {
      if (deliveryProviderId && deliveryProviderId === order.deliveryProviderId) {
        // F-12 · A-126: the order's own courier — the one carrying the parcel — is recorded as it is, even when it is no
        // longer this store's or was switched off after it took the parcel: an old or imported order keeps its courier.
        providerId = order.deliveryProviderId;
      } else if (deliveryProviderId) {
        // Any OTHER courier is one of this store's, switched on (`couriers/scope.ts`).
        const p = await db.deliveryProvider.findFirst({ where: { id: deliveryProviderId, ...courierScope(companyId, storeId), isActive: true } });
        if (!p) return NextResponse.json({ error: 'Provider not found in this store', errorAr: 'شركة الشحن هاي مش من شركات هالمتجر، أو موقوفة.' }, { status: 404 });
        providerId = p.id;
      } else {
        providerId = null;
      }
    }

    const created = await appendDeliveryAttempt(db, {
      orderId: id,
      companyId,
      result: result as DeliveryAttemptResult,
      failureReason: result === 'FAILED' ? failureReason!.trim() : null,
      note,
      deliveryProviderId: providerId,
      userId: user.id,
    });
    const attemptNumber = created.attemptNumber;
    const attempt = await db.deliveryAttempt.findUniqueOrThrow({
      where: { id: created.id },
      include: {
        agent: { select: { id: true, name: true } },
        provider: { select: { id: true, name: true, code: true } },
      },
    });

    await db.orderActivity.create({
      data: {
        companyId, orderId: id, userId: user.id, action: 'DELIVERY_ATTEMPT',
        metadata: JSON.stringify({
          attemptNumber, result, failureReason, by: user.name,
          provider: attempt.provider?.name ?? null,
        }),
      },
    });
    await logAudit({
      companyId, userId: user.id, action: 'DELIVERY_ATTEMPT_RECORDED',
      entity: 'Order', entityId: id,
      newData: { attemptNumber, result, failureReason },
    });

    return NextResponse.json({ success: true, attempt });
  } catch (error: any) {
    return NextResponse.json({ error: 'حدث خطأ داخلي' }, { status: 400 });
  }
}
