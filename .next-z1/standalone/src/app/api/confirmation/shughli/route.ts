import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { readMyDay } from '@/lib/shughli/my-day';

/**
 * GET /api/confirmation/shughli — HER header, her third cap and her numbers of today, for «شغلي» (`my-day.ts`).
 *
 * HERS AND NOBODY ELSE'S: the person is the session's, and the request is not read at all — no query string names an agent. The desk's own key
 * (`confirmation.work`); it reads, and writes nothing.
 */
export async function GET() {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requirePermission('confirmation.work');
    return NextResponse.json(
      await readMyDay(db, {
        companyId,
        storeId,
        userId: user.id,
        mayPull: can(user, 'confirmation.pull'),
        country: {
          timezone: country.timezone,
          workHoursStart: country.workHoursStart,
          workHoursEnd: country.workHoursEnd,
          weekendDays: country.weekendDays,
        },
        now: new Date(),
      })
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
