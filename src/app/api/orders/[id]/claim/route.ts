import { offTheListIf } from '@/lib/winback-private-list';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { ORDER_ACCESS_STATUS, assertOrderAccess } from '@/lib/rbac';
import { ORDER_WORK_DOOR } from '@/lib/order-work-door';
import { atomicClaim, isLockActive, lockConfig, ownershipSnapshot } from '@/lib/order-locks';
import { logAudit } from '@/lib/audit';
import { apiError } from '@/lib/api-error';
import { can } from '@/lib/authorization';
import { STATE_LABEL_AR, deriveCoreState, getZone, type StateSource } from '@/lib/order-state';
import {
  ORDER_ALREADY_IN_QUEUE, ORDER_CLAIM_NOT_HELD, ORDER_NOT_FOUND, ORDER_PAST_CONFIRMATION, ORDER_STALE,
  ORDER_TAKEBACK_REASON, orderClaimedBy, orderDecidedStaysOut,
} from '@/lib/order-refusals';
import {
  capLoad, claimByNumberMessage, heldForHerWhere, mustHoldToWork, ownedCounts, pullRefusal, returnsLimits, returnsModeOn, stateOnRelease,
  USE_THE_PULL_CODE,
} from '@/lib/confirmation-queue';
import { readGameNumbers } from '@/lib/game-numbers-store';
import { reservedForOthersWhere, reservedMessage } from '@/lib/order-reservation';
import { reserveReturningCustomers } from '@/lib/reserve-returning-customers';
import { logDeskRefusal } from '@/lib/desk-refusals';

