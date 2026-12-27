import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { zodMessage } from '@/lib/zod-message';
import { courierScope } from '@/lib/couriers/scope';
import {
  NO_RULE,
  OLD_NUMBER_MAX,
  RULE_FIGURE_MAX,
  cleanOldNumber,
  forgetStatementRules,
  ruleKey,
  saveStatementRule,
  statementRuleFor,
} from '@/lib/statement-rules';

/**
 * GET/PUT /api/settings/statement-rules?providerId= — «الكشف يحل السطور الواضحة لحاله» (item ج, `lib/statement-rules.ts`), from the
 * courier's window on «شركات الشحن».
 *
 * One courier in THIS store (`courierScope`; the store is the session's, never the body's). GET is `settings.view`; PUT is
 * `settings.manage` — every figure empty is exactly today, and each save is in the audit log with what it was before. A courier
 * with no link (the hand courier, «أبو طلال») has no rule: the door refuses it, so nothing about it can change.
 */
const NOT_FOUND_AR = 'شركة الشحن مش من شركات هالمتجر';
const NOT_LINKED_AR = 'شركة ما إلها ربط — كشفها بيضل متل اليوم';
const ORDER_AR = 'حد الإقرار لازم يكون أكبر من حد السماح';
const SHAPE_AR = 'صيغة الرقم القديم: أرقام وأحرف إنجليزية، و# لأي رقم، و? لأي حرف (لحد 40)';

const figure = z.number().min(0).max(RULE_FIGURE_MAX).nullable();
const schema = z
  .object({
    providerId: z.string().uuid(),
    allowUpTo: figure,
    ackUpTo: figure,
    returnFeeUpTo: figure,
    oldNumber: z.string().trim().max(OLD_NUMBER_MAX).nullable(),
  })
  .refine((b) => b.allowUpTo === null || b.ackUpTo === null || b.ackUpTo > b.allowUpTo, { message: ORDER_AR })
  .refine((b) => !b.oldNumber || cleanOldNumber(b.oldNumber) !== null, { message: SHAPE_AR });

async function courierOf(companyId: string, storeId: string, providerId: string) {
  return db.deliveryProvider.findFirst({
    where: { id: providerId, ...courierScope(companyId, storeId) },
    select: { id: true, adapterCode: true },
  });
}

const linked = (c: { adapterCode: string | null }) => !!c.adapterCode && c.adapterCode !== 'MANUAL';

export async function GET(req: Request) {
  try {
    const { companyId, storeId } = await requireContext();
    await requirePermission('settings.view');
    const providerId = new URL(req.url).searchParams.get('providerId');
    if (!providerId) return NextResponse.json({ error: NOT_FOUND_AR }, { status: 400 });
    const courier = await courierOf(companyId, storeId, providerId);
    if (!courier) return NextResponse.json({ error: NOT_FOUND_AR }, { status: 404 });
    if (!linked(courier)) return NextResponse.json({ rule: NO_RULE, linked: false });
    forgetStatementRules(companyId);
    return NextResponse.json({ rule: await statementRuleFor(db, { companyId, providerId, storeId }), linked: true });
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
    if (!linked(courier)) return NextResponse.json({ error: NOT_LINKED_AR }, { status: 409 });

    const { before, after } = await saveStatementRule(companyId, ruleKey(b.providerId, storeId), {
      allowUpTo: b.allowUpTo,
      ackUpTo: b.ackUpTo,
      returnFeeUpTo: b.returnFeeUpTo,
      oldNumber: b.oldNumber ? cleanOldNumber(b.oldNumber) : null,
    });
    await logAudit({
      companyId,
      userId: user.id,
      action: 'STATEMENT_RULES_CHANGED',
      entity: 'DeliveryProvider',
      entityId: b.providerId,
      previousData: { storeId, ...before },
      newData: { storeId, ...after },
    });
    return NextResponse.json({ rule: after, linked: true });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
