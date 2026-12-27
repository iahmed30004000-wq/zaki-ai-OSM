import { db } from '../db';
import { COURIER_SAID } from './courier-said';
import { readCourierSaid } from './courier-said-read';
import { DELIVERY_UNDO_ACTION } from '../delivery-undo-words';
import { RETURN_UNDO_ACTION } from '../return-undo-words';
import { SINGLE_DOOR_STATES, deliverMany, judgeState, judgeWord } from '../parcel-tracking/deliver-many';
import { announceDeskMoves, deskAnnounceMode, type DeskMove } from '../apps/desk-announce';
import { bookkeepingActor } from '../cart-order-stand-down';
import { AUTO_DELIVERY_NOTE_AR, AUTO_RETURN_NOTE_AR, judgeAuto, wordIsFresh, type AutoDeliverySettings, type AutoMode } from '../auto-delivery';

/**
 * «التسليم التلقائي» FOR ONE PARCEL — called by the two-minute sweep (`sync-courier-status`) right after the company answered
 * «تم التوصيل» about it and the answer was kept as its newest line (`apply-event`).
 *
 * ON: the sweep's own questions (`judgeAuto`), then the door «استلم المحدد» itself (`deliverMany`): the row lock, the state, the newest
 * saved word, an unanswered request — every check of it, one transaction, and nothing written when any of them says no. The writer is
 * the company's bookkeeping account and the note starts with `AUTO_DELIVERY_NOTE_AR`, so it is plainly not a person.
 *
 * TRIAL: the same questions, read-only. Nothing is written, not even a line.
 *
 * «مرتجع تلقائي» (item أ, `wanted: 'RETURNED'`): the company's «راجع» (RETURNED_BY_RECIPIENT, DELIVERED_TO_SENDER — the CODE, never
 * the driver's note) records «لم يستلم شيئاً» through the same door: the single door's «رفض / ملغى», every unit refused. The stock does
 * not move — it moves when the returns desk counts the parcel, as today. A return a person once took back is left for a person.
 *
 * Never throws: a parcel that cannot be judged is left as it is today, and the sweep goes on.
 */

const NOT_LEFT_AR = 'الطرد لسا ما طلع من عنا — بيضل لشخص';

export type AutoOutcome =
  | { kind: 'DELIVERED' }
  | { kind: 'WOULD_DELIVER' }
  | { kind: 'RETURNED' }
  | { kind: 'WOULD_RETURN' }
  | { kind: 'HELD'; reason: string };

/** What a sweep needs once per company: the account that signs, and the country's rounding per store. */
export interface AutoDeliverContext {
  actorId: string | null;
  minorUnitOf: (storeId: string) => Promise<number | null>;
}

export async function autoDeliverContext(companyId: string): Promise<AutoDeliverContext> {
  const actor = await bookkeepingActor(companyId).catch(() => null);
  const units = new Map<string, number | null>();
  return {
    actorId: actor?.id ?? null,
    async minorUnitOf(storeId: string) {
      if (units.has(storeId)) return units.get(storeId)!;
      const store = await db.store.findFirst({ where: { id: storeId, companyId }, select: { countryId: true } });
      const country = store ? await db.country.findUnique({ where: { id: store.countryId }, select: { minorUnit: true } }) : null;
      const unit = country?.minorUnit ?? null;
      units.set(storeId, unit);
      return unit;
    },
  };
}

const NO_ACTOR_AR = 'ما في حساب مدير شغّال للشركة يسجّل باسمه';

