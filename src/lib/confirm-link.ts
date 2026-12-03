import type { Prisma } from '@prisma/client';
import { db } from './db';
import { isValidTransition, type ConfirmationStatus } from './confirmation-workflow';
import { needsRegionFirst } from './confirmation-queue';
import { TwinConfirmedRefusal, guardConfirmAgainstTwins } from './confirmed-twin';
import { winbackRulesFor } from './winback-confirm-guard';
import { reserveOrderLines } from './reservation';
import { ENDED, onShipment } from './order-editable';
import { emitAppEvent } from './apps/events';
import { queueConversions } from './conversions/emit';
import { logAudit } from './audit';
import { notify } from './notify';
import { parseVariantOptions } from './product-variants';
import { moneyText } from './money';
import { bookkeepingActor, recordAttempt, resolvesFollowUp } from './v1/landing-chat';
import { readConfirmLinkToken } from './confirm-link-token';
import { CHANGE_NOTE_MAX_CHARS, NOT_MINE_WORDS, type ConfirmLinkGoods, type LinkAnswer } from './confirm-link-message';

export { NOT_MINE_WORDS, type LinkAnswer };

/**
 * «رابط التأكيد» — WHAT A TAP ON THE CUSTOMER'S PAGE DOES (2/12).
 *
 * The page (`/c/<token>`) and its door (`POST /api/public/confirm-link/<token>`) are public: no login, the signed token
 * (`confirm-link-token.ts`) is the whole credential. Three answers, and each one is written ONCE:
 *
 *   «أكّد الطلب»   — the yes, through the confirmation's own steps (below). A yes a person must finish (no governorate,
 *                    sizes not chosen, a confirmed twin, a win-back offer) is recorded as `CONFIRM_HELD` and changes nothing
 *                    else: the agent finishes it on her call.
 *   «بدي عدّل»     — what he wrote is kept (`confirmLinkNote`, a customer note on the order) and the order is flagged for a call.
 *   «مش أنا»       — NOTHING IS CANCELLED AND NOBODY IS BLOCKED. A line «الزبون قال مش طلبه من رابط التأكيد» and a flag; a person
 *                    decides, because a link can be forwarded and a wrong tap must not end a real order or blacklist a number.
 *
 * Any accepted tap also stamps the customer's `phoneWorkingAt` («الرقم شغّال»): the link only travels over WhatsApp to this
 * number, so a tap proves it reaches somebody.
 *
 * ── THE SAME YES THE AGENT'S DOOR WRITES ──
 *
 * The agent's «تأكيد» lives in `POST /api/orders/[id]/confirmation`, behind a session and a holder. A customer has neither,
 * so — exactly as the landing confirmation chat (`v1/landing-chat.ts` `confirmFromChat`) and the WhatsApp order bot
 * (`whatsapp/bot/order-door.ts`) already do — the yes takes that door's steps, in its order, with its helpers: the
 * transition table, «no governorate, no yes», no choice per piece no yes, a win-back is a person's, the confirmed-twin
 * guard under its lock, the version-guarded write, `reserveOrderLines` in the same transaction, the status log, the
 * contact line (`recordAttempt`, the bookkeeping actor `bookkeepingActor` — the two tables that must name a user), then
 * `order.confirmed`, the conversions and the supervisors' notice after the commit. `confirmedById` stays empty: nobody on
 * the staff confirmed it, and no commission may say otherwise.
 *
 * ── ONCE ──
 *
 * The write that records an answer carries `confirmLinkAnswer: null` in its WHERE (and, for the yes, the row's `version`),
 * so two taps racing each other write one answer; the second reads it back. Nothing here bumps `version` except the yes —
 * an answer that changes no column the agent edits must not throw her open order window into «someone changed it».
 *
 * WHAT THE PAGE IS GIVEN (`ConfirmLinkView`): the store's name, the customer's FIRST name, the goods, the total and the
 * region. Never the phone, the address, the full name or the order number.
 */

/** Every history line, audit row and notice says it came through the link. */
export const LINK_ACTOR_AR = 'رابط التأكيد';

