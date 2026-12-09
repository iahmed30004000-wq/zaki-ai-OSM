import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { apiErrorResponse } from '@/lib/api-error';
import { can } from '@/lib/authorization';
import { logAudit } from '@/lib/audit';
import { peekRateLimit, rateLimit } from '@/lib/rate-limit';
import { ORDER_ACCESS_STATUS, assertOrderAccess } from '@/lib/rbac';
import { ORDER_WORK_DOOR } from '@/lib/order-work-door';
import { ORDER_NOT_FOUND } from '@/lib/order-refusals';
import { mustHoldToWork, NOT_HELD_MESSAGE, orderReleasedByHerOwnPress } from '@/lib/confirmation-queue';
import { ruleFor } from '@/lib/phone-rules';
import { waNumber } from '@/lib/message-templates';
import { getAccessToken, getPhoneNumberId } from '@/lib/whatsapp/config';
import { effectiveStatus, getActiveConnection } from '@/lib/whatsapp/connection';
import { sendTemplateMessage } from '@/lib/whatsapp/cloud-api';
import { afterNoAnswer, needsOrderDetails, routeFor, templateBodyValues, templateOrderFacts } from '@/lib/whatsapp/after-no-answer';
import { COUNTRY_NOT_SERVED_AR, COUNTRY_NOT_SERVED_CODE, companyCountries, servesDialCode } from '@/lib/whatsapp/company-countries';

/**
 * POST /api/confirmation/whatsapp-template — «ابعت من رقم الشركة» on the call sheet, after a call nobody answered.
 *
 * Body `{ orderId }` and nothing else: the number, the template, the words in it and the company's credentials are all the
 * server's. The token never leaves this process.
 *
 * ── EVERY REFUSAL SAYS «USE YOUR OWN WHATSAPP» ──
 *
 * A refusal answers `{ fallback: true, error }`: the country is on the agent's WhatsApp, the number is not connected, no
 * template is named, the customer's number has no country, Meta said no. The sheet then shows the reason in one line and the
 * agent's own WhatsApp button under it, so a press never ends in nothing.
 *
 * ── THE ORDER SHE JUST LET GO ──
 *
 * With «جدول المحاولات» on (`cadenceSince` — the plan's own switch, NOT the older «الطلب يرجع للطابور فوراً» mode) her counted «لا يرد» sends the
 * order back to the queue in the same press, and the sheet offers this button AFTER the press landed. So an order she no longer holds is accepted here — but only
 * when her own press released it in the last two minutes (`orderReleasedByHerOwnPress`), nobody has taken it since, and it is
 * still open at the desk. Every other unheld order is refused exactly as before; the audit row says `afterHerOwnPress`.
 * A company on the older returns mode with the plan OFF keeps today's refusal word for word (403 NOT_HELD / 404) — RV1651 stays open for it (the planner, answer 14).
 *
 * ── WHAT IT TOUCHES ──
 *
 * A message on the WhatsApp conversation for that number (found or opened on the active connection, keyed the way inbound
 * keys it), and one line in the order's contact log: WHATSAPP · MESSAGE_SENT — the line the agent's own WhatsApp button
 * writes. It is not an outcome: it is not a no-answer, the 1/2/3 close does not read it, and the order's state, owner and
 * dates are not written here at all.
 */

const refuse = (status: number, error: string, code: string) =>
  NextResponse.json({ fallback: true, error, errorAr: error, code }, { status });

/** The four fields the rest of this door reads: the full row when she holds the order, the exception's four when she does not. */
type DoorOrder = { id: string; orderNumber: string; customerId: string; countryId: string | null; claimedById?: string | null };

/** One person's sends in a minute — the inbox's own budget (`send.ts`), shared with it. */
const PERSON_LIMIT = 30;
/** A second press on the same order within this is a double press, not a second message. */
const ORDER_WINDOW_MS = 60 * 1000;

