import { db } from '../../db';
import { logAudit } from '../../audit';
import { readGameNumbers } from '../../game-numbers-store';
import { zonedParts } from '../../business-calendar';
import {
  OPEN_CONFIRMATION,
  capRefusal,
  ownedCounts,
  pullNextOrder,
  readyToPullWhere,
  returnsLimits,
  returnsModeOn,
  type CenterPick,
  type OwnedCounts,
} from '../../confirmation-queue';
import { routingWhereForPuller } from '../../routing-staff';
import { notHeldForOthersWhere } from '../../order-reservation';
import { readDeskAgents, type DeskCountry } from '../desk-context';
import { centerAt, readStoreCenter } from '../store-settings';
import { MANUAL_ASSIGNMENT_REASON, manualDoors, roomOf, spreadEvenly, type ManualDoors } from './manual-modes';

/**
 * MANUAL DISTRIBUTION — THE SERVER HALF (stage 4). Server only.
 *
 * NO SECOND CLAIM PATH. Giving an order to an agent is the transfer door (`POST /api/orders/:id/transfer`, called as a function: its own
 * key `confirmation.reassign`, its own audit line, its own «can she work it» test). An agent picking her order is the pull itself
 * (`pullNextOrder`) told which order to deal — so the hand limit, the no-attempt cap, «اسحب أول», the pull speed and the customer lock
 * are the pull's own, line for line. Nothing here writes an order's owner.
 *
 * WHAT THIS FILE ADDS IS ONLY THE GUARDS THE TRANSFER DOOR DOES NOT HAVE:
 *  · only an order of the queue (open, unclaimed, not held for a colleague): the transfer door would hand over an order somebody holds;
 *  · the target's hand limit and no-attempt cap (the transfer door asks neither).
 * Pull speed is the PULL's rule (her own `CLAIMED / PULL_NEXT` lines); a supervisor's hand-out is not a pull and is not counted by it.
 */

export interface ManualCtx {
  user: { id: string; name?: string | null };
  companyId: string;
  storeId: string;
  country: DeskCountry & { workHoursStart?: string | null; workHoursEnd?: string | null; weekendDays?: number[] | null };
}

export interface GiveResult {
  given: { orderId: string; agentId: string }[];
  refused: { orderId: string; code: string; said: string }[];
}

const NOT_IN_QUEUE = 'الطلب مش بالطابور — إما مأخوذ أو انحسم';
const CLOSED_ASSIGN = 'التوزيع اليدوي مش شغّال بهالمتجر';
const CLOSED_PICK = 'اختيار الطلب من الطابور مش مفتوح — المشرفة هي اللي بتوزّع';

/** The manual doors a store's saved settings open. Fails CLOSED: nothing saved, unreadable, or any error → both shut. */
export async function readManualDoors(companyId: string, storeId: string): Promise<ManualDoors> {
  try {
    const { doc, unreadable } = await readStoreCenter(db, companyId, storeId);
    if (unreadable) return { assign: false, pick: false };
    return manualDoors(centerAt(doc, Date.now()).rule);
  } catch {
    return { assign: false, pick: false };
  }
}

/** HER hand limit, as the claim door asks it (`returnsModeOn` → `returnsLimits`); off, the cap of 500. */
async function handLimitOf(ctx: ManualCtx, userId: string): Promise<number> {
  if (!(await returnsModeOn(db, ctx.companyId))) return (await readGameNumbers(db, ctx.companyId)).claimTotal;
  return (await returnsLimits(db, ctx.companyId, Date.now(), undefined, { userId, storeId: ctx.storeId, timezone: ctx.country.timezone })).handLimit;
}