/** The history lines a tap writes. Their words are `order-timeline.ts`'s. */
export const LINK_ACTION = {
  CONFIRMED: 'CONFIRM_LINK_CONFIRMED',
  HELD: 'CONFIRM_LINK_YES_HELD',
  CHANGE: 'CONFIRM_LINK_CHANGE',
  NOT_MINE: 'CONFIRM_LINK_NOT_MINE',
} as const;

/** The audit row every answer that is not a confirmation writes (a confirmation writes `ORDER_CONFIRMED`, as every door does). */
export const LINK_AUDIT_ACTION = 'CONFIRM_LINK_ANSWERED';

/** How long «بدي عدّل» may be — the page's own `maxLength`. */
export const CHANGE_NOTE_MAX = CHANGE_NOTE_MAX_CHARS;

export type LinkPress = 'CONFIRM' | 'CHANGE' | 'NOT_MINE';

/** Where the order stands, as the page reads it: still to confirm, already confirmed (and not yet sent), or past answering. */
export type LinkStage = 'OPEN' | 'CONFIRMED' | 'CLOSED';

const LINK_SELECT = {
  id: true,
  companyId: true,
  orderNumber: true,
  version: true,
  confirmationStatus: true,
  shippingStatus: true,
  shippingBatchId: true,
  trackingNumber: true,
  labelPrintedAt: true,
  currency: true,
  totalAmount: true,
  productId: true,
  storeId: true,
  countryId: true,
  customerId: true,
  replacesOrderId: true,
  regionId: true,
  confirmedAt: true,
  nextFollowUpAt: true,
  followUpStatus: true,
  moderatorId: true,
  claimedById: true,
  winbackTerms: true,
  confirmLinkAnswer: true,
  confirmLinkAnsweredAt: true,
  confirmLinkNote: true,
  region: { select: { name: true } },
  store: { select: { name: true } },
  country: { select: { minorUnit: true, allowNegativeStock: true } },
  product: { select: { variantOptions: true } },
  customer: { select: { fullName: true, phoneWorkingAt: true } },
  items: {
    select: { productId: true, productName: true, quantity: true, freeQuantity: true, variantSummary: true },
    orderBy: { createdAt: 'asc' },
  },
} as const;
export type LinkRow = Prisma.OrderGetPayload<{ select: typeof LINK_SELECT }>;

/** What the customer's page may show — and nothing else (see the note above). */
export interface ConfirmLinkView {
  storeName: string;
  firstName: string | null;
  items: ConfirmLinkGoods[];
  totalText: string;
  region: string | null;
  stage: LinkStage;
  answer: { kind: LinkAnswer; at: string } | null;
}

export function stageOf(o: Pick<LinkRow, 'confirmationStatus' | 'shippingStatus' | 'shippingBatchId' | 'trackingNumber' | 'labelPrintedAt'>): LinkStage {
  if (ENDED.includes(o.confirmationStatus) || onShipment(o)) return 'CLOSED';
  return o.confirmationStatus === 'CONFIRMED' ? 'CONFIRMED' : 'OPEN';
}

/** The figures the page and the agent's message share: the goods, the total in the store's own decimals, the region. */
export function linkFacts(o: LinkRow): { storeName: string; items: ConfirmLinkGoods[]; totalText: string; region: string | null } {
  return {
    storeName: o.store?.name?.trim() || '',
    items: o.items.map((i) => ({ name: i.productName, quantity: i.quantity, freeQuantity: i.freeQuantity })),
    totalText: moneyText(Number(o.totalAmount), o.currency, o.country?.minorUnit ?? 2),
    region: o.region?.name ?? null,
  };
}

export function viewOf(o: LinkRow): ConfirmLinkView {
  const first = o.customer?.fullName?.trim().split(/\s+/)[0] ?? '';
  return {
    ...linkFacts(o),
    firstName: first || null,
    stage: stageOf(o),
    answer:
      o.confirmLinkAnswer && o.confirmLinkAnsweredAt
        ? { kind: o.confirmLinkAnswer as LinkAnswer, at: o.confirmLinkAnsweredAt.toISOString() }
        : null,
  };
}

export function loadLinkOrder(orderId: string): Promise<LinkRow | null> {
  return db.order.findFirst({ where: { id: orderId }, select: LINK_SELECT });
}

export type LinkRefusal = { ok: false; reason: 'BAD' | 'EXPIRED' | 'GONE' };

