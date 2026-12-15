import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireContext } from '@/lib/geo-context';
import { can, hasFullAccess, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { clearSetting, getSiteSetting, integrationKeyInfo, saveSetting, settingsStatus } from '@/lib/integration-settings';

/**
 * GET / PUT / DELETE /api/settings/integrations — the bots' connection settings, entered on the site («الإعدادات ← الربط»; the media buyer's doors, PR-C).
 *
 * WRITE-ONLY, like the ad-account token and the system tokens: no response of this route ever carries a value. GET says, for each setting the person may manage,
 * WHERE it comes from (the site, the environment, nowhere) and the last four characters of a saved one — «محفوظ ✓ · آخر 4». PUT saves one value (sealed, never in the audit
 * row, refused when the application has no encryption key); DELETE removes what the site holds so the environment answers again. A setting needs the key of ITS card:
 * `whatsapp.manage` for WhatsApp's, `telegram.connect` for Telegram's — two grants that stay two (the page opens for either), and the server asks per setting, not per page.
 * One audit row per change with the setting's NAME and its last four characters — never the value.
 *
 * S29 — the ERP's address and read key are THE OWNER'S ALONE (`ownerOnly`, `hasFullAccess`) on top of `settings.manage`: a delegable key must not be able to point the server's requests (and the key it
 * sends) at an address of its own. Changing the address deletes the saved read key, so the key is typed again for the new address and never travels to one it was not given for.
 */
const ownerOnly = () => NextResponse.json({ error: 'هالإعداد للمالك وحده.', code: 'OWNER_ONLY' }, { status: 403 });
const ERP_ADDRESS = 'ERP_BASE_URL';
const ERP_KEY = 'ERP_READ_KEY';

const putSchema = z.object({ key: z.string().min(1).max(80), value: z.string().min(1).max(2000) }).strict();
const deleteSchema = z.object({ key: z.string().min(1).max(80) }).strict();

export async function GET() {
  try {
    const { user } = await requireContext();
    const all = await settingsStatus();
    const mine = all.filter((s) => can(user, s.permission as never) && (!s.ownerOnly || hasFullAccess(user)));
    // The page opens for either key; a person with neither has nothing here.
    if (mine.length === 0) await requirePermission('whatsapp.manage');
    return NextResponse.json({ items: mine });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId } = await requireContext();
    const parsed = putSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'الطلب مش بالشكل المطلوب', code: 'INVALID_BODY' }, { status: 400 });
    const { key, value } = parsed.data;

    const info = integrationKeyInfo(key);
    if (!info) return NextResponse.json({ error: 'إعداد غير معروف', code: 'UNKNOWN_KEY' }, { status: 404 });
    await requirePermission(info.permission);
    if (info.ownerOnly && !hasFullAccess(user)) return ownerOnly();

    const before = key === ERP_ADDRESS ? await getSiteSetting(key).catch(() => null) : null;
    const saved = await saveSetting(key, value, user.id);
    if (!saved.ok) {
      const status = saved.code === 'NO_ENCRYPTION_KEY' ? 503 : 400;
      return NextResponse.json({ error: saved.message, code: saved.code }, { status });
    }

    // The NAME and the last four characters; never the value.
    // a CHANGED address never inherits the old one's key (the first address ever saved keeps a key typed earlier)
    const keyCleared = key === ERP_ADDRESS && !!before && before.replace(/\/+$/, '') !== value.trim().replace(/\/+$/, '') ? await clearSetting(ERP_KEY) : false;
    await logAudit({ companyId, userId: user.id, action: 'INTEGRATION_SETTING_SAVED', entity: 'IntegrationSecret', entityId: key, newData: keyCleared ? { key, hint: saved.hint, readKeyCleared: true } : { key, hint: saved.hint } });
    return NextResponse.json({ ok: true, key, hint: saved.hint, ...(keyCleared ? { readKeyCleared: true } : {}) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(req: Request) {
  try {
    const { user, companyId } = await requireContext();
    const parsed = deleteSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'الطلب مش بالشكل المطلوب', code: 'INVALID_BODY' }, { status: 400 });
    const { key } = parsed.data;

    const info = integrationKeyInfo(key);
    if (!info) return NextResponse.json({ error: 'إعداد غير معروف', code: 'UNKNOWN_KEY' }, { status: 404 });
    await requirePermission(info.permission);
    if (info.ownerOnly && !hasFullAccess(user)) return ownerOnly();

    const removed = await clearSetting(key);
    if (removed) {
      await logAudit({ companyId, userId: user.id, action: 'INTEGRATION_SETTING_CLEARED', entity: 'IntegrationSecret', entityId: key, newData: { key } });
    }
    // no address, no key: the read key is not left behind for the next address
    if (removed && key === ERP_ADDRESS && (await clearSetting(ERP_KEY))) {
      await logAudit({ companyId, userId: user.id, action: 'INTEGRATION_SETTING_CLEARED', entity: 'IntegrationSecret', entityId: ERP_KEY, newData: { key: ERP_KEY } });
    }
    return NextResponse.json({ ok: true, key, removed });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
