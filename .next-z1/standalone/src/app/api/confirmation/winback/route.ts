import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { zodMessage } from '@/lib/zod-message';
import { logAudit } from '@/lib/audit';
import type { Prisma } from '@prisma/client';
import { LOST_STATUSES, returnedAfterShipping, returnLabel, winbackVerdict, type WinbackSource } from '@/lib/winback';
import { REJECTION_REASON_AR } from '@/lib/confirmation-workflow';
// The one creator (`offerOne`): every win-back order is raised there, under the old rules and the new.
import { offerOne } from '@/lib/winback-creator';
import { winbackPolicy } from '@/lib/winback-policy';
import { effectiveWinbackRule } from '@/lib/winback-offers';
import { offerQuoter } from '@/lib/winback-quote';
import { dealEvenly, winbackTakers } from '@/lib/winback-takers';
import { winbackRule } from '@/lib/winback-rule';
import { cadenceSince } from '@/lib/no-answer-cadence-switch';
import { PERIODS, baseWhere, isReason, periodWhere, reasonWhere, viewWhere, winbackFilters } from '@/lib/winback-filters';
import { customerWinbackVerdicts } from '@/lib/winback-customer';
import { readWinbackPrices, winbackUnitCost, type Pieces } from '@/lib/winback-prices';
import {
  BULK_MAX, BULK_SCAN, SKIP_AR, bulkAgents, customersWithALiveOrder, planBulk, readCandidates, type SkipCode,
} from '@/lib/winback-bulk';
import { handToList, offeredBeforeWhere } from '@/lib/winback-private-list';
import { readWinbackPage, winbackFacts } from '@/lib/winback-list';
import { readLimit, readPage } from '@/lib/numeric-input';
import { noteCustomersHandedOut } from '@/lib/pii-alert';
import { nothingCameBack } from '@/lib/written-off';
import { fixedCostsOf } from '@/lib/product-fixed-cost';

/**
 * GET  /api/confirmation/winback — the lost orders worth one more call.
 * POST /api/confirmation/winback — make the offer: a NEW order, with a discount.
 *
 * WHY A NEW ORDER AND NOT THE OLD ONE BACK.
 *
 * Reviving the rejected order would be the shorter code and the wrong
 * record. It was rejected — that is a fact with a date, a reason and a
 * person, and «أين نخسر الطلبات» counts it. Flipping its status back to NEW
 * erases the loss from every report that reads `confirmationStatus`, so the
 * month would show fewer rejections the harder we worked at winning them
 * back. And REJECTED is terminal in `CONFIRMATION_TRANSITIONS`, which this
 * door does not open for everybody in order to do one thing.
 *
 * So the loss stays a loss and the offer is a new attempt with its own
 * outcome — which also gives the whole idea a conversion rate. It is the
 * pattern the region transfer already uses: close the old leg, raise a
 * fresh order, link the two with `replacesOrderId`.
 *
 * AND ONCE IS ONCE, enforced by the database rather than by this file:
 * `replacesOrderId` is `@unique`, so a second offer on the same rejected
 * order cannot be written even by two people pressing at the same moment.
 *
 * AND A PARCEL THAT CAME BACK IS OFFERED THE SAME WAY (28/10). The owner asked
 * for the lost orders «قبل الشحن وبعد»: a return the desk received is read by
 * the same verdict, held to the same ceiling, and raised as the same new order
 * through the same door below — only its note names it a return instead of
 * printing a rejection code it does not have.
 */

const offerSchema = z.object({
  orderId: z.string().uuid(),
  discount: z.number().finite().min(0).max(1_000_000),
  note: z.string().trim().max(500).optional(),
});