/** The page's read: the token, then the order — or why not. */
export async function readConfirmLink(token: unknown, now: Date = new Date()): Promise<LinkRefusal | { ok: true; orderId: string; view: ConfirmLinkView }> {
  const t = readConfirmLinkToken(token, now);
  if (!t.ok) return { ok: false, reason: t.reason };
  const o = await loadLinkOrder(t.orderId);
  if (!o) return { ok: false, reason: 'GONE' };
  return { ok: true, orderId: o.id, view: viewOf(o) };
}

/**
 * What the tap came to:
 *   the answer just recorded (`CONFIRMED`, `CONFIRM_HELD`, `CHANGE`, `NOT_MINE`);
 *   `ALREADY` — an answer was recorded before; nothing was written;
 *   `ALREADY_CONFIRMED` — «أكّد» on an order the team already confirmed; nothing was written;
 *   `CLOSED` — the order is cancelled or on its way; nothing was written.
 */
export type LinkOutcome = LinkAnswer | 'ALREADY' | 'ALREADY_CONFIRMED' | 'CLOSED';

class AlreadyAnswered extends Error {}
class MovedOn extends Error {}

/** Why a yes waits for a person — in the agent's words — or null when nothing stands in its way. */
export async function whyAPersonFinishes(o: LinkRow, now: Date): Promise<string | null> {
  if (needsRegionFirst(o)) return 'المحافظة ناقصة — حدّديها وأكّدي';
  if (parseVariantOptions(o.product?.variantOptions).length > 0 && o.items.some((i) => i.productId === o.productId && !i.variantSummary)) {
    return 'المقاس واللون ما انحدّدوا لكل قطعة — اسأليه وأكّدي';
  }
  if (await winbackRulesFor(db, o.companyId, o, now)) return 'طلب استرجاع بعرض — بيتأكّد من الموظفة';
  return null;
}

/** The answer, its history line, the customer's note and «الرقم شغّال» — in one transaction, once. */
async function recordAnswer(o: LinkRow, kind: Exclude<LinkAnswer, 'CONFIRMED'>, note: string | null, now: Date): Promise<LinkOutcome> {
  const action = kind === 'CHANGE' ? LINK_ACTION.CHANGE : kind === 'NOT_MINE' ? LINK_ACTION.NOT_MINE : LINK_ACTION.HELD;
  try {
    await db.$transaction(async (tx) => {
      const res = await tx.order.updateMany({
        where: { id: o.id, companyId: o.companyId, confirmLinkAnswer: null },
        data: { confirmLinkAnswer: kind, confirmLinkAnsweredAt: now, confirmLinkNote: note },
      });
      if (res.count !== 1) throw new AlreadyAnswered();
      await tx.orderActivity.create({
        data: {
          companyId: o.companyId,
          orderId: o.id,
          userId: null,
          action,
          metadata: JSON.stringify({ source: LINK_ACTOR_AR, ...(kind === 'CONFIRM_HELD' && note ? { notes: note } : {}) }),
        },
      });
      // What he wrote is a customer's note on the order — where the agent reads notes — in his words, headed by the door's name.
      if (kind === 'CHANGE' && note) {
        await tx.orderNote.create({
          data: { companyId: o.companyId, orderId: o.id, body: `${LINK_ACTOR_AR} — الزبون بدو يعدّل: ${note}`, authorId: null, kind: 'customer' },
        });
      }
      await stampPhoneWorking(tx, o, now);
    });
  } catch (e) {
    if (e instanceof AlreadyAnswered) return 'ALREADY';
    throw e;
  }

  await logAudit({
    companyId: o.companyId,
    userId: null,
    action: LINK_AUDIT_ACTION,
    entity: 'Order',
    entityId: o.id,
    previousData: { confirmationStatus: o.confirmationStatus },
    // The note's text is the customer's own words and may hold an address: the audit keeps that he wrote one, not what.
    newData: { answer: kind, by: LINK_ACTOR_AR, ...(kind === 'CHANGE' ? { wroteNote: true } : {}), ...(kind === 'CONFIRM_HELD' ? { why: note } : {}) },
  });
  notify({
    companyId: o.companyId,
    storeId: o.storeId,
    audience: { permission: 'confirmation.supervise', userIds: [o.claimedById, o.moderatorId] },
    actorId: null,
    title: LINK_ACTOR_AR,
    message:
      kind === 'NOT_MINE'
        ? `الطلب #${o.orderNumber}: ${NOT_MINE_WORDS} — ما انلغى شي، قرّروا بعد الاتصال.`
        : kind === 'CHANGE'
          ? `الطلب #${o.orderNumber}: الزبون بدو يعدّل من رابط التأكيد — اتصلوا فيه.`
          : `الطلب #${o.orderNumber}: الزبون كبس «أكّد» من الرابط، بس ${note ?? 'بدو موظفة تكمّل التأكيد'}.`,
    type: 'SYSTEM_ALERT',
    link: `/orders?highlight=${o.id}`,
    orderId: o.id,
  });
  return kind;
}

