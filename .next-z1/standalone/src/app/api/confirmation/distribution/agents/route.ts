import { NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api-error';
import { can, requirePermission } from '@/lib/authorization';
import { zonedParts } from '@/lib/business-calendar';
import { readDeskAgents } from '@/lib/confirmation-center/desk-context';
import { centerAt, readStoreCenter } from '@/lib/confirmation-center/store-settings';
import { CLAIM_CAPS, capLoad, ownedCounts, returnsLimits, returnsModeOn } from '@/lib/confirmation-queue';
import { db } from '@/lib/db';
import { dayRange, localDay, systemNumbers } from '@/lib/eod-report';
import { requireContext } from '@/lib/geo-context';
import { buildStrip } from './build';
import type { StripResponse } from '@/components/confirmation/distribution/strip/types';

/**
 * GET /api/confirmation/distribution/agents — THE AGENTS STRIP OF «التوزيع»: one card per agent of the store's desk.
 *
 * WHO ASKS (server-enforced, before anything is read): `confirmation.supervise` — and, because the live confirmation agent carries that key too (see
 * `the-live-agent-is-refused-by-the-real-engine.test.ts`), also a supervisor's own: `team.monitor` or `confirmation.reassign`. An agent holds neither and is refused.
 * THE FIGURES (in hand · limit · pulled · confirmed · rate) ride only with `team.monitor`; without it the cards come without them.
 *
 * REAL AGENTS ONLY: the desk is whoever the permission engine says can pull here (`readDeskAgents`). ON DUTY is real attendance (check-in without a later check-out
 * today) — the set the pull engine itself counts its rotations among. PHONE PAIRED is a live row of the call helper's devices for her. READING ONLY: nothing is written.
 * No order and no customer is read by name or phone: counts only.
 */

const NOT_ALLOWED = 'شريط الموظفات لمن يملك «الإشراف على التأكيد» ويتابع الفريق.';

export async function GET() {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requirePermission('confirmation.supervise');
    if (!can(user, 'team.monitor') && !can(user, 'confirmation.reassign')) {
      return NextResponse.json({ error: NOT_ALLOWED, errorAr: NOT_ALLOWED, code: 'FORBIDDEN' }, { status: 403 });
    }
    const numbersShown = can(user, 'team.monitor');

    const now = new Date();
    const tz = country.timezone;
    const { doc } = await readStoreCenter(db, companyId, storeId);
    const settings = centerAt(doc, now.getTime()).rule;
    const desk = await readDeskAgents(companyId, storeId, country);
    const ids = desk.map((a) => a.id);

    const day = localDay(now, tz);
    const range = dayRange(day, tz);
    const marks = ids.length
      ? await db.attendanceMark.findMany({
          where: { companyId, userId: { in: ids }, kind: { in: ['CHECK_IN', 'CHECK_OUT'] }, at: { gte: new Date(now.getTime() - 26 * 3_600_000), lte: now } },
          orderBy: { at: 'asc' },
          select: { userId: true, kind: true, at: true },
        })
      : [];
    const last = new Map<string, string>();
    for (const m of marks) if (localDay(m.at, tz) === day) last.set(m.userId, m.kind);
    const onDutyIds = new Set(ids.filter((id) => last.get(id) === 'CHECK_IN'));

    const devices = ids.length ? await db.callHelperDevice.findMany({ where: { companyId, userId: { in: ids }, revokedAt: null }, select: { userId: true } }) : [];
    const pairedIds = new Set(devices.map((d) => d.userId));

    let numbers: Parameters<typeof buildStrip>[0]['numbers'] = null;
    if (numbersShown) {
      const scope = { companyId, storeId };
      const [today, modeOn] = await Promise.all([
        range ? systemNumbers(db, { ...scope, start: range.start, end: range.end }, now) : Promise.resolve([]),
        returnsModeOn(db, companyId),
      ]);
      const byId = new Map(today.map((r) => [r.userId, r]));
      const figures = await Promise.all(
        desk.map(async (a) => {
          const counts = await ownedCounts(db, scope, a.id, now);
          const handLimit = modeOn ? (await returnsLimits(db, companyId, now.getTime(), undefined, { userId: a.id, storeId, timezone: tz })).handLimit : CLAIM_CAPS.total;
          const row = byId.get(a.id);
          return [a.id, { inHand: capLoad(counts), handLimit, pulled: row?.claims ?? 0, confirmed: row?.confirmed ?? 0 }] as const;
        })
      );
      numbers = new Map(figures);
    }

    const local = zonedParts(now, tz);
    const body: StripResponse = {
      agents: buildStrip({ settings, desk, onDutyIds, minute: local.hour * 60 + local.minute, pairedIds, numbers }),
      numbersShown,
      day,
    };
    return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
