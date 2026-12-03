/**
 * GET/POST /api/whatsapp/numbers — «أرقام واتساب حسب البلد» (`lib/whatsapp/numbers.ts`, one number per country, 02/12).
 *
 * GET: every number of the company that is not disconnected — the country it serves, connected or not, whether its token is
 * its own, its bot switch — and the company's countries, for the screen's pickers. Never a token: `serializeConnection`.
 * Read with `whatsapp.manage`.
 *
 * POST `{ countryId, phoneNumberId, wabaId, accessToken }`: add a number. Written with `whatsapp.manage` AND `settings.manage`
 * (the owner's box for the company's keys — a number sends in the company's name). The token is checked with Meta, sealed,
 * and never in an answer or in the audit row (which names the number and its country only).
 */
import { NextResponse } from 'next/server';
import { requirePermission, tenantOf } from '@/lib/auth';
import { db } from '@/lib/db';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { rateLimit } from '@/lib/rate-limit';
import { listConnections, serializeConnection } from '@/lib/whatsapp/connection';
import { addNumber } from '@/lib/whatsapp/numbers';

export async function GET() {
  try {
    const user = await requirePermission('whatsapp.manage');
    const { companyId } = await tenantOf(user);
    const [rows, countries] = await Promise.all([
      listConnections(companyId),
      db.country.findMany({ where: { companyId }, select: { id: true, name: true, code: true }, orderBy: { name: 'asc' } }),
    ]);
    const numbers = await Promise.all(rows.map((r) => serializeConnection(r)));
    return NextResponse.json({ numbers, countries });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requirePermission('whatsapp.manage');
    await requirePermission('settings.manage');
    const { companyId } = await tenantOf(user);
    const rl = rateLimit(`wa-numbers:${companyId}:${user.id}`, 6, 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json({ error: `محاولات كثيرة. أعد المحاولة بعد ${rl.retryAfterSec} ثانية` }, { status: 429 });
    }
    const body = await req.json().catch(() => null);
    const r = await addNumber(companyId, body);
    if (!r.ok) return NextResponse.json({ error: r.error, errorAr: r.error, code: r.code }, { status: r.status });
    logAudit({
      companyId,
      userId: user.id,
      action: 'whatsapp.number.add',
      entity: 'WhatsAppConnection',
      entityId: r.id,
      // The number and its country — never the token.
      newData: { phoneNumberId: (body as { phoneNumberId?: string })?.phoneNumberId ?? null, countryId: (body as { countryId?: string | null })?.countryId ?? null },
    }).catch(() => {});
    return NextResponse.json({ ok: true, id: r.id });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