/**
 * READ IN PAGES, ONE VIEW AT A TIME, UNDER THE OWNER'S RULE.
 *
 * «استرجاع الملغى — اعملو صفحات + فلاتر + بحث، والأهم شو القاعدة تبعو لاني ممكن
 * اعدلها». The list used to read the last five hundred lost orders, ask «is this
 * one eligible?» of each in memory, and cut at five hundred BEFORE asking — so a
 * month with six hundred lost orders silently lost the oldest hundred. Now the
 * question is in the query (`winback-filters.ts`), the answer is counted, and
 * what is left is read in pages of 25.
 *
 *   ?view=ready|cooling|skipped   the work (default) · the ones still cooling · the refused
 *   ?reason=<code>                why it was cancelled
 *   ?product=<name>               which product
 *   ?period=7|30|90               cancelled — or the return received — within the last N days
 *   ?shipping=before|after        lost before it shipped · shipped (and came back, for the work)
 *   ?q=                           order number, reference, name, phone, product
 *   ?page= ?limit=                25 a page, 100 at most
 *
 * An unknown value is a 400 in Arabic, never a quiet «everything». The RULE is
 * the company's own (`Company.settings.winback`, edited in `./rule`), read here
 * and in the offer below — so the two can never apply different rules to one
 * order — and it is sent along, with whether this person may change it.
 */