/**
 * POST /api/orders/[id]/claim        → claim + digital signature (NOT for an agent of the queue: she pulls — `USE_THE_PULL`, below)
 * DELETE /api/orders/[id]/claim      → release (self) — body/query: reason
 * POST /api/orders/[id]/claim?mode=override → SUPER_ADMIN override (reason required)
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId, country } = await requireContext();
    const { searchParams } = new URL(req.url);
    const mode = searchParams.get('mode');
    const body = await req.json().catch(() => ({}));
    const reason: string | undefined = body?.reason;

    // ── Override mode: SUPER_ADMIN only, reason mandatory ──
    if (mode === 'override') {
      if (!can(user, 'orders.unlock')) {
        return NextResponse.json({ error: 'Forbidden: missing required permission orders.unlock', errorAr: 'فكّ القفل للمشرف وحده.' }, { status: 403 });
      }
      if (!reason || reason.trim().length < 5) {
        return NextResponse.json({ error: 'Override requires a reason (min 5 chars)' }, { status: 400 });
      }

      const access = await assertOrderAccess(id, user, { companyId, storeId }, 'orders.view');
      if (!access.allowed) return NextResponse.json({ error: 'Order not found', errorAr: ORDER_NOT_FOUND }, { status: 404 });

      const order = access.order;
      const snap = ownershipSnapshot(order);
      const now = new Date();

      // SUPER_ADMIN override is a forced, audited takeover (atomic conditional too)
      const won = await db.order.updateMany({
        where: { id, companyId, version: order.version }, // prevent racing with an in-flight save
        data: {
          claimedById: user.id,
          claimedAt: now,
          currentOwnerId: user.id,
          assignedToId: user.id,
          assignedAt: now,
          signatureStatus: 'SIGNED',
          signedById: user.id,
          signedAt: now,
          // Break any active editing lock
          lockedById: null,
          lockedAt: null,
          lockExpiresAt: null,
          // F12: a list row (or a «انعرض من قبل» one) leaving by this door leaves the list WHOLE — all three marks — and rejoins the normal flow.
          ...offTheListIf(order),
          // Every ownership write bumps the version
          version: { increment: 1 },
        },
      });
      if (won.count !== 1) {
        return NextResponse.json({ error: 'Order is being modified concurrently. Retry the override.', errorAr: 'يُعدَّل الطلب الآن من مكان آخر. أعد المحاولة بعد لحظة.' }, { status: 409 });
      }

      await db.orderClaimHistory.create({
        data: {
          companyId, orderId: id, userId: user.id, action: 'OVERRIDDEN', reason: reason.trim(),
          metadata: JSON.stringify({ ...snap, newOwner: user.id, performedBy: user.id }),
        },
      });
      await db.orderActivity.create({
        data: {
          companyId, orderId: id, userId: user.id, action: 'ORDER_UPDATED',
          metadata: JSON.stringify({
            override: true, reason, previousOwnerId: snap.previousOwnerId, newOwner: user.name,
          }),
        },
      });
      await logAudit({
        companyId, userId: user.id, action: 'SUPER_ADMIN_OVERRIDE', entity: 'Order', entityId: id,
        previousData: snap, newData: { newOwner: user.id, reason },
      });

      return NextResponse.json({ success: true, mode: 'override' });
    }

    // ── Normal claim ──
    if (!can(user, 'orders.claim')) {
      return NextResponse.json({ error: 'Forbidden: missing required permission orders.claim', errorAr: 'لا تملك صلاحية سحب الطلبات من الطابور.' }, { status: 403 });
    }

    /**
     * ── AN AGENT TAKES AN ORDER BY PULLING THE NEXT ONE, NEVER BY ITS NUMBER (the independent review of #154, 2/11) ──
     *
     * This door takes ANY unheld order in ANY state — a confirmed one included (`atomicClaim` has no `confirmationStatus` in its
     * WHERE) — and skips the queue's order, which is the point of a queue. The live agent role holds `orders.claim`, so one request
     * with an order number was a way to pick an order out of the pool and to take one that was already decided.
     *
     * Nothing on screen asks for it from an agent: `useOrderOwnership.claim` has no caller (OrderDetailModal uses the lock and the
     * release only), `OrderResponsibility` calls `?mode=override` and DELETE, and no Telegram, system or app door posts here. So an
     * account bound by `mustHoldToWork` is refused, with the sentence that sends her to the pull, before anything is read or written —
     * not even the best-effort hold below. The owner's «استلمه أنا» (the override above), a manager (`orders.unlock` / `orders.assign`)
     * and a moderator (`orders.claim` with no `confirmation.work`) are not bound and take an order exactly as they did.
     */
    if (mustHoldToWork((permission) => can(user, permission))) {
      const said = claimByNumberMessage((permission) => can(user, permission));
      const refused = NextResponse.json({ error: said, errorAr: said, code: USE_THE_PULL_CODE }, { status: 403 });
      // «سجل الرفض» — the only write this refusal makes, and it never changes the answer (`desk-refusals.ts`).
      await logDeskRefusal({ companyId, storeId, userId: user.id, orderId: id, code: USE_THE_PULL_CODE, door: 'claim' });
      return refused;
    }

    // A returning customer's order is held for the agent who worked him last BEFORE anybody may take it — best-effort: a hold
    // that could not be written must never stop a claim (the order is then the shared queue's, as it was before holds). Asked
    // only of somebody who may claim: the hold write and the audience read behind it are not for any signed-in user to trigger.
    await reserveReturningCustomers({ companyId, storeId }, new Date(), { orderIds: [id], timezone: country?.timezone }).catch(() => 0);

    let access = await assertOrderAccess(id, user, { companyId, storeId });
    if (!access.allowed && access.reason === 'NOT_ASSIGNED') {
      // Self-scoped roles may claim orders from the CLAIMABLE QUEUE (same
      // predicate as applyQueueFilter 'available' in rbac.ts): unclaimed,
      // unsigned, still in the NEW intake stage. Without this the agent sees
      // the order in their queue but gets 403 when actually claiming it.
      const maybe = await db.order.findUnique({ where: { id } });
      const claimable =
        maybe &&
        maybe.companyId === companyId &&
        !maybe.claimedById &&
        maybe.signatureStatus === 'UNSIGNED' &&
        maybe.confirmationStatus === 'NEW';
      if (claimable) access = { allowed: true, order: maybe };
    }
    if (!access.allowed) {
      return NextResponse.json({ error: 'Order not found or not assigned to you', errorAr: ORDER_NOT_FOUND }, { status: ORDER_ACCESS_STATUS[access.reason] });
    }
    const order = access.order;

    // Already claimed by someone else → never allow stealing
    if (order.claimedById && order.claimedById !== user.id) {
      const claimer = await db.user.findUnique({ where: { id: order.claimedById }, select: { name: true } });
      return NextResponse.json(
        { error: `This order has already been claimed by ${claimer?.name ?? 'another employee'}.`, errorAr: orderClaimedBy(claimer?.name), code: 'ALREADY_CLAIMED', claimedBy: claimer?.name },
        { status: 409 }
      );
    }

    // Already claimed by me → idempotent success
    if (order.claimedById === user.id && order.signatureStatus === 'SIGNED') {
      return NextResponse.json({ success: true, alreadyClaimed: true, order });
    }

    /**
     * ── HELD FOR A COLLEAGUE WHO WORKED THIS CUSTOMER ──
     *
     * The order is in the queue and in her list with her name on it, and only she may take it (order-reservation.ts). The
     * owner and the supervisor take it over with «استلمه أنا», the override door above. Asked from the same filter the queue
     * and the write use, so the three cannot disagree.
     */
    if (order.claimedById !== user.id) {
      const held = await db.order.findFirst({
        where: { id, ...reservedForOthersWhere(user.id, new Date()) },
        select: { assignee: { select: { name: true } } },
      });
      if (held) {
        const said = reservedMessage(held.assignee?.name);
        return NextResponse.json(
          { error: said, errorAr: said, code: 'RESERVED_FOR_COLLEAGUE', heldFor: held.assignee?.name ?? null },
          { status: 409 }
        );
      }
    }

    /**
     * ── THE CAPS ARE ABOUT THE DESK, NOT ABOUT THE BUTTON ──
     *
     * «اسحب الطلب التالي» asks `pullRefusal` first: the 120 total, the 40
     * without a contact attempt, and C1's rule that an untouched order in
     * your hands comes before a new one. This door — take THIS order, by
     * id — asked none of them. No screen offers it, but the queue it
     * draws from is the same queue, and one hand-written request could
     * cherry-pick the good orders out of it all day with no limit at all.
     *
     * Only when she is TAKING it. Finishing a claim she already holds is
     * not a new order on her desk, and the caps already counted it.
     */
    if (order.claimedById !== user.id) {
      const counts = await ownedCounts(db, { companyId, storeId }, user.id);
      // «الطلب يرجع للطابور فوراً»: where it is on, the limit is its hand limit and the refusal says so; off, the cap of 500 as ever.
      // Request Q4b: HER hand limit — an owner's rule that names her (or her store) changes it for her alone.
      const hand = (await returnsModeOn(db, companyId))
        ? (await returnsLimits(db, companyId, Date.now(), undefined, { userId: user.id, storeId, timezone: country?.timezone })).handLimit
        : undefined;
      // «أرقام اللعبة»: the owner's two caps (the cached reader; the defaults are the old 500 and 40).
      const gn = await readGameNumbers(db, companyId);
      const limit = hand ?? gn.claimTotal;
      // At the cap because of what is held for her (RV706), THIS order may still be taken if it is one of those — it is already
      // counted. Asked only then: anywhere else the answer changes nothing.
      const atCapByHolds = counts.total < limit && capLoad(counts) >= limit;
      const takesHeldForHer =
        atCapByHolds &&
        !!(await db.order.findFirst({ where: { id, ...heldForHerWhere({ companyId, storeId }, user.id, new Date()) }, select: { id: true } }));
      const refusal = pullRefusal(counts, takesHeldForHer, hand, { total: gn.claimTotal, withoutAttempt: gn.claimWithoutAttempt });
      if (refusal) {
        await logDeskRefusal({ companyId, storeId, userId: user.id, orderId: id, code: refusal.code, door: 'claim' });
        return NextResponse.json(
          {
            error: refusal.message,
            errorAr: refusal.message,
            code: refusal.code,
            // The untouched-order refusal names the order it is about, so
            // whoever gets this can open it instead of hunting for it.
            ...(refusal.code === 'UNTOUCHED_ORDER'
              ? { orderId: refusal.orderId, orderNumber: refusal.orderNumber }
              : {}),
          },
          { status: 409 }
        );
      }
    }

    const now = new Date();
    const { lockDurationMs } = lockConfig();
    const won = await atomicClaim({
      orderId: id, userId: user.id, now,
      // F12: a claim by id takes the order off a private list, as every other take does (`offTheListIf`).
      offList: !!order.winbackListUserId,
      lockExpiresAt: new Date(now.getTime() + lockDurationMs), // self-lock on claim so editing can start immediately
    });

    if (!won) {
      // The write refuses an order held for a colleague too (`atomicClaim`'s gate). A hold that landed AFTER the check above is the
      // one race where nobody claimed anything: say whom it is held for, not «already claimed».
      const heldNow = await db.order.findFirst({
        where: { id, ...reservedForOthersWhere(user.id, new Date()) },
        select: { assignee: { select: { name: true } } },
      });
      if (heldNow) {
        const said = reservedMessage(heldNow.assignee?.name);
        return NextResponse.json(
          { error: said, errorAr: said, code: 'RESERVED_FOR_COLLEAGUE', heldFor: heldNow.assignee?.name ?? null },
          { status: 409 }
        );
      }
      // Lost the race — read fresh state to tell the user who won
      const fresh = await db.order.findUnique({ where: { id }, select: { claimedById: true } });
      const claimer = fresh?.claimedById
        ? await db.user.findUnique({ where: { id: fresh.claimedById }, select: { name: true } })
        : null;
      return NextResponse.json(
        { error: `This order has already been claimed by ${claimer?.name ?? 'another employee'}.`, errorAr: orderClaimedBy(claimer?.name), code: 'ALREADY_CLAIMED', claimedBy: claimer?.name },
        { status: 409 }
      );
    }

    // History + timeline + audit (only the winner writes these)
    await db.orderClaimHistory.create({
      data: {
        companyId, orderId: id, userId: user.id, action: 'CLAIMED',
        reason: reason?.trim() || null,
        metadata: JSON.stringify(ownershipSnapshot(order)),
      },
    });
    await db.orderActivity.create({
      data: {
        companyId, orderId: id, userId: user.id, action: 'CLAIMED',
        metadata: JSON.stringify({ claimedBy: user.name, signedBy: user.name, at: now.toISOString() }),
      },
    });
    await logAudit({
      companyId, userId: user.id, action: 'ORDER_CLAIMED', entity: 'Order', entityId: id,
      previousData: ownershipSnapshot(order), newData: { claimedById: user.id, signatureStatus: 'SIGNED' },
    });

    const freshOrder = await db.order.findUnique({
      where: { id },
      include: {
        claimer: { select: { id: true, name: true } },
        owner: { select: { id: true, name: true } },
        signer: { select: { id: true, name: true } },
      },
    });
    return NextResponse.json({ success: true, order: freshOrder });
  } catch (error) {
    const { body, status } = apiError(error);
    return NextResponse.json(body, { status });
  }
}

