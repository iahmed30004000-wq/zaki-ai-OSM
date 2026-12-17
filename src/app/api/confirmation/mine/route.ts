import { callLoggedOf } from '@/lib/call-before-decision';
import { readStoreConfirm } from '@/lib/store-confirm-settings';
import { NextResponse } from 'next/server';
import { variantRefusalsOf } from '@/lib/variant-required';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { customerRiskMany } from '@/lib/customer-risk';
import { mayReadInsights } from '@/lib/insights-key';
import { CLAIM_CAPS, POSTPONE_LEAD_DAYS, returnsModeOn } from '@/lib/confirmation-queue';
import { deriveCoreState, type StateSource } from '@/lib/order-state';
import { NO_ANSWER_CLOSE_NOTES, NO_ANSWER_CLOSE_REASONS, NO_ANSWER_LIMIT, NO_ANSWER_RESULTS } from '@/lib/confirmation-workflow';
import { firstActionTimes } from '@/lib/response-clock';
import { noteCustomersHandedOut } from '@/lib/pii-alert';
import { endOfLocalDay, localDayKey, startOfLocalDay } from '@/lib/local-day';
import { reportDayZoneOf } from '@/lib/store-day-switch';
import { deskDayOf } from '@/lib/store-day';
import { readPage } from '@/lib/numeric-input';
import { typed } from '@/lib/text-search';
import { ruleFor } from '@/lib/phone-rules';
import { DESK_NOT_FOUND, DESK_WATCH_REFUSAL, mayWatchDesks, watchedAgent } from '@/lib/desk-watch';
import type { BusinessCalendar } from '@/lib/business-calendar';
import { countedRounds, roundsOn, workClock, type AttemptFact, type WorkClock } from '@/lib/no-answer-rounds';
import { roundsSwitch } from '@/lib/no-answer-rounds-switch';
import { cadenceSince } from '@/lib/no-answer-cadence-switch';
import { nextAttemptWords, noAnswerHint } from '@/lib/attempt-words';
import { type CadenceFact, cadenceCalOf, cadenceCardWords, cadenceDesk, cadenceLimit, cadenceVerdict, closedCardWords } from '@/lib/no-answer-cadence';
import { readConfirmationRule, type ConfirmationRuleNumbers } from '@/lib/confirmation-rule-settings';
import { confirmationRulesOnce } from '@/lib/employee-numbers';
import { orderRulesFor } from '@/lib/order-numbers';
import { CONFIRMATION_RULE } from '@/lib/confirmation-rule';
import { callProofOn } from '@/lib/call-proof-switch';
import { callProofState } from '@/lib/call-proof';
import {
  CAUGHT_UP_SENTENCE,
  WORK_FIRST_BUTTON,
  askedDate,
  deskTab,
  dueContext,
  dueLabel,
  dueSentence,
  dueVerdict,
  oldestFirst,
  summariseDue,
  verdictFromCount,
  type DueVerdict,
} from '@/lib/work-first';
import { companySendsFor } from '@/lib/whatsapp/after-no-answer';
import { waNumber } from '@/lib/message-templates';
import { deskCallKey } from '@/lib/call-helper/desk';
import { deskCallIntent } from '@/lib/call-helper/core';
import { RETURN_PILE_KEY, countReturnable, pressPlan } from '@/lib/return-no-answer-pile';
import { typeBadgeOf } from '@/lib/type-badge';
import { readCardFacts } from '@/lib/confirmation-card-facts-read';
import { winbackDeskFacts } from '@/lib/winback-desk';
import { isWinbackOrder, notOnAPrivateList } from '@/lib/winback-private-list';

/**
 * GET /api/confirmation/mine — the agent's own desk, in THREE groups.
 *
 * It was two: everything workable in one list, and the last hundred she
 * ever confirmed under it. Both halves had the same fault — they mixed
 * things she must act on with things she must not.
 *
 * ── «اتصلي هلّق» AND «بانتظار» ARE DIFFERENT WORK (they were «للشغل» and «لا يرد», decided by a count) ──
 *
 * An order she owes a call on right now is one list; an order that did not answer and is not due to be rung again yet is
 * the other. The split used to be BY COUNT alone, so a returned «لا يرد» she had just pulled landed under «لا يرد», «للشغل»
 * said 0, and she pulled another (the owner, 8/11: 479 of 489 orders in one tab). Now ONE verdict decides it — the same
 * one the pull's refusal asks (`work-first.ts`, «الشغل أول»): due now → «اتصلي هلّق»; in the no-answer cycle and not due →
 * «بانتظار» (each row carries `dueAt`, when it is due); and what the verdict leaves open — an order whose last call reached
 * the customer and that needs a decision — goes where its count always put it.
 *
 * The response also carries `due` (how many are owed, the oldest, and the banner's sentence) and each row's `dueNow`,
 * `dueReason`, `dueAt` and `dueWords` — the line the card prints («جديد — سحبتيه هلّق», «جاهز الساعة 14:00»…). The words are
 * written here, once, so the screen ships no wording logic (its first-load JavaScript is held under a ceiling).
 *
 * ── AND «أكّدتها» IS A SEARCH, NOT A FEED ──
 *
 * `take: 100` by `confirmedAt desc` is the last hundred of her career. The
 * agent who confirmed a thousand orders cannot reach the one from Tuesday
 * — and «اليوم» is the only question she actually asks of this list, so
 * today is the default and the rest is a day, a search and pages of 25.
 *
 * Every number — the risk tier, the attempt counter, the page count — is
 * computed here. The screen renders and sends; it never decides.
 */

/** «أكّدتها» — one page, so a thousand confirmations are reachable. */
const CONFIRMED_PAGE_SIZE = 25;

/** On her desk right now. */
const WORKABLE = ['NEW', 'IN_PROGRESS', 'NO_ANSWER'];
/** Waiting on a date — hers, but not today's work until the date arrives. */
const WAITING = ['FOLLOW_UP_REQUIRED', 'POSTPONED'];