/** Those of the desk who pressed «بداية الدوام» today, in the store's day, and have not ended it since — real attendance, as the pull reads it. */
async function checkedInToday(ids: readonly string[], companyId: string, timezone: string, now: Date): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const marks = await db.attendanceMark.findMany({
    where: { companyId, userId: { in: [...ids] }, kind: { in: ['CHECK_IN', 'CHECK_OUT'] }, at: { gte: new Date(now.getTime() - 26 * 3_600_000), lte: now } },
    orderBy: { at: 'asc' },
    select: { userId: true, kind: true, at: true },
  });
  const day = (at: Date) => {
    const p = zonedParts(at, timezone);
    return `${p.year}-${p.month}-${p.day}`;
  };
  const today = day(now);
  const last = new Map<string, string>();
  for (const m of marks) if (day(m.at) === today) last.set(m.userId, m.kind);
  return new Set(ids.filter((id) => last.get(id) === 'CHECK_IN'));
}

export interface DutyAgent {
  id: string;
  name: string;
  inHand: number;
  handLimit: number;
  room: number;
}

/** The agents who are on duty NOW and may pull (the desk of the store), with what each holds and how much room is left. Their numbers, for the supervisor only. */
export async function onDutyAgents(ctx: ManualCtx, now: Date = new Date()): Promise<DutyAgent[]> {
  const desk = await readDeskAgents(ctx.companyId, ctx.storeId, ctx.country);
  const on = await checkedInToday(desk.map((a) => a.id), ctx.companyId, ctx.country.timezone, now);
  const out: DutyAgent[] = [];
  for (const a of desk.filter((x) => on.has(x.id))) {
    const counts = await ownedCounts(db, { companyId: ctx.companyId, storeId: ctx.storeId }, a.id, now);
    const handLimit = await handLimitOf(ctx, a.id);
    out.push({ id: a.id, name: a.name, inHand: counts.total, handLimit, room: roomOf(counts, handLimit, (await readGameNumbers(db, ctx.companyId, now.getTime())).claimWithoutAttempt) });
  }
  return out;
}

export interface QueueRow {
  id: string;
  orderNumber: string;
  confirmationStatus: string;
  createdAt: string;
  product: string | null;
  city: string | null;
}

const QUEUE_PAGE = 200;

/**
 * The queue: orders nobody holds. `forUserId` (an agent picking) hides what is held for a colleague — her own list is only what SHE may take.
 * Order number, product and city: no name, no phone, no street.
 */
export async function queueRows(ctx: Pick<ManualCtx, 'companyId' | 'storeId'>, opts: { forUserId?: string; routing?: object | null } = {}, now: Date = new Date()): Promise<QueueRow[]> {
  const where = readyToPullWhere({ companyId: ctx.companyId, storeId: ctx.storeId }, opts.forUserId, now);
  const rows = await db.order.findMany({
    where: opts.routing ? { AND: [where, opts.routing] } : where,
    orderBy: { createdAt: 'asc' },
    take: QUEUE_PAGE,
    select: {
      id: true,
      orderNumber: true,
      confirmationStatus: true,
      createdAt: true,
      customer: { select: { city: true } },
      items: { select: { productName: true }, take: 1 },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    orderNumber: r.orderNumber,
    confirmationStatus: r.confirmationStatus,
    createdAt: r.createdAt.toISOString(),
    product: r.items[0]?.productName ?? null,
    city: r.customer?.city ?? null,
  }));
}