/** Release my claim (voluntary hand-back). */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId } = await requireContext();
    if (!can(user, 'orders.release')) {
      return NextResponse.json({ error: 'Forbidden: missing required permission orders.release' }, { status: 403 });
    }
    // Giving back the order she holds — the work door (order-work-door.ts).
    // The claim-by-id above keeps the old door: taking is the pull's job.
    const access = await assertOrderAccess(id, user, { companyId, storeId }, ORDER_WORK_DOOR);
    if (!access.allowed) return NextResponse.json({ error: 'Order not found', errorAr: ORDER_NOT_FOUND }, { status: 404 });

    const order = access.order;
    const mine = order.claimedById === user.id;
    /*
     * PULLING SOMEBODY ELSE'S ORDER BACK.
     *
     * The box on the order sheet draws «سحبه منه» and this door answered the
     * owner «ليس بين يديك» — a button the door refused. He pressed it three times.
     *
     * Owner and supervisor only: `orders.unlock`, the key the override door
     * (`?mode=override`) already asks, which only the owner, the company admin
     * and the manager hold. With the reason in writing, and only while the order
     * is still at the confirmation desk: past it the release below would put a
     * confirmed or shipped order back to NEW. After that the order is edited in
     * place or taken with the override.
     */
    const takingBack = !mine && can(user, 'orders.unlock');
    if (!mine && !takingBack) {
      return NextResponse.json({ error: 'لا تحمل هذا الطلب.', errorAr: ORDER_CLAIM_NOT_HELD }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const reason = searchParams.get('reason') || undefined;
    const now = new Date();
    const holderId = order.claimedById ?? order.currentOwnerId ?? null;

    const state = deriveCoreState(order as StateSource);
    const zone = getZone(state);
    const pastConfirmation = zone !== 'CONFIRMATION' && zone !== 'INTAKE';

    /*
     * THE HOLDER GIVING BACK A DECIDED ORDER DOES NOT REOPEN IT (ORD-2026-1166, 1/11).
     *
     * The write below sets the order to NEW, and NEW is what the queue hands out. The pull-back was refused past the confirmation
     * desk; the holder's own release was not — so an agent who had confirmed or rejected an order and pressed «أعِده للطابور» put a
     * confirmed order (with its stock still held) or a rejected one back in the queue, to be pulled and decided again. Same rule as
     * the pull-back, for the same reason: past the desk the order is edited in place, cancelled, or taken with «استلمه أنا».
     */
    if (!takingBack && pastConfirmation) {
      const said = orderDecidedStaysOut(STATE_LABEL_AR[state] ?? state);
      return NextResponse.json({ error: said, errorAr: said, code: 'PAST_CONFIRMATION' }, { status: 409 });
    }

    if (takingBack) {
      if (!holderId) {
        return NextResponse.json({ error: ORDER_ALREADY_IN_QUEUE, errorAr: ORDER_ALREADY_IN_QUEUE, code: 'ALREADY_IN_QUEUE' }, { status: 409 });
      }
      if (pastConfirmation) {
        return NextResponse.json({ error: ORDER_PAST_CONFIRMATION, errorAr: ORDER_PAST_CONFIRMATION, code: 'PAST_CONFIRMATION' }, { status: 409 });
      }
      if (!reason || reason.trim().length < 3) {
        return NextResponse.json({ error: ORDER_TAKEBACK_REASON, errorAr: ORDER_TAKEBACK_REASON, code: 'REASON_REQUIRED' }, { status: 400 });
      }
    }

    // Conditional release: only the CURRENT holder's claim is released (or the
    // reassigner pulling it back), guarded by the version the caller loaded
    // (lost-update protection).
    const released = await db.order.updateMany({
      where: {
        id,
        companyId,
        claimedById: takingBack ? order.claimedById : user.id,
        version: order.version,
      },
      data: {
        claimedById: null, claimedAt: null,
        currentOwnerId: null,
        // F12: a list row (or a «انعرض من قبل» one) leaving by this door leaves the list WHOLE — all three marks — and rejoins the normal flow.
        ...offTheListIf(order),
        // A release lets go of the hold as well: an order she gave back is the shared queue's, not held for her a second time
        // (`assignedAt` is what a hold is measured from — order-reservation.ts).
        assignedAt: null,
        // Pulled back: the order is nobody's, not «assigned» to the one it was taken from
        ...(takingBack ? { assignedToId: null } : {}),
        // A released order goes back to the claimable queue: an order in progress as NEW (and the legacy 'NEW'); a follow-up or
        // «لا يرد» one, and a postponed one that HAS a date, keeps its state and its date — only the hands change (F-14 · A-023,
        // `stateOnRelease`; when the pull deals each is said there).
        ...stateOnRelease(order),
        signatureStatus: 'UNSIGNED', signedById: null, signedAt: null, signatureNote: null,
        // releasing also drops any editing lock I hold — and, pulled back, the holder's
        ...(order.lockedById === user.id || (takingBack && order.lockedById) ? { lockedById: null, lockedAt: null, lockExpiresAt: null } : {}),
        version: { increment: 1 },
      },
    });
    if (released.count !== 1) {
      return NextResponse.json(
        { error: 'This order was updated by another user. Please refresh before saving.', errorAr: ORDER_STALE, code: 'VERSION_CONFLICT' },
        { status: 409 }
      );
    }

    await db.orderClaimHistory.create({
      data: {
        companyId, orderId: id, userId: user.id, action: 'RELEASED', reason,
        metadata: JSON.stringify({ previousOwner: takingBack ? holderId : user.id, ...(takingBack ? { pulledBackBy: user.id } : {}) }),
      },
    });
    await db.orderActivity.create({
      data: {
        companyId, orderId: id, userId: user.id, action: 'RELEASED',
        metadata: JSON.stringify({ releasedBy: user.name, ...(takingBack ? { pulledBack: true, from: holderId, reason } : {}) }),
      },
    });
    await logAudit({
      companyId, userId: user.id, action: 'ORDER_RELEASED', entity: 'Order', entityId: id,
      previousData: { claimedById: takingBack ? order.claimedById : user.id }, newData: { claimedById: null, reason, ...(takingBack ? { pulledBackBy: user.id } : {}) },
    });

    const freshOrder = await db.order.findUnique({ where: { id } });
    return NextResponse.json({ success: true, order: freshOrder });
  } catch (error) {
    const { body, status } = apiError(error);
    return NextResponse.json(body, { status });
  }
}
