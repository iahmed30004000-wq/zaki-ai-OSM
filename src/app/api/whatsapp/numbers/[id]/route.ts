/**
 * PATCH /api/whatsapp/numbers/[id] — bind a number to a country (or back to «كل البلدان»), replace its token, switch its
 * bot, or disconnect it (`lib/whatsapp/numbers.ts`). `whatsapp.manage` AND `settings.manage`. The audit row names the fields
 * that changed and the new country / bot switch — never a token.
 */
import { NextResponse } from 'next/server';
import { requirePermission, tenantOf } from '@/lib/auth';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { patchNumber } from '@/lib/whatsapp/numbers';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requirePermission('whatsapp.manage');
    await requirePermission('settings.manage');
    const { companyId } = await tenantOf(user);
    const { id } = await params;
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const r = await patchNumber(companyId, id, body);
    if (!r.ok) return NextResponse.json({ error: r.error, errorAr: r.error, code: r.code }, { status: r.status });
    if (r.changed.length > 0) {
      logAudit({
        companyId,
        userId: user.id,
        action: 'whatsapp.number.update',
        entity: 'WhatsAppConnection',
        entityId: r.id,
        newData: {
          changed: r.changed,
          ...(r.changed.includes('countryId') ? { countryId: body?.countryId ?? null } : {}),
          ...(r.changed.includes('botEnabled') ? { botEnabled: body?.botEnabled ?? null } : {}),
        },
      }).catch(() => {});
    }
    return NextResponse.json({ ok: true, changed: r.changed });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