/** How the transfer door is called: as a function, inside this request, so its session, its key and its audit line are the ones it always has. */
async function throughTransferDoor(orderId: string, agentId: string): Promise<{ ok: true } | { ok: false; code: string; said: string }> {
  const { POST } = await import('@/app/api/orders/[id]/transfer/route');
  const res = await POST(
    new Request(`http://internal/api/orders/${encodeURIComponent(orderId)}/transfer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetUserId: agentId, reason: MANUAL_ASSIGNMENT_REASON }),
    }),
    { params: Promise.resolve({ id: orderId }) }
  );
  if (res.ok) return { ok: true };
  const body = (await res.json().catch(() => ({}))) as { errorAr?: string; error?: string; code?: string };
  return { ok: false, code: body.code ?? `HTTP_${res.status}`, said: body.errorAr ?? body.error ?? 'ما انحوّل الطلب' };
}

type Gives = readonly { orderId: string; agentId: string }[];

/**
 * Hands the orders over, one by one, each through the transfer door. Every order is re-checked against the queue just before its hand-over
 * and against its target's caps as they stand after the ones given before it.
 */
async function handOver(ctx: ManualCtx, gives: Gives, now: Date): Promise<GiveResult> {
  const scope = { companyId: ctx.companyId, storeId: ctx.storeId };
  const result: GiveResult = { given: [], refused: [] };
  const counts = new Map<string, { counts: OwnedCounts; hand: number }>();
  for (const { orderId, agentId } of gives) {
    // Only an order of the queue — open, unclaimed, store's own, not held for a colleague (the target is the one it may be held for).
    const inQueue = await db.order.findFirst({
      where: { id: orderId, ...scope, claimedById: null, confirmationStatus: { in: OPEN_CONFIRMATION }, shippingStatus: 'NOT_READY', AND: [notHeldForOthersWhere(agentId, now)] },
      select: { id: true },
    });
    if (!inQueue) {
      result.refused.push({ orderId, code: 'NOT_IN_QUEUE', said: NOT_IN_QUEUE });
      continue;
    }
    let held = counts.get(agentId);
    if (!held) {
      held = { counts: await ownedCounts(db, scope, agentId, now), hand: await handLimitOf(ctx, agentId) };
      counts.set(agentId, held);
    }
    // The caps, as the pull asks them: the hand limit (`capRefusal`) and the cap on orders in hand without a call attempt.
    const withoutAttemptCap = (await readGameNumbers(db, ctx.companyId, now.getTime())).claimWithoutAttempt;
    const full = capRefusal(held.counts, false, held.hand);
    if (full) {
      result.refused.push({ orderId, code: full.code, said: full.message });
      continue;
    }
    if (held.counts.withoutAttempt >= withoutAttemptCap) {
      result.refused.push({ orderId, code: 'CAP_WITHOUT_ATTEMPT', said: `عندها ${held.counts.withoutAttempt} طلب بلا محاولة اتصال — الحد ${withoutAttemptCap}.` });
      continue;
    }
    const moved = await throughTransferDoor(orderId, agentId);
    if (!moved.ok) {
      result.refused.push({ orderId, code: moved.code, said: moved.said });
      continue;
    }
    // Counted conservatively: a new order in her hand has had no call yet.
    held.counts = { ...held.counts, total: held.counts.total + 1, withoutAttempt: held.counts.withoutAttempt + 1 };
    result.given.push({ orderId, agentId });
  }
  if (result.given.length > 0 || result.refused.length > 0) {
    await logAudit({
      companyId: ctx.companyId,
      userId: ctx.user.id,
      action: 'CONFIRMATION_MANUAL_ASSIGN',
      entity: 'Store',
      entityId: ctx.storeId,
      newData: { reason: MANUAL_ASSIGNMENT_REASON, given: result.given.length, refused: result.refused.length, orderIds: result.given.map((g) => g.orderId) },
    }).catch(() => undefined);
  }
  return result;
}

export type ManualRefusal = { refused: true; status: number; code: string; said: string };

/** «أعطي المحدّد لـ …». The target is anybody the transfer door lets work an order; the guards above and the door's own run per order. */
export async function giveSelected(ctx: ManualCtx, orderIds: readonly string[], agentId: string): Promise<GiveResult | ManualRefusal> {
  if (!(await readManualDoors(ctx.companyId, ctx.storeId)).assign) return { refused: true, status: 409, code: 'MANUAL_CLOSED', said: CLOSED_ASSIGN };
  return handOver(ctx, [...new Set(orderIds)].map((orderId) => ({ orderId, agentId })), new Date());
}

/** «وزّع الطابور بالتساوي»: over the agents on duty who may pull, never past anyone's room. The orders are the selected ones, or the head of the queue. */
export async function spreadQueue(ctx: ManualCtx, orderIds?: readonly string[]): Promise<(GiveResult & { left: string[] }) | ManualRefusal> {
  if (!(await readManualDoors(ctx.companyId, ctx.storeId)).assign) return { refused: true, status: 409, code: 'MANUAL_CLOSED', said: CLOSED_ASSIGN };
  const now = new Date();
  const agents = await onDutyAgents(ctx, now);
  if (agents.length === 0) return { refused: true, status: 409, code: 'NOBODY_ON_DUTY', said: 'ما في موظفة بالدوام هلّق — ما في لمين أوزّع' };
  const ids = orderIds ? [...new Set(orderIds)] : (await queueRows(ctx, {}, now)).map((r) => r.id);
  const plan = spreadEvenly(ids, agents);
  const done = await handOver(ctx, plan.gives, now);
  return { ...done, left: plan.left };
}

export type PickResult =
  | { ok: true; orderId: string; asked: string; gotInstead: boolean }
  | { ok: false; status: number; code: string; said: string };

/**
 * «اسحبيه»: the pull, dealing the order she chose. Whatever the pull refuses — the hand limit, the untouched order she must work first, the
 * no-attempt cap, «الشغل أول», the pace — it refuses here with its own code and words. If she holds an order reserved for her, the pull
 * gives that first (its rule); the answer says so.
 */
export async function pickFromQueue(ctx: ManualCtx & { user: { id: string; role: string } }, orderId: string): Promise<PickResult> {
  if (!(await readManualDoors(ctx.companyId, ctx.storeId)).pick) return { ok: false, status: 409, code: 'PICK_CLOSED', said: CLOSED_PICK };
  const now = new Date();
  const cal = {
    workHoursStart: ctx.country.workHoursStart ?? undefined,
    workHoursEnd: ctx.country.workHoursEnd ?? undefined,
    weekendDays: ctx.country.weekendDays ?? undefined,
    timezone: ctx.country.timezone,
  } as Parameters<typeof pullNextOrder>[2];
  const scope = { companyId: ctx.companyId, storeId: ctx.storeId };
  const routing = await routingWhereForPuller({ scope, userId: ctx.user.id, cal, now });
  // The one order she chose, if it is still pullable BY HER: the pull's own predicate, her routing filter included.
  const chosen: CenterPick = async (tx, ask) => {
    const hit = await tx.order.findFirst({
      where: { id: orderId, AND: [readyToPullWhere(ask.scope, ask.forUserId, ask.now, ask.returns), ...(ask.only ? [ask.only] : [])] },
      select: { id: true },
    });
    return hit ? { id: hit.id, step: 'OLDEST', forced: false } : null;
  };
  const result = await pullNextOrder(scope, { id: ctx.user.id, role: ctx.user.role }, cal, now, { ...(routing ? { routing } : {}), center: chosen });
  if (!result.ok || !result.orderId) {
    const refusal = result.refusal;
    if (!refusal || refusal.code === 'QUEUE_EMPTY') return { ok: false, status: 409, code: 'NOT_IN_QUEUE', said: NOT_IN_QUEUE };
    return { ok: false, status: 409, code: refusal.code, said: refusal.message };
  }
  await logAudit({
    companyId: ctx.companyId,
    userId: ctx.user.id,
    action: 'CONFIRMATION_MANUAL_PICK',
    entity: 'Order',
    entityId: result.orderId,
    newData: { reason: MANUAL_ASSIGNMENT_REASON, by: ctx.user.id, asked: orderId },
  }).catch(() => undefined);
  return { ok: true, orderId: result.orderId, asked: orderId, gotInstead: result.orderId !== orderId };
}
