import { NextRequest, NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api-error';
import { requirePermission } from '@/lib/authorization';
import { requireRulesView } from '@/lib/confirmation-center/rules-doors';
import { db } from '@/lib/db';
import { geoReach, requireContext } from '@/lib/geo-context';
import { readPullReasons } from '@/lib/pull-reasons';
import { rateLimit } from '@/lib/rate-limit';

/**
 * GET /api/confirmation/pull-reasons?from=ISO&to=ISO — «ليش وصلني» in numbers only: how many pulls each step of the pick dealt, per store (`lib/pull-reasons.ts`).
 *
 * WHO ASKS: as «القاعدة اشتغلت كم مرة» — `confirmation.rules_view` (the rules page) AND `team.monitor` (the team's numbers). Both are asked before anything is read.
 *
 * THE STORES: those the viewer reaches (`geoReach`, the rule of the geo settings) — a person confined to one store gets that store's numbers only.
 *
 * THE WINDOW: `[from, to)`, instants. No `to` is now; no `from` is the 24 hours before `to`. At most 7 days.
 *
 * Reading only. Counts: no order, no customer, no person.
 */

const READS_PER_WINDOW = 30;
const READ_WINDOW_MS = 60_000;
const TOO_MANY = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';
const BAD_WINDOW = 'الفترة مش مفهومة: «من» لازم يكون قبل «لـ»، وأكتر شي 7 أيام.';
const DAY_MS = 24 * 3_600_000;
const MAX_SPAN_MS = 7 * DAY_MS;

function refuse(status: number, code: string, errorAr: string, headers?: Record<string, string>) {
  return NextResponse.json({ error: errorAr, errorAr, code }, { status, headers });
}

/** An instant with its zone written («…Z» or «+03:00»): without one it would be read in the server's zone. */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

function windowOf(params: URLSearchParams, now: Date): { from: Date; to: Date } | null {
  const read = (name: string, fallback: () => Date): Date | null => {
    const raw = params.get(name);
    if (raw === null) return fallback();
    const at = INSTANT.test(raw) ? new Date(raw) : null;
    return at && Number.isFinite(at.getTime()) ? at : null;
  };
  const to = read('to', () => now);
  if (!to) return null;
  const from = read('from', () => new Date(to.getTime() - DAY_MS));
  if (!from) return null;
  const span = to.getTime() - from.getTime();
  return span > 0 && span <= MAX_SPAN_MS ? { from, to } : null;
}

export async function GET(request: NextRequest) {
  try {
    const { user, companyId } = await requireContext();
    await requireRulesView();
    await requirePermission('team.monitor');

    const limit = rateLimit(`pull-reasons:${user.id}`, READS_PER_WINDOW, READ_WINDOW_MS);
    if (!limit.allowed) return refuse(429, 'RATE_LIMITED', TOO_MANY, { 'Retry-After': String(limit.retryAfterSec) });

    const span = windowOf(new URL(request.url).searchParams, new Date());
    if (!span) return refuse(400, 'INVALID_WINDOW', BAD_WINDOW);

    const reach = await geoReach(user, companyId);
    const stores = await db.store.findMany({
      where: { companyId, ...(reach ? { countryId: { in: reach.countryIds }, ...(reach.storeIds ? { id: { in: reach.storeIds } } : {}) } : {}) },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });

    return NextResponse.json(await readPullReasons({ companyId, stores, ...span }));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
