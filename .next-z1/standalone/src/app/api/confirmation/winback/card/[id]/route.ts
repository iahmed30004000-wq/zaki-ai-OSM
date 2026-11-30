import { NextResponse } from 'next/server';
import { requireContext } from '@/lib/geo-context';
import { apiErrorResponse } from '@/lib/api-error';
import { readWinbackCard, selectWinbackOffer, type CardRefusal } from '@/lib/winback-card';

/**
 * GET/POST /api/confirmation/winback/card/[id] — «كرت طلب الاسترجاع» (`winback-card.ts`).
 *
 * GET: the order as her card draws it — the customer, the allowed offers with the SERVER'S prices, her pick, the call proof. For an order
 * that is not a win-back under acting new rules it answers `{ card: { active: false } }` and nothing else.
 * POST `{ offerId, expectedVersion }`: her pick. Any other key is refused; no price is ever read from a request.
 *
 * Who is asked in the service, of the loaded order: the agent holding it (`confirmation.work`), or a manager (`orders.assign` +
 * `confirmation.winback`). «تأكيد»، «موعد» and «لا يرد» are not here: they go through the confirmation and contact doors.
 */
const refused = (r: CardRefusal) => NextResponse.json({ error: r.errorAr, errorAr: r.errorAr, code: r.code }, { status: r.status });

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const ctx = await requireContext();
    const read = await readWinbackCard(ctx, id);
    if (!read.ok) return refused(read);
    return NextResponse.json({ card: read.card });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const ctx = await requireContext();
    const picked = await selectWinbackOffer(ctx, id, await req.json().catch(() => null));
    if (!picked.ok) return refused(picked);
    return NextResponse.json({ ok: true, version: picked.version, total: picked.total, offerId: picked.offerId });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
