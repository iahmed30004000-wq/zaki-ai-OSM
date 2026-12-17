import { NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api-error';
import { getPermissionScope, requirePermission } from '@/lib/authorization';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { ordersWhere } from '@/lib/order-filters';
import { readLimit, readPage } from '@/lib/numeric-input';
import { applyQueueFilter } from '@/lib/rbac';
import { rateLimit } from '@/lib/rate-limit';
import {
  BUCKETS,
  SMART_FILTERS,
  isBucket,
  isSmart,
  isStage,
  STAGES,
  type Bucket,
  type DistributionOrdersResponse,
  type DistributionOrderRow,
  type SmartFilter,
  type Stage,
} from '@/components/confirmation/distribution/list/model';
import { and, bucketOfRow, bucketWhere, nextStepOf, readCenter, readLastAttemptIds, scopeWhere, smartWhere, stageWhere, type RowSource, type Where } from './query';

/**
 * GET /api/confirmation/distribution/orders — قائمة الطلبات في شاشة «التوزيع» (مشرفة ومالك).
 *
 * WHO ASKS: `confirmation.supervise`, asked BEFORE anything is read. A confirmation agent does not hold it and gets 403 — no row, no count,
 * no option list: nothing of any other agent's work leaves in any payload. The envelope of `orders.view` still wraps the result
 * (`applyQueueFilter`), as it does on `/api/orders`.
 *
 * THE FILTERS ARE `/api/orders`' OWN — `ordersWhere` (q · productId · source · regionId · courierId · lateDays · holderId · from/to). `agentId`
 * (the agents strip) is `holderId` under another name; `none` = the queue. On top of them: `bucket` (the status chips) and `smart`.
 * The counts are asked of the same filters WITHOUT the chip, the smart filter or the stage, so a number is what that chip would show.
 * `stage` (Part 6) is one of the seven counters over the list — NEW · NO_ANSWER · DEFERRED_DUE · DEFERRED_LATER · WINBACK · RETURNED · WITH_AGENTS — and `stageCounts` carries all seven (read-only, additive: an old caller ignores both).
 *
 * NOTHING HERE WRITES, AND NO ROW CARRIES A PHONE OR AN ADDRESS: the list is who holds what and what comes next. The order itself opens
 * through the ordinary order door.
 */

const DEFAULT_DAYS = 3;
const MAX_DAYS = 30;
/** Per person, like the board's door (`distribution-board`): the screen reads on a filter, a page, and its minute refresh (F-49 / A-030). */
const WINDOW_MS = 60_000;
const READS = 60;
const TOO_MANY = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';

const refuse = (status: number, errorAr: string) => NextResponse.json({ error: errorAr, errorAr }, { status });

export async function GET(req: Request) {
  try {
    const { user, companyId, storeId, countryId, country } = await requireContext();
    await requirePermission('confirmation.supervise');
    if (!getPermissionScope(user, 'orders.view')) return refuse(403, 'لا تملك صلاحية عرض الطلبات.');
    const limited = rateLimit(`distribution-list:${user.id}`, READS, WINDOW_MS);
    if (!limited.allowed) {
      return NextResponse.json(
        { error: TOO_MANY, errorAr: TOO_MANY, code: 'RATE_LIMITED' },
        { status: 429, headers: { 'Retry-After': String(limited.retryAfterSec) } }
      );
    }

    const { searchParams } = new URL(req.url);
    /*
     * THE QUIET REFRESH (`fresh=1`, F-49 / A-030): the screen asks again every minute for its rows and counters, and keeps the
     * filter options it already has — so the four option reads (products, the sources' groupBy, governorates, couriers) are
     * not asked, and `options` is absent from the answer. Every other read is the same as a full one.
     */
    const fresh = searchParams.get('fresh') === '1';
    const rawBucket = searchParams.get('bucket');
    const rawSmart = searchParams.get('smart');
    const rawStage = searchParams.get('stage');
    if (rawBucket && !isBucket(rawBucket)) return refuse(400, 'شريحة غير معروفة.');
    if (rawSmart && !isSmart(rawSmart)) return refuse(400, 'فلتر غير معروف.');
    if (rawStage && !isStage(rawStage)) return refuse(400, 'عدّاد غير معروف.');
    const stage: Stage | null = rawStage && isStage(rawStage) ? rawStage : null;
    const bucket: Bucket = rawBucket && isBucket(rawBucket) ? rawBucket : 'ALL';
    const smart: SmartFilter | null = rawSmart && isSmart(rawSmart) ? rawSmart : null;

    const page = readPage(searchParams);
    const limit = readLimit(searchParams, 25, 100);
    const days = readLimit(new URLSearchParams({ limit: searchParams.get('days') ?? '' }), DEFAULT_DAYS, MAX_DAYS);

    // The strip's agent is the holder filter of the orders list; the chip and the smart filter are this screen's own.
    const params = new URLSearchParams(searchParams);
    params.delete('status');
    const agentId = searchParams.get('agentId')?.trim();
    if (agentId && agentId !== 'all') params.set('holderId', agentId);

    const createdAt: { gte?: Date; lte?: Date } = {};
    const from = searchParams.get('from')?.trim();
    const to = searchParams.get('to')?.trim();
    if (from) createdAt.gte = new Date(`${from}T00:00:00.000Z`);
    if (to) createdAt.lte = new Date(`${to}T23:59:59.999Z`);

    const built = ordersWhere(params, { createdAt });
    if (!built.ok) return refuse(400, built.error);

    const now = new Date();
    const base = applyQueueFilter(user, { companyId, storeId, ...built.where }, null) as Where;
    const visible = and(base, scopeWhere(now, days));

    const center = await readCenter({ companyId, storeId, country, now });
    const lastAttemptIds = await readLastAttemptIds(companyId, storeId, center.attemptsMax);
    const ctx = { lastAttemptIds, forced: center.forced };

    const bucketOnly = BUCKETS.filter((b): b is Exclude<Bucket, 'ALL'> => b !== 'ALL');
    const chosen = and(visible, bucket === 'ALL' ? null : bucketWhere(bucket), smart ? smartWhere(smart, ctx) : null, stage ? stageWhere(stage, now, { companyId, storeId }, ctx) : null);

    const [total, orders, bucketCounts, smartCounts, stageCounts, products, sources, regions, couriers] = await Promise.all([
      db.order.count({ where: chosen }),
      db.order.findMany({
        where: chosen,
        select: {
          id: true,
          orderNumber: true,
          confirmationStatus: true,
          claimedById: true,
          nextFollowUpAt: true,
          postponedUntil: true,
          winbackListAt: true,
          createdAt: true,
          product: { select: { id: true, name: true } },
          offer: { select: { name: true } },
          claimer: { select: { id: true, name: true } },
          issues: { where: { status: 'OPEN' }, select: { id: true }, take: 1 },
          claimHistory: { where: { action: { in: ['TRANSFERRED', 'OVERRIDDEN'] } }, select: { id: true }, take: 1 },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      Promise.all([db.order.count({ where: visible }), ...bucketOnly.map((b) => db.order.count({ where: and(visible, bucketWhere(b)) }))]),
      Promise.all(SMART_FILTERS.map((s) => db.order.count({ where: and(visible, smartWhere(s, ctx)) }))),
      Promise.all(STAGES.map((g) => db.order.count({ where: and(visible, stageWhere(g, now, { companyId, storeId }, ctx)) }))),
      // Discontinued products (INACTIVE) never appear in the filter.
      fresh
        ? null
        : db.product.findMany({
            where: { companyId, status: { not: 'INACTIVE' }, OR: [{ storeId }, { storeId: null }] },
            select: { id: true, name: true },
            orderBy: { name: 'asc' },
            take: 300,
          }),
      fresh ? null : db.order.groupBy({ by: ['source'], where: { companyId, storeId }, _count: { _all: true }, orderBy: { source: 'asc' }, take: 50 }),
      fresh ? null : db.region.findMany({ where: { countryId, isActive: true }, select: { id: true, name: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      fresh
        ? null
        : db.deliveryProvider.findMany({
            where: { companyId, isActive: true, OR: [{ storeId }, { storeId: null }] },
            select: { id: true, name: true },
            orderBy: { name: 'asc' },
          }),
    ]);

    // Attempts of this page's rows only — one grouped read.
    const ids = orders.map((o) => o.id);
    const grouped = ids.length ? await db.orderContactAttempt.groupBy({ by: ['orderId'], where: { orderId: { in: ids } }, _count: { _all: true } }) : [];
    const attemptsOf = new Map(grouped.map((g) => [g.orderId, g._count._all]));

    const rows: DistributionOrderRow[] = orders.map((o) => {
      const src = o as unknown as RowSource;
      const b = bucketOfRow(o);
      const attempts = attemptsOf.get(o.id) ?? 0;
      return {
        id: o.id,
        orderNumber: o.orderNumber,
        bucket: b,
        product: o.product ? { id: o.product.id, name: o.product.name } : null,
        offerName: o.offer?.name ?? null,
        holder: o.claimer ? { id: o.claimer.id, name: o.claimer.name } : null,
        attempts,
        attemptsMax: center.attemptsMax,
        next: nextStepOf(b, src, attempts, center.attemptsMax),
        manual: o.claimHistory.length > 0,
        forcedNow: (b === 'NO_ANSWER' && center.forced.noAnswer) || (b === 'RETURN' && center.forced.winback),
        lastAttempt: b === 'NO_ANSWER' && attempts >= center.attemptsMax - 1,
        createdAt: o.createdAt.toISOString(),
      };
    });

    const counts = { ALL: bucketCounts[0] } as Record<Bucket, number>;
    bucketOnly.forEach((b, i) => (counts[b] = bucketCounts[i + 1]));
    const smartOut = {} as Record<SmartFilter, number>;
    SMART_FILTERS.forEach((s, i) => (smartOut[s] = smartCounts[i]));

    const stagesOut = {} as Record<Stage, number>;
    STAGES.forEach((g, i) => (stagesOut[g] = stageCounts[i]));

    const body: DistributionOrdersResponse = {
      orders: rows,
      counts,
      smartCounts: smartOut,
      stageCounts: stagesOut,
      ...(products && sources && regions && couriers
        ? {
            options: {
              products,
              sources: sources.map((s) => s.source).filter(Boolean),
              regions,
              couriers,
            },
          }
        : {}),
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
    return NextResponse.json(body);
  } catch (error) {
    return apiErrorResponse(error);
  }
}