export async function GET(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('confirmation.supervise');

    const now = new Date();
    const params = new URL(req.url).searchParams;
    // The plan's switch rides beside the rule (one cached read, off on any failure): the screen words the rule's «no answer» tick by it (the planner 15/11, answer 6).
    const [companyRule, planSince] = await Promise.all([winbackRule(companyId), cadenceSince(db, companyId)]);
    // The store's new rules (null = today): the list, its counts and each row's verdict are then judged under them, as the offer is.
    const policy = await winbackPolicy(db, companyId, storeId, now);
    const rule = policy ? effectiveWinbackRule(companyRule, policy) : companyRule;

    const parsed = winbackFilters(params, { now, rule });
    if (!parsed.ok) return NextResponse.json({ error: parsed.error, errorAr: parsed.errorAr }, { status: 400 });

    const base = baseWhere({ companyId, storeId }, rule, now);
    const [page, facts] = await Promise.all([
      readWinbackPage<Record<string, any>>(db, {
        base,
        viewClause: parsed.viewClause,
        clauses: parsed.clauses,
        page: readPage(params),
        limit: readLimit(params, 25, 100),
        select: {
          id: true, orderNumber: true, confirmationStatus: true, rejectionReason: true,
          rejectionNote: true, shippedAt: true, sellingPrice: true, discountAmount: true,
          quantity: true, currency: true, productNameSnapshot: true, createdAt: true,
          // Whether a parcel that left came back, why, and when the desk received it.
          shippingStatus: true, returnReason: true, deliveryFailureReason: true,
          returnReceipt: { select: { inspectedAt: true, receivedQty: true, damagedQty: true, missingQty: true } },
          customer: { select: { id: true, fullName: true, phone: true } },
          replacedBy: { select: { orderNumber: true } },
          // Whether this order is itself somebody's second chance.
          replaces: { select: { orderNumber: true } },
        },
      }),
      winbackFacts(db, { base, view: parsed.view, rule, now }),
    ]);
    const orders = page.rows;

    /**
     * WHEN IT WAS ACTUALLY CLOSED.
     *
     * The order carries no rejection timestamp — `confirmedAt` exists and
     * nothing matching it does. `updatedAt` is not it either: any later edit
     * moves it, so a note added yesterday would reset a customer's cooling
     * period to yesterday and hide them for another fortnight.
     *
     * The status log holds the real moment, and the LAST one is the one
     * that counts: an order rejected, re-opened and rejected again cools
     * from the second time.
     *
     * AND BOTH WORDS FOR IT, not just the first one — REJECTED and CANCELLED
     * (`LOST_STATUSES`). The lookup asked for REJECTED alone once, and every
     * cancelled order arrived with no closing date and the verdict said
     * «لا تاريخَ لإلغائه» about an order whose cancellation is stamped in the log.
     *
     * Read for THIS PAGE's orders only — the page is 25 and so is the lookup.
     * (The filters, which must reason about every order, do it inside the query.)
     */
    const logs = orders.length
      ? await db.orderStatusLog.findMany({
          where: {
            orderId: { in: orders.map((o) => o.id) },
            statusType: 'CONFIRMATION',
            newValue: { in: [...LOST_STATUSES] },
          },
          orderBy: { createdAt: 'desc' },
          select: { orderId: true, createdAt: true },
        })
      : [];
    const rejectedAt = new Map<string, Date>();
    for (const l of logs) if (!rejectedAt.has(l.orderId)) rejectedAt.set(l.orderId, l.createdAt);
    // The customer's own rule (two cancellations, `winback-customer.ts`), for THIS PAGE's customers: a row the offer would refuse says so.
    const customerIds = orders.map((o) => o.customer?.id).filter((id): id is string => typeof id === 'string');
    const customers = customerIds.length ? await customerWinbackVerdicts(db, { companyId, storeId }, customerIds) : new Map();

    const rows = orders.map((o) => {
      const source: WinbackSource = {
        confirmationStatus: o.confirmationStatus,
        rejectionReason: o.rejectionReason,
        rejectedAt: rejectedAt.get(o.id) ?? null,
        shippedAt: o.shippedAt,
        shippingStatus: o.shippingStatus,
        returnReceivedAt: o.returnReceipt && !nothingCameBack(o.returnReceipt) ? o.returnReceipt.inspectedAt : null,
        returnNothingCameBack: o.returnReceipt ? nothingCameBack(o.returnReceipt) : false,
        deliveryFailureReason: o.deliveryFailureReason,
        replacedByOrderNumber: o.replacedBy?.orderNumber ?? null,
        replacesOrderNumber: o.replaces?.orderNumber ?? null,
        sellingPrice: Number(o.sellingPrice ?? 0),
        discountAmount: Number(o.discountAmount ?? 0),
        createdAt: o.createdAt,
      };
      // The row says in words WHICH rule put it in this view — a supervisor reading
      // «مكرَّر — البضاعة عنده أصلاً» learns the rule instead of wondering where an order went.
      const orderVerdict = winbackVerdict(source, now, rule);
      const who = o.customer?.id ? customers.get(o.customer.id) : undefined;
      const verdict = orderVerdict.eligible && who && !who.eligible ? { eligible: false as const, code: who.code, reason: who.reason } : orderVerdict;
      return {
        id: o.id,
        orderNumber: o.orderNumber,
        customer: o.customer,
        product: o.productNameSnapshot,
        quantity: o.quantity,
        sellingPrice: Number(o.sellingPrice ?? 0),
        discountAmount: Number(o.discountAmount ?? 0),
        currency: o.currency,
        rejectionReason: o.rejectionReason,
        rejectionNote: o.rejectionNote,
        rejectedAt: rejectedAt.get(o.id) ?? null,
        // A parcel that came back is named a return, in words — never the courier's code, never the prose a
        // write-off or a transfer typed into `returnReason` (which is why that column is not sent at all).
        returnLabel: returnedAfterShipping(source) ? returnLabel(o) : null,
        returnReceivedAt: o.returnReceipt && !nothingCameBack(o.returnReceipt) ? o.returnReceipt.inspectedAt : null,
        verdict,
      };
    });

    // Contact details left the building; the tally is the person's, not
    // this screen's. See noteCustomersHandedOut. Only the page that was sent.
    await noteCustomersHandedOut({ companyId, storeId, user, where: 'استعادة العملاء', rows: orders });

    return NextResponse.json({
      rows,
      pagination: { total: page.total, page: page.page, limit: page.limit, totalPages: page.totalPages },
      facts,
      // The COMPANY's rule, as ever: «عدّل القاعدة» opens on it and saves it. What this store's new rules replace is said beside it.
      rule: companyRule,
      // Present ONLY with the plan on, so the switch-off payload keeps the keys it always had: the screen reads `cadenceOn === true` and nothing else.
      ...(planSince ? { cadenceOn: true } : {}),
      // Present ONLY while the store's new win-back rules act: no typed discount, the price from the product's offers.
      ...(policy
        ? {
            centerRules: {
              afterDays: rule.coolingDays,
              reasons: policy.reasons
                .filter((r) => rule.reasons.includes(r.code))
                .map((r) => ({ code: r.code, label: REJECTION_REASON_AR[r.code] ?? r.code, pricing: r.pricing })),
            },
          }
        : {}),
      // The screen offers «عدّل القاعدة» to somebody who can change it; the route that changes it asks again.
      canEditRule: can(user, 'offers.rules'),
      // And «اعرضه من جديد» is the offer's own box (PR-7): seeing the list is not enough to press it.
      canOffer: can(user, 'confirmation.winback'),
      applied: parsed.applied,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireContext();
    // The offer is its OWN box (`confirmation.winback`, PR-7), given to whoever supervised the list before. Reading the
    // list keeps `confirmation.supervise`.
    await requirePermission('confirmation.winback');

    const body: unknown = await req.json().catch(() => null);
    // «وزّع على الموظفات» (the bulk run) is this same door with an `action`: it makes every order through `offerOne` below — the one creator.
    if (isBulkBody(body)) return await bulk(ctx, body);

    const parsed = offerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    }
    const done = await offerOne(ctx, parsed.data);
    if (done.ok && done.offer && done.storeId) {
      const listedTo = await listUnderNewRules(ctx, done.body.order.id, done.storeId);
      return NextResponse.json({ ...done.body, listed: !!listedTo }, { status: done.status });
    }
    return NextResponse.json(done.body, { status: done.status });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

type Ctx = Awaited<ReturnType<typeof requireContext>>;

/**
 * UNDER A STORE'S NEW WIN-BACK RULES a single press goes where every win-back goes there: the private list of whoever takes win-back and
 * has the fewest open rows. Nobody takes it: the order waits as «انعرض من قبل», for a manager to hand out. Never the general pull.
 */
async function listUnderNewRules(ctx: Ctx, orderId: string, storeId: string): Promise<string | null> {
  const scope = { companyId: ctx.companyId, storeId };
  const [dealt] = dealEvenly([orderId], await winbackTakers(scope, ctx.country));
  if (!dealt) return null;
  return (await handToList(db, { ...scope, orderId, agentId: dealt.agentId, byUserId: ctx.user.id, now: new Date() })) ? dealt.agentId : null;
}

/* ───────────────────────── «وزّع على الموظفات» — the bulk run (`winback-bulk.ts`, `winback-private-list.ts`) ───────────────────────── */

const agentIdsSchema = z.array(z.string().min(1).max(64)).min(1).max(50);
const bulkSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('bulk-preview'),
    productId: z.string().min(1).max(64).optional(),
    reason: z.string().min(1).max(64).optional(),
    period: z.enum(PERIODS).optional(),
    count: z.number().int().min(1).max(BULK_MAX),
    agentIds: agentIdsSchema,
  }),
  z.object({ action: z.literal('bulk-run'), orderIds: z.array(z.string().uuid()).min(1).max(BULK_MAX), agentIds: agentIdsSchema }),
  // «انعرض من قبل»: list orders let go untouched after three days, handed out again — no new order is made.
  z.object({ action: z.literal('rehand-preview'), count: z.number().int().min(1).max(BULK_MAX), agentIds: agentIdsSchema }),
  z.object({ action: z.literal('rehand-run'), orderIds: z.array(z.string().uuid()).min(1).max(BULK_MAX), agentIds: agentIdsSchema }),
]);