export async function POST(req: Request) {
  try {
    const { user, companyId, storeId, country } = await requireContext();

    if (!can(user, 'whatsapp.send')) {
      return refuse(403, 'ما عندك صلاحية «إرسال رسائل واتساب» من رقم الشركة.', 'WHATSAPP_SEND_NOT_ALLOWED');
    }

    const body = (await req.json().catch(() => null)) as { orderId?: unknown; purpose?: unknown } | null;
    const orderId = body && typeof body.orderId === 'string' ? body.orderId : '';
    // «واتساب» on «قايمة الاسترجاع» (the owner, 26/11) says `purpose: 'winback'`: the owner chose the company's number for it in so
    // many words, so the per-country «بعد لا يرد» route is not asked. Everything else — the template, the connection, holding the
    // order, the limits — is the same door's.
    const winback = body?.purpose === 'winback';
    if (!orderId || Object.keys(body ?? {}).some((k) => k !== 'orderId' && k !== 'purpose') || (body?.purpose !== undefined && !winback)) {
      return NextResponse.json({ error: 'أرسل رقم الطلب فقط.', errorAr: 'أرسل رقم الطلب فقط.', code: 'INVALID_BODY' }, { status: 400 });
    }

    // The order she holds — the door the call sheet's other presses use (contact-attempts, confirmation).
    const access = await assertOrderAccess(orderId, user, { companyId, storeId }, ORDER_WORK_DOOR);
    let order = (access.allowed ? access.order : null) as DoorOrder | null;
    let afterHerPress = false;
    if (!order || (mustHoldToWork((permission) => can(user, permission)) && order.claimedById !== user.id)) {
      // The ONE exception (ruling 7): her own counted «لا يرد» released this order in the last RETURNED_PRESS_GRACE_MS and nobody has it now — the call sheet offers this button
      // AFTER the press landed (`CallOutcomeSheet`). Both refusals below are today's, word for word. Asked only here, so a held order pays no extra read.
      const letGo = await orderReleasedByHerOwnPress(db, { companyId, storeId, orderId, userId: user.id });
      if (!letGo) {
        if (!access.allowed) {
          return NextResponse.json({ error: ORDER_NOT_FOUND, errorAr: ORDER_NOT_FOUND }, { status: ORDER_ACCESS_STATUS[access.reason] });
        }
        return NextResponse.json({ error: NOT_HELD_MESSAGE, errorAr: NOT_HELD_MESSAGE, code: 'NOT_HELD' }, { status: 403 });
      }
      order = letGo;
      afterHerPress = true;
    }

    // The order's own country; its calling code is what the owner chose by. An order with none is the store's country.
    const orderCountry = order.countryId
      ? await db.country.findFirst({ where: { id: order.countryId, companyId }, select: { code: true } })
      : null;
    const dialCode = ruleFor(orderCountry?.code ?? country.code)?.dialCode ?? null;

    // «دول رقم الشركة» (08/12) — before either route: «قايمة الاسترجاع» too stays off a country the number does not serve.
    if (!servesDialCode(await companyCountries(db, companyId), dialCode)) {
      return refuse(409, COUNTRY_NOT_SERVED_AR, COUNTRY_NOT_SERVED_CODE);
    }
    const setting = await afterNoAnswer(db, companyId);
    if (!winback && routeFor(setting, dialCode) !== 'COMPANY') {
      return refuse(409, 'هالدولة مضبوطة على واتساب الموظفة — ابعتي من واتسابك.', 'ROUTE_IS_AGENT');
    }
    if (!setting.templateName) {
      return refuse(409, 'ما في قالب مسمّى بالإعدادات — ابعتي من واتسابك.', 'NO_TEMPLATE');
    }

    const conn = await getActiveConnection(companyId);
    const token = await getAccessToken();
    const phoneNumberId = await getPhoneNumberId();
    if (!conn || (await effectiveStatus(conn)) !== 'CONNECTED' || !token || !phoneNumberId) {
      return refuse(409, 'رقم الشركة مش موصول لهلأ — ابعتي من واتسابك.', 'NOT_CONNECTED');
    }

    const customer = await db.customer.findFirst({
      where: { id: order.customerId, companyId },
      select: { id: true, fullName: true, rawPhone: true },
    });
    // No digit at all (empty, «—»): there is no number, which is not the same as a number missing its country.
    if (!customer || !/[0-9٠-٩۰-۹]/.test(customer.rawPhone ?? '')) {
      return refuse(400, 'ما في رقم للزبون على هالطلب.', 'NO_PHONE');
    }
    const to = waNumber(customer.rawPhone, dialCode);
    if (!to) {
      return refuse(400, 'رقم الزبون ناقصه رمز الدولة — ابعتي من واتسابك.', 'NO_COUNTRY_CODE');
    }

    const rl = rateLimit(`wa-send:${companyId}:${user.id}`, PERSON_LIMIT, 60 * 1000);
    if (!rl.allowed) {
      return refuse(429, `محاولات إرسال كثيرة. أعيدي المحاولة بعد ${rl.retryAfterSec} ثانية.`, 'RATE_LIMIT');
    }
    // The order's one slot is ASKED here and TAKEN only once Meta said yes: a refused send leaves her free to try again.
    const onceKey = `wa-template:${companyId}:${order.id}`;
    if (peekRateLimit(onceKey, 1).blocked) {
      return refuse(429, 'انبعتت رسالة من رقم الشركة لهالطلب قبل شوي.', 'ALREADY_SENT');
    }

    // The store, lines, total and address — read only for a template that asks for them, before the order's one slot is spent.
    const details = needsOrderDetails(setting.templateParams) ? await templateOrderFacts(db, companyId, { orderId: order.id }) : null;
    if (needsOrderDetails(setting.templateParams) && !details) {
      return refuse(404, 'ما قدرت اقرأ تفاصيل الطلب للقالب — ابعتي من واتسابك.', 'NO_ORDER_DETAILS');
    }

    const res = await sendTemplateMessage({
      phoneNumberId,
      token,
      to,
      templateName: setting.templateName,
      templateLang: setting.templateLang,
      bodyValues: templateBodyValues(setting.templateParams, { customerName: customer.fullName, orderNumber: order.orderNumber, details }),
    });
    if (!res.ok || !res.wamid) {
      const safe = res.error || 'تعذر إرسال الرسالة';
      await db.whatsAppConnection.update({ where: { id: conn.id }, data: { lastError: safe } }).catch(() => {});
      return refuse(res.code === 'RATE_LIMIT' ? 429 : 502, `${safe} — ابعتي من واتسابك.`, 'META_REFUSED');
    }

    rateLimit(onceKey, 1, ORDER_WINDOW_MS);

    /*
     * THE MESSAGE HAS LEFT. What follows is the record of it, and a failure here must not read as «not sent»: the agent would
     * send it again from her own WhatsApp and the customer would get two. So it is answered `ok`, and says what was not kept.
     */
    const text = `قالب «${setting.templateName}»`;
    let messageId: string | null = null;
    try {
      const conv = await db.whatsAppConversation.upsert({
        where: { companyId_connectionId_customerPhone: { companyId, connectionId: conn.id, customerPhone: to } },
        create: {
          companyId,
          connectionId: conn.id,
          customerId: customer.id,
          customerPhone: to,
          customerName: customer.fullName,
          status: 'OPEN',
        },
        update: {},
      });
      const message = await db.whatsAppMessage.create({
        data: {
          companyId,
          conversationId: conv.id,
          connectionId: conn.id,
          externalMessageId: res.wamid,
          direction: 'OUTBOUND',
          messageType: 'TEMPLATE',
          text,
          status: 'SENT',
          senderPhone: null,
          recipientPhone: to,
        },
      });
      messageId = message.id;
      const now = new Date();
      await db.whatsAppConversation.update({ where: { id: conv.id }, data: { lastMessageAt: now, lastMessagePreview: text.slice(0, 120) } });
      await db.whatsAppConnection.update({ where: { id: conn.id }, data: { lastMessageAt: now, lastError: null } });
    } catch (e) {
      console.error('[whatsapp] template sent but not stored:', (e as Error)?.message ?? '');
    }

    const logged = await noteContact({ companyId, orderId: order.id, user, templateName: setting.templateName });

    logAudit({
      companyId,
      userId: user.id,
      action: 'whatsapp.template.send',
      entity: 'Order',
      entityId: order.id,
      // `afterHerOwnPress` is there only when the send went through the exception: why a message left on an order she no longer held.
      newData: {
        templateName: setting.templateName,
        dialCode,
        messageId,
        ...(afterHerPress ? { afterHerOwnPress: true } : {}),
        ...(winback ? { purpose: 'winback' } : {}),
      },
    }).catch(() => {});

    return NextResponse.json({ ok: true, logged });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

/**
 * ONE LINE IN THE ORDER'S CONTACT LOG — WHATSAPP · MESSAGE_SENT, the line `ContactButtons` asks the contact-attempts door
 * for when the agent sends from her own WhatsApp, under that door's permission (`orders.contact_log`, and the edit or the
 * claim key). Not an outcome: nothing here counts a no-answer or closes anything. A role without the key sends and is told
 * the line is missing (`logged: false`), as the button tells her.
 */
async function noteContact(args: {
  companyId: string;
  orderId: string;
  user: Parameters<typeof can>[0];
  templateName: string;
}): Promise<boolean> {
  const { user } = args;
  if (!can(user, 'orders.contact_log') || (!can(user, 'orders.edit') && !can(user, 'orders.claim'))) return false;
  for (let tries = 0; tries < 2; tries++) {
    try {
      const last = await db.orderContactAttempt.findFirst({
        where: { orderId: args.orderId },
        orderBy: { attemptNumber: 'desc' },
        select: { attemptNumber: true },
      });
      await db.orderContactAttempt.create({
        data: {
          companyId: args.companyId,
          orderId: args.orderId,
          employeeId: user.id,
          employeeRole: user.role,
          attemptNumber: (last?.attemptNumber ?? 0) + 1,
          contactMethod: 'WHATSAPP',
          result: 'MESSAGE_SENT',
          note: `من رقم الشركة — قالب «${args.templateName}»`,
        },
      });
      return true;
    } catch (e) {
      // unique(orderId, attemptNumber): a colleague's line landed in the same instant — read the number again, once.
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) return false;
    }
  }
  return false;
}