/** «الرقم شغّال» — the customer's own row, his company's only. */
function stampPhoneWorking(tx: Prisma.TransactionClient, o: LinkRow, now: Date) {
  return tx.customer.updateMany({ where: { id: o.customerId, companyId: o.companyId }, data: { phoneWorkingAt: now } });
}

/** «أكّد الطلب» — the confirmation's own steps (see the note at the top), in the link's name. */
async function confirmByLink(o: LinkRow, now: Date): Promise<LinkOutcome> {
  const from = o.confirmationStatus as ConfirmationStatus;
  if (from === 'CONFIRMED') return 'ALREADY_CONFIRMED';
  if (ENDED.includes(from) || onShipment(o) || !isValidTransition(from, 'CONFIRMED')) return 'CLOSED';

  const held = await whyAPersonFinishes(o, now);
  if (held) return recordAnswer(o, 'CONFIRM_HELD', held, now);

  let actor: { id: string; role: string };
  try {
    actor = await bookkeepingActor(o.companyId);
  } catch {
    return recordAnswer(o, 'CONFIRM_HELD', 'ما في مدير نشِط ينكتب التأكيد باسمه — أكّديه إنتِ', now);
  }
  const said = (words: string) => `${LINK_ACTOR_AR}: ${words}`.slice(0, 2000);

  try {
    await db.$transaction(async (tx) => {
      // The second «yes» for the same customer is a person's question (the agent's door asks HER to say she knows).
      const twins = await guardConfirmAgainstTwins(tx, {
        companyId: o.companyId,
        order: { id: o.id, customerId: o.customerId, productId: o.productId, storeId: o.storeId, replacesOrderId: o.replacesOrderId },
        now,
      });
      if (twins.length > 0) throw new TwinConfirmedRefusal(twins);

      // The yes and the answer in ONE write, under the version the order was read at and only while no answer exists.
      const res = await tx.order.updateMany({
        where: { id: o.id, companyId: o.companyId, version: o.version, confirmLinkAnswer: null },
        data: {
          confirmationStatus: 'CONFIRMED',
          status: 'CONFIRMED',
          confirmedAt: o.confirmedAt ?? now,
          confirmedById: null,
          ...resolvesFollowUp(o, now),
          version: { increment: 1 },
          confirmLinkAnswer: 'CONFIRMED',
          confirmLinkAnsweredAt: now,
        },
      });
      if (res.count !== 1) throw new MovedOn();

      await recordAttempt(tx, { companyId: o.companyId, orderId: o.id, actor, result: 'CONFIRMED', note: said('الزبون أكّد الطلب بكبسة من الرابط') });
      // Reservation follows the decision, inside this transaction — as at the agent's door.
      await reserveOrderLines(tx, o.id, { allowNegativeStock: o.country?.allowNegativeStock === true });
      await tx.orderStatusLog.create({
        data: {
          companyId: o.companyId,
          orderId: o.id,
          statusType: 'CONFIRMATION',
          previousValue: from,
          newValue: 'CONFIRMED',
          changedById: actor.id,
          changedByRole: actor.role,
          note: said('تأكيد'),
        },
      });
      await tx.orderActivity.create({
        data: {
          companyId: o.companyId,
          orderId: o.id,
          userId: null,
          action: 'STATUS_CHANGED',
          previousStatus: from,
          newStatus: 'CONFIRMED',
          metadata: JSON.stringify({ by: LINK_ACTOR_AR, workflow: 'CONFIRMATION' }),
        },
      });
      await tx.orderActivity.create({
        data: { companyId: o.companyId, orderId: o.id, userId: null, action: LINK_ACTION.CONFIRMED, metadata: JSON.stringify({ source: LINK_ACTOR_AR }) },
      });
      await stampPhoneWorking(tx, o, now);
    });
  } catch (e) {
    if (e instanceof TwinConfirmedRefusal) {
      return recordAnswer(o, 'CONFIRM_HELD', 'الزبون عندو طلب مؤكَّد لنفس المنتج — قرّري إذا هو طلب تاني', now);
    }
    if (e instanceof MovedOn) {
      // Somebody wrote the order in the same instant. Read it again: a recorded answer is the answer; a changed order is asked afresh, once.
      const again = await loadLinkOrder(o.id);
      if (!again) return 'CLOSED';
      if (again.confirmLinkAnswer) return 'ALREADY';
      if (again.version === o.version) return recordAnswer(again, 'CONFIRM_HELD', 'تغيّر الطلب وقت الكبسة — كمّلي التأكيد', now);
      return confirmByLink(again, now);
    }
    throw e;
  }

  await logAudit({
    companyId: o.companyId,
    userId: null,
    action: 'ORDER_CONFIRMED',
    entity: 'Order',
    entityId: o.id,
    previousData: { confirmationStatus: from, nextFollowUpAt: o.nextFollowUpAt },
    newData: { confirmationStatus: 'CONFIRMED', action: 'confirm', by: LINK_ACTOR_AR },
  });
  const after = await db.order.findFirst({ where: { id: o.id, companyId: o.companyId }, select: { orderNumber: true, totalAmount: true, currency: true } });
  // After the commit, as the agent's door announces it: the same event, the same fields.
  await emitAppEvent(o.companyId, 'order.confirmed', {
    orderId: o.id,
    orderNumber: after?.orderNumber ?? o.orderNumber,
    confirmationStatus: 'CONFIRMED',
    previousStatus: from,
    total: Number(after?.totalAmount ?? o.totalAmount),
    currency: after?.currency ?? o.currency,
  });
  await queueConversions(o.companyId, 'order.confirmed', o.id);
  notify({
    companyId: o.companyId,
    storeId: o.storeId,
    audience: { permission: 'confirmation.supervise', userIds: [o.claimedById, o.moderatorId] },
    actorId: null,
    title: 'تأكيد طلب',
    message: `الطلب #${o.orderNumber} تأكّد من ${LINK_ACTOR_AR} — الزبون كبس «أكّد».`,
    type: 'SYSTEM_ALERT',
    link: `/orders?highlight=${o.id}`,
    orderId: o.id,
  });
  return 'CONFIRMED';
}

