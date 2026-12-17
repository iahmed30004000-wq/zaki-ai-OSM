import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCompanyTenant } from '@/lib/auth';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { followerNoticeOn, saveFollowerNotice } from '@/lib/whatsapp/following';

/**
 * GET/PUT /api/settings/whatsapp-follower-notice — «إشعار رسائل واتساب للمتابِعة» (`whatsapp/following.ts`, the owner 17/12).
 *
 * ON with no choice saved (the owner asked for the notice); OFF = no notice when a customer writes, today's inbox. Read with
 * `whatsapp.manage` or `settings.view`, switched with `whatsapp.manage` — the card sits with the other WhatsApp cards on «الربط».
 * The save is one key under the settings lock, and audited with before and after.
 */
const bodySchema = z.object({ on: z.boolean() }).strict();

export async function GET() {
  try {
    const { user, companyId } = await requireCompanyTenant();
    if (!can(user, 'whatsapp.manage') && !can(user, 'settings.view')) {
      await requirePermission('whatsapp.manage');
    }
    return NextResponse.json({ on: await followerNoticeOn(companyId) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId } = await requireCompanyTenant();
    await requirePermission('whatsapp.manage');
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      const msg = 'الإعداد غير مفهوم — أرسل تشغيل أو إطفاء فقط.';
      return NextResponse.json({ error: msg, errorAr: msg, code: 'INVALID_SETTING' }, { status: 400 });
    }
    const before = await followerNoticeOn(companyId);
    const on = await saveFollowerNotice(companyId, parsed.data.on);
    await logAudit({
      companyId,
      userId: user.id,
      action: 'WHATSAPP_FOLLOWER_NOTICE_SWITCHED',
      entity: 'Company',
      entityId: companyId,
      previousData: { on: before },
      newData: { on },
    });
    return NextResponse.json({ on });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
