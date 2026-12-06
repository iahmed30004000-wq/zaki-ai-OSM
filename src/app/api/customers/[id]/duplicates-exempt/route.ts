import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';

/**
 * PUT /api/customers/[id]/duplicates-exempt — «زبون جملة» (P7b): `{ exempt: true | false }`.
 *
 * Marks (or unmarks) the customer in `Customer.duplicatesExemptAt`: from then on the duplicates rule decides nothing about his orders — a wholesale buyer who orders the same product twice
 * is not a duplicate (`rules-engine/duplicates/intake.ts`, and «جرّب على أمس»). Nothing else changes: not his orders, not his history, not the advisory twin flag.
 *
 * Who: whoever may edit the confirmation rules (`confirmation.rules_edit`) — the exemption is part of the duplicates rule, not of the customer's file. The customer must be this store's.
 * GET answers `{ exempt, since }` for the switch on the customer's card — same key, same store check, a read only.
 * Idempotent: marking a marked customer keeps the first date; unmarking an unmarked one does nothing. Every real change is audited (who, when, which way). Body: exactly `{ exempt: boolean }`.
 */
const refuse = (errorAr: string, code: string, status: number) => NextResponse.json({ error: errorAr, errorAr, code }, { status });

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { companyId, storeId } = await requireContext();
    await requirePermission('confirmation.rules_edit');
    const customer = await db.customer.findFirst({ where: { id, companyId, ...(storeId ? { storeId } : {}) }, select: { duplicatesExemptAt: true } });
    if (!customer) return refuse('الزبون مش موجود.', 'NOT_FOUND', 404);
    return NextResponse.json({ exempt: customer.duplicatesExemptAt != null, since: customer.duplicatesExemptAt?.toISOString() ?? null });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('confirmation.rules_edit');
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.exempt !== 'boolean' || Object.keys(body).length !== 1) {
      return refuse('المطلوب: { exempt: true } أو { exempt: false }.', 'INVALID_BODY', 400);
    }
    const customer = await db.customer.findFirst({ where: { id, companyId, ...(storeId ? { storeId } : {}) }, select: { id: true, duplicatesExemptAt: true } });
    if (!customer) return refuse('الزبون مش موجود.', 'NOT_FOUND', 404);

    const now = new Date();
    const changed = body.exempt
      ? await db.customer.updateMany({ where: { id: customer.id, companyId, duplicatesExemptAt: null }, data: { duplicatesExemptAt: now, duplicatesExemptById: user.id } })
      : await db.customer.updateMany({ where: { id: customer.id, companyId, duplicatesExemptAt: { not: null } }, data: { duplicatesExemptAt: null, duplicatesExemptById: null } });
    if (changed.count === 1) {
      await logAudit({
        companyId,
        userId: user.id,
        action: body.exempt ? 'CUSTOMER_DUPLICATES_EXEMPT' : 'CUSTOMER_DUPLICATES_EXEMPT_CLEARED',
        entity: 'Customer',
        entityId: customer.id,
        previousData: { duplicatesExemptAt: customer.duplicatesExemptAt },
        newData: { duplicatesExemptAt: body.exempt ? now : null },
      });
    }
    return NextResponse.json({ ok: true, exempt: body.exempt, already: changed.count === 0 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