const BULK_ACTIONS = ['bulk-preview', 'bulk-run', 'rehand-preview', 'rehand-run'];
const isBulkBody = (b: unknown): b is Record<string, unknown> =>
  !!b && typeof b === 'object' && BULK_ACTIONS.includes(String((b as { action?: unknown }).action));

const bulkRefuse = (errorAr: string, code: string, status = 400) => NextResponse.json({ error: errorAr, errorAr, code }, { status });

type RowResult = { orderId: string; orderNumber: string; ok: boolean; agentId?: string; newOrderNumber?: string; code?: string; reasonAr?: string };

/**
 * TWO PRESSES. `bulk-preview` reads the pool under the filters and answers the plan — which orders, to whom, what is skipped and why —
 * and writes nothing. `bulk-run` takes the order ids the preview answered and makes them, one at a time, through `offerOne` at the
 * server's 3-piece price, then hands each to her agent's PRIVATE list (`handToList`) — outside her hand limit. Run twice with the same
 * ids, the second makes nothing: every order is already offered (its source has `replacedBy`; the unique link refuses a race). A price
 * in the body is never read: zod drops it. `rehand-*` hands out again what a list let go («انعرض من قبل») — the same order, no new one.
 *
 * Manager only: the offer's box AND «إسناد الطلبات» (`orders.assign`, the transfer door's key for handing an order to anybody). Not
 * `confirmation.reassign`: the confirmation agent's live template holds it (and the offer's box), and an agent must not hand out
 * two hundred orders.
 */