export async function autoDeliverParcel(input: {
  companyId: string;
  storeId: string;
  order: { id: string; shippingStatus: string };
  /** The company's LIVE answer in this sweep, as our state (`CourierEvent.status`). */
  liveStatus: string | null;
  mode: Exclude<AutoMode, 'OFF'>;
  settings: AutoDeliverySettings;
  ctx: AutoDeliverContext;
  now: Date;
  /** The word this parcel stands on. Absent: «تم التوصيل». */
  wanted?: 'DELIVERED' | 'RETURNED';
}): Promise<AutoOutcome> {
  const { companyId, storeId, order, now } = input;
  const returning = input.wanted === 'RETURNED';
  // Only a parcel that left us (shipped, out for delivery, a failed try). «بانتظار الاستلام» stays a person's: its barcode may be typed by hand.
  if (!SINGLE_DOOR_STATES.includes(order.shippingStatus)) return { kind: 'HELD', reason: NOT_LEFT_AR };
  try {
    const [newest, undone] = await Promise.all([
      db.orderActivity.findFirst({
        where: { companyId, orderId: order.id, action: COURIER_SAID },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { newStatus: true, metadata: true, createdAt: true },
      }),
      db.orderActivity.findFirst({ where: { companyId, orderId: order.id, action: returning ? RETURN_UNDO_ACTION : DELIVERY_UNDO_ACTION }, select: { id: true } }),
    ]);
    const own = judgeAuto({
      wanted: returning ? 'RETURNED' : 'DELIVERED',
      liveStatus: input.liveStatus,
      shippingStatus: order.shippingStatus,
      newestLine: newest ?? undefined,
      now,
      delayMinutes: input.settings.delayMinutes,
      undoneBefore: !!undone,
    });
    if (!own.go) return { kind: 'HELD', reason: own.reason };

    if (input.mode === 'TRIAL') {
      // The door's questions, read without its lock and without writing: what ON would have done at this moment.
      const full = await db.order.findFirst({
        where: { id: order.id, companyId, storeId },
        select: { shippingStatus: true, deliveredAt: true, returnedAt: true, _count: { select: { items: true } } },
      });
      if (!full) return { kind: 'HELD', reason: 'الطلب غير موجود' };
      if (full._count.items === 0) return { kind: 'HELD', reason: 'لا بنود لهذا الطلب' };
      const state = judgeState(full, newest ? readCourierSaid(newest, now)?.status : null, returning ? 'NONE' : 'ALL');
      if (!state.ok) return { kind: 'HELD', reason: state.reason };
      const word = judgeWord(full.shippingStatus, newest ?? undefined, now, returning ? 'RETURNED' : 'DELIVERED');
      if (!word.ok) return { kind: 'HELD', reason: word.reason };
      const pending = await db.orderChangeRequest.findFirst({ where: { companyId, orderId: order.id, status: 'PENDING', blocking: true }, select: { id: true } });
      if (pending) return { kind: 'HELD', reason: 'عليه طلب تعديل أو إلغاء أو تأجيل ما انجاوب — جاوبه أول' };
      return { kind: returning ? 'WOULD_RETURN' : 'WOULD_DELIVER' };
    }

    if (!input.ctx.actorId) return { kind: 'HELD', reason: NO_ACTOR_AR };
    const minorUnit = await input.ctx.minorUnitOf(storeId);
    if (minorUnit === null) return { kind: 'HELD', reason: 'الطلب غير موجود' };

    // Told to the other systems only when the word is fresh: the first run over an old backlog must not send old events.
    const fresh = !!newest && wordIsFresh(newest.createdAt, now, input.settings.announceWithinHours);
    const mode = fresh ? await deskAnnounceMode(db, companyId) : 'OFF';
    const moves: DeskMove[] = [];
    const report = await deliverMany(db, {
      companyId,
      storeId,
      userId: input.ctx.actorId,
      minorUnit,
      orderIds: [order.id],
      now,
      note: returning ? AUTO_RETURN_NOTE_AR : AUTO_DELIVERY_NOTE_AR,
      automatedBy: returning ? 'AUTO_RETURN' : 'AUTO_DELIVERY',
      ...(returning ? { outcome: 'NONE' as const } : {}),
      ...(mode !== 'OFF' ? { announce: { mode, moved: (m: DeskMove) => moves.push(m) } } : {}),
    });
    const r = report.results[0];
    if (!r?.ok) return { kind: 'HELD', reason: r?.reason ?? 'تعذّر تسجيل هالطرد' };
    if (moves.length && mode !== 'OFF') await announceDeskMoves(companyId, mode, moves).catch(() => undefined);
    return { kind: returning ? 'RETURNED' : 'DELIVERED' };
  } catch (e) {
    // Only the kind of failure, never its text (a database error can carry values).
    const kind = (e as { code?: string; name?: string } | null)?.code ?? (e as { name?: string } | null)?.name ?? 'unknown';
    console.error('auto-deliver: a parcel was left for a person:', order.id, kind);
    return { kind: 'HELD', reason: 'تعذّر تسجيل هالطرد — بيضل لشخص' };
  }
}