const ORDER_SELECT = {
  id: true, orderNumber: true, merchantRef: true, createdAt: true, confirmedAt: true, version: true,
  // When she pulled it — the moment the response clock starts.
  claimedAt: true,
  confirmationStatus: true, shippingStatus: true, totalAmount: true, currency: true,
  postponedUntil: true, postponePreferredTime: true, postponeCount: true,
  nextFollowUpAt: true, followUpReason: true, discountAmount: true,
  /*
   * WHERE THE ORDER CAME FROM — four fields, because it takes four.
   *
   * The card never said. And «إدخال إشكال» only accepts an order a
   * MODERATOR entered (`moderatorId`): a store order — a landing page,
   * Telegram, the POS — is refused with «لا يمكن فتح إشكال إدخال على طلب
   * من مصدر خارجي», which the agent learns only after pressing it. A
   * button that exists in order to refuse is a button that teaches nothing
   * the first four times.
   *
   * `source` and `channel` name the door, `moderator` and `createdBy` name
   * the person — and the screen reads them together, because «يدوي» from a
   * moderator and «يدوي» from a supervisor are different sentences.
   */
  source: true,
  moderatorId: true,
  moderator: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
  channel: { select: { id: true, name: true } },
  // The street THIS order goes to, when the visitor typed one other than the customer row's — shown before it.
  deliveryAddress: true,
  // The area inside the governorate (card v2, Part 5) — printed only for a store whose owner wrote a «لازم قبل التأكيد» list.
  deliveryArea: true,
  // The governorate the fee table was read from, and the customer note the row prints in one line. Display only.
  // `internalNotes` is deliberately NOT read: the system writes into it as well (Telegram ids, win-back discounts, import file names) and no key guards it.
  // `regionId` too: the card asks «does this order HAVE a governorate» of the id, never of the free-text city — the confirm button waits on it.
  regionId: true,
  region: { select: { name: true } },
  customerNotes: true,
  customer: { select: { id: true, fullName: true, phone: true, rawPhone: true, altPhone: true, city: true, address: true, totalOrders: true } },
  items: { select: { id: true, productName: true, quantity: true, freeQuantity: true, lineTotal: true, reservedQty: true, variantSummary: true } },
  // What the customer added on the thank-you screen. The total on the card already carries it, so a card that
  // listed only the lines read as a total that does not add up — and the agent on the phone read the wrong goods.
  addOns: { select: { id: true, productName: true, quantity: true, total: true } },
  _count: { select: { contactAttempts: true, notes: true } },
  // The bench mark: a confirmed bench order reads «مؤكَّد — تيست، ما بينشحن» on the card (`test-store.ts`, B2).
  store: { select: { isTest: true } },
} as const;

/*
 * WHERE EACH CONFIRMED ORDER IS, for the one button of the «أكّدتها» tab: a holder of `orders.edit_confirmed` changes her own order
 * herself until it enters a batch (2/11), and the row says «تعديل» instead of «طلب تعديل» only for the orders where that is true.
 * Read for that tab alone, display only — the server decides again when she presses it.
 */
const WHERE_IT_IS = {
  claimedById: true,
  shippingBatchId: true,
  // The trolley's status: on one still being filled nothing is asked of the order at all (the owner's ruling 4/11), and the
  // row says so instead of offering «طلب تعديل». Optional to the screen — an older response simply lacks it.
  shippingBatch: { select: { status: true } },
  shippedAt: true,
  labelPrintedAt: true,
} as const;

/** No-answer attempts logged so far — drives the 1/2/3 counter in the UI. */
async function noAnswerCounts(orderIds: string[]) {
  if (orderIds.length === 0) return new Map<string, number>();
  const rows = await db.orderContactAttempt.groupBy({
    by: ['orderId'],
    where: { orderId: { in: orderIds }, result: { in: [...NO_ANSWER_RESULTS] } },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.orderId, r._count._all]));
}

/**
 * «نظام الجولات» ON: every attempt of the desk's orders, grouped by order — ONE read, whatever the number of orders. The
 * counter and the «due now» verdict are both made from it, so the number on a card and the tab it sits in cannot disagree.
 */
async function attemptsByOrder(orderIds: string[], underPlan?: { since: Date; before: { orderId: string; from: Date | null }[] }) {
  const byOrder = new Map<string, CadenceFact[]>();
  if (orderIds.length === 0) return byOrder;
  const rows = await db.orderContactAttempt.findMany({
    /*
     * UNDER «جدول المحاولات», ONLY THE LINES THE CARDS PRINT (H2, cause 10 of the hang — 18/11). The plan counts a line only strictly after it went
     * on (`cadenceStep`: `createdAt > since`), so the older lines of up to 550 orders were read to be thrown away. Read now: the lines after the
     * floor, and — for the few orders that still need older ones (`planFloorNeeds` below) — each one's own span up to the floor. Still ONE read.
     */
    where: underPlan
      ? {
          orderId: { in: orderIds },
          OR: [
            { createdAt: { gt: underPlan.since } },
            ...underPlan.before.map((b) => ({ orderId: b.orderId, createdAt: { ...(b.from ? { gte: b.from } : {}), lte: underPlan.since } })),
          ],
        }
      : { orderId: { in: orderIds } },
    /*
     * `nextFollowUpAt` — THE DUE THE DOOR STORED on the line (request C2b, 18/11). The plan's fold (`cadenceFold`) keeps a counted line's stored due and only computes the
     * anchors for a line without one — exactly as the door (`contact-attempts`) and the pool read it. Without this column a #4 pressed before C2 (stored at the old 09:00)
     * was recomputed at the new 11:00 here: the card printed «جاهز الساعة 11:00» while the pool brought the order back at 09:00, and a #4 pressed in between counted at
     * the door and not on the card. One column, not one row more: H2's floor (the `where` above) is unchanged. The rounds and the proof ignore the field.
     */
    select: { orderId: true, createdAt: true, result: true, employeeId: true, attemptNumber: true, nextFollowUpAt: true },
  });
  for (const row of rows) {
    const list = byOrder.get(row.orderId);
    if (list) list.push(row);
    else byOrder.set(row.orderId, [row]);
  }
  return byOrder;
}

/**
 * The counter is the ROUND, from the same function the close reads (`countedRounds`), so «جولة n من 3» on the card is the
 * number that closes the order. One working clock for the whole desk.
 */
function roundCounts(byOrder: Map<string, AttemptFact[]>, clock: WorkClock) {
  return new Map([...byOrder].map(([orderId, list]) => [orderId, countedRounds(list, clock).counted.length]));
}