async function bulk(ctx: Ctx, body: Record<string, unknown>): Promise<Response> {
  await requirePermission('orders.assign');
  const parsed = bulkSchema.safeParse(body);
  if (!parsed.success) return bulkRefuse(zodMessage(parsed.error), 'INVALID_BODY');
  const { companyId, storeId, user } = ctx;
  if (!storeId) return bulkRefuse('اختار متجر قبل التوزيع.', 'STORE_REQUIRED');
  const scope = { companyId, storeId };
  const input = parsed.data;
  const now = new Date();

  const agents = await bulkAgents(scope, input.agentIds);
  if (agents.length !== new Set(input.agentIds).size) {
    return bulkRefuse('في موظفة من اللي اخترتهن ما بتقدر تستلم طلبات بهالمتجر.', 'INVALID_AGENT');
  }
  // The store's new rules (null = today): a win-back goes only to whoever takes win-back there.
  const policy = await winbackPolicy(db, companyId, storeId, now);
  if (policy) {
    const takes = new Set((await winbackTakers(scope, ctx.country)).map((a) => a.id));
    if (!input.agentIds.every((id) => takes.has(id))) return bulkRefuse('في موظفة من اللي اخترتهن ما بتاخد استرجاع بهالمتجر.', 'NOT_A_WINBACK_TAKER');
  }
  // The agents in the order the manager picked them, so the even split starts where she started.
  const ordered = input.agentIds.filter((id, i, all) => all.indexOf(id) === i).map((id) => agents.find((a) => a.id === id)!);
  const perAgentOf = (counts: Record<string, number>) => ordered.map((a) => ({ id: a.id, name: a.name, listOpen: a.listOpen, count: counts[a.id] ?? 0 }));

  if (input.action === 'rehand-preview' || input.action === 'rehand-run') {
    const rows = await db.order.findMany({
      where: { ...offeredBeforeWhere(scope), ...(input.action === 'rehand-run' ? { id: { in: input.orderIds } } : {}) },
      orderBy: [{ winbackListAt: 'desc' }, { id: 'desc' }],
      take: input.action === 'rehand-run' ? input.orderIds.length : input.count,
      select: { id: true, orderNumber: true },
    });
    const counts: Record<string, number> = {};
    const plan = rows.map((r, i) => {
      const agentId = ordered[i % ordered.length].id;
      counts[agentId] = (counts[agentId] ?? 0) + 1;
      return { orderId: r.id, orderNumber: r.orderNumber, agentId };
    });
    if (input.action === 'rehand-preview') return NextResponse.json({ planned: plan, perAgent: perAgentOf(counts) });
    const results: RowResult[] = input.orderIds
      .filter((id) => !rows.some((r) => r.id === id))
      .map((id) => ({ orderId: id, orderNumber: '', ok: false, code: 'NOT_OFFERED_BEFORE', reasonAr: 'مش من اللي انعرضوا من قبل (أو انوزّع للتو)' }));
    for (const p of plan) {
      const ok = await handToList(db, { ...scope, orderId: p.orderId, agentId: p.agentId, byUserId: user.id, now, rehand: true });
      results.push(
        ok
          ? { orderId: p.orderId, orderNumber: p.orderNumber, ok, agentId: p.agentId }
          : { orderId: p.orderId, orderNumber: p.orderNumber, ok, code: 'TAKEN_MEANWHILE', reasonAr: 'انوزّع للتو من ضغطة تانية' }
      );
    }
    return finishRun(ctx, 'WINBACK_REHAND_RUN', input.orderIds.length, results, ordered);
  }

  const companyRule = await winbackRule(companyId);
  const rule = policy ? effectiveWinbackRule(companyRule, policy) : companyRule;
  // «أسعار الاسترجاع» (1 or 3 pieces) are not read under the new rules: the price comes from the product's own offers.
  const prices = policy ? {} : await readWinbackPrices(companyId);
  // The pool's «ready» view — the very filter the list shows — narrowed by the manager's choices. An order already offered (its
  // `replacedBy` is set — the 165 handed out by hand on 25/11 among them) is never in it.
  const clauses: Prisma.OrderWhereInput[] = [viewWhere('ready', rule, now)];
  if (input.action === 'bulk-preview') {
    if (input.reason) {
      if (!isReason(input.reason)) return bulkRefuse(`سبب الإلغاء غير معروف: ${input.reason}`, 'INVALID_REASON');
      clauses.push(reasonWhere(input.reason));
    }
    if (input.period) clauses.push(periodWhere(input.period, now, rule));
    if (input.productId) clauses.push({ OR: [{ items: { some: { productId: input.productId } } }, { items: { none: {} }, productId: input.productId }] });
  } else {
    clauses.push({ id: { in: input.orderIds } });
  }
  const read = await readCandidates({ ...baseWhere(scope, rule, now), AND: clauses }, input.action === 'bulk-preview' ? BULK_SCAN : input.orderIds.length);
  // What ONE piece of the new order costs — the floor the price is held above, read exactly as the creator costs it (`winbackUnitCost`):
  // the owner's fixed figure, else the cancelled order's own cost over its own pieces. Never the old quantity's cost copied.
  const figures = await fixedCostsOf(db, companyId, [...new Set(read.flatMap((c) => c.lines.map((l) => l.productId)))]);
  const candidates = read.map((c) => ({
    ...c,
    unitCost: winbackUnitCost(figures.get(c.lines[0]?.productId ?? ''), c.oldCost, c.lines.reduce((n, l) => n + l.quantity + l.freeQuantity, 0)).unit,
  }));
  const customerIds = candidates.map((c) => c.customerId);
  const [customers, liveCustomers] = await Promise.all([customerWinbackVerdicts(db, scope, customerIds), customersWithALiveOrder(scope, customerIds)]);
  const quote = policy
    ? await offerQuoter({ ...scope, policy, candidates, minorUnit: ctx.country.minorUnit, currency: ctx.country.currencyCode, now })
    : undefined;
  const plan = planBulk({
    candidates,
    count: input.action === 'bulk-preview' ? input.count : input.orderIds.length,
    agents: ordered,
    customers,
    liveCustomers,
    prices,
    ...(quote ? { quote } : {}),
  });
  const skipped = Object.entries(plan.skipped).map(([code, count]) => ({ code, count, reasonAr: SKIP_AR[code as SkipCode] ?? code }));

  if (input.action === 'bulk-preview') {
    const offeredBefore = await db.order.count({ where: offeredBeforeWhere(scope) });
    return NextResponse.json({ planned: plan.planned, perAgent: perAgentOf(plan.perAgent), skipped, scanned: candidates.length, offeredBefore });
  }

  // THE RUN — one order at a time, in the planned order. Each row answers for itself; a failure never stops the next.
  const results: RowResult[] = [];
  const found = new Set(candidates.map((c) => c.orderId));
  for (const id of input.orderIds) {
    if (!found.has(id)) results.push({ orderId: id, orderNumber: '', ok: false, code: 'NOT_IN_POOL', reasonAr: 'ما عاد بقايمة الجاهز (انعرض أو تغيّر)' });
  }
  for (const s of plan.skippedRows) results.push({ orderId: s.orderId, orderNumber: s.orderNumber, ok: false, code: s.code, reasonAr: SKIP_AR[s.code] });
  for (const p of plan.planned) {
    const customerId = candidates.find((c) => c.orderId === p.orderId)!.customerId;
    try {
      // Re-asked at the press: another manager's run may have just given this customer an order.
      if ((await customersWithALiveOrder(scope, [customerId])).has(customerId)) {
        results.push({ orderId: p.orderId, orderNumber: p.orderNumber, ok: false, code: 'CUSTOMER_HAS_LIVE_ORDER', reasonAr: SKIP_AR.CUSTOMER_HAS_LIVE_ORDER });
        continue;
      }
      const done = await offerOne(
        ctx,
        policy
          ? // The creator prices it from the product's offers itself; nothing priced here is handed to it.
            { orderId: p.orderId, discount: 0, note: 'توزيع جماعي — على عروض المنتج' }
          : { orderId: p.orderId, discount: 0, note: `توزيع جماعي — سعر الاسترجاع ${p.price} لـ${p.pieces} قطع`, priced: { price: p.price, pieces: p.pieces as Pieces } }
      );
      if (!done.ok) {
        const b = done.body as { error?: string; errorAr?: string; code?: string };
        results.push({ orderId: p.orderId, orderNumber: p.orderNumber, ok: false, code: b.code ?? 'REFUSED', reasonAr: b.errorAr ?? b.error ?? 'انرفض' });
        continue;
      }
      const listed = await handToList(db, { ...scope, orderId: done.body.order.id, agentId: p.agentId, byUserId: user.id, now });
      results.push(
        listed
          ? { orderId: p.orderId, orderNumber: p.orderNumber, ok: true, agentId: p.agentId, newOrderNumber: done.body.order.orderNumber }
          : { orderId: p.orderId, orderNumber: p.orderNumber, ok: false, newOrderNumber: done.body.order.orderNumber, code: 'NOT_LISTED', reasonAr: 'انعمل الطلب بس ما انحط بقايمتها (حدا مسكه للتو)' }
      );
    } catch (e) {
      // The unique link (`replacesOrderId`) refused a second offer — another press got there first. Nothing about the customer is logged.
      const race = (e as { code?: string })?.code === 'P2002';
      results.push({ orderId: p.orderId, orderNumber: p.orderNumber, ok: false, code: race ? 'ALREADY_OFFERED' : 'FAILED', reasonAr: race ? 'انعرض عليه للتو من ضغطة تانية' : 'تعذّر إنشاء الطلب' });
    }
  }
  return finishRun(ctx, 'WINBACK_BULK_RUN', input.orderIds.length, results, ordered);
}

/** One audit line per press — counts, agents and orders' ids only, never a customer field — and the per-row answer. */
async function finishRun(ctx: Ctx, action: string, asked: number, results: RowResult[], agents: ReadonlyArray<{ id: string }>): Promise<Response> {
  const made = results.filter((r) => r.ok);
  await logAudit({
    companyId: ctx.companyId,
    userId: ctx.user.id,
    action,
    entity: 'Company',
    entityId: ctx.companyId,
    newData: {
      storeId: ctx.storeId,
      asked,
      done: made.length,
      failed: results.length - made.length,
      perAgent: Object.fromEntries(agents.map((a) => [a.id, made.filter((r) => r.agentId === a.id).length])),
    },
  });
  return NextResponse.json({ created: made.length, failed: results.length - made.length, results });
}
