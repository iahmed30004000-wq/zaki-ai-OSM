import { NextResponse } from 'next/server';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { previewWinbackPrices, readWinbackCatalogue, validDiscounts } from '@/lib/winback-catalogue';

/**
 * GET/POST /api/confirmation/winback/offers — what the editor of a store's new win-back rules reads (`WinbackRulesSection`). NOTHING IS
 * WRITTEN HERE: the rules are saved through the confirmation centre's settings door, which judges their contradictions.
 *
 * GET: the current store's active products with their live offers and what each charges, the cancel reasons (the ones that never drop
 * said so), and the company's rule to start a store's own from. POST `{ discounts }`: each offer's price after those discounts, computed
 * by the SERVER with the function the creator prices with — the editor does no arithmetic on money.
 *
 * Who: whoever may see the rules (`settings.view`, the settings door's own key). No customer field is read.
 */
export async function GET() {
  try {
    const viewer = await requireContext();
    await requirePermission('settings.view');
    return NextResponse.json({ ...(await readWinbackCatalogue(viewer)), canEdit: can(viewer.user, 'settings.manage') });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const viewer = await requireContext();
    await requirePermission('settings.view');
    const body = (await req.json().catch(() => null)) as { discounts?: unknown } | null;
    const discounts = validDiscounts(body?.discounts);
    if (!discounts) {
      const errorAr = 'خصومات العروض مش مفهومة.';
      return NextResponse.json({ error: errorAr, errorAr, code: 'INVALID_DISCOUNTS' }, { status: 400 });
    }
    return NextResponse.json(await previewWinbackPrices(viewer, discounts));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