/**
 * UNDER THE PLAN, WHICH HELD ORDERS STILL NEED LINES FROM BEFORE ITS FLOOR (`since`), AND FROM WHEN (H2 — 18/11). A card reads an older line for two
 * things only, and each has a first moment before which nothing it reads can change:
 *
 *   · the proof, on her own desk (`callProofState`): her latest «اتصل» press since she took the order — a line older than `claimedAt` changes nothing
 *     (an older press is not hers now, and an older outcome only clears presses older still). An order taken at or before the floor needs its lines
 *     from `claimedAt`; one with no `claimedAt`, all of them;
 *   · the customer's promise (`promiseArrived`): «was ANY line logged at or after the asked date» — an order whose date is at or before the floor
 *     needs its lines from that date.
 *
 * The plan itself (`cadenceStep`) never counts a line at or before the floor. Every other order reads the lines after the floor only.
 */
function planFloorNeeds(
  held: readonly { id: string; claimedAt: Date | null; postponedUntil: Date | null; nextFollowUpAt: Date | null }[],
  since: Date,
  proof: boolean
): { orderId: string; from: Date | null }[] {
  const floor = since.getTime();
  const needs: { orderId: string; from: Date | null }[] = [];
  for (const o of held) {
    const froms: (number | null)[] = [];
    if (proof && (o.claimedAt === null || o.claimedAt.getTime() <= floor)) froms.push(o.claimedAt ? o.claimedAt.getTime() : null);
    const asked = askedDate(o);
    if (asked !== null && asked <= floor) froms.push(asked);
    if (froms.length === 0) continue;
    needs.push({ orderId: o.id, from: froms.includes(null) ? null : new Date(Math.min(...(froms as number[]))) });
  }
  return needs;
}

