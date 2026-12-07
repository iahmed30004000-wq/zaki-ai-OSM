import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can } from '@/lib/authorization';
import { logAudit } from '@/lib/audit';
import { apiErrorResponse } from '@/lib/api-error';
import { dayIn } from '@/lib/real-date';
import { cutoffFromDay } from '@/lib/piece-correction/real-colours';

/**
 * /api/piece-correction/settings — the store's «الألوان الحقيقية» cut-off (the owner, 7/12).
 *
 *   GET → { day: 'yyyy-mm-dd' | null, mayEdit } — `null` = the button is hidden everywhere.
 *   PUT { day: 'yyyy-mm-dd' | null } → saved — `products.piece_correction`. Orders CONFIRMED on a day before it (the store's
 *       timezone) may have their pieces' colours corrected without a return. Empty hides the button again.
 */
const body = z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable() });

export async function GET() {
  try {
    const { user, storeId, country } = await requireContext();
    if (!can(user, 'orders.real_colours') && !can(user, 'products.piece_correction')) return NextResponse.json({ error: 'غير مصرّح' }, { status: 403 });
    const store = await db.store.findFirst({ where: { id: storeId }, select: { realColoursBefore: true } });
    return NextResponse.json({
      day: store?.realColoursBefore ? dayIn(store.realColoursBefore, country.timezone) : null,
      mayEdit: can(user, 'products.piece_correction'),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    if (!can(user, 'products.piece_correction')) {
      return NextResponse.json({ error: 'تحديد تاريخ «الألوان الحقيقية» ليس من صلاحيّاتك.', code: 'PIECE_CORRECTION_FORBIDDEN' }, { status: 403 });
    }
    const parsed = body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'تاريخ غير صالح', code: 'BAD_DAY' }, { status: 400 });
    const at = parsed.data.day ? cutoffFromDay(parsed.data.day, country.timezone) : null;
    if (parsed.data.day && !at) return NextResponse.json({ error: 'تاريخ غير صالح', code: 'BAD_DAY' }, { status: 400 });
    const store = await db.store.findFirst({ where: { id: storeId, companyId }, select: { id: true, realColoursBefore: true } });
    if (!store) return NextResponse.json({ error: 'المتجر غير موجود' }, { status: 404 });
    await db.store.update({ where: { id: store.id }, data: { realColoursBefore: at } });
    await logAudit({
      companyId, userId: user.id, action: 'REAL_COLOURS_CUTOFF', entity: 'Store', entityId: store.id,
      previousData: { day: store.realColoursBefore ? dayIn(store.realColoursBefore, country.timezone) : null }, newData: { day: parsed.data.day },
    });
    return NextResponse.json({ ok: true, day: parsed.data.day });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
