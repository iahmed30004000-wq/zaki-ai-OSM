import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { zodMessage } from '@/lib/zod-message';
import { courierScope } from '@/lib/couriers/scope';
import { isAutomated } from '@/lib/couriers';
import {
  ALERT_MAX,
  ALERT_MIN,
  DAYS_MAX,
  DAYS_MIN,
  EVERY_MAX,
  HOUR_MAX,
  HOUR_MIN,
  MESSAGE_MAX,
  MODES,
  NAME_MAX,
  ON_NEEDS_AR,
  RECIPIENTS_MAX,
  TEMPLATE_LANG_AR,
  TEMPLATE_LANG_RE,
  TEMPLATE_NAME_AR,
  TEMPLATE_NAME_RE,
  cleanPhone,
  forgetLateReturnsRules,
  lateReturnsRuleFor,
  phoneProblem,
  ruleKey,
  saveLateReturnsRule,
  type LateReturnsRule,
} from '@/lib/late-returns/config';

/**
 * GET/PUT /api/settings/late-returns?providerId= — «المرتجعات المتأخرة عند شركة الشحن» (board task 2, `lib/late-returns/`), from
 * the courier's window on «شركات الشحن».
 *
 * One courier in THIS store (`courierScope`; the store is the session's, never the body's). GET is `settings.view`; PUT is
 * `settings.manage`, and each save is in the audit log with what it was before (the people's names, never their numbers). A courier
 * with no link the system can ask (the hand courier) has no setting: the door refuses it, so it stays exactly as today. A Syrian
 * number is refused with its reason; «شغّال» without a person or a template is refused.
 */
const NOT_FOUND_AR = 'شركة الشحن مش من شركات هالمتجر';
const NOT_LINKED_AR = 'شركة ما إلها ربط يقدر النظام يسألها — المرتجعات المتأخرة بتضل متل اليوم';
const CUSTOMER_AR = 'هالرقم رقم زبون عنا — الكشف بيروح لموظفين شركة الشحن بس';
const SEND_PERMISSION_AR = 'تشغيل الإرسال لأرقام بدّه كمان صلاحية «إرسال واتساب»';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Is this number a customer's of this company (a customer row, or a chat tied to one)? The sheet never goes to a customer. */
async function aCustomersNumber(companyId: string, digits: string): Promise<boolean> {
  const variants = [digits, `+${digits}`];
  const [customer, chat] = await Promise.all([
    db.customer.findFirst({ where: { companyId, phone: { in: variants } }, select: { id: true } }),
    db.whatsAppConversation.findFirst({ where: { companyId, customerPhone: { in: variants }, customerId: { not: null } }, select: { id: true } }),
  ]);
  return Boolean(customer || chat);
}

const recipient = z.object({
  name: z.string().trim().min(1, 'اسم المستلم فاضي').max(NAME_MAX),
  phone: z.string().trim().max(30).superRefine((v, ctx) => {
    const problem = phoneProblem(v);
    if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
  }),
});

const schema = z
  .object({
    providerId: z.string().uuid(),
    mode: z.enum(MODES),
    days: z.number().int().min(DAYS_MIN).max(DAYS_MAX),
    hour: z.number().int().min(HOUR_MIN).max(HOUR_MAX),
    everyDays: z.number().int().min(1).max(EVERY_MAX),
    alertAfter: z.number().int().min(ALERT_MIN).max(ALERT_MAX),
    message: z.string().trim().min(1, 'نص الرسالة فاضي').max(MESSAGE_MAX),
    templateName: z.string().trim().max(512).nullable().refine((v) => !v || TEMPLATE_NAME_RE.test(v), { message: TEMPLATE_NAME_AR }),
    templateLang: z.string().trim().refine((v) => TEMPLATE_LANG_RE.test(v), { message: TEMPLATE_LANG_AR }),
    recipients: z.array(recipient).max(RECIPIENTS_MAX),
  })
  .refine((b) => new Set(b.recipients.map((r) => cleanPhone(r.phone))).size === b.recipients.length, { message: 'نفس الرقم مكتوب مرتين' })
  .refine((b) => b.mode !== 'ON' || (b.recipients.length > 0 && !!b.templateName), { message: ON_NEEDS_AR });

async function courierOf(companyId: string, storeId: string, providerId: string) {
  return db.deliveryProvider.findFirst({
    where: { id: providerId, ...courierScope(companyId, storeId) },
    select: { id: true, code: true, name: true, apiEnabled: true, adapterCode: true, apiConfig: true, apiCredentials: true },
  });
}

export async function GET(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('settings.view');
    const providerId = new URL(req.url).searchParams.get('providerId') ?? '';
    if (!UUID_RE.test(providerId)) return NextResponse.json({ error: NOT_FOUND_AR }, { status: 400 });
    const courier = await courierOf(companyId, storeId, providerId);
    if (!courier) return NextResponse.json({ error: NOT_FOUND_AR }, { status: 404 });
    if (!isAutomated(courier)) return NextResponse.json({ linked: false });
    forgetLateReturnsRules(companyId);
    const rule = await lateReturnsRuleFor(db, { companyId, providerId, storeId });
    // The numbers are for whoever may change them; a viewer sees the names, and the number's last digits.
    const shown = can(user, 'settings.manage')
      ? rule
      : { ...rule, recipients: rule.recipients.map((r) => ({ name: r.name, phone: `…${r.phone.slice(-3)}` })) };
    return NextResponse.json({ rule: shown, linked: true, mayChange: can(user, 'settings.manage') });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('settings.manage');
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    const b = parsed.data;
    const courier = await courierOf(companyId, storeId, b.providerId);
    if (!courier) return NextResponse.json({ error: NOT_FOUND_AR }, { status: 404 });
    if (!isAutomated(courier)) return NextResponse.json({ error: NOT_LINKED_AR }, { status: 409 });
    // Numbers that may receive a WhatsApp from the company: the same right the manual send asks.
    if (b.mode !== 'OFF' && b.recipients.length > 0 && !can(user, 'whatsapp.send')) {
      return NextResponse.json({ error: SEND_PERMISSION_AR }, { status: 403 });
    }
    for (const r of b.recipients) {
      if (await aCustomersNumber(companyId, cleanPhone(r.phone))) return NextResponse.json({ error: `${CUSTOMER_AR} (${r.name})` }, { status: 400 });
    }

    const { before, after } = await saveLateReturnsRule(companyId, ruleKey(b.providerId, storeId), {
      mode: b.mode,
      days: b.days,
      hour: b.hour,
      everyDays: b.everyDays,
      alertAfter: b.alertAfter,
      message: b.message,
      templateName: b.templateName || null,
      templateLang: b.templateLang,
      recipients: b.recipients.map((r) => ({ name: r.name, phone: cleanPhone(r.phone) })),
    });
    // The people by name only in the audit line: their numbers stay in the setting.
    const forAudit = (r: LateReturnsRule) => ({ ...r, recipients: r.recipients.map((x) => x.name) });
    await logAudit({
      companyId,
      userId: user.id,
      action: 'LATE_RETURNS_SETTINGS_CHANGED',
      entity: 'DeliveryProvider',
      entityId: b.providerId,
      previousData: { storeId, ...forAudit(before) },
      newData: { storeId, ...forAudit(after) },
    });
    return NextResponse.json({ rule: after, linked: true });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