export async function GET(request: Request) {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    const params = new URL(request.url).searchParams;

    /*
     * ── «شاشة موظفة»: WHOSE DESK ──
     *
     * Without `?agent=` this is her own desk, asked of `confirmation.work`
     * exactly as before. With it, the viewer reads a colleague's desk — and
     * only with the watching keys (desk-watch.ts), only a colleague of this
     * company and this store (404 otherwise), and only for reading: this door
     * has no write verb. The one press a watcher makes on a colleague's desk is
     * its own door (`/api/confirmation/desks/[agentId]/return-no-answer`, «أرجِع «لا يرد» للطابور»),
     * which takes the agent from its path and writes under the presser's own
     * keys; no other door that writes reads `agent`.
     */
    const agentAsked = (params.get('agent') ?? '').trim();
    let deskOf = user.id;
    let viewing: { id: string; name: string; readOnly: true } | null = null;
    if (agentAsked && agentAsked !== user.id) {
      if (!mayWatchDesks(user)) {
        return NextResponse.json({ error: 'Forbidden: cannot watch another desk', errorAr: DESK_WATCH_REFUSAL }, { status: 403 });
      }
      const agent = await watchedAgent(companyId, storeId, agentAsked);
      if (!agent) return NextResponse.json({ error: 'Not found', errorAr: DESK_NOT_FOUND }, { status: 404 });
      deskOf = agent.id;
      viewing = { ...agent, readOnly: true };
    } else {
      await requirePermission('confirmation.work');
    }

    // F12: a row of a PRIVATE win-back list is outside her hand — she opens her list herself (winback-private-list.ts).
    const scope = { companyId, storeId, claimedById: deskOf, ...notOnAPrivateList };
    const now = new Date();

    /*
     * ── WHAT «أكّدتها» IS ASKING ──
     *
     * A day, a search and a page — all three read here and all three
     * answered by the database, because a page of 25 drawn out of a
     * hundred rows the server already cut is not paging, it is the same
     * hundred rows with 75 of them hidden.
     *
     * A day that is not `yyyy-MM-dd` falls back to today rather than
     * refusing: the one thing this list must never do is come back empty
     * because a query string was mistyped.
     */
    const dayAsked = params.get('day') ?? '';
    /*
     * ── ONE «اليوم» ON THIS SCREEN (F-33 · A-114) ──
     *
     * With «يوم التقارير بتوقيت المتجر» on, «أكّدتها اليوم», the day she picks and today's closed ones are the STORE's days —
     * the same day «أرقامي اليوم» counts (`my-day.ts › storeDayOf`), so between midnight and 03:00 both have started together.
     * Off — the default — the server's midnight, every line below exactly as before.
     */
    const deskZone = await reportDayZoneOf({ companyId, country });
    const { day, from, to, todayStart } = deskZone
      ? deskDayOf(dayAsked, now, deskZone)
      : (() => {
          const dayStart = startOfLocalDay(dayAsked);
          const dayEnd = endOfLocalDay(dayAsked);
          const day = dayStart && dayEnd ? dayAsked : localDayKey(now);
          return {
            day,
            from: dayStart ?? startOfLocalDay(day)!,
            to: dayEnd ?? endOfLocalDay(day)!,
            todayStart: startOfLocalDay(localDayKey(now))!,
          };
        })();
    const q = (params.get('q') ?? '').trim().slice(0, 60);
    // The shared reader, so `?page=abc` and `?page=1e400` fall to page one
    // here exactly as they do on every other paged door.
    const page = readPage(params);
    /*
     * ── «طلب واحد»: THE PRESS ON ONE ORDER (F-48 / A-028) ──
     *
     * `?only=<orderId>` answers the desk with ONE held card read in full (names, phones, lines…) instead of every order she holds: a press on
     * one order used to read the whole desk again (up to 500 orders, ~55 queries), several times a minute. Everything that decides the TABS is
     * still decided here, over every held order, from a narrow read (no relations): `partial.work` / `partial.noAnswer` are the ids of each tab
     * in the order the full answer would give them, and `due` is the whole desk's. The screen patches the one card in place and takes the
     * layout from here; when the layout differs from what it holds in any other order it reads the desk in full. Without `only` nothing here
     * changes — the answer is the full desk, key for key.
     */
    const onlyAsked = (params.get('only') ?? '').trim();
    // Her own desk only: a colleague's desk is read in full, as it always was.
    const only = !viewing && /^[A-Za-z0-9_-]{1,64}$/.test(onlyAsked) ? onlyAsked : null;

    /*
     * The search runs on the ORDER NUMBER, the NAME and the PHONE, which is
     * the three things a customer on the line can read out. The phone is
     * matched on its digits: `rawPhone` holds what was typed and `phone`
     * the normalised form, and she knows neither — she knows what he said.
     */
    const digits = q.replace(/\D/g, '');
    const search = q
      ? {
          OR: [
            { orderNumber: typed(q) },
            { customer: { fullName: typed(q) } },
            ...(digits
              ? [{ customer: { rawPhone: typed(digits) } }, { customer: { phone: typed(digits) } }]
              : []),
          ],
        }
      : {};

    /*
     * ── AND WHAT THE LAST NO-ANSWER LEFT BEHIND ──
     *
     * The close writes `CANCELLED` + one of `NO_ANSWER_CLOSE_REASONS` (three, or
     * five under the plan) with the matching log note, and leaves the
     * order claimed by her, so it would otherwise vanish from every list
     * on this screen — she rings, the card disappears, and nothing says it
     * closed. Today's are shown, read-only, at the bottom of «لا يرد».
     *
     * Found through the status log and not `updatedAt`: `updatedAt` moves
     * with any later write, so a note added tomorrow would make a Tuesday
     * closure look like today's. The log entry is the moment it happened.
     */
    const closedScope = {
      ...scope,
      confirmationStatus: 'CANCELLED',
      // BOTH the code and the log note, both writings: matching only the code still hides the plan's close (its note is `…_5_…`).
      rejectionReason: { in: [...NO_ANSWER_CLOSE_REASONS] },
      statusLogs: {
        some: { note: { in: [...NO_ANSWER_CLOSE_NOTES] }, createdAt: { gte: todayStart } },
      },
    };

    const heldWhere = {
          ...scope,
          OR: [
            { confirmationStatus: { in: WORKABLE } },
            // A postponed order leaves her list and comes back by itself on
            // the day it is due. Leaving it there all week buries the three
            // orders she can actually do something about today; taking it
            // away for good would lose it.
            {
              confirmationStatus: { in: WAITING },
              OR: [
                { postponedUntil: { lte: now } },
                { AND: [{ postponedUntil: null }, { nextFollowUpAt: { lte: now } }] },
                { AND: [{ postponedUntil: null }, { nextFollowUpAt: null }] },
              ],
            },
          ],
        };
    const heldOrder = [{ nextFollowUpAt: { sort: 'asc', nulls: 'first' } }, { claimedAt: 'asc' }] as const;
    const [inConfirmationRead, closedToday, confirmed, confirmedTotal, lightHeld] = await Promise.all([
      db.order.findMany({
        where: only ? { ...heldWhere, id: only } : heldWhere,
        /*
         * ── EVERY ORDER IN HER HANDS REACHES HER DESK (5/11, سلوى) ──
         *
         * This read was `take: 200` by `nextFollowUpAt asc`, and Postgres puts a NULL last in an ascending sort. An order
         * nobody has rung yet has no follow-up date, so with 200 no-answers in her hands every fresh pull was the row cut
         * off: «للشغل (0)» while the pull refused her «سجّل محاولة على ORD-…» about an order on no card of hers — held,
         * unreachable, and gone with the ninety-minute release under her own name. Now the undated come FIRST (they are
         * the calls), and the page holds the whole cap: nothing she may hold is ever past the end of it.
         */
        orderBy: [...heldOrder],
        take: only ? 1 : CLAIM_CAPS.total,
        // …and the two marks that say «this one is a win-back» (`isWinbackOrder`); they are not part of the answer.
        select: { ...ORDER_SELECT, replacesOrderId: true, winbackListAt: true },
      }),
      db.order.findMany({
        where: closedScope,
        orderBy: { updatedAt: 'desc' },
        take: 50,
        select: ORDER_SELECT,
      }),
      db.order.findMany({
        where: { ...scope, confirmationStatus: 'CONFIRMED', confirmedAt: { gte: from, lte: to }, ...search },
        orderBy: { confirmedAt: 'desc' },
        skip: (page - 1) * CONFIRMED_PAGE_SIZE,
        take: CONFIRMED_PAGE_SIZE,
        select: { ...ORDER_SELECT, changeRequests: { where: { status: 'PENDING' }, select: { id: true, createdAt: true } }, ...WHERE_IT_IS },
      }),
      db.order.count({
        where: { ...scope, confirmationStatus: 'CONFIRMED', confirmedAt: { gte: from, lte: to }, ...search },
      }),
      // The press on one order: every OTHER held order is read narrowly — only what the verdicts and the tabs ask — so the banner and the tabs stay the whole desk's.
      only
        ? db.order.findMany({
            where: heldWhere,
            orderBy: [...heldOrder],
            take: CLAIM_CAPS.total,
            select: { id: true, orderNumber: true, claimedAt: true, postponedUntil: true, nextFollowUpAt: true },
          })
        : Promise.resolve(null),
    ]);
    // The two held reads are separate queries: an order that left her hands between them has a card but no verdict — it is not on the desk.
    // The attempt count of each held order, from ONE indexed grouped read — not the relation `_count` (a join over the whole attempts table, which the one heavy row already pays once).
    const attemptCounts = lightHeld?.length
      ? new Map(
          (
            await db.orderContactAttempt.groupBy({ by: ['orderId'], where: { orderId: { in: lightHeld.map((o) => o.id) } }, _count: { _all: true } })
          ).map((g) => [g.orderId, g._count._all] as const)
        )
      : null;
    const lightRows = lightHeld ? lightHeld.map((o) => ({ ...o, _count: { contactAttempts: attemptCounts?.get(o.id) ?? 0 } })) : null;
    const lightIds = lightRows ? new Set(lightRows.map((o) => o.id)) : null;
    const inConfirmation = lightIds ? inConfirmationRead.filter((o) => lightIds.has(o.id)) : inConfirmationRead;
    // What the verdicts, the attempts and the tabs are asked of: every held order (read narrowly) on a press on one order, else the held rows themselves.
    // The functions below read only the dates, the number and the attempt count the narrow rows carry.
    const heldForVerdicts = (lightRows ?? inConfirmation) as unknown as typeof inConfirmation;

    // Risk is per customer, company-wide — one lookup per distinct customer.
    // Both lists that go through `decorate`, so the one function never
    // returns a risk tier for some rows and null for others.
    const customerIds = [...new Set([...inConfirmation, ...closedToday].map((o) => o.customer.id))];
    // The return-risk tier is a smart card (PR-10): `null` without `insights.view`, which the screen already draws as no chip
    // (a customer with no history has no tier either) — and the lookups are not made.
    // ONE GROUPED LOOKUP, NOT ONE PER CUSTOMER (the owner's ruling 4/11): a `Promise.all` of `customerRisk` sent up to
    // ~750 queries at once into a pool of ten and the agent's next navigation waited for a connection until P2024.
    // `customerRiskMany` gives every id the very figure `customerRisk` would have, in three queries whatever the count.
    const risks = mayReadInsights(user) ? await customerRiskMany(db, companyId, customerIds) : null;
    const riskByCustomer = new Map(customerIds.map((id) => [id, risks?.get(id) ?? null]));
    // «نظام الجولات» — OFF (the default), the count is every no-answer, as it always was.
    const roundsSw = await roundsSwitch(db, companyId);
    const rounds = roundsOn(roundsSw);
    // «الطلب يرجع للطابور فوراً»: asked only while the rounds are on. The pull no longer holds her back for calls she owes (`workFirstGate`
    // is quiet), so the desk must not say it does: no banner and no «خلّصي اللي فوق أول» button — the screen draws both from `due` and
    // draws neither when it is absent. Everything else on the desk — the cards, their words, the tabs — is what it was.
    //
    // «جدول المحاولات» (step B) — the same switch as the proof, read for the DESK whoever's it is (a colleague's desk shows the same limit and the same numbers); null = off, and then every
    // line below is today's. With it on the returns mode comes with it, so the banner stays quiet, exactly as with the legacy mode. The plan's calendar is `cadenceCalOf` (country and rule) — the door's own
    // builder (the country's timezone, rest days AND work hours), so the desk replays the stored lines with the very rule the door wrote their dues under.
    const cadenceAt = await cadenceSince(db, companyId);
    /*
     * REQUEST Q3b (19/11): THE RULE IN FORCE, read ONCE for the desk (cached thirty seconds) and only with the plan on — off, nothing new is read and the answer is main's.
     * Its steps, days and clocks go into the plan's calendar (the desk replays the lines under the rule the door judges the next press by), its attempts into every
     * counter, and its proof seconds to the screen (`proofSeconds` below): the desk's bundle carries no rule — it waits what the server says.
     */
    const rule = cadenceAt ? await readConfirmationRule(db, companyId, now.getTime()) : null;
    const cadenceCal = cadenceAt && rule ? cadenceCalOf(cadenceAt, country, rule) : null;
    const planLimit = cadenceLimit(rule ?? undefined);
    const returnsMode = !!cadenceAt || (rounds && (await returnsModeOn(db, companyId, roundsSw)));
    // «واتساب بعد لا يرد» from the company's number for this country (`after-no-answer.ts`) — only on her own desk, the one with the sheet,
    // and only for whoever holds `whatsapp.send`: the send door asks it, and a button that answers 403 is not offered.
    const fromCompany =
      !viewing && (await companySendsFor(db, companyId, ruleFor(country.code)?.dialCode ?? null)) && can(user, 'whatsapp.send');
    /*
     * «مساعد الاتصال» — HER PAIRED PHONE SIGNS THE CALL LINKS (contract v1.1). Only on her own desk, and only when she has
     * an active device: one indexed lookup, nothing more without one. The number signed is exactly what the WhatsApp button
     * builds (`waNumber` with this desk's calling code), so the app dials the number the strip shows. Absent = today's `tel:`.
     */
    const callKey = viewing ? null : await deskCallKey(companyId, user.id);
    const deskDialCode = ruleFor(country.code)?.dialCode ?? null;
    const helperLink = (o: { id: string; customer: { rawPhone: string | null } }) => {
      if (!callKey) return {};
      const link = deskCallIntent(callKey, o.id, waNumber(o.customer.rawPhone ?? '', deskDialCode), now.getTime());
      return link ? { callHelperLink: link } : {};
    };
    // The working calendar is placed once for the whole desk: the rounds counter below asks it (switch on), and so does the count on
    // the return button (a holder of `confirmation.reassign`, on a colleague's desk) — the same calendar, never a second copy of it.
    const cal: BusinessCalendar = {
      workHoursStart: country.workHoursStart,
      workHoursEnd: country.workHoursEnd,
      weekendDays: country.weekendDays,
      timezone: country.timezone,
    };
    const clock = rounds ? workClock(cal) : null;
    const shownIds = [...heldForVerdicts, ...closedToday].map((o) => o.id);
    /*
     * REQUEST Q4d (21/11): EACH CARD'S OWN NUMBERS. An owner's rule may give the orders of a store, a product or a channel their own attempts, steps, days and proof
     * seconds (`order-numbers.ts`): each such order is replayed under ITS rule — the very rule the contact door judges its next press by — and its card carries its own
     * limit, words and wait. With no such rule in the company `perOrder` is null, the orders are not read again, and every card is the desk's rule, key for key.
     */
    const perOrder = rule ? await orderRulesFor(db, companyId, shownIds, rule, confirmationRulesOnce(db, companyId, now.getTime()), now.getTime()) : null;
    const ruleOf = (id: string): ConfirmationRuleNumbers | null => perOrder?.get(id) ?? rule;
    const calOf = (id: string) => {
      const own = perOrder?.get(id);
      return own && cadenceAt ? cadenceCalOf(cadenceAt, country, own) : cadenceCal;
    };
    const limitOf = (id: string) => (perOrder?.has(id) ? cadenceLimit(perOrder.get(id)) : planLimit);
    /*
     * «إثبات المكالمات» (step A of Confirmation Center v2) — only on her OWN desk and only with the company switch on: for each order she holds, what her «لا يرد» is
     * waiting for (`callProof`: NO_OPENED · WAIT until `unlocksAtMs` · READY), told by the very function the doors ask (`call-proof.ts`), so the card never decides
     * the rule. ONE read for the whole desk (the rounds' attempts are reused when they were read). Off, or on a colleague's desk: no key, no query.
     * (Asked before the read since H2: under the plan the read itself asks for the older lines the proof needs.)
     */
    const proofOn = !viewing && (await callProofOn(db, companyId));
    const attempts =
      (rounds && clock) || cadenceCal
        ? await attemptsByOrder(shownIds, cadenceAt && cadenceCal ? { since: cadenceAt, before: planFloorNeeds(heldForVerdicts, cadenceAt, proofOn) } : undefined)
        : null;
    const proofAttempts = proofOn ? (attempts ?? (await attemptsByOrder(inConfirmation.map((o) => o.id)))) : null;
    // The plan, once per shown order, from the attempts already read: the counted number, whether the next attempt is due, and whether a press now would close it.
    const desks = cadenceCal && attempts ? new Map(shownIds.map((id) => [id, cadenceDesk(attempts.get(id) ?? [], calOf(id)!, now)] as const)) : null;
    const noAnswer = desks
      ? new Map([...desks].map(([id, d]) => [id, d.counted] as const))
      : attempts && clock
        ? roundCounts(attempts, clock)
        : await noAnswerCounts(shownIds);

    /*
     * ── «الشغل أول»: ONE VERDICT PER HELD ORDER ──
     *
     * Is a call owed on it right now? The very function the pull's refusal asks (`work-first.ts`), so the tab an order sits in,
     * the banner's count and the pull's «اسحب طلب جديد — خلّصي اللي فوق أول» can never disagree. Evaluated once per order,
     * from the attempts already read above — no query per order. With the switch off the attempts are not read at all: the only
     * case there is, an order nobody has tried to reach, is told from the count the row already carries.
     */
    // The rounds' verdict of one held order — the very question the rounds-only desk asks (plan OFF, rounds ON). Under the plan the PLAN decides, and the customer's promise it reads for itself
    // (`cadenceVerdict`, the planner 15/11 ruling 9): with the rounds on or off alike, so there is no rounds context to build and no rounds answer to hand over.
    const dueCtx = !desks && attempts && clock ? dueContext({ now, cal, rounds: roundsSw, clock }) : null;
    const roundsVerdictOf =
      attempts && dueCtx
        ? (o: (typeof inConfirmation)[number]) =>
            dueVerdict(
              { claimedAt: o.claimedAt, claimedById: deskOf, postponedUntil: o.postponedUntil, nextFollowUpAt: o.nextFollowUpAt },
              attempts.get(o.id) ?? [],
              dueCtx
            )
        : null;
    const verdictOf = new Map<string, DueVerdict>(
      heldForVerdicts.map((o) => [
        o.id,
        desks
          ? cadenceVerdict(desks.get(o.id)!, o._count?.contactAttempts ?? 1, { order: o, lines: attempts?.get(o.id) ?? [], now })
          : roundsVerdictOf
          ? roundsVerdictOf(o)
          : verdictFromCount(o._count?.contactAttempts ?? 1),
      ])
    );

    // The response clock: how long each order has been waiting on her.
    // "How long since I took anything new" is the header chip's question,
    // answered once there rather than twice.
    const firstAction = await firstActionTimes([...inConfirmation, ...closedToday].map((o) => o.id));
    const waitingLater = await db.order.count({
      where: { ...scope, confirmationStatus: { in: WAITING }, postponedUntil: { gt: now } },
    });

    /*
     * «أرجِع «لا يرد» للطابور» — HOW MANY OF HER ORDERS A PRESS WOULD RETURN, asked only on a colleague's desk and only of
     * whoever the return door would let press it (`confirmation.reassign`, see `return-no-answer-pile.ts`). The screen draws the
     * button and its question from this and never counts; the door decides again when it is pressed. Absent on her own desk.
     * The count is the press's own filter on the store's working calendar — «on the phone» and «just taken» orders are not in
     * it, because a press would not take them.
     */
    const returnPile =
      viewing && can(user, RETURN_PILE_KEY)
        ? pressPlan(await countReturnable(db, { companyId, storeId }, deskOf, cal, now))
        : null;

    // Contact details left the building; the tally is the person's, not
    // this screen's. See noteCustomersHandedOut.
    await noteCustomersHandedOut({ companyId, storeId, user, where: viewing ? 'شاشة موظفة' : 'طلباتي', rows: [...inConfirmation, ...closedToday, ...confirmed] });

    /*
     * ── THE SPLIT ──
     *
     * One pass over the rows she holds, decided by the verdict above (`deskTab`: due → «اتصلي هلّق», waiting → «بانتظار», and
     * what the verdict leaves open by the count the row already carries). Done here and not in the browser for the reason
     * every other number on this screen is: two places that each decide
     * which tab an order belongs in eventually disagree, and the tab
     * headings would then count differently from the lists under them.
     */
    const decorate = (o: (typeof closedToday)[number]) => ({
      ...o,
      state: deriveCoreState(o as unknown as StateSource),
      testStore: o.store?.isTest === true,
      previousOrders: Math.max(0, (o.customer.totalOrders ?? 1) - 1),
      risk: riskByCustomer.get(o.customer.id) ?? null,
      noAnswerCount: noAnswer.get(o.id) ?? 0,
      firstActionAt: firstAction.get(o.id) ?? null,
    });
    // Which of the held ones are win-backs, and everything their cards say (`winback-desk.ts`): read here so no other screen is needed.
    const winbacks = await winbackDeskFacts({ companyId, storeId }, inConfirmation.filter(isWinbackOrder).map((o) => o.id));
    // The lines of each card's case (card v2, Part 4): who rang last, who put it off, why the old order is gone, the customer's own call, a live twin — three reads for the desk.
    // A failed read costs the lines, never the desk.
    const cardFacts = await readCardFacts(
      db,
      { companyId },
      inConfirmation.map((o) => ({
        id: o.id,
        confirmationStatus: o.confirmationStatus,
        postponedUntil: o.postponedUntil,
        postponePreferredTime: o.postponePreferredTime,
        postponeCount: o.postponeCount,
        noAnswerCount: noAnswer.get(o.id) ?? 0,
        claimedAt: o.claimedAt,
      })),
      { now, timeZone: country.timezone, winbacks, closesOnNext: new Map(inConfirmation.map((o) => [o.id, desks?.get(o.id)?.closesOnNext === true])) },
    ).catch(() => new Map());
    // The yes is shut on a card whose pieces have no size/colour chosen (2026-12-07): the server's sentence, one read for the desk.
    const variantOwed = await variantRefusalsOf(db, companyId, inConfirmation.map((o) => o.id));
    // «لازم مكالمة مسجّلة قبل التأكيد أو الرفض» (owner's «call logging» rule): for each held card, did SHE log a call / WhatsApp / «الزبون ع الخط» since her claim? One read for the desk.
    // Null when the rule does not bind her (a store with the switch off, a key-holder, a colleague's desk read-only): the cards carry nothing and the screen draws what it always drew.
    // A failed read costs the hint, never the desk: the door enforces the rule whatever the cards say.
    // «لازم قبل التأكيد» (card v2, Part 5): the store's own list, only when its owner wrote one — the cards then carry it (and the area) and draw the chips; no list = the card as it was.
    const storeConfirm = await readStoreConfirm(companyId, storeId).catch(() => ({ required: [], explicit: false }));
    const callLogged = viewing ? null : await callLoggedOf(db, { decider: user, companyId, storeId, orders: inConfirmation.map((o) => ({ id: o.id, claimedAt: o.claimedAt })) }).catch(() => null);
    // Only the rows she rings from carry the helper's link; «أكّدتها» and today's closed ones are not called from here.
    // The two marks are read to know a win-back; the card is told by its type, so they stay here.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const held = inConfirmation.map(({ replacesOrderId: _replaces, winbackListAt: _listed, ...o }) => {
      const verdict = verdictOf.get(o.id)!;
      const row = decorate(o);
      const winback = winbacks.get(o.id);
      const card = {
        ...row,
        ...(cardFacts.has(o.id) ? { facts: cardFacts.get(o.id) } : {}),
        ...(variantOwed.has(o.id) ? { variantRequired: variantOwed.get(o.id) } : {}),
        ...(callLogged ? { callLogged: callLogged.get(o.id) === true } : {}),
        ...(storeConfirm.explicit ? { required: storeConfirm.required } : { deliveryArea: undefined }),
        ...helperLink(o),
        ...(proofAttempts ? { callProof: callProofState({ attempts: proofAttempts.get(o.id) ?? [], employeeId: user.id, claimedAt: o.claimedAt, now, proofSeconds: ruleOf(o.id)?.proofSeconds }) } : {}),
        // …and, only when THIS order's seconds are not the desk's (an owner's rule, Q4d), its own wait — the desk waits it after «اتصال» instead of the desk's.
        ...(proofAttempts && rule && perOrder?.has(o.id) && perOrder.get(o.id)!.proofSeconds !== rule.proofSeconds ? { proofSeconds: perOrder.get(o.id)!.proofSeconds } : {}),
        // «الشغل أول»: a call is owed on it right now, why — and, for one that is waiting, when it falls due.
        dueNow: verdict.due,
        dueReason: verdict.reason,
        dueAt: verdict.dueAt ? verdict.dueAt.toISOString() : null,
        // …and the line the card prints about it, on the store's clock (null when it has nothing to say).
        dueWords:
          (desks && verdict.reason !== 'PROMISE' ? cadenceCardWords(desks.get(o.id)!, now, country.timezone, limitOf(o.id)) : null) ??
          dueLabel(verdict, { rounds: row.noAnswerCount, limit: NO_ANSWER_LIMIT, now, timeZone: country.timezone }),
        // Under the plan: «a press made now would close it» is a fact of the server's clock, so the call sheet warns only when it is true.
        ...(desks ? { closesOnNext: desks.get(o.id)!.closesOnNext } : {}),
        // …and the one counter's words for the button and the tag («محاولة N من 5», the attempt the next press will be) — written here so the desk's bundle carries no counting.
        ...(desks ? { attemptWords: nextAttemptWords(desks.get(o.id)!.counted, limitOf(o.id)) } : {}),
        // …and the hint beside «لا يرد», only where it is true for the rule in force (finding #11): absent = the card says nothing.
        ...((h) => (h ? { noAnswerHint: h } : {}))(
          noAnswerHint({ planned: !!desks, rounds: !!rounds && !desks, closesOnNext: desks?.get(o.id)!.closesOnNext, count: row.noAnswerCount, limit: desks ? limitOf(o.id) : NO_ANSWER_LIMIT })
        ),
      };
      // THE TYPE OF THE CARD, told here for every one (`type-badge.ts`).
      const typeBadge = typeBadgeOf(o, { winback: !!winback, noAnswers: row.noAnswerCount, attemptWords: nextAttemptWords(row.noAnswerCount, desks ? limitOf(o.id) : NO_ANSWER_LIMIT), timeZone: country.timezone, returned: winback?.card?.old?.returned === true, callback: cardFacts.get(o.id)?.callback === true, now });
      if (!winback) return { ...card, typeBadge };
      /*
       * IT SAYS IT IS A WIN-BACK, AND IS OTHERWISE EVERY ORDER'S (the owner, 3/12): when it is owed, its date, its «لا رد» count, the warning beside «لا يرد» and its tab
       * are the lines above. Only a call owed now is named «استرجاع», so she is never told «جديد» about one.
       */
      return {
        ...card,
        typeBadge,
        ...(card.dueNow ? { dueReason: 'WINBACK' as const, dueWords: 'طلب استرجاع — اتصلي هلّق' } : {}),
        ...(winback.card ? { winback: winback.card } : {}),
      };
    });
    const owedSummary = summariseDue(
      only
        ? // the whole desk's banner, from the verdicts of every held order (the one card above is the only one read in full)
          heldForVerdicts.map((o) => ({ id: o.id, orderNumber: o.orderNumber, claimedAt: o.claimedAt, due: verdictOf.get(o.id)!.due }))
        : held.map((o) => ({ id: o.id, orderNumber: o.orderNumber, claimedAt: o.claimedAt, due: o.dueNow }))
    );
    const tabOf = (o: (typeof held)[number]) => deskTab(verdictOf.get(o.id)!, o.noAnswerCount);
    /** The press on one order: which orders sit in each tab, in the order the full answer lists them (the screen takes the layout from here and never decides a tab). */
    const layout = only
      ? (() => {
          const rows = heldForVerdicts.map((o) => ({ id: o.id, orderNumber: o.orderNumber, claimedAt: o.claimedAt, due: verdictOf.get(o.id)!.due, tab: deskTab(verdictOf.get(o.id)!, noAnswer.get(o.id) ?? 0) }));
          const dueFirstRows = (a: (typeof rows)[number], b: (typeof rows)[number]) => Number(b.due) - Number(a.due) || oldestFirst(a, b);
          const inTab = (tab: 'work' | 'noAnswer') => rows.filter((r) => r.tab === tab).sort(tab === 'work' && (rounds || desks) ? dueFirstRows : () => 0).map((r) => r.id);
          return { id: only, work: inTab('work'), noAnswer: inTab('noAnswer'), due: Object.fromEntries(rows.map((r) => [r.id, r.due])) };
        })()
      : null;
    /** The calls she owes first, the one that has waited longest at the top — what the pull button opens. With the switch off the query's own order stays. */
    const dueFirst = (a: (typeof held)[number], b: (typeof held)[number]) => Number(b.dueNow) - Number(a.dueNow) || oldestFirst(a, b);

    return NextResponse.json({
      // Whose desk this is, when it is not the reader's own — the screen draws it read-only. Absent on her own desk.
      ...(viewing ? { viewing } : {}),
      // What «أرجِع «لا يرد» للطابور» would do from here — only for whoever holds its key, and only on a colleague's desk.
      ...(returnPile ? { returnPile } : {}),
      // A press on one order: the cards below are that order alone; this is where every held order sits (see `?only=` above).
      ...(layout ? { partial: layout } : {}),
      leadDays: POSTPONE_LEAD_DAYS,
      // The country's calling code — the rows carry a local number («09…») and WhatsApp needs it in full.
      dialCode: ruleFor(country.code)?.dialCode ?? null,
      // The sheet offers «ابعت من رقم الشركة» for this country: COMPANY, a template, and the number connected. Absent otherwise —
      // the agent's own WhatsApp, as it always was.
      ...(fromCompany ? { whatsappRoute: 'COMPANY' as const } : {}),
      /** Postponed to a later day — off her desk, not gone. */
      waitingLater,
      noAnswerLimit: desks ? planLimit : NO_ANSWER_LIMIT,
      // «نظام الجولات» is on: the counter is «جولة n من 3». Absent when it is off — and never beside the plan, which speaks «محاولة n من 5».
      ...(rounds && !desks ? { rounds: true } : {}),
      // «جدول المحاولات» is on: the limit above is 5 and the cards carry the server's words. Absent when it is off.
      ...(desks ? { cadenceOn: true } : {}),
      // «إثبات المكالمات» is on: every held card carries `callProof`, and its «لا يرد» / «مشغول» / «مسكّر» obey it. Absent when it is off.
      ...(proofAttempts ? { callProofOn: true } : {}),
      // …and how long her «لا يرد» waits after «اتصال»: the rule in force's seconds (request Q3b) — said only when they are not the default, which the desk already
      // carries (`MIN_CALL_MS`); so with the default rule this answer is main's, key for key. The desk waits this figure; without it, its own default.
      ...(proofAttempts && rule && rule.proofSeconds !== CONFIRMATION_RULE.proofSeconds ? { proofSeconds: rule.proofSeconds } : {}),
      // The server's own clock, so a wrong clock on her machine cannot make
      // an order look answered or overdue.
      serverNow: new Date().toISOString(),
      /**
       * «الشغل أول» — how many calls she owes right now, and the oldest of them: the banner says it and the pull button opens
       * it. Counted from the same verdicts as the tab below, so the number and the list cannot differ.
       */
      // …and the words of that state, written here: the banner («عندك N طلبات…», or «خلّصتي. اسحبي التالي» — the screen shows
      // the second only when a pull is possible) and the pull button's label while she owes. None of it is client JavaScript.
      ...(returnsMode
        ? {}
        : {
            due: {
              ...owedSummary,
              sentence: owedSummary.count > 0 ? dueSentence(owedSummary.count) : CAUGHT_UP_SENTENCE,
              button: owedSummary.count > 0 ? WORK_FIRST_BUTTON : null,
            },
          }),
      /** «اتصلي هلّق» — a call is owed on it right now (a new pull, a «لا يرد» whose round came, a date that arrived), and the orders that need a decision. */
      work: held.filter((o) => tabOf(o) === 'work').sort(rounds || desks ? dueFirst : () => 0),
      /**
       * «بانتظار» — it did not answer and it is not due to be rung again yet; each row says when (`dueAt`).
       *
       * AND AN ORDER STILL OPEN PAST THE LIMIT STAYS HERE. `held` is open orders only (the closed ones are `closedToday`), so
       * a count of three or more on an open order is one the close did not take: «نظام الجولات» (three rounds on one day, or
       * presses left behind when the owner turned it off again) or a close the helper refused. Dropped from both tabs it would
       * be in her hands, counted toward her cap, and on no list she can see.
       */
      noAnswer: held.filter((o) => tabOf(o) === 'noAnswer'),
      /** Closed by the third no-answer today — read-only, so it is not a surprise tomorrow. */
      closedToday: closedToday.map((o) => {
        const row = decorate(o);
        // RV2391 — under the plan only: a count below the limit means another mode closed it today, and the card must not print a number it cannot stand behind. Off, the rows are today's, key for key.
        const words = desks ? closedCardWords(row.noAnswerCount, limitOf(o.id)) : null;
        return words ? { ...row, closedWords: words } : row;
      }),
      /** «أكّدتها» — a day, a search, a page, and the size of what is behind them. */
      confirmed: {
        day,
        q,
        page,
        pageSize: CONFIRMED_PAGE_SIZE,
        total: confirmedTotal,
        pages: Math.max(1, Math.ceil(confirmedTotal / CONFIRMED_PAGE_SIZE)),
        rows: confirmed.map((o) => ({
          ...o,
          state: deriveCoreState(o as unknown as StateSource),
          testStore: o.store?.isTest === true,
          previousOrders: Math.max(0, (o.customer.totalOrders ?? 1) - 1),
          noAnswerCount: 0,
        })),
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
