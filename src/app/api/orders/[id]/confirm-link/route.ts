import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { ORDER_ACCESS_STATUS, assertOrderReadable } from '@/lib/rbac';
import { ORDER_WORK_DOOR } from '@/lib/order-work-door';
import { apiErrorResponse } from '@/lib/api-error';
import { can } from '@/lib/authorization';
import { ORDER_NOT_FOUND } from '@/lib/order-refusals';
import { ruleFor } from '@/lib/phone-rules';
import { linkFacts, loadLinkOrder, stageOf } from '@/lib/confirm-link';
import { ConfirmLinkUnavailable, confirmLinkPath, confirmLinkToken } from '@/lib/confirm-link-token';

/**
 * GET /api/orders/[id]/confirm-link — «رابط التأكيد» for the agent's screen (2/12).
 *
 * Two things, for two readers:
 *
 *   · `answer` — what the customer tapped on the order's page (`confirm-link.ts`), with his «بدي عدّل» words, and when his
 *     number last proved itself working. For whoever may open the order: the order screen shows it.
 *   · `link` — the signed path, the message's figures and the customer's number, so her screen builds the message and opens
 *     HER OWN WhatsApp on it (`confirm-link-message.ts`). Only for whoever may log a contact (`orders.contact_log` — sending
 *     the customer a message is a contact), and only while the order can still be answered. Null otherwise.
 *
 * Nothing is sent and nothing is written here: the link is derived (`confirm-link-token.ts`), and the line in the contact
 * log is written by her press, through the contact door every other WhatsApp press uses. A PATH, never an absolute URL —
 * the screen puts its own origin in front of it, as the rating link's screen does.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId } = await requireContext();

    const access = await assertOrderReadable(id, user, { companyId, storeId }, ORDER_WORK_DOOR);
    if (!access.allowed) {
      return NextResponse.json({ error: ORDER_NOT_FOUND, errorAr: ORDER_NOT_FOUND }, { status: ORDER_ACCESS_STATUS[access.reason] });
    }

    const o = await loadLinkOrder(id);
    if (!o || o.companyId !== companyId) {
      return NextResponse.json({ error: ORDER_NOT_FOUND, errorAr: ORDER_NOT_FOUND }, { status: 404 });
    }

    const answer = o.confirmLinkAnswer
      ? { kind: o.confirmLinkAnswer, at: o.confirmLinkAnsweredAt?.toISOString() ?? null, note: o.confirmLinkNote }
      : null;
    const stage = stageOf(o);

    let link: Record<string, unknown> | null = null;
    let unavailable = false;
    if (can(user, 'orders.contact_log') && stage !== 'CLOSED' && !o.confirmLinkAnswer) {
      try {
        const { token, expiresAt } = confirmLinkToken(o.id);
        const who = await db.order.findFirst({
          where: { id: o.id, companyId },
          select: { customer: { select: { rawPhone: true, phone: true } }, country: { select: { code: true } } },
        });
        link = {
          path: confirmLinkPath(token),
          expiresAt: expiresAt.toISOString(),
          facts: linkFacts(o),
          phone: who?.customer.rawPhone || who?.customer.phone || null,
          dialCode: ruleFor(who?.country?.code ?? null)?.dialCode ?? null,
        };
      } catch (e) {
        if (!(e instanceof ConfirmLinkUnavailable)) throw e;
        unavailable = true;
      }
    }

    return NextResponse.json({
      stage,
      answer,
      phoneWorkingAt: o.customer?.phoneWorkingAt?.toISOString() ?? null,
      link,
      ...(unavailable ? { unavailableAr: 'رابط التأكيد مش متاح — مفتاح التشفير (APP_ENCRYPTION_KEY) مش مضبوط على السيرفر.' } : {}),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