/**
 * THE TAP. The token is read first (a stranger's guess writes nothing and reads nothing), then the order; an answer already
 * recorded is returned as it is, whatever was pressed now.
 */
export async function answerConfirmLink(
  token: unknown,
  press: { answer: LinkPress; note?: string | null },
  now: Date = new Date()
): Promise<LinkRefusal | { ok: true; orderId: string; outcome: LinkOutcome }> {
  const t = readConfirmLinkToken(token, now);
  if (!t.ok) return { ok: false, reason: t.reason };
  const o = await loadLinkOrder(t.orderId);
  if (!o) return { ok: false, reason: 'GONE' };

  if (o.confirmLinkAnswer) return { ok: true, orderId: o.id, outcome: 'ALREADY' };
  const stage = stageOf(o);
  if (stage === 'CLOSED') return { ok: true, orderId: o.id, outcome: 'CLOSED' };

  switch (press.answer) {
    case 'CONFIRM':
      return { ok: true, orderId: o.id, outcome: await confirmByLink(o, now) };
    case 'CHANGE': {
      const note = (press.note ?? '').trim().slice(0, CHANGE_NOTE_MAX);
      return { ok: true, orderId: o.id, outcome: await recordAnswer(o, 'CHANGE', note || null, now) };
    }
    case 'NOT_MINE':
      return { ok: true, orderId: o.id, outcome: await recordAnswer(o, 'NOT_MINE', null, now) };
  }
}
