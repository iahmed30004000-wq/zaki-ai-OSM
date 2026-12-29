import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCompanyTenant } from '@/lib/auth';
import { hasFullAccess } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { prepareCounter, previewCounterPrep } from '@/lib/erp/counter-prep';
import { readSwitches } from '@/lib/erp/switches';

/**
 * «جهّز العدّاد» — THE OWNER FILLS A COUNTRY'S STOCK COUNTERS FROM THE SITE, BEFORE «مراقبة» (STK-48).
 *
 * GET  /api/settings/erp-link/counter-prep?countryId=…  — READ ONLY: what the press would do — the problems that stop it (in the owner's words), the rows it would write, the orders
 *       holding stock the catch-up would walk, today's compare. Nothing is written (the transaction is read-only by the database itself).
 * POST /api/settings/erp-link/counter-prep  `{ countryId }` — the press: refused (409, with the problems) while any is open; otherwise ONE transaction: the rows → the catch-up → the
 *       compare, which must be zero or everything rolls back. Records the mark `erp.counter.prepared:<countryId>` and one audit row. A second press writes nothing and says so.
 *       Answers the result and the switches as they now stand (the card's «مراقبة» opens).
 *
 * OWNER ONLY (`hasFullAccess`), the same as the switches it opens. A country is a country OF THIS COMPANY: another company's id is «not found». No customer field in any answer.
 */
const ownerOnly = () => NextResponse.json({ error: 'تجهيز العدّاد للمالك وحده.', code: 'OWNER_ONLY' }, { status: 403 });
const body = z.object({ countryId: z.string().min(1).max(100) });

export async function GET(req: Request) {
  try {
    const { user, companyId } = await requireCompanyTenant();
    if (!hasFullAccess(user)) return ownerOnly();
    const countryId = new URL(req.url).searchParams.get('countryId') ?? '';
    if (!body.safeParse({ countryId }).success) return NextResponse.json({ error: 'البيانات غير صالحة.', code: 'BAD_BODY' }, { status: 400 });
    const r = await previewCounterPrep(companyId, countryId);
    if (!r.ok) return NextResponse.json({ error: r.error, code: r.code }, { status: r.status });
    return NextResponse.json(r.preview);
  } catch (e) {
    return apiErrorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const { user, companyId } = await requireCompanyTenant();
    if (!hasFullAccess(user)) return ownerOnly();
    const parsed = body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'البيانات غير صالحة.', code: 'BAD_BODY' }, { status: 400 });
    const r = await prepareCounter(companyId, user.id, parsed.data.countryId);
    if (!r.ok) return NextResponse.json({ error: r.error, code: r.code, ...(r.problems ? { problems: r.problems } : {}) }, { status: r.status });
    return NextResponse.json({ result: r.result, view: await readSwitches(companyId) });
  } catch (e) {
    return apiErrorResponse(e);
  }
}
