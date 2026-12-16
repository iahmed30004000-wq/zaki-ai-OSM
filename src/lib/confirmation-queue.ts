import type { Prisma } from '@prisma/client';
import { db } from './db';
import { CONTACT_FIRST_MESSAGE, REGION_REQUIRED_MESSAGE } from './confirmation-queue-messages';
import { OFF_THE_LIST, notAWinbackListOrder, notAWinbackOrder, notOnAPrivateList, winbackOrderWhere } from './winback-private-list';
export { CONTACT_FIRST_MESSAGE, REGION_REQUIRED_MESSAGE };
import { businessMinutesBetween, zonedParts, type BusinessCalendar } from './business-calendar';
import { rejectionNeedsConversation } from './confirmation-workflow';
import { notHeldForOthersWhere, reservedForOthersWhere, reservedForWhere } from './order-reservation';
import { holdTwinsForPuller, lockCustomerForPull } from './twins-follow-the-pull';
import { CUSTOMER_CALLBACK_RESULT, NO_ANSWER_RESULTS } from './confirmation-workflow';
import {
  releaseCutoffs,
  roundsOn,
  roundsReleaseReason,
  workClock,
  type RoundsSwitch,
} from './no-answer-rounds';
import { roundsSwitch } from './no-answer-rounds-switch';
import { returnsSwitch } from './no-answer-returns-switch';
import { cadenceSince } from './no-answer-cadence-switch';
import {
  IDLE_RETURNED_REASON,
  NO_ANSWER_RETURNED_REASON,
  cadenceDueLineWhere,
  firstPromiseByDate,
  firstRetryWithDue,
  handLimitMessage,
  noAnswerReadyWhere,
  returnsMode,
  returnsReadyAnd,
  returnsSwitchOn,
  type ReturnsMode,
  type ReturnsReason,
} from './no-answer-returns';
import { automaticReleaseMetadata, releaseNotice } from './auto-release';
import { promiseArrived, workFirstGate, type WorkFirstRefusal } from './work-first';
import { queuePrioritySwitch } from './queue-priority-switch';
import { modesInMinutes, readQueueModes } from './queue-modes-settings';
import { freshCreatedWhere } from './fresh-order';
import { QUEUE_PRIORITY, isAged, queueModeAt, wantsBacklog, type PullLane, type QueueMode } from './queue-priority';
import { confirmationRuleOnce, type RuleNow } from './confirmation-rule-settings';
import { PULL_PACE } from './confirmation-rules';
import { GAME_NUMBER_DEFAULTS } from './game-numbers';
import { readGameNumbers } from './game-numbers-store';
import { NOBODY_NAMED, confirmationRulesOnce, employeeNumbers, employeeNumbersOf, namedByRules, pullPaceOf, type HerAsk, type RulesNow } from './employee-numbers';

import { RETURNS_MODE } from './returns-mode';
// The mode's two numbers are DEFINED in `returns-mode.ts` (a file with no imports, so the release notice in `auto-release.ts` — which a screen imports — can say them without dragging a rules module into the desk's bundle) and re-exported here: every importer is unchanged.
export { RETURNS_MODE };
import { readBacklogShare, recentPullLanes } from './queue-priority-share';
import { priorityBoostOf, type PriorityBoost } from './priority-rules';
import { ROUTED_EMPTY_MESSAGE } from './routing-rules';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * CONFIRMATION QUEUE — agents never see a list, they pull the next order.
 *
 * Priority (`pickNextCandidate`, the owner 7/11: «الأولوية دائما للطلبات الجديدة»): what is held for her; then a NEW order —
 * one nobody has rung yet — the oldest first; then a postponed order due within the lead days; then the oldest of the rest — with the
 * cadence on: first the customer's PROMISE whose date arrived (the planner 15/11, ruling 13, `pickPromiseArrived`), then the retry with the OLDEST due (the planner's ruling 2,
 * `pickMostOverdueRetry`). An agent cannot pull while holding an order they have not tried to contact yet, and a claim with no attempt is
 * auto-released after 90 BUSINESS minutes (frozen outside work hours and on weekends). Nor can she pull faster than
 * `PULL_PACE` (40 in any rolling hour, the owner 8/11) — that refusal comes last (`pullPaceRefusal`).
 */

/**
 * Caps from the contract. `total` is 500 (the owner, 7/11: «الحد 500 أفضل شي») — it was 300; every sentence that names it
 * reads this constant, so nothing else says the number.
 */
export const CLAIM_CAPS = { withoutAttempt: GAME_NUMBER_DEFAULTS.claimWithoutAttempt, total: GAME_NUMBER_DEFAULTS.claimTotal } as const;

/**
 * «الطلب يرجع للطابور فوراً (تجريبي)» — THE TWO NUMBERS OF THE MODE, IN ONE PLACE (the owner, 9/11; rules in `no-answer-returns.ts`).
 *
 *   · `handLimit` — the most one agent holds, in her hands plus held for her (`capLoad`). Where the mode is on, the pull, the
 *     claim-by-number door, «الزبون على الخط» and the returning-customer hold read THIS in place of `CLAIM_CAPS.total` — a parameter
 *     they are handed, never a change to that constant: with the mode off the 500 and the 40 are asked exactly as before. The
 *     creation doors (the order form, the AI intake) are NOT handed it: `entryOwnership` and `confirmNowReadiness` accept an
 *     optional `limit` (nothing changes when it is absent), and wiring it is the owner's decision (BACKLOG RV1658).
 *   · `idleBusinessMinutes` — nothing logged on an order in her hand for this many WORKING minutes lets it go back.
 *
 * The ready-time of a «لا يرد» is `ROUND_GAP_BUSINESS_MINUTES` (`no-answer-rounds.ts`): the same three hours that make a round.
 */
// `RETURNS_MODE` = { handLimit: 5, idleBusinessMinutes: 30 } — defined in `returns-mode.ts` (18/11), re-exported above.

/**
 * HOW FAST SHE MAY PULL (the owner, 8/11: «كيف نمنعهم يسحبو طلبات بسرعة مهولة»): at most `perHour` pulls in any rolling
 * `windowMinutes`. The caps above bound how MANY she holds, not how FAST she takes them. `pullPaceRefusal` and its sentence read
 * them. Request Q4b (21/11): the object is DEFINED in `confirmation-rules.ts` (an owner's rule may change one person's `perHour`, and
 * the resolver reads its base there) and re-exported here, so every importer is unchanged.
 */
export { PULL_PACE };

/** The reason the pull writes on the history line of the order it hands out — and the one the pace counts. */
const PULL_NEXT_REASON = 'PULL_NEXT';

/** A claim with zero logged attempts expires after this many business minutes. */
export const AUTO_RELEASE_BUSINESS_MINUTES = GAME_NUMBER_DEFAULTS.autoReleaseMinutes;
/** How far ahead a postponed order becomes actionable. */
export const POSTPONE_LEAD_DAYS = 2;

/**
 * ════════════════════════════════════════════════════════════════════════
 * AN ORDER AN AGENT TYPES IS HERS FROM THE MOMENT SHE TYPES IT.
 *
 * Every staff-created order went into the pull queue as an unclaimed NEW
 * order — including one an agent had just taken over the phone, with the
 * customer still on the line. She then had to pull it back out, and could
 * draw somebody else's instead; meanwhile a colleague could pull hers and
 * ring a customer who had already given their order.
 *
 * ── WHO, BY PERMISSION AND NEVER BY ROLE NAME ──
 *
 * Whoever works a queue and does not supervise one: `confirmation.work`
 * without `confirmation.supervise`. A custom role is judged by what it
 * holds, which is the whole point of the permission engine — a company
 * that builds its own «موظف تأكيد» under another name gets this too, and
 * a supervisor who happens to hold `confirmation.work` does not, because
 * her entries belong to whoever is free.
 *
 * ── AND THE CAP STILL BINDS ──
 *
 * The cap (`CLAIM_CAPS.total`, 500) is the ceiling on what one person may
 * hold. An entry that would cross it goes to the queue instead, and the
 * screen says so — silently handing her one more would make the cap a
 * suggestion.
 * ════════════════════════════════════════════════════════════════════════
 */
export const MANUAL_ENTRY_REASON = 'MANUAL_ENTRY';

/** Said to the agent when her own entry had to go to the queue — with the number of whichever limit applies. Only the cap of 500 reaches it today: no creation door passes the mode's hand limit (BACKLOG RV1658). */
export function entryCapFullMessage(limit: number): string {
  return `وصلت للحد (${limit}) — الطلب راح للطابور`;
}
export const ENTRY_CAP_FULL_MESSAGE = entryCapFullMessage(CLAIM_CAPS.total);

/** Does this account keep the orders it enters? */
export function keepsOwnEntry(holds: (permission: string) => boolean): boolean {
  return holds('confirmation.work') && !holds('confirmation.supervise');
}

/**
 * ═══════════════════════════════════════════════════════════════════════
 * AN AGENT WORKS ONLY THE ORDER SHE HOLDS (the owner, 1/11).
 *
 * Twenty orders were found confirmed by one agent straight from the orders list: she opened an order nobody held, rang, pressed
 * «تأكيد» — and it was recorded confirmed with NO holder: «لم يستلمه أحد بعد — متاح في الطابور» beside a confirmed status, and a
 * path that said the confirmation stage «لم يمر بها». The door asked only `orders.confirm`, and that key is scoped to the whole
 * company for the shipped agent, so "her order" was every order she could open.
 *
 * `confirmation.work` is «العمل على طلباتي» (see `heldOrderWhere` in rbac.ts: «an order nobody holds is reached by pulling it,
 * not by its id»). So for every account that works a queue, every decision and every logged call goes through the order she HOLDS.
 *
 * NOT BOUND: whoever holds a key to TAKE any order (`orders.unlock`, the override of «استلمه أنا») or to GIVE any order away
 * (`orders.assign`): binding them would gain nothing — they can take or hand over the order in one press — and would cost a manager's
 * day the moment she opened an order nobody had pulled. The owner holds every key.
 *
 * ⚠️ `confirmation.supervise` IS NOT AN EXEMPTION, and the first version of this rule made it one (`keepsOwnEntry`'s test). Measured
 * on the live site, 1/11, read-only (`GET /api/roles`, then every account's effective keys): the role CONFIRMATION_AGENT — all seven active
 * accounts, the one the incident came from — each holds `confirmation.supervise` and `confirmation.reassign` besides
 * `confirmation.work`, `confirmation.pull`, `orders.confirm` and `orders.view` for the whole company, and none holds `orders.unlock`
 * or `orders.assign`. That key gates what a person SEES (the whole queue, the win-back list, the notifications), not what she may
 * take. A rule that excused it would have excused every agent it was written for and stopped nobody; the unit tests, which hand the
 * door keys by hand, could not have said so. `the-live-agent-is-refused-by-the-real-engine.test.ts` holds the measured list.
 *
 * ── THE DOORS THAT ASK IT (the independent review of #154, 2/11, closed the rest) ──
 *
 *   · the confirmation door and the contact-attempts door (#154), and with them the two that sat beside them: the call log
 *     (`POST /api/orders/[id]/call-logs`) and the entry issue (`POST /api/confirmation/issues`) — each answers `NOT_HELD` before it
 *     writes a row. The entry issue also refuses an order past the confirmation desk, for everybody (see that door);
 *   · the transfer door asks the other side of the same rule: who may be HANDED an order (`mayBeHandedAnOrder`);
 *   · the claim-by-number door (`POST /api/orders/[id]/claim`) is not «hold it first» — taking is the point — so it refuses her
 *     altogether and sends her to the pull (`claimByNumberMessage`, code `USE_THE_PULL`). Nothing on screen ever called it for her
 *     (`useOrderOwnership.claim` has no caller). The owner («استلمه أنا»), a manager and a moderator keep it exactly as it was.
 *
 * The pull (`/api/confirmation/pull`, «طلباتي») is therefore the ONLY way an order reaches an agent's hands out of the queue. The other
 * two are not a taking: a hand-over to her (`/api/orders/[id]/transfer`, by whoever assigns or by the colleague who holds it) and an
 * order she typed herself (`keepsOwnEntry`).
 *
 * ⚠️ The rule turns itself off for an account the day the owner ticks `orders.unlock` or `orders.assign` on its role — silently, and
 * the tests cannot see it (their key lists are pictures of one day). The pre-deploy report lists exactly who is NOT bound today
 * (`scripts/permission-predeploy-report.sql`, the last section): read it before and after touching those two boxes.
 * ═══════════════════════════════════════════════════════════════════════
 */
export function mustHoldToWork(holds: (permission: string) => boolean): boolean {
  // The two keys are written out here, not read from `EXEMPTS_FROM_HOLD` (desk-readiness.ts): this file reaches the desk's bundle,
  // which sits at its ceiling. `desk-readiness.test.ts` pins that this line names exactly the keys of that list.
  return holds('confirmation.work') && !holds('orders.unlock') && !holds('orders.assign');
}

/** Said by the door and by the screen, in the same words. */
export const NOT_HELD_MESSAGE = 'اسحب الطلب أولاً — لا يمكن العمل على طلب ليس بين يديك';

/** The code the claim-by-number door answers an agent with — not `NOT_HELD`: she holds nothing yet, and taking is not what is refused. */
export const USE_THE_PULL_CODE = 'USE_THE_PULL';

/**
 * What the claim-by-number door says to an agent. The way to an order is the pull, so that is what it names — and only when she HAS
 * the pull: for an account that works orders but cannot pull (`confirmation.pull` unticked), a sentence that sends her to a button
 * she does not have is the same lie the order sheet used to tell (RV568).
 */
export function claimByNumberMessage(holds: (permission: string) => boolean): string {
  return holds('confirmation.pull')
    ? 'ما بينسحب طلب برقمه — اضغط «اسحب الطلب التالي» وبيجيك الطلب اللي دوره'
    : 'ما بينسحب طلب برقمه — وما عندك صلاحية سحب الطلبات؛ بيوصلك الطلب لما المشرف يحوّله إلك';
}

/**
 * MAY THIS ACCOUNT BE HANDED AN ORDER TO WORK? (the transfer door, both its list and its acceptance)
 *
 * «Can work» was one key — `confirmation.work` — and the supervisor template holds it: it works a queue to WATCH it, with no pull,
 * no `orders.confirm` and no `orders.contact_log`. An order handed to her could be neither confirmed nor rung. What the order needs
 * in the hands that get it is what the doors above ask of her: to work it (`confirmation.work`), to be a person the queue gives
 * orders to (`confirmation.pull`), and to decide it (`orders.confirm`, the first thing the confirmation door asks of every action).
 */
export function mayBeHandedAnOrder(holds: (permission: string) => boolean): boolean {
  return holds('confirmation.work') && holds('confirmation.pull') && holds('orders.confirm');
}

/**
 * Does the sheet owe this person «اسحبه أولاً» instead of the call and confirm buttons? An agent, on an order that is still waiting
 * to be decided and is not in her hands. Asked by the screen only so that it never draws a panel whose every press the door refuses
 * (`NOT_HELD`); the door asks `mustHoldToWork` itself and is the enforcement.
 */
export function agentMustPullFirst(args: {
  holds: (permission: string) => boolean;
  userId?: string | null;
  order: { claimedById?: string | null; confirmationStatus: string };
}): boolean {
  return mustHoldToWork(args.holds) && args.order.claimedById !== args.userId && OPEN_CONFIRMATION.includes(args.order.confirmationStatus);
}

/** The sentence the sheet prints under «الطلب مو بين يديك», and which of the three cases below it is. */
export interface PullFirstNotice {
  kind: 'HELD_BY_COLLEAGUE' | 'PULL' | 'NOT_YOURS';
  text: string;
}

/**
 * WHAT THE SHEET SAYS TO AN AGENT ON AN ORDER SHE MAY NOT WORK — IN THE WORDS THAT ARE TRUE FOR THAT ORDER (RV568).
 *
 * One sentence said «اسحبه من اسحب التالي» to everyone, and it was wrong twice: when a COLLEAGUE holds the order the pull will never
 * give it to her, and when she holds no `confirmation.pull` there is no button to press. Three cases, then:
 *
 *   · a colleague holds it            ⇒ «الطلب مع <name>» — and no instruction to pull (it is hers, not the queue's);
 *   · nobody holds it, she may pull   ⇒ today's sentence, word for word;
 *   · nobody holds it, she may not    ⇒ it is not hers, and no instruction to press a button she does not have.
 *
 * `null` when the sheet owes her nothing (`agentMustPullFirst` is false). The title above the text — «الطلب مو بين يديك» — is the sheet's.
 * The name is the holder's, as `GET /api/orders/[id]` sends it (`claimer`); a row that did not carry it says «موظف تاني».
 *
 * (An order held FOR a colleague — a returning customer's, `reservedFor` — is still read as «nobody holds it»: BACKLOG RV585.)
 */
export function pullFirstNotice(args: {
  holds: (permission: string) => boolean;
  userId?: string | null;
  order: { claimedById?: string | null; confirmationStatus: string; claimer?: { name?: string | null } | null };
}): PullFirstNotice | null {
  if (!agentMustPullFirst(args)) return null;
  if (args.order.claimedById) {
    const who = args.order.claimer?.name?.trim() || 'موظف تاني';
    return { kind: 'HELD_BY_COLLEAGUE', text: `الطلب مع ${who} — ما بتتصل ولا بتأكّد على طلب مع غيرك.` };
  }
  if (!args.holds('confirmation.pull')) {
    return { kind: 'NOT_YOURS', text: 'الطلب مو إلك — ما عندك صلاحية سحب الطلبات، فبتشتغل على اللي بيتحوّل لك بس.' };
  }
  return { kind: 'PULL', text: `${NOT_HELD_MESSAGE}. اسحبه من «اسحب التالي» أو افتحه من «طلباتي»، وبعدها اتصل وأكّد.` };
}

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «الزبون على الخط — أكّده الآن» FOR AN AGENT WHO IS BOUND (the owner, 2/11: «بنات التأكيد و المشرفة يظهرلهم انشاء طلب
 * وتحت في خيار انو طلب مؤكد»).
 *
 * The live agents hold `confirmation.supervise`, so `keepsOwnEntry` sends what they type to the pool — and the confirmation door
 * then refuses them `NOT_HELD`, because they are bound by `mustHoldToWork`. Neither rule is loosened here. Instead, when she ticks
 * the box and may confirm, the order she has just typed is HERS — the same kind of claim an agent without supervise gets for every
 * entry (`MANUAL_ENTRY`), under the same cap (`CLAIM_CAPS.total`). An account the hold rule does not bind (whoever holds `orders.unlock` or
 * `orders.assign`, or works no queue) is not given a claim it does not need: the confirmation door never asked it to hold.
 *
 * And the contact-first rule (`needsContactFirst`) is met by the truth, not by an exemption: the customer was on the line, so the
 * creation door writes that one call (`CONFIRM_NOW_NOTE`) in the same transaction — and only when the order really is hers.
 * ═══════════════════════════════════════════════════════════════════════
 */
export function claimsOwnEntry(holds: (permission: string) => boolean, confirmNow: boolean): boolean {
  return keepsOwnEntry(holds) || (confirmNow && mustHoldToWork(holds));
}

/**
 * MAY THIS PERSON BE OFFERED «أكّده الآن» AT ALL? Asked by the form (the box) and by the door (`mayConfirmNow`), in the same words,
 * so nobody is shown a box that can never confirm.
 *
 * She must be allowed to confirm (`orders.confirm`, the confirmation door's first question). And ONLY when the hold rule binds her
 * (`mustHoldToWork`) — the one case the creation door writes a call in her name — must she also be allowed to record a call
 * (`orders.contact_log`, the key that guards exactly that row). Somebody it does not bind — a manager, a moderator, the owner —
 * keeps today's one-step confirm with `orders.confirm` alone: no call is written for her and none is asked of her (RV686).
 */
export function offersConfirmNow(holds: (permission: string) => boolean): boolean {
  return holds('orders.confirm') && (!mustHoldToWork(holds) || holds('orders.contact_log'));
}

/** The door's version: the same question, and a file never confirms — an import row carrying the flag is an ordinary row. */
export function mayConfirmNow(holds: (permission: string) => boolean, viaImport: boolean): boolean {
  return !viaImport && offersConfirmNow(holds);
}

/** The call the creation door records when the customer was on the line — PHONE, ANSWERED, and this note. */
export const CONFIRM_NOW_NOTE = 'الزبون كان على الخط وقت إدخال الطلب — أكّده الآن';

export type ConfirmNowReadiness =
  | { ready: true }
  | { ready: false; code: 'CAP_FULL' | 'MAY_NOT_CONFIRM' | 'REGION_REQUIRED'; reason: string };

/** Said when «أكّده الآن» was ticked by somebody the door may not honour it for. */
export const MAY_NOT_CONFIRM_NOW_MESSAGE = 'ما عندك صلاحية «تغيير حالة التأكيد» — أو «تسجيل نتيجة الاتصال» وإنتِ بتشتغلي على اللي بإيدك بس';

/**
 * WILL THE CONFIRMATION DOOR SAY YES TO WHAT WAS JUST MADE? Answered by the creation door, so the form never makes a call it
 * already knows will be refused, and says «انعمل ولكن ما اتأكد» with the reason instead.
 */
export function confirmNowReadiness(args: {
  wanted: boolean;
  holds: (permission: string) => boolean;
  userId: string;
  entry: EntryOwnership;
  regionId: string | null;
  /** The hand limit where «الطلب يرجع للطابور فوراً» is on (`RETURNS_MODE.handLimit`); absent = the cap of 500, as ever. No creation door passes it yet (RV1658). */
  limit?: number;
}): ConfirmNowReadiness {
  if (!args.wanted) return { ready: false, code: 'MAY_NOT_CONFIRM', reason: MAY_NOT_CONFIRM_NOW_MESSAGE };
  if (mustHoldToWork(args.holds) && args.entry.claimedById !== args.userId) {
    return { ready: false, code: 'CAP_FULL', reason: args.limit === undefined ? ENTRY_CAP_FULL_MESSAGE : entryCapFullMessage(args.limit) };
  }
  if (needsRegionFirst({ regionId: args.regionId })) return { ready: false, code: 'REGION_REQUIRED', reason: REGION_REQUIRED_MESSAGE };
  return { ready: true };
}

/**
 * THE CALL, RECORDED — inside the transaction that writes the order, and only when the order is hers (a colleague who pulls an
 * order the cap sent to the pool must still ring). The order is new, so this is its first attempt.
 */
export async function recordConfirmNowAttempt(
  tx: Tx,
  args: { companyId: string; orderId: string; user: { id: string; role: string } }
): Promise<void> {
  await tx.orderContactAttempt.create({
    data: {
      companyId: args.companyId,
      orderId: args.orderId,
      employeeId: args.user.id,
      employeeRole: args.user.role,
      attemptNumber: 1,
      contactMethod: 'PHONE',
      // «الزبون ع الخط» is the customer ringing US — its own result (owner, 2026-12-08, «call logging» C3), not an outgoing «ANSWERED» that lifts the answer rate.
      // It satisfies the call-before-decision gate and counts toward no attempt quota (`confirmation-workflow.ts › CUSTOMER_CALLBACK_RESULT`).
      result: CUSTOMER_CALLBACK_RESULT,
      note: CONFIRM_NOW_NOTE,
    },
  });
}

export interface EntryOwnership {
  /** Null when the order goes to the pull queue, as every entry used to. */
  claimedById: string | null;
  claimedAt: Date | null;
  currentOwnerId: string | null;
  /** True only when it was HER entry that the cap pushed into the queue. */
  capFull: boolean;
}

/**
 * Who owns an order at the moment it is entered.
 *
 * Pure: the caller supplies the permission test and how many the user
 * already holds, so the rule can be asked about every case without a
 * database — and so the two creation routes cannot answer it differently.
 */
export function entryOwnership(args: {
  userId: string;
  holds: (permission: string) => boolean;
  /** `ownedCounts(...).total`, read only when the rule needs it. */
  heldTotal: number;
  now: Date;
  /** «الزبون على الخط — أكّده الآن», already weighed by `mayConfirmNow`. Absent = false: the AI-intake door never sends it. */
  confirmNow?: boolean;
  /** The hand limit where «الطلب يرجع للطابور فوراً» is on (`RETURNS_MODE.handLimit`); absent = `CLAIM_CAPS.total`, as ever. No creation door passes it yet (RV1658). */
  limit?: number;
}): EntryOwnership {
  const unclaimed: EntryOwnership = {
    claimedById: null,
    claimedAt: null,
    currentOwnerId: null,
    capFull: false,
  };
  if (!claimsOwnEntry(args.holds, args.confirmNow === true)) return unclaimed;
  if (args.heldTotal >= (args.limit ?? CLAIM_CAPS.total)) return { ...unclaimed, capFull: true };
  return {
    claimedById: args.userId,
    claimedAt: args.now,
    currentOwnerId: args.userId,
    capFull: false,
  };
}

/**
 * RECORD THE CLAIM AN ENTRY CREATED — ONE WRITER, BOTH DOORS.
 *
 * Called inside the transaction that writes the order, so an order can
 * never exist as hers with no row saying how she got it. The first version
 * of this lived inline in the quick-entry door, and the AI intake claimed
 * orders with no history at all — which is the shape of every rule in this
 * file that has ever been half-applied.
 *
 * `MANUAL_ENTRY` tells it apart from a pull: the auto-release, the caps and
 * the transfer screen all read this history, and «she typed it» is a
 * different fact from «she drew it from the queue».
 *
 * Does nothing when the entry went to the queue — there is no claim to
 * record.
 */
export async function recordEntryClaim(
  tx: Tx,
  args: { companyId: string; orderId: string; ownership: EntryOwnership }
): Promise<void> {
  if (!args.ownership.claimedById) return;
  await tx.orderClaimHistory.create({
    data: {
      companyId: args.companyId,
      orderId: args.orderId,
      userId: args.ownership.claimedById,
      action: 'CLAIMED',
      reason: MANUAL_ENTRY_REASON,
    },
  });
}

/** Statuses that still belong to the confirmation stage. */
export const OPEN_CONFIRMATION = ['NEW', 'IN_PROGRESS', 'NO_ANSWER', 'FOLLOW_UP_REQUIRED', 'POSTPONED'];

/**
 * Open, and takeable without waiting for a date: every open status but POSTPONED, which comes back on its day
 * (`duePostponedWhere`). Derived from `OPEN_CONFIRMATION` and never typed out, so a status added to the open list is added here
 * too, and a decided one (CONFIRMED · REJECTED · CANCELLED) can never be in it.
 */
export const READY_CONFIRMATION = OPEN_CONFIRMATION.filter((status) => status !== 'POSTPONED');

/**
 * GIVEN BACK, THE HANDS CHANGE — NOT THE STATE (F-14 · A-023).
 *
 * «رجّعه للطابور» / «للطابور» on «التوزيع» and «أعِده للطابور» all go through the release door (`DELETE /api/orders/[id]/claim`), and
 * that door wrote NEW on whatever it let go of: a postponed order came back looking new, a week before the customer's date, and the
 * oldest-NEW-first pull dealt it at once; a «لا يرد» order lost its round. The open states that are neither NEW nor in progress keep
 * their state and their dates (`postponedUntil` · `nextFollowUpAt` · the round) — the same rule the postponed door
 * (`POST /api/confirmation/postponed`) has always kept — and the pull then deals them by its own readiness, no other:
 *
 * - POSTPONED by `duePostponedWhere`: from `POSTPONE_LEAD_DAYS` before its date (at the date itself with «الطلب يرجع للطابور فوراً» on);
 * - FOLLOW_UP_REQUIRED and NO_ANSWER are in `READY_CONFIRMATION`: with that mode off they carry no date clause and can be pulled at
 *   once, as any unheld one of them always could; with it on, `returnsReadyAnd` waits for their dates.
 *
 * A POSTPONED order with NO date (`postponedUntil ?? nextFollowUpAt` both empty — the order PATCH door can write one) would never be
 * due to `duePostponedWhere`, so it goes back to NEW, as before. Anything else still open — an order in progress, or a NEW one held —
 * goes back to NEW, as it always did.
 */
export const KEPT_ON_RELEASE: readonly string[] = OPEN_CONFIRMATION.filter((status) => status !== 'NEW' && status !== 'IN_PROGRESS');

/** The row the release door reads: its state, and the two dates the pull reads a postponement's due from. */
export interface ReleasedRow {
  confirmationStatus?: string | null;
  postponedUntil?: Date | string | null;
  nextFollowUpAt?: Date | string | null;
}

/** What the release door writes about the order's STATE: nothing for a state it keeps, NEW (and the legacy NEW) for the rest. */
export function stateOnRelease(row: ReleasedRow): { confirmationStatus?: 'NEW'; status?: 'NEW' } {
  const state = row.confirmationStatus;
  const kept =
    !!state && KEPT_ON_RELEASE.includes(state) && (state !== 'POSTPONED' || (row.postponedUntil ?? row.nextFollowUpAt ?? null) !== null);
  return kept ? {} : { confirmationStatus: 'NEW', status: 'NEW' };
}

export interface QueueScope {
  companyId: string;
  storeId: string;
}

export interface OwnedCounts {
  /** In her hands: claimed by her, still open. */
  total: number;
  /**
   * HELD FOR HER AND NOT YET PULLED (RV706) — a returning customer's order (`reserve-returning-customers.ts`) or a twin of one
   * she pulled (`twins-follow-the-pull.ts`). They count toward the cap (`capLoad`). Optional so the pure refusal rules can still
   * be tested with a bare count literal; absent is none.
   */
  heldForHer?: number;
  withoutAttempt: number;
  /**
   * THE ORDER THE REFUSAL IS ABOUT.
   *
   * «سجّل محاولة اتصال على طلبك الحالي قبل سحب طلب جديد» named no order and
   * linked nowhere, and the agent could not reach the one it meant: a
   * postponed claim is hidden from «طلباتي» until its date, and «الطلبات
   * المؤجلة» listed it with no contact buttons. The order was held, unusable
   * and unreachable, and the only way out was the ninety-business-minute
   * release. So the count carries the order with it, and the refusal opens it.
   *
   * The oldest first: it is the one that has been stuck longest, and it is
   * the one the auto-release will take away first.
   */
  /* Optional so the pure refusal rules can still be tested with a bare
     count literal — `ownedCounts` always supplies it. */
  untouched?: { id: string; orderNumber: string } | null;
}

/**
 * HELD BY SOMEBODY, AND NOBODY HAS TRIED TO RING THE CUSTOMER YET.
 *
 * This is the predicate the pull gate refuses on — see `pullRefusal` and
 * `CONTACT_FIRST_MESSAGE`. It is lifted out of `ownedCounts` because the
 * palette's opening summary asks the SAME question twice over: an agent
 * asks it about her own desk, and an owner asks it about the store. Two
 * copies of this `where` would be two definitions of «بلا محاولة اتصال»,
 * and the one on the summary would be the one nobody tested.
 *
 * `holderId` absent means «whoever is holding it» — the store-wide
 * question. It is NOT «unclaimed»: an order nobody has taken has nobody
 * to chase, and `claimedById: { not: null }` says so.
 */
export function heldWithoutAttemptWhere(scope: QueueScope, holderId?: string) {
  return {
    ...scope,
    claimedById: holderId ?? { not: null },
    confirmationStatus: { in: OPEN_CONFIRMATION },
    contactAttempts: { none: {} },
    // F12: a row of a PRIVATE win-back list is outside her hand (winback-private-list.ts).
    ...notOnAPrivateList,
  };
}

/** What this agent currently holds in the confirmation stage — in her hands, and held for her. */
export async function ownedCounts(tx: Tx, scope: QueueScope, userId: string, now: Date = new Date()): Promise<OwnedCounts> {
  const untouchedWhere = heldWithoutAttemptWhere(scope, userId);
  const [total, withoutAttempt, untouched, heldForHer] = await Promise.all([
    tx.order.count({
      where: { ...scope, claimedById: userId, confirmationStatus: { in: OPEN_CONFIRMATION }, ...notOnAPrivateList },
    }),
    tx.order.count({ where: untouchedWhere }),
    tx.order.findFirst({
      where: untouchedWhere,
      orderBy: { claimedAt: 'asc' },
      select: { id: true, orderNumber: true },
    }),
    // The very set «اسحب التالي» gives her first (`heldForHerWhere`), so the cap counts exactly what the pull would hand her.
    tx.order.count({ where: heldForHerWhere(scope, userId, now) }),
  ]);
  return { total, heldForHer: heldForHer ?? 0, withoutAttempt, untouched: untouched ?? null };
}

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE CAP COUNTS WHAT IS HELD FOR HER TOO (RV706 — the owner, 3/11: «اه»).
 *
 * The cap used to count only what was in her hands, and a hold (a returning customer's order, a twin of the one she pulled) took
 * only the room left after it — so across pulls and the scheduler's runs her name could stand on more than the cap. Now the
 * load is in her hands + held for her, and every place the cap is asked reads it from here and nowhere else:
 *
 *   · the pull's refusal and the claim-by-id door (`pullRefusal` / `capRefusal`);
 *   · her own entry and «أكّده الآن» (`entryOwnership`'s `heldTotal` is `capLoad`);
 *   · the room a hold may take — the twins at the pull and the returning-customer job (`capRoom`).
 *
 * ── AT THE CAP, WHAT IS HELD FOR HER IS STILL HERS TO TAKE ──
 *
 * Pulling an order held for her moves it from «held» to «in her hands»: the load does not grow. So at the cap she is refused
 * anything NEW, and the pull still gives her what is held for her (it gives that first anyway). Refusing that too would leave
 * an agent with nothing in her hands and the whole cap held for her unable to work any of them for a day. In her hands alone at
 * the cap, she is refused everything, as before.
 * ═══════════════════════════════════════════════════════════════════════
 */
export function capLoad(counts: OwnedCounts): number {
  return counts.total + (counts.heldForHer ?? 0);
}

/**
 * How many more orders may carry her name — in her hands or held for her. Never negative. `limit` is the hand limit where
 * «الطلب يرجع للطابور فوراً» is on (`RETURNS_MODE.handLimit`); absent, it is the cap of 500.
 */
export function capRoom(counts: OwnedCounts, limit?: number): number {
  return Math.max(0, (limit ?? CLAIM_CAPS.total) - capLoad(counts));
}

/** The cap's sentence. When holds are part of the load it says so, and says they count. */
export function capFullMessage(counts: OwnedCounts, total: number = CLAIM_CAPS.total): string {
  const held = counts.heldForHer ?? 0;
  if (held <= 0) return `بلغت الحد الأقصى (${total} طلب لديك).`;
  return `بلغت الحد الأقصى (${total} طلب): ${counts.total} بين يديك و${held} محجوز لك — المحجوز لك بينعدّ من الحد. خلّص من اللي بإيدك أو اسحب المحجوز لك.`;
}

/**
 * MAY SHE TAKE ONE MORE? `takesHeldForHer` is true when what she is about to take is one of the orders held for her (it is
 * already counted). In her hands at the cap is a refusal whatever she takes; at the cap with holds, only something new is refused.
 *
 * `handLimit` is the limit of «الطلب يرجع للطابور فوراً» (`RETURNS_MODE.handLimit`), handed in by whoever knows the mode is on: the
 * same rule against a smaller number, and its own sentence (`handLimitMessage`). Absent, it is the cap of 500 and today's words.
 */
export function capRefusal(counts: OwnedCounts, takesHeldForHer: boolean, handLimit?: number, total: number = CLAIM_CAPS.total): PullRefusal | null {
  const limit = handLimit ?? total;
  const full = counts.total >= limit || (!takesHeldForHer && capLoad(counts) >= limit);
  if (!full) return null;
  return { code: 'CAP_TOTAL', message: handLimit === undefined ? capFullMessage(counts, total) : handLimitMessage(handLimit) };
}

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE CONTACT COMES FIRST — AND IT IS THE HOLDER WHO IS BOUND.
 *
 * The owner's rule: the agent speaks to the customer before deciding
 * anything about their order. What happened instead was measured on this
 * installation — an agent pulled an order, pressed «تأجيل» without
 * contacting anybody, and then could not pull again, because the pull gate
 * counts held orders with no attempt. The order was postponed, so it was
 * hidden from his own list; the pull screen named no order; and nothing
 * released it for ninety business minutes. One press cost him an hour and a
 * half of work.
 *
 * Two halves of one rule, and this is the half the server keeps: deciding
 * on an order you HOLD requires having tried to reach the customer.
 *
 * ── WHY THE HOLDER AND NOT EVERYONE ──
 *
 * A supervisor cancelling a fake order, or the owner closing something from
 * a report, never pulled anything and is not working a queue — binding them
 * would be asking a manager to ring a customer before correcting a record.
 * The rule exists to stop an agent from disposing of orders without working
 * them, so it binds exactly the person the queue handed the order to.
 *
 * ── WHAT COUNTS AS AN ATTEMPT ──
 *
 * Any `OrderContactAttempt`: a call that was answered, a call that was not,
 * an SMS, a WhatsApp message. «لا يرد» counts — it is a real attempt and
 * three of them are already a documented outcome. The agent is not being
 * asked to succeed, only to try.
 * ═══════════════════════════════════════════════════════════════════════
 */
/*
 * AND `edit` JOINED THEM, because it was the way around all four.
 *
 * «افتح وعدّل» was open from the first second: an agent who had rung
 * nobody could open the order, change the quantity, the price or the
 * address, and save — while «تأكيد» and «تأجيل» and «ألغِ» were still
 * locked behind the same rule. The owner's words: it opens after a contact
 * attempt too.
 *
 * «رقم خطأ» unlocks it, as it unlocks the others: it IS an attempt, and it
 * is exactly the finding that most often makes an edit the right next
 * move.
 */
export const CONTACT_FIRST_ACTIONS = ['confirm', 'reject', 'cancel', 'schedule_follow_up', 'edit'] as const;
export type ContactFirstAction = (typeof CONTACT_FIRST_ACTIONS)[number];

export function needsContactFirst(args: {
  action: string;
  /** Does the person acting hold this order? */
  isHolder: boolean;
  /** Does the order carry at least one contact attempt? */
  hasAttempt: boolean;
  /**
   * Does this request SCHEDULE a follow-up — carries a `nextFollowUpAt`? (RV5)
   *
   * `contact_result` is the recording of the attempt itself, so on its own it is never bound. But the same action,
   * handed a date, ALSO postpones the order — and that is `schedule_follow_up` by another name, which hides the order
   * and keeps the claim. The screen always writes the attempt first (`ConfirmationActions.submitAction`), so an honest
   * caller is never stopped; a bare call to the API with a date and no attempt on the order was the way around.
   */
  schedulesFollowUp?: boolean;
  /**
   * The reason a `reject` carries. A closing for a reason that needs no word with the customer (a duplicate,
   * a wrong number, outside the service area) is not bound — see `NO_CONVERSATION_REJECTION_REASONS`.
   * Absent or unknown, `reject` stays bound exactly as before.
   */
  rejectionReason?: string | null;
}): boolean {
  if (!args.isHolder) return false;
  if (args.hasAttempt) return false;
  if (args.action === 'contact_result' && args.schedulesFollowUp === true) return true;
  if (args.action === 'reject' && !rejectionNeedsConversation(args.rejectionReason)) return false;
  return (CONTACT_FIRST_ACTIONS as readonly string[]).includes(args.action);
}

/** The one sentence the server and the screen both say — it lives in confirmation-queue-messages.ts (see there). */

/**
 * ═══════════════════════════════════════════════════════════════════════
 * NO ORDER IS CONFIRMED WITHOUT ITS GOVERNORATE.
 *
 * The owner: «المفروض ما يسمح لموظفة التأكيد تأكّد غير لما تحدد المحافظة». Measured on this installation: an order
 * confirmed with no `regionId`, and the shipment screen answering «لم تُحدَّد المحافظة — لا يمكن حساب أجرة التوصيل».
 * The delivery fee, the late threshold and the courier's price list are all keyed on the governorate, so an order
 * without one cannot be priced or sent; `NO_REGION` caught it only when the shipment was created, days after the
 * agent had said yes. The question is asked where the yes is given.
 *
 * ── A DEFINITION OF «NO GOVERNORATE» THAT CANNOT BE FOOLED ──
 *
 * `regionId` and nothing else. `Customer.city` is free text a customer or a form typed — «سكاكة الجوف» is a town, not
 * a row in the fee table — so a written city never counts as a governorate.
 *
 * ── IT BINDS EVERYONE ──
 *
 * Unlike the contact-first rule, this is not about the person acting: a supervisor, a holder of `orders.unlock` and a
 * SUPER_ADMIN are all refused, because the missing governorate is a fact about the ORDER and the shipment screen
 * cannot price it whoever pressed the button. The only way through is to set the governorate.
 *
 * Asked ONLY about confirming. Rejecting, postponing, following up and cancelling never needed a fee.
 * ═══════════════════════════════════════════════════════════════════════
 */
export function needsRegionFirst(order: { regionId?: string | null }): boolean {
  return typeof order.regionId !== 'string' || order.regionId.trim() === '';
}

/** The one sentence the server and the screen both say about it — in confirmation-queue-messages.ts. */

export type PullRefusal =
  | { code: 'NOT_YOUR_DESK'; message: string }
  /** Carries the order it is about, so the screen can open it. */
  | { code: 'UNTOUCHED_ORDER'; message: string; orderId: string | null; orderNumber: string | null }
  /** «الشغل أول» (`work-first.ts`): she owes calls — the oldest is named so the screen opens it; only the pull asks it. */
  | WorkFirstRefusal
  | { code: 'CAP_WITHOUT_ATTEMPT'; message: string }
  | { code: 'CAP_TOTAL'; message: string }
  /** Too many pulls in the last hour (`PULL_PACE`): the last refusal the pull makes, and only the pull makes it. */
  | { code: 'PULL_TOO_FAST'; message: string }
  | { code: 'QUEUE_EMPTY'; message: string };

/**
 * May this agent pull another order?
 *
 * The operational rule is the strict one: finish contacting what you hold
 * before taking more. The two caps are the absolute ceilings that also bound
 * bulk assignment paths.
 *
 * The total cap counts what is held for her (`capLoad`, RV706). `takesHeldForHer` says whether what she is about to take is one
 * of those: by default it is whenever she has any, because «اسحب التالي» gives them first — and the pull, at the cap, gives her
 * nothing else (`pullNextOrder`). The claim-by-id door says it of the very order asked for.
 */
export function pullRefusal(
  counts: OwnedCounts,
  takesHeldForHer: boolean = (counts.heldForHer ?? 0) > 0,
  /** The hand limit where «الطلب يرجع للطابور فوراً» is on (`RETURNS_MODE.handLimit`); absent = the cap of 500. */
  handLimit?: number,
  /** The owner's two caps («أرقام اللعبة», `game-numbers.ts`); left out, today's 500 and 40. */
  caps: { total?: number; withoutAttempt?: number } = {}
): PullRefusal | null {
  const withoutAttemptCap = caps.withoutAttempt ?? CLAIM_CAPS.withoutAttempt;
  const cap = capRefusal(counts, takesHeldForHer, handLimit, caps.total ?? CLAIM_CAPS.total);
  if (cap) return cap;
  if (counts.withoutAttempt >= withoutAttemptCap) {
    return {
      code: 'CAP_WITHOUT_ATTEMPT',
      message: `لديك ${counts.withoutAttempt} طلباً بلا محاولة اتصال — الحد ${withoutAttemptCap}.`,
    };
  }
  if (counts.withoutAttempt > 0) {
    /*
     * NAMED, AND REACHABLE. The message used to say «طلبك الحالي» and point
     * at nothing — see `OwnedCounts.untouched`. The id travels with the
     * refusal so the screen can open that order where its contact buttons
     * are, including when it is postponed and hidden from «طلباتي».
     */
    return {
      code: 'UNTOUCHED_ORDER',
      message: counts.untouched
        ? `سجّل محاولة اتصال على الطلب ${counts.untouched.orderNumber} قبل سحب طلب جديد.`
        : 'سجّل محاولة اتصال على طلبك الحالي قبل سحب طلب جديد.',
      orderId: counts.untouched?.id ?? null,
      orderNumber: counts.untouched?.orderNumber ?? null,
    };
  }
  return null;
}

/**
 * WHETHER THIS ACCOUNT MAY PULL AT ALL, BEFORE ASKING WHETHER IT MAY PULL NOW.
 *
 * `pullRefusal` answers the operational question — have you finished with
 * what you hold — and it is the whole answer for an agent. It is not the
 * whole answer for a supervisor.
 *
 * Measured on this database: COMPANY_ADMIN, MANAGER and CONFIRMATION_SUPERVISOR
 * hold `confirmation.supervise` and NOT `confirmation.pull` — three of the
 * nineteen accounts. All three reach `/confirmation/queue`, because the route
 * admits either key so a supervisor can watch the pool. The screen then drew
 * «اسحب الطلب التالي» enabled for them, on the strength of a `canPull` that
 * had only ever been asked about caps, and `POST /api/confirmation/pull`
 * answers `confirmation.pull` with a 403. A button whose every press is
 * refused is a broken button, and hiding it in the browser is not the fix
 * either: the server is the one that knows, so the server says so.
 *
 * Pure, and the authority refusal comes FIRST — telling a supervisor to
 * «سجّل محاولة اتصال» before pulling would be advice about a thing she is
 * never going to be allowed to do.
 */
export function pullPermission(mayPull: boolean, counts: OwnedCounts, handLimit?: number): PullRefusal | null {
  if (!mayPull) {
    return {
      code: 'NOT_YOUR_DESK',
      message: 'السحب من عمل موظّف التأكيد — هذه الشاشة للإشراف على الطابور لا للعمل عليه.',
    };
  }
  return pullRefusal(counts, undefined, handLimit);
}

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE PACE OF THE PULL (the owner, 8/11: «كيف نمنعهم يسحبو طلبات بسرعة مهولة»).
 *
 * THE CASE: one agent held 489 orders, 479 of them at «لا يرد» (round 1 of 3, one logged no-answer each). Logging «لا يرد» is one
 * click and the call sheet's «التالي» pulls the next order at once, so pull → «لا يرد» → «التالي» swept the queue in minutes, up to
 * the cap. The two caps (`CLAIM_CAPS`) bound how MANY she holds; nothing bound how FAST she takes them.
 *
 * THE RULE: at most `PULL_PACE.perHour` pulls in any rolling `PULL_PACE.windowMinutes`. What is counted is what the pull itself
 * wrote — her `CLAIMED / PULL_NEXT` history rows — and nothing else:
 *
 *   · whether or not the order was let go since: giving it back does not give the pull back, the SPEED is what is limited;
 *   · an order held for her that she takes through the same pull counts: it is the same pull;
 *   · a pull that found the queue empty wrote no row, and a refused one writes none — so pressing again never pushes the opening away;
 *   · the claim-by-number door, «الزبون على الخط», a transfer and her own entries write other lines: they are not «pulling from the
 *     queue» and are not limited.
 *
 * WHERE IT SITS: LAST among the refusals of the pull (`pullNextOrder`) — an untouched order she must work anyway, and the caps, are
 * the more useful sentence, and they keep their codes and their words. It is not part of `pullRefusal` (the claim-by-number door asks
 * that one) nor of `pullPermission`.
 *
 * THE WINDOW: a pull counts while it is STRICTLY inside it; one made exactly `windowMinutes` ago has left. So everyone counted still has
 * something left to wait, and the sentence never says «بعد 0 دقيقة». The minutes are rounded UP: she is told a time she can trust.
 *
 * WHEN THE PULL OPENS: when the pull whose leaving brings her back UNDER the limit leaves the window. With exactly `perHour` pulls that is
 * the oldest. With more (two presses of the same agent in one instant both pass the count, or the hour before this rule existed) it is
 * the one `N - perHour + 1` places from the oldest — promising the time the oldest leaves would be a time at which she is still refused.
 *
 * THE READ: `order_claim_history` had no index for «her pulls of the last hour» — only (orderId, createdAt) and (companyId, userId).
 * It rides on (userId, action, createdAt), added by migration `20261108190000_claim_history_pace_index`, so it touches her rows of
 * the window and never her whole history. `reason` is filtered on top. No `companyId`: a person belongs to one company.
 *
 * A SOFT EDGE, SAID PLAINLY: the count is read inside the pull's transaction but not under a lock, so two pulls of the SAME agent in the
 * same instant (two devices) can both pass and leave her one over. The caps above have the same edge. A lock per agent would close it
 * (`twins-follow-the-pull.ts` takes one per customer); this is a brake on a habit, not a ledger.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** A number of minutes as an Arabic sentence says it: «دقيقة» · «دقيقتين» · «3 دقائق» … «10 دقائق» · «11 دقيقة». */
function minutesInArabic(minutes: number): string {
  if (minutes === 1) return 'دقيقة';
  if (minutes === 2) return 'دقيقتين';
  return minutes <= 10 ? `${minutes} دقائق` : `${minutes} دقيقة`;
}

/** What she pulled, the limit, and when the pull opens — and what to do meanwhile. */
function pullTooFastMessage(pulled: number, opensInMinutes: number, perHour: number): string {
  return `سحبت ${pulled} طلباً خلال آخر ${PULL_PACE.windowMinutes} دقيقة — الحد ${perHour}. اشتغل على اللي بإيدك، والسحب بيفتح بعد ${minutesInArabic(opensInMinutes)}.`;
}

/**
 * Is she pulling faster than the pace allows? `pulledAt` are the times of her pulls inside the window, in any order
 * (`recentPullTimes` reads them). Pure: the same rule answers the pull and its tests. `perHour` is HER pace (request Q4b:
 * an owner's rule may name her — `pullPaceOf`); left out, the base `PULL_PACE.perHour`, as on main.
 */
export function pullPaceRefusal(pulledAt: readonly Date[], now: Date, perHour: number = PULL_PACE.perHour): PullRefusal | null {
  if (pulledAt.length < perHour) return null;
  // The pull whose leaving brings her back under the limit: the `perHour`-th newest — the oldest, when she is exactly at the limit.
  const mustLeave = [...pulledAt].sort((a, b) => b.getTime() - a.getTime())[perHour - 1];
  const opensAt = mustLeave.getTime() + PULL_PACE.windowMinutes * 60_000;
  const opensInMinutes = Math.max(1, Math.ceil((opensAt - now.getTime()) / 60_000));
  return { code: 'PULL_TOO_FAST', message: pullTooFastMessage(pulledAt.length, opensInMinutes, perHour) };
}

/** The times of her pulls inside the window: the lines `pullNextOrder` wrote (`CLAIMED` / `PULL_NEXT`), released since or not. */
async function recentPullTimes(tx: Tx, userId: string, now: Date): Promise<Date[]> {
  const since = new Date(now.getTime() - PULL_PACE.windowMinutes * 60_000);
  const rows = await tx.orderClaimHistory.findMany({
    where: { userId, action: 'CLAIMED', reason: PULL_NEXT_REASON, createdAt: { gt: since } },
    select: { createdAt: true },
  });
  return rows.map((row) => row.createdAt);
}

/**
 * Release claims that were never worked on. Runs before every pull so the
 * pool self-heals even before the scheduler stage ships.
 */
export async function releaseStaleClaims(
  tx: Tx,
  scope: QueueScope,
  cal: BusinessCalendar,
  now = new Date(),
  /**
   * «نظام الجولات»: the switch when the caller already read it (the pull reads it before its transaction), and how many it may let go.
   * `returns` is the same for «الطلب يرجع للطابور فوراً»: the mode when the caller already read it (`null` = off), left out = read here.
   * `rule` is the rule in force as the caller asks it (request Q3b, `confirmationRuleOnce`) — left out, it is read here when a figure is needed.
   * `rules` is the owner's own rules as the caller asks them (request Q4b, `confirmationRulesOnce`) — the idle release reads each holder's minutes from them.
   */
  opts: { rounds?: RoundsSwitch; roundsLimit?: number; returns?: ReturnsMode | null; rule?: RuleNow; rules?: RulesNow } = {}
) {
  // «أرقام اللعبة»: the owner's wait before an untouched claim goes back (the cached reader; the default is the old 90).
  const releaseMinutes = (await readGameNumbers(tx, scope.companyId, now.getTime())).autoReleaseMinutes;
  const stale = await tx.order.findMany({
    where: {
      ...scope,
      claimedById: { not: null },
      confirmationStatus: { in: OPEN_CONFIRMATION },
      contactAttempts: { none: {} },
      claimedAt: { not: null },
      // F12: a row of a PRIVATE win-back list is outside her hand (winback-private-list.ts).
      ...notOnAPrivateList,
    },
    select: { id: true, claimedAt: true, claimedById: true, companyId: true, orderNumber: true },
    take: 200,
  });

  const expired = stale.filter(
    (o) => businessMinutesBetween(new Date(o.claimedAt!), now, cal) >= releaseMinutes
  );
  const reason = `AUTO_RELEASE_${releaseMinutes}_BUSINESS_MINUTES`;
  /** What was actually let go — a write that matched nothing released nothing, and tells nobody. */
  const released: typeof expired = [];
  for (const order of expired) {
    const done = await tx.order.updateMany({
      where: { id: order.id, claimedById: order.claimedById },
      // `assignedAt: null` as well: an order she let go of unworked is the shared queue's, not held for her a second time.
      data: { claimedById: null, claimedAt: null, currentOwnerId: null, signatureStatus: 'UNSIGNED', assignedAt: null },
    });
    // Somebody else's hands since the read (a transfer, a pull-back): no release happened — no history line, no notice
    // (the owner's ruling 4/11). The rule that chose it is unchanged; only a release that did not happen is not recorded.
    if (done.count !== 1) continue;
    released.push(order);
    await tx.orderClaimHistory.create({
      data: {
        companyId: order.companyId,
        orderId: order.id,
        // Still whose order it was — the column is NOT NULL — and `metadata` says nobody pressed it (`auto-release.ts`).
        userId: order.claimedById!,
        action: 'RELEASED',
        reason,
        metadata: automaticReleaseMetadata(order.claimedById!),
      },
    });
  }
  /*
   * SHE IS TOLD IT WENT BACK (the owner's ruling 4/11): the card used to leave «طلباتي» with no word, and her next press on it
   * was refused. One line per release, in this transaction — a release rolled back tells nobody. See `auto-release.ts`.
   */
  if (released.length) {
    await tx.notification.createMany({
      data: released.map((order) =>
        releaseNotice({
          companyId: order.companyId,
          storeId: scope.storeId,
          holderId: order.claimedById!,
          orderNumber: order.orderNumber,
          reason,
        })
      ),
    });
  }
  // «نظام الجولات» (R1) — only with the owner's switch ON; OFF, the lines above are the whole rule, as they always were.
  return released.length + (await releaseNoAnswerRounds(tx, scope, cal, now, opts));
}

/**
 * The rounds release alone (R1) — what `releaseStaleClaims` runs after the ninety-minute release. The five-minute job calls it in
 * a transaction of its own, so a pass that runs out of time can never roll back the ninety-minute releases with it.
 *
 * With «الطلب يرجع للطابور فوراً» on as well, the idle release (`releaseIdleReturns`) follows it in the same pass and under the same
 * bound — ONE bound, shared: it gets what the rounds release left of `limit`, so a pass lets go of `limit` orders at most, however
 * many old ones meet both rules. The five-minute job and every pull (which run exactly this) return the orders nobody has touched,
 * and the first time the mode is switched on they return the old piles a page at a time. The mode off, this is the rounds release
 * and nothing else.
 */
export async function releaseNoAnswerRounds(
  tx: Tx,
  scope: QueueScope,
  cal: BusinessCalendar,
  now = new Date(),
  opts: { rounds?: RoundsSwitch; roundsLimit?: number; returns?: ReturnsMode | null; rule?: RuleNow; rules?: RulesNow } = {}
): Promise<number> {
  const rounds = opts.rounds ?? (await roundsSwitch(tx, scope.companyId));
  const limit = opts.roundsLimit ?? ROUNDS_RELEASE_LIMIT;
  // Request Q3b: ONE reading of the rule for the whole pass — the mode's idle cut and the notice's figure come from the same rule.
  const rule = opts.rule ?? confirmationRuleOnce(tx, scope.companyId, now.getTime());
  // Request Q4b: the owner's rules, read the same way — each holder's idle minutes (`idlePlanFor`), asked only where an idle release runs.
  const rules = opts.rules ?? confirmationRulesOnce(tx, scope.companyId, now.getTime());
  // No room left in the pass is no question at all (the release below asks nothing either).
  const idle = (returns: ReturnsMode, room: number) => (room > 0 ? idlePlanFor(tx, scope, returns, cal, rule, rules) : null);
  if (!roundsOn(rounds)) {
    // The cadence (step B) brings the returns mode with it, so ITS idle release runs without «نظام الجولات» — but only when the CALLER handed the cadence mode in (the pull does,
    // through `releaseStaleClaims`; the job's first transaction passes no mode and still answers 0 without one query). R1 (`releaseByRounds`) stays the rounds' own.
    return opts.returns?.cadence ? releaseIdleReturns(tx, scope, opts.returns, limit, rule, await idle(opts.returns, limit)) : 0;
  }
  /*
   * REQUEST C2 (18/11): THE ROUNDS' RELEASES STOP WHILE THE PLAN IS ON. «نظام الجولات» stored on beside «إثبات المكالمات وجدول المحاولات» used to keep its three
   * releases running in the background (12 working hours after a no-answer, a date + 3 h with nothing logged, a re-pull untouched 90 min) — another rule moving orders the
   * plan holds. With the plan on only the plan's own idle release runs (20 working minutes), under the same bound. The mode the caller handed in says it (`cadence`); a
   * caller that handed none has it read here. The plan off: the lines below, as ever.
   */
  const planReturns = opts.returns !== undefined ? (opts.returns?.cadence ? opts.returns : null) : (await cadenceSince(tx, scope.companyId)) ? await readReturnsMode(tx, scope.companyId, { now, calendar: () => cal, rounds, rule }) : null;
  if (planReturns) return releaseIdleReturns(tx, scope, planReturns, limit, rule, await idle(planReturns, limit));
  const released = await releaseByRounds(tx, scope, cal, now, rounds, limit);
  const returns = opts.returns !== undefined ? opts.returns : await readReturnsMode(tx, scope.companyId, { now, calendar: () => cal, rounds, rule });
  // ONE bound for the pass (RV1660): the idle release takes only what the rounds release left of `limit`, so a pass never lets go of
  // more than `limit` in all — 200 in the job’s one short transaction, 25 inside a pull — whichever of the two rules an old order meets.
  return returns ? released + (await releaseIdleReturns(tx, scope, returns, Math.max(0, limit - released), rule, await idle(returns, limit - released))) : released;
}

/**
 * EACH HOLDER'S OWN IDLE MINUTES (request Q4b, 21/11) — the plan of one pass of the idle release, or null when every holder's minutes are the base rule's (then the pass is
 * main's, query for query).
 *
 * A rule of the owner changes the idle minutes of the people it names (or of everyone in a store, at some hours). The release used to place ONE cut for the whole store;
 * now every holder is judged by HER minutes: `everyone` is the cut of whoever no rule names (the base, or a rule for everyone), and `named` holds the cut of each person a
 * rule names, by her own minutes — so a colleague is never released by another's minutes. Asked only where the idle minutes come from the base rule at all (the plan on, or
 * «أولوية الطابور» — exactly `limitsOf`'s question); with `RETURNS_MODE`'s 30 a rule does not act, as with the base rule.
 */
export interface IdlePlan {
  everyone: { cut: Date; minutes: number };
  named: ReadonlyMap<string, { cut: Date; minutes: number }>;
}

export async function idlePlanFor(client: Tx, scope: QueueScope, returns: ReturnsMode, cal: BusinessCalendar, rule: RuleNow, rules: RulesNow): Promise<IdlePlan | null> {
  const rows = await rules();
  if (!rows.some((r) => r.kind === 'EMPLOYEE_NUMBERS' && r.companyId === scope.companyId)) return null;
  const nowMs = returns.now.getTime();
  if (!returns.cadence && !(await queuePrioritySwitch(client, scope.companyId, nowMs)).enabled) return null;
  const base = await rule();
  const clock = workClock(cal);
  const ctx = { companyId: scope.companyId, base, timezone: cal.timezone, rules: rows };
  const minutesOf = (id: string) => employeeNumbersOf({ person: { id, storeId: scope.storeId }, now: returns.now }, ctx).idleMinutes.value;
  const at = (minutes: number) => ({ minutes, cut: returnsMode(returns.now, clock, minutes).idleCut });
  const named = new Map<string, { cut: Date; minutes: number }>();
  for (const id of namedByRules(rows, scope.companyId)) named.set(id, at(minutesOf(id)));
  return { everyone: at(minutesOf(NOBODY_NAMED)), named };
}

/** `idleHeldWhere` with each holder's own cut (`IdlePlan`): ONE query, one branch for whoever no rule names and one per person a rule names. */
export function idleHeldWherePerHolder(scope: QueueScope, plan: IdlePlan) {
  // The fields that do not depend on the cut are `idleHeldWhere`'s own; the three that do are asked per holder below.
  const perHolder = new Set(['claimedById', 'claimedAt', 'contactAttempts']);
  const common = Object.fromEntries(Object.entries(idleHeldWhere(scope, { idleCut: plan.everyone.cut })).filter(([k]) => !perHolder.has(k)));
  const branch = (cut: Date) => ({ claimedAt: { not: null, lte: cut }, contactAttempts: { none: { createdAt: { gt: cut } } } });
  const named = [...plan.named.keys()];
  return {
    ...common,
    OR: [
      { claimedById: named.length ? { not: null, notIn: named } : { not: null }, ...branch(plan.everyone.cut) },
      ...[...plan.named].map(([holderId, { cut }]) => ({ claimedById: holderId, ...branch(cut) })),
    ],
  };
}

// ───────────────────────── «الطلب يرجع للطابور فوراً» ─────────────────────────

/** The two legacy switches: both plainly on — «نظام الجولات» (whose counting the close uses) and the mode's own. The second is not asked while the first is off. */
async function legacyReturnsModeOn(client: Tx, companyId: string, rounds?: RoundsSwitch): Promise<boolean> {
  if (!roundsOn(rounds ?? (await roundsSwitch(client, companyId)))) return false;
  return returnsSwitchOn(await returnsSwitch(client, companyId));
}

/**
 * IS THE MODE ON? The cadence switch (step B, `no-answer-cadence-switch.ts`) brings it with it — the plan's re-entry, the hand limit and the idle release are this mode's
 * behaviours — OR both legacy switches are plainly on: the mode's own and «نظام الجولات»', whose counting the close uses. A read that fails is off (each switch says so for
 * itself), and the legacy switches are not even asked while the cadence is on or the rounds are off.
 */
export async function returnsModeOn(client: Tx, companyId: string, rounds?: RoundsSwitch): Promise<boolean> {
  return !!(await cadenceSince(client, companyId)) || (await legacyReturnsModeOn(client, companyId, rounds));
}

/** The mode with its cut-offs placed once from the store's calendar — or null when it is off. `calendar` is called only when it is on. */
export async function readReturnsMode(
  client: Tx,
  companyId: string,
  /** `rule`: the rule in force as the caller asks it (request Q3b) — left out, read here (cached) when the figure comes from it. */
  args: { now: Date; calendar: () => BusinessCalendar; rounds?: RoundsSwitch; rule?: RuleNow }
): Promise<ReturnsMode | null> {
  // The cadence is read ONCE per mode: the flag and the floor (`enabledAt`) cannot drift apart. Everything off → null, and the calendar callback is not called.
  const since = await cadenceSince(client, companyId);
  if (!since && !(await legacyReturnsModeOn(client, companyId, args.rounds))) return null;
  return returnsMode(args.now, workClock(args.calendar()), (await limitsOf(client, companyId, args.now.getTime(), !!since, args.rule)).idleBusinessMinutes, since);
}

/**
 * THE MODE'S TWO NUMBERS FOR THIS COMPANY (step D2, planner Q48): the hand limit and the idle release are `RETURNS_MODE`'s 5 and 30 — or, with the queue-priority key on,
 * `QUEUE_PRIORITY_LIMITS`' 3 and 20. ONE function every reader asks, so no screen can say a figure the release does not use. The switch is a cached read and OFF on any
 * failure, so a failed read is today's numbers.
 */
export async function returnsLimits(
  client: Tx,
  companyId: string,
  nowMs: number = Date.now(),
  /** The rule in force as the caller asks it (request Q3b, `confirmationRuleOnce`) — left out, read here (cached) when the figures come from it. */
  rule?: RuleNow,
  /**
   * Request Q4b: WHO asks — her numbers, where the owner's rules name her (`employeeNumbers`), over the base rule's. Left out, the base rule's numbers, as before
   * (a screen that speaks for the whole store). Asked only where the figures come from the base rule at all; `RETURNS_MODE` is nobody's rule.
   */
  her?: HerAsk
): Promise<{ handLimit: number; idleBusinessMinutes: number }> {
  // REQUEST C2 (18/11): with «إثبات المكالمات وجدول المحاولات» on, the hand and the idle release are the one rule set's — 3 and 20 — WHATEVER «أولوية الطابور» says.
  // The plan is asked first (a cached read); off, or unreadable, this is the line it always was.
  return limitsOf(client, companyId, nowMs, !!(await cadenceSince(client, companyId)), rule, her);
}

/**
 * `returnsLimits` for a caller that already read the plan (`readReturnsMode` reads it ONCE per mode, so the flag, the floor and the figure cannot drift apart).
 * REQUEST Q3b (19/11): where the figures were `QUEUE_PRIORITY_LIMITS` (the default rule's 3 and 20) they are now the RULE IN FORCE's hand and idle minutes — read only
 * then, so with both switches off nothing new is read and the answer is `RETURNS_MODE`, as ever.
 */
async function limitsOf(client: Tx, companyId: string, nowMs: number, planOn: boolean, rule?: RuleNow, her?: HerAsk): Promise<{ handLimit: number; idleBusinessMinutes: number }> {
  if (!planOn && !(await queuePrioritySwitch(client, companyId, nowMs)).enabled) return RETURNS_MODE;
  const r = await (rule ?? confirmationRuleOnce(client, companyId, nowMs))();
  if (!her) return { handLimit: r.hand, idleBusinessMinutes: r.idleMinutes };
  // Request Q4b: her own numbers over this very base rule (no rule naming her → the base's, the same two figures).
  const mine = await employeeNumbers(client, companyId, nowMs, r, her);
  return { handLimit: mine.hand.value, idleBusinessMinutes: mine.idleMinutes.value };
}

/**
 * THE ONE WRITER OF «THE ORDER LEAVES HER HAND» — the contact door (her «لا يرد»), the confirmation door (her date) and the idle
 * release all call it, inside the transaction of the press that caused it.
 *
 * It is the other releases' write, field for field (`claimedById`, `claimedAt`, `currentOwnerId` cleared, `signatureStatus`
 * UNSIGNED, `assignedAt` cleared — an order she let go is the shared queue's, not held for her a second time), guarded at the write:
 * still HERS (and the same claim, when the caller read one), still at the desk, never shipped — NOT_READY, no batch, no tracking
 * number, no label — so a press that raced a transfer, a close or a shipment releases nothing and writes nothing. Status and dates
 * are not touched. The history line says nobody pressed «release» (`automaticReleaseMetadata`): the timeline writes «النظام», and
 * attendance does not read it as work of hers.
 *
 * Her twins HELD FOR HER are not touched: the press releases the order she worked, and what is named for her stays named for her.
 * Returns whether it went.
 */
export async function returnToThePool(
  tx: Tx,
  args: {
    companyId: string;
    orderId: string;
    holderId: string;
    reason: ReturnsReason;
    /** The claim the caller read — the idle release guards on it, so a claim made again since is not released. */
    claimedAt?: Date | null;
    /**
     * The idle release asks its own question AGAIN at the write: no attempt of any kind logged after this instant. A press of «اتصل»
     * that lands between its read and its write keeps the order in her hand — a release never takes an order out of a call in progress.
     */
    notLoggedSince?: Date;
  }
): Promise<boolean> {
  const done = await tx.order.updateMany({
    where: {
      id: args.orderId,
      companyId: args.companyId,
      claimedById: args.holderId,
      ...(args.claimedAt ? { claimedAt: args.claimedAt } : {}),
      ...(args.notLoggedSince ? { contactAttempts: { none: { createdAt: { gt: args.notLoggedSince } } } } : {}),
      confirmationStatus: { in: OPEN_CONFIRMATION },
      shippingStatus: 'NOT_READY',
      shippingBatchId: null,
      trackingNumber: null,
      labelPrintedAt: null,
    },
    data: { claimedById: null, claimedAt: null, currentOwnerId: null, signatureStatus: 'UNSIGNED', assignedAt: null },
  });
  if (done.count !== 1) return false;
  await tx.orderClaimHistory.create({
    data: {
      companyId: args.companyId,
      orderId: args.orderId,
      // Still whose order it was — the column is NOT NULL — and `metadata` says nobody pressed «release» (`auto-release.ts`).
      userId: args.holderId,
      action: 'RELEASED',
      reason: args.reason,
      metadata: automaticReleaseMetadata(args.holderId),
    },
  });
  return true;
}

/** How long after her «لا يرد» the order sheet’s second call (the status) is still read as the second half of that very press. */
export const RETURNED_PRESS_GRACE_MS = 120_000;

/**
 * DID HER OWN PRESS OF «لا يرد» SEND THIS ORDER BACK A MOMENT AGO? Asked by the confirmation door, and only for the one call the order
 * sheet makes right after the contact door (`ConfirmationActions.submitAction`: the attempt, then the status). The attempt door has
 * already let the order go (`returnToThePool`), so the status call finds an order that is no longer hers; this is how it knows that
 * is the consequence of her own press and not somebody working an order she does not hold.
 */
export async function returnedByHerOwnPress(
  tx: Tx,
  args: { companyId: string; orderId: string; userId: string; now?: Date }
): Promise<boolean> {
  const since = new Date((args.now ?? new Date()).getTime() - RETURNED_PRESS_GRACE_MS);
  const line = await tx.orderClaimHistory.findFirst({
    where: {
      companyId: args.companyId,
      orderId: args.orderId,
      userId: args.userId,
      action: 'RELEASED',
      reason: NO_ANSWER_RETURNED_REASON,
      createdAt: { gt: since },
    },
    select: { id: true },
  });
  return !!line;
}

/**
 * THE ORDER SHE LET GO A MOMENT AGO, FOR A DOOR THAT ACTS ON IT (the company-WhatsApp template; the owner's ruling 7, narrowed by the planner 15/11, answer 14).
 * `returnedByHerOwnPress` only says her counted press released the order. A door that SENDS something must also be sure nobody has taken it since, and that it is still at the desk:
 * returns the order's four fields, or null. Asked only when the door would refuse (not held / not visible).
 *
 * ONLY WITH THE PLAN ON (`cadenceSince` non-null — «جدول المحاولات», the one switch). The older «الطلب يرجع للطابور فوراً» mode (`returnsModeOn` reads it too) also releases the order with her
 * «لا يرد», but that mode keeps the door exactly as it was: NOT_HELD, and RV1651 stays open for it. So this asks the plan's switch and nothing else — null before any other read.
 */
export async function orderReleasedByHerOwnPress(
  client: Tx,
  args: { companyId: string; storeId: string; orderId: string; userId: string; now?: Date }
): Promise<{ id: string; orderNumber: string; customerId: string; countryId: string | null } | null> {
  if (!(await cadenceSince(client, args.companyId))) return null;
  if (!(await returnedByHerOwnPress(client, args))) return null;
  return client.order.findFirst({
    where: {
      id: args.orderId,
      companyId: args.companyId,
      storeId: args.storeId,
      claimedById: null, // nobody pulled it since
      confirmationStatus: { in: OPEN_CONFIRMATION }, // still at the desk, not closed
      // the very guard `returnToThePool` wrote with: never a parcel that entered the shipment
      shippingStatus: 'NOT_READY',
      shippingBatchId: null,
      trackingNumber: null,
      labelPrintedAt: null,
    },
    select: { id: true, orderNumber: true, customerId: true, countryId: true },
  });
}

/**
 * HELD, AND NOTHING HAPPENED: the claim is `idleBusinessMinutes` working minutes old and no attempt of any kind — a call, a message, a
 * press of «اتصل» — was logged in them. Never shipped. Asked of the database in full: every row it returns qualifies.
 */
export function idleHeldWhere(scope: QueueScope, returns: Pick<ReturnsMode, 'idleCut'>) {
  return {
    ...scope,
    claimedById: { not: null },
    claimedAt: { not: null, lte: returns.idleCut },
    confirmationStatus: { in: OPEN_CONFIRMATION },
    shippingStatus: 'NOT_READY',
    shippingBatchId: null,
    trackingNumber: null,
    labelPrintedAt: null,
    contactAttempts: { none: { createdAt: { gt: returns.idleCut } } },
    // F12: a row of a PRIVATE win-back list is outside her hand (winback-private-list.ts).
    ...notOnAPrivateList,
  };
}

/**
 * THE IDLE RELEASE: an order in somebody's hand with nothing logged on it for `RETURNS_MODE.idleBusinessMinutes` working minutes goes
 * back as it was (a never-rung order is NEW again to the pull), and she is told — one line each, in this transaction. Bounded: the
 * oldest `limit` per pass, 200 in the job and 25 inside a pull — and in a pass of `releaseNoAnswerRounds` that `limit` is what the
 * rounds release left, so the two together never pass the pass's bound. No room (`limit` 0) is no query and no release. The
 * customer's other orders held for her go back with it, as the rounds release lets them go: nobody is working this customer, so
 * whoever takes the order next takes him whole.
 */
export async function releaseIdleReturns(
  tx: Tx,
  scope: QueueScope,
  returns: ReturnsMode,
  limit: number = ROUNDS_RELEASE_LIMIT,
  rule?: RuleNow,
  /** Request Q4b: each holder's own minutes (`idlePlanFor`). Null or left out = one cut for everyone, `returns.idleCut` — main's pass, query for query. */
  idle?: IdlePlan | null
): Promise<number> {
  if (limit <= 0) return 0;
  const rows = await tx.order.findMany({
    where: idle ? idleHeldWherePerHolder(scope, idle) : idleHeldWhere(scope, returns),
    orderBy: { claimedAt: 'asc' },
    take: limit,
    select: { id: true, claimedAt: true, claimedById: true, companyId: true, customerId: true, orderNumber: true },
  });
  /** The holder's own cut and minutes — the one she is judged by, at the read and again at the write. */
  const hers = (holderId: string) => (idle ? (idle.named.get(holderId) ?? idle.everyone) : null);
  const told: { holderId: string; orderNumber: string; idleMinutes?: number }[] = [];
  for (const row of rows) {
    const own = hers(row.claimedById!);
    const gone = await returnToThePool(tx, {
      companyId: row.companyId,
      orderId: row.id,
      holderId: row.claimedById!,
      reason: IDLE_RETURNED_REASON,
      claimedAt: row.claimedAt,
      notLoggedSince: own ? own.cut : returns.idleCut,
    });
    if (!gone) continue;
    told.push({ holderId: row.claimedById!, orderNumber: row.orderNumber, ...(own ? { idleMinutes: own.minutes } : {}) });
    if (row.customerId) {
      await tx.order.updateMany({
        where: {
          companyId: scope.companyId,
          storeId: scope.storeId,
          customerId: row.customerId,
          id: { not: row.id },
          claimedById: null,
          confirmationStatus: 'NEW',
          shippingStatus: 'NOT_READY',
          claimHistory: { none: {} },
          assignedToId: row.claimedById,
        },
        data: { assignedToId: null, assignedAt: null, version: { increment: 1 } },
      });
    }
  }
  if (told.length) {
    // The notice says the limit the release USED: asked of `returnsLimits`, the one function every reader asks (30, or 20 with «أولوية الطابور»). `ReturnsMode` itself carries no figure: its shape is pinned key for key.
    // With each holder's own minutes (Q4b) the notice says HERS — the figure her order was released by.
    const idleMinutes = idle ? 0 : (await returnsLimits(tx, scope.companyId, returns.now.getTime(), rule)).idleBusinessMinutes;
    await tx.notification.createMany({
      data: told.map(({ idleMinutes: own, ...n }) =>
        releaseNotice({ companyId: scope.companyId, storeId: scope.storeId, ...n, reason: IDLE_RETURNED_REASON, idleMinutes: own ?? idleMinutes })
      ),
    });
  }
  return told.length;
}

/** How many orders one pass of the rounds release may let go — the same bound as the ninety-minute release above. */
export const ROUNDS_RELEASE_LIMIT = 200;
/** Inside the pull's own transaction, fewer: the pull must stay under its timeout (`PULL_TRANSACTION_OPTIONS`). The job and the queue screen take the rest. */
export const PULL_ROUNDS_RELEASE_LIMIT = 25;
/** Held orders read per pass. A pass that reads a full page carries on from there next time, so every held order is read in turn. */
export const ROUNDS_SCAN_PAGE = 500;
const roundsScanCursor = new Map<string, string>();

/**
 * R1 — LET GO WHAT NOBODY ANSWERED FOR TWELVE WORKING HOURS, AND A DATE WITH NOTHING LOGGED AFTER IT (`no-answer-rounds.ts`).
 *
 * Linear and bounded: the cut-offs are placed ONCE for the pass, the database narrows to the held orders that can
 * qualify (a no-answer twelve working hours old once the switch itself is that old, or nothing logged for ninety working
 * minutes — a dated order only once its date is three working hours old), one page of them is read with their attempts, and
 * each is one pure verdict. The writes are the ninety-minute release's, line for line, with their own reason in the claim
 * history — and the customer's other orders held for her are let go in the same step, so whoever takes the order next takes
 * him whole (`twins-follow-the-pull.ts`). A release never touches the order's status or its dates: a postponed order that
 * goes back is still postponed, and being due it is offered by the pull.
 */
async function releaseByRounds(
  tx: Tx,
  scope: QueueScope,
  cal: BusinessCalendar,
  now: Date,
  sw: RoundsSwitch & { enabledAt: Date },
  limit: number
): Promise<number> {
  const clock = workClock(cal);
  const cut = releaseCutoffs(now, clock);
  // Switched on less than ninety working minutes ago: nothing logged since can be old enough yet (the round and date cut-offs are earlier still).
  if (sw.enabledAt.getTime() > cut.repull.getTime()) return 0;

  const key = `${scope.companyId}:${scope.storeId}`;
  const cursor = roundsScanCursor.get(key);
  const rows = await tx.order.findMany({
    where: {
      ...scope,
      claimedById: { not: null },
      claimedAt: { not: null, lte: cut.repull },
      confirmationStatus: { in: OPEN_CONFIRMATION },
      // Never shipped — the contact door's own reading of «still ours to move».
      shippingStatus: 'NOT_READY',
      shippingBatchId: null,
      trackingNumber: null,
      labelPrintedAt: null,
      // No attempt at all is the ninety-minute rule's, above.
      contactAttempts: { some: {} },
      // F12: a row of a PRIVATE win-back list is outside her hand (winback-private-list.ts).
      ...notOnAPrivateList,
      AND: [
        // A date — a postponement, a callback he asked for — keeps it with her until it is three working hours old (R1b's grace):
        // ahead of now, or just passed, it is not scanned at all.
        { OR: [{ postponedUntil: null }, { postponedUntil: { lte: cut.promise } }] },
        { OR: [{ nextFollowUpAt: null }, { nextFollowUpAt: { lte: cut.promise } }] },
        {
          OR: [
            // A run's twelve hours count from the switch when the run is older (6/11, `roundsReleaseReason`): none can be due
            // until the switch itself is twelve working hours old, and then any no-answer that old may be one. (A dated order
            // with nothing logged since its date has no attempt in the last ninety minutes, so the next line takes it in.)
            ...(sw.enabledAt.getTime() <= cut.round.getTime()
              ? [{ contactAttempts: { some: { result: { in: [...NO_ANSWER_RESULTS] }, createdAt: { lte: cut.round } } } }]
              : []),
            { contactAttempts: { none: { createdAt: { gt: cut.repull } } } },
          ],
        },
      ],
      ...(cursor ? { id: { gt: cursor } } : {}),
    },
    orderBy: { id: 'asc' },
    take: ROUNDS_SCAN_PAGE,
    select: {
      id: true,
      claimedAt: true,
      claimedById: true,
      companyId: true,
      customerId: true,
      orderNumber: true,
      postponedUntil: true,
      nextFollowUpAt: true,
      contactAttempts: { select: { createdAt: true, result: true, attemptNumber: true, employeeId: true } },
    },
  });
  if (rows.length < ROUNDS_SCAN_PAGE) roundsScanCursor.delete(key);
  else roundsScanCursor.set(key, rows[rows.length - 1].id);

  let released = 0;
  /** The holders to tell, one line per release — written once, after the loop, in this same transaction. */
  const notices: { holderId: string; orderNumber: string; reason: string }[] = [];
  for (const order of rows) {
    if (released >= limit) break;
    const reason = roundsReleaseReason(
      {
        claimedAt: order.claimedAt!,
        claimedById: order.claimedById,
        postponedUntil: order.postponedUntil,
        nextFollowUpAt: order.nextFollowUpAt,
      },
      order.contactAttempts,
      sw,
      cut
    );
    if (!reason) continue;
    const done = await tx.order.updateMany({
      // Still hers, still the same claim, still open and not shipping — a press between the read and here wins.
      where: {
        id: order.id,
        claimedById: order.claimedById,
        claimedAt: order.claimedAt,
        confirmationStatus: { in: OPEN_CONFIRMATION },
        shippingStatus: 'NOT_READY',
      },
      // Exactly what the ninety-minute release writes.
      data: { claimedById: null, claimedAt: null, currentOwnerId: null, signatureStatus: 'UNSIGNED', assignedAt: null },
    });
    if (done.count !== 1) continue;
    await tx.orderClaimHistory.create({
      data: {
        companyId: order.companyId,
        orderId: order.id,
        userId: order.claimedById!,
        action: 'RELEASED',
        reason,
        // Nobody pressed it: the timeline writes «النظام», not her name (the owner's ruling 4/11, `auto-release.ts`).
        metadata: automaticReleaseMetadata(order.claimedById!),
      },
    });
    notices.push({ holderId: order.claimedById!, orderNumber: order.orderNumber, reason });
    // His other orders held for her go back too: one customer, one agent.
    if (order.customerId) {
      await tx.order.updateMany({
        where: {
          companyId: scope.companyId,
          storeId: scope.storeId,
          customerId: order.customerId,
          id: { not: order.id },
          claimedById: null,
          confirmationStatus: 'NEW',
          shippingStatus: 'NOT_READY',
          claimHistory: { none: {} },
          assignedToId: order.claimedById,
        },
        data: { assignedToId: null, assignedAt: null, version: { increment: 1 } },
      });
    }
    released++;
  }
  // She is told, as the ninety-minute release tells her (the owner's ruling 4/11).
  if (notices.length) {
    await tx.notification.createMany({
      data: notices.map((n) => releaseNotice({ companyId: scope.companyId, storeId: scope.storeId, ...n })),
    });
  }
  return released;
}

/**
 * How many orders are waiting to be pulled (the agent's only queue number).
 *
 * `returns` is the mode of «الطلب يرجع للطابور فوراً» when the caller read it (`readReturnsMode`; null or absent = off). Handed to
 * the same two predicates the pick uses, it makes the number exactly what the pull can hand out: a returned order counts from its
 * ready-time, a dated one from its date.
 */
export async function waitingCount(tx: Tx, scope: QueueScope, now = new Date(), forUserId?: string, returns?: ReturnsMode | null) {
  // Exactly the set `pickNextCandidate` draws from — see the note there: what is held for her, a new order, and the rest
  // are all inside `readyToPullWhere`; a due postponed order is the other half. The order they are given in changes nothing here.
  const [due, ready] = await Promise.all([
    tx.order.count({ where: duePostponedWhere(scope, now, returns) }),
    tx.order.count({ where: readyToPullWhere(scope, forUserId, now, returns) }),
  ]);
  return due + ready;
}

/**
 * THE SAME NUMBER, SAID IN PARTS (the owner, 12/11: «لسا مش مفصولة», over a screenshot of «422 طلب جاهز للسحب الآن» — one figure
 * above one button — after his question the day before: «طلب جديد وخانة تانية طلب الراجع … زر اسحب واحد»).
 *
 * The big number mixes three things an agent treats differently:
 *
 *   · `fresh`    — an order NOBODY HAS RUNG. The urgent one: the pull hands it out first (after what is held for her).
 *   · `returned` — an order that WAS rung and is back in the pool: a «لا يرد» whose wait is over, a released order that carries
 *                  attempts. The backlog — patient work.
 *   · `due`      — a postponed order whose date has come.
 *
 * They are told apart by the one question the pull itself asks to find the first of them (`pickNextCandidate`:
 * `contactAttempts: { none: {} }`), over the SAME two predicates the counter and the pick read — so the three parts add up to
 * `waitingCount` and to what the pull can hand out, and cannot disagree with either. `ready` is cut into `none` and `some`, which are
 * complements: nothing falls between them and nothing is counted twice.
 *
 * NOT a second rule. Nothing here decides who may pull what, and the order the pull gives is untouched — it is still ONE button.
 */
export interface WaitingBreakdown {
  /** Never rung: no contact attempt on it at all. */
  fresh: number;
  /** Rung before, and ready to be pulled again. */
  returned: number;
  /** A postponed order whose date has arrived. */
  due: number;
}

export async function waitingBreakdown(
  tx: Tx,
  scope: QueueScope,
  now = new Date(),
  forUserId?: string,
  returns?: ReturnsMode | null
): Promise<WaitingBreakdown> {
  const ready = readyToPullWhere(scope, forUserId, now, returns);
  const [due, fresh, returned] = await Promise.all([
    tx.order.count({ where: duePostponedWhere(scope, now, returns) }),
    tx.order.count({ where: { ...ready, contactAttempts: { none: {} } } }),
    tx.order.count({ where: { ...ready, contactAttempts: { some: {} } } }),
  ]);
  return { fresh, returned, due };
}

/**
 * THE DATED HALF OF THE PLAN'S FOUR, ONE SCAN FOR THE NUMBER AND THE LIST (P6, the queue screen): the dated, already-rung (or postponed-and-due) orders of the pool, each said
 * `promise` · `retry` · `rest` — the very scan and the very facts `waitingByPlan` counted before, moved here unchanged so the supervisor's basket list (`planBasketIds`) and the card's
 * number cannot disagree. Bounded by `RETRY_SCAN_PAGE`, oldest-created first; an order past the page is not here, so it falls into «الباقي» in both.
 */
async function datedPlanScan(
  tx: Tx,
  ready: Prisma.OrderWhereInput,
  duePostponed: Prisma.OrderWhereInput,
  lines: ReturnType<typeof cadenceDueLineWhere>,
  now: Date
): Promise<{ id: string; kind: 'promise' | 'retry' | 'rest' }[]> {
  const rows = await tx.order.findMany({
    where: {
      AND: [
        { OR: [{ ...ready, contactAttempts: { some: {} } }, duePostponed] },
        { OR: [{ postponedUntil: { not: null } }, { nextFollowUpAt: { not: null } }] },
      ],
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: RETRY_SCAN_PAGE,
    select: {
      id: true,
      confirmationStatus: true,
      postponedUntil: true,
      nextFollowUpAt: true,
      contactAttempts: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true } },
      _count: { select: { contactAttempts: { where: lines } } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    kind: promiseArrived(row, row.contactAttempts, now) ? 'promise' : row.confirmationStatus === 'POSTPONED' || row._count.contactAttempts > 0 ? 'retry' : 'rest',
  }));
}

/**
 * THE PLAN'S FOUR AS FILTERS — what the supervisor's basket list reads (P6, the queue screen). The same predicates `waitingByPlan` counts: `fresh` and `undatedRetry` are database filters,
 * `promise` and `retry` also carry the ids the dated scan said. `rest` is the pool minus the three. The three add up to `waitingCount` exactly as the counter does.
 */
export async function planBasketFilters(
  tx: Tx,
  scope: QueueScope,
  now: Date,
  returns: ReturnsMode & { cadence: { since: Date } }
): Promise<Record<'fresh' | 'promise' | 'retry' | 'rest', Prisma.OrderWhereInput>> {
  const ready = readyToPullWhere(scope, undefined, now, returns);
  const duePostponed = duePostponedWhere(scope, now, returns);
  const lines = cadenceDueLineWhere(returns.cadence.since);
  const dated = await datedPlanScan(tx, ready, duePostponed, lines, now);
  const promiseIds = dated.filter((d) => d.kind === 'promise').map((d) => d.id);
  const retryIds = dated.filter((d) => d.kind === 'retry').map((d) => d.id);
  const fresh: Prisma.OrderWhereInput = { ...ready, contactAttempts: { none: {} } };
  const pool: Prisma.OrderWhereInput = { OR: [ready, duePostponed] };
  // The ids the scan named are ANDed with the pool again: an order claimed between the scan and the read is not in the list, and the number and the rows stay one set.
  const retry: Prisma.OrderWhereInput = {
    OR: [{ ...ready, postponedUntil: null, nextFollowUpAt: null, contactAttempts: { some: lines } }, { AND: [pool, { id: { in: retryIds } }] }],
  };
  const promise: Prisma.OrderWhereInput = { AND: [pool, { id: { in: promiseIds } }] };
  const rest: Prisma.OrderWhereInput = { AND: [pool, { NOT: fresh }, { NOT: retry }, { NOT: promise }] };
  return { fresh, promise, retry, rest };
}

/**
 * THE SAME NUMBER, SAID IN THE PLAN'S FOUR (the planner 15/11, ruling 24) — ONLY WITH THE PLAN ON (`returns.cadence`).
 *
 * The pull's order under the plan is: held for her, then NEW, then the promise that arrived (`pickPromiseArrived`, any status), then the retry whose due came (`pickMostOverdueRetry`),
 * then the rest by age. Said in four parts that follow that order, over the very predicates the pull picks from, and a PARTITION of the pool (`readyToPullWhere` + `duePostponedWhere`):
 *
 *   · `fresh`   — ready and nobody has rung it: the pull's step 2 (the same count as `waitingBreakdown`).
 *   · `promise` — any other pullable order whose customer-asked date arrived with no line logged since (`promiseArrived`, the fact the desk's tag reads).
 *   · `retry`   — any other order whose time came again: a ready order carrying a due on a «لا يرد» line (`cadenceDueLineWhere`), or a postponed order whose date came and was
 *                 worked after it (the pull hands that one out right after the promises and before the retries, so it is counted with them).
 *   · `rest`    — what is left: the pool minus the three, so the sum is always the pool (`waitingCount`).
 *
 * Two phases like the pick: the database counts what a filter can say, and the promise fact (the later of two dates against the newest line) is made here over the DATED orders of the pool,
 * oldest-created first and bounded by `RETRY_SCAN_PAGE` like the pick's own scan — an order past the page is in `rest`, so the figure still adds up. Nothing is written, and nothing of an order is
 * read into a log (this scan does not warn: it runs on every poll, and the pull's own scans say it once per pull).
 */
export interface WaitingByPlan {
  fresh: number;
  promise: number;
  retry: number;
  rest: number;
}

export async function waitingByPlan(
  tx: Tx,
  scope: QueueScope,
  now: Date,
  forUserId: string | undefined,
  returns: ReturnsMode & { cadence: { since: Date } }
): Promise<WaitingByPlan> {
  const ready = readyToPullWhere(scope, forUserId, now, returns);
  const duePostponed = duePostponedWhere(scope, now, returns);
  const lines = cadenceDueLineWhere(returns.cadence.since);
  const [dueTotal, readyTotal, fresh, undatedRetry, dated] = await Promise.all([
    tx.order.count({ where: duePostponed }),
    tx.order.count({ where: ready }),
    tx.order.count({ where: { ...ready, contactAttempts: { none: {} } } }),
    // A ready, rung order with a due and NO date: never a promise, so a retry outright.
    tx.order.count({ where: { ...ready, postponedUntil: null, nextFollowUpAt: null, contactAttempts: { some: lines } } }),
    // The dated orders of the pool that are not NEW: the promise fact is decided here, with only the newest line of each and a filtered count of its due lines.
    datedPlanScan(tx, ready, duePostponed, lines, now),
  ]);
  let promise = 0;
  let retry = undatedRetry;
  for (const row of dated) {
    if (row.kind === 'promise') promise++;
    else if (row.kind === 'retry') retry++;
  }
  const total = dueTotal + readyTotal;
  return { fresh, promise, retry, rest: Math.max(0, total - fresh - promise - retry) };
}

/**
 * THE ORDERS SHE CAN SEE AND CANNOT TAKE: held for a colleague who worked the customer last.
 *
 * Said apart from the number that promises a pull — «بانتظارك» counts what she may take, and this counts what is in the
 * queue and is somebody else's, so the first number is never a button that answers «لا توجد طلبات».
 */
export async function reservedForColleaguesCount(tx: Tx, scope: QueueScope, userId: string, now = new Date()) {
  return tx.order.count({ where: { ...claimableWhere(scope), ...reservedForOthersWhere(userId, now) } });
}

/**
 * Waiting on a date that has not arrived — real work, and none of it
 * takeable today. Counted separately so the screen can say so instead of
 * hiding it inside a number that promises a pull.
 *
 * With «الطلب يرجع للطابور فوراً» on (`returns`) it is every order in the pool that a date holds back — whatever its status, since the
 * mode honours a date on all of them — with no two-day lead: it is the complement of what `waitingCount` counts, date by date.
 */
export function postponedNotDueWhere(scope: QueueScope, now: Date = new Date(), returns?: ReturnsMode | null): Prisma.OrderWhereInput {
  if (returns) {
    return {
      ...claimableWhere(scope),
      OR: [
        { postponedUntil: { gt: now } },
        { nextFollowUpAt: { gt: now } },
        // As ever: a postponed order with no date at all is not takeable, and is said here rather than lost.
        { confirmationStatus: 'POSTPONED', postponedUntil: null, nextFollowUpAt: null },
      ],
    };
  }
  const leadEnd = new Date(now.getTime() + POSTPONE_LEAD_DAYS * 24 * 60 * 60 * 1000);
  return {
    ...claimableWhere(scope),
    confirmationStatus: 'POSTPONED',
    // The complement of `duePostponedWhere`, date by date (RV79): the postponement date decides when it exists, and the
    // follow-up date only when it does not. An order with neither stays here, as it always did — it is not takeable.
    OR: [
      { postponedUntil: { gt: leadEnd } },
      { postponedUntil: null, OR: [{ nextFollowUpAt: { gt: leadEnd } }, { nextFollowUpAt: null }] },
    ],
  };
}

export async function postponedNotDueCount(tx: Tx, scope: QueueScope, now = new Date(), returns?: ReturnsMode | null) {
  return tx.order.count({ where: postponedNotDueWhere(scope, now, returns) });
}

/**
 * THE ORDERS THAT CAME BACK WITH A PROBLEM AND WAIT FOR A CORRECTION — «الطلبات اللي عليها مشاكل» (the owner, 13/11).
 *
 * The open entry issues of this store: what the orders list's «رقم غلط» chip lists (status OPEN) and what the work card
 * «إشكال بستنى تصحيح» counts (`ISSUES_OPEN` in `/api/me/work`) — ONE definition, so the box on the pull card, the card and the list
 * cannot say three numbers. They are NOT in the pull's big number and the button never hands one out: they are said apart, under
 * «مش جاهزة للسحب».
 */
export async function openIssuesCount(tx: Tx, scope: QueueScope) {
  return tx.orderIssue.count({ where: { companyId: scope.companyId, status: 'OPEN', order: { storeId: scope.storeId } } });
}

/**
 * How many of ONE moderator's orders are still waiting to be confirmed.
 *
 * A moderator brings orders in and then has no way to know what became of
 * them without asking somebody. This is the answer as a number — and only a
 * number. The pool itself stays closed to them (confirmation.pull is not
 * theirs, and the queue route refuses them with 403); what they may know is
 * how many of their OWN are still open, never which order is whose to call.
 *
 * "Waiting" means exactly what it means for the pool — the same open states,
 * not yet shipping — whether or not an agent has already picked it up. From
 * the moderator's side an order an agent is on is still not confirmed.
 */
export async function awaitingConfirmationCount(tx: Tx, scope: QueueScope, moderatorId: string) {
  return tx.order.count({
    where: {
      ...scope,
      moderatorId,
      confirmationStatus: { in: OPEN_CONFIRMATION },
      shippingStatus: 'NOT_READY',
    },
  });
}

export function claimableWhere(scope: QueueScope) {
  return {
    ...scope,
    claimedById: null,
    confirmationStatus: { in: OPEN_CONFIRMATION },
    shippingStatus: 'NOT_READY',
    // F12: a win-back list order is never in the general pull — NEW orders always come first; the list is opened by its holder.
    ...notAWinbackListOrder,
    // A WIN-BACK ORDER, WORKED OR NOT, IS IN NO ORDINARY BUCKET (the owner, 2/12): «جديد», «مؤجّل», «لا رد», held for her and the usual pull never deal one.
    // The win-back bucket of the same button does (`winback-pool-pull.ts`).
    ...notAWinbackOrder,
    // An order with an OPEN entry issue waits for the correction: the door that raises one puts it back to NEW with no holder,
    // so without this line the next pull handed it out with the same wrong data (the same line as `offeredBeforeWhere`).
    issues: { none: { status: 'OPEN' } },
  };
}

/**
 * THE TWO HALVES OF «TAKEABLE NOW», WRITTEN ONCE.
 *
 * A postponed order that is not yet due is waiting, and must NOT be handed
 * to anybody: the customer asked to be called on Thursday. The picker has
 * always honoured that. The COUNTER did not — it counted every unclaimed
 * open order — so a pool holding nothing but far-off postponements showed
 * «٣ طلبات بانتظار التأكيد» above a live button that answered «لا توجد
 * طلبات» every time it was pressed.
 *
 * That is the shape of «بعدين ببطل أقدر أسحب أي طلب»: a number that
 * promises work and a button that never yields any. Both read these two
 * predicates now, so they cannot disagree.
 */
export function duePostponedWhere(scope: QueueScope, now: Date, returns?: ReturnsMode | null, leadDays: number = POSTPONE_LEAD_DAYS) {
  // «الطلب يرجع للطابور فوراً»: a promise is due AT its date — no lead — and, like every order of the pool in that mode, only once
  // no «لا يرد» is newer than three working hours (a postponed order pressed «لا يرد» on its day waits those hours).
  const leadEnd = new Date(now.getTime() + (returns ? 0 : leadDays * 24 * 60 * 60 * 1000));
  return {
    ...claimableWhere(scope),
    confirmationStatus: 'POSTPONED',
    // THE SCREEN'S READING OF «WHEN» (RV79): `postponedUntil ?? nextFollowUpAt`. The postponement date decides when there
    // is one; the follow-up date counts only for an order that has none. Either date alone made the counter and the
    // «اسحب» button call due an order the postponed list showed with a far date. `postponed-filters.ts` reads it the same way.
    OR: [{ postponedUntil: { lte: leadEnd } }, { postponedUntil: null, nextFollowUpAt: { lte: leadEnd } }],
    // In the mode a date that has not arrived holds the order whichever of the two columns carries it (the later of the two, as the
    // rounds read it): a stale postponement date beside a fresh follow-up date must not make it due.
    ...(returns ? { AND: [{ OR: [{ nextFollowUpAt: null }, { nextFollowUpAt: { lte: leadEnd } }] }, noAnswerReadyWhere(returns)] } : {}),
  };
}

export function readyToPullWhere(scope: QueueScope, forUserId?: string, now: Date = new Date(), returns?: ReturnsMode | null) {
  // For an agent: not what is held for a colleague; in the mode, also only what is READY — every date arrived, no «لا يرد» newer than
  // three working hours (`returnsReadyAnd`). Appended to the same `AND`, so the first member is today's, byte for byte.
  const and = [...(forUserId ? [notHeldForOthersWhere(forUserId, now)] : []), ...(returns ? returnsReadyAnd(returns) : [])];
  return {
    ...claimableWhere(scope),
    /*
     * ORD-2026-1166 (1/11): rejected as a duplicate at 12:18, pulled from the queue at 13:50, confirmed, cancelled before the
     * shipment at 15:54, and pulled again at 15:56 and the next day. This key used to be `{ not: 'POSTPONED' }`, and a later
     * key in an object REPLACES the one spread before it — so the `in: OPEN_CONFIRMATION` of `claimableWhere` was thrown away
     * and the pool was every unclaimed NOT_READY order that was not postponed: rejected, cancelled and confirmed ones included,
     * and the oldest first. It narrows the open list now, never widens it.
     */
    confirmationStatus: { in: READY_CONFIRMATION },
    // For an agent: not what is held for a colleague — the POSITIVE form (`notHeldForOthersWhere`), because `NOT (…)` over nullable
    // columns drops a released order that kept its name. Without `forUserId` it is the whole pool, as the supervisor reads it.
    ...(and.length > 0 ? { AND: and } : {}),
  };
}

/**
 * «READY NOW» FOR A WIN-BACK, TAKEN FROM THE SAME TWO PREDICATES AS EVERY ORDER (the owner, 3/12: no logic of its own): a postponed one by `duePostponedWhere`'s dates, every
 * other by `readyToPullWhere`'s. Only the WHEN is taken from them — which rows are win-backs is the win-back bucket's own question.
 */
export function winbackReadyWhere(scope: QueueScope, now: Date, returns?: ReturnsMode | null): Prisma.OrderWhereInput {
  const postponed: Prisma.OrderWhereInput = duePostponedWhere(scope, now, returns);
  const ready: Prisma.OrderWhereInput = readyToPullWhere(scope, undefined, now, returns);
  return {
    OR: [
      { confirmationStatus: 'POSTPONED', OR: postponed.OR, ...(postponed.AND ? { AND: postponed.AND } : {}) },
      { confirmationStatus: { in: READY_CONFIRMATION }, ...(ready.AND ? { AND: ready.AND } : {}) },
    ],
  };
}

/**
 * HELD FOR HER, AND TAKEABLE — the set «اسحب التالي» gives her first, and the set the cap counts as held for her (`ownedCounts`).
 * One filter for both, so the count and the pick cannot disagree.
 */
export function heldForHerWhere(scope: QueueScope, userId: string, now: Date) {
  return { ...claimableWhere(scope), ...reservedForWhere(userId, now) };
}

/** The oldest order held for her, or null. */
export async function pickHeldForHer(tx: Tx, scope: QueueScope, userId: string, now: Date): Promise<string | null> {
  const mine = await tx.order.findFirst({
    where: heldForHerWhere(scope, userId, now),
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  return mine?.id ?? null;
}

/**
 * How many ready orders EACH of the pick's two ranking scans reads (the promises, then the retries by due), OLDEST-CREATED first. Far above any real pile (the live pool the owner saw was 422);
 * a pool past it ranks its oldest-created page and the rest wait their turn — a bound on the pull's one transaction (`PULL_TRANSACTION_OPTIONS`), not a rule — and a FULL page is said once
 * in the log (`warnScan`, the planner 15/11, ruling 10; ruling 31 adds an early sentence from `RETRY_SCAN_WARN_AT` rows). The upgrade, if ever needed, is `groupBy _max` or a column.
 */
export const RETRY_SCAN_PAGE = 2000;

/**
 * The scan is FILLING (the planner 15/11, ruling 31): from this many rows on, and before the page is full, the log says so once — an early warning, so the operator learns the pool is nearing
 * `RETRY_SCAN_PAGE` BEFORE a full page starts leaving orders out of the ranking. The global retry ordering is NOT built now (the live pile is 422); it is built when this warning shows up.
 */
export const RETRY_SCAN_WARN_AT = 1500;

/**
 * A scan that came back FULL has probably left orders out of its ranking (the planner 15/11, ruling 10: «console.warn لما الصفحة تمتلي»): said once per scan, with the page size and a fixed sentence, so an
 * operator reading the log learns the pool outgrew the page BEFORE somebody notices a retry waiting out of turn. A scan that read `RETRY_SCAN_WARN_AT` rows or more but is NOT full says its early
 * sentence the same way (ruling 31) — one line per scan, never both. Never a name, a phone or an address — nothing of the orders is read into it, only the scan, the page size and the count.
 */
function warnScan(scan: 'promise' | 'retry', rows: number, page: number = RETRY_SCAN_PAGE): void {
  if (rows >= page) console.warn(`[confirmation/pull] ${scan} scan page is full (${page}) — ranking only the ${page} oldest-created; the rest wait their turn (RETRY_SCAN_PAGE)`);
  else if (rows >= RETRY_SCAN_WARN_AT) console.warn(`[confirmation/pull] ${scan} scan is filling: read ${rows} of a ${page} page — near full; a full page ranks only the ${page} oldest-created (RETRY_SCAN_PAGE)`);
}

/**
 * STEP 3, WIDENED (the cadence only; the planner 15/11, rulings 9 and 13): the PROMISE the customer made — of the pullable orders, the one whose customer-asked date came first with nothing logged
 * on the order since (`promiseArrived`, the fact the desk's tag reads: «الزبون طلب نكلمو هلّق» is on exactly these cards). It is the pull-side face of that fact, so ANY pullable order carries it, not only
 * POSTPONED: a follow-up, a returned retry the customer asked about, an idle release with a date. Two phases like 4a: the database narrows to the pullable orders (the two predicates the counters
 * read — `readyToPullWhere` and `duePostponedWhere`, so a held-for-a-colleague order, a decided one, the hand cap's pool and the cadence's own readiness are all inside them) that carry a date, with
 * the newest line of each; the fact and the rank are made here. Nothing is written, and the claim that follows is the same compare-and-set as ever.
 */
export async function pickPromiseArrived(
  tx: Tx,
  scope: QueueScope,
  now: Date,
  forUserId: string | undefined,
  returns: ReturnsMode,
  /** Request Q5b: only the orders the owner's routing rules let this puller take (`routing-rules.ts`). Absent = main's query byte for byte. */
  only?: Prisma.OrderWhereInput
): Promise<string | null> {
  const rows = await tx.order.findMany({
    where: {
      AND: [
        { OR: [readyToPullWhere(scope, forUserId, now, returns), duePostponedWhere(scope, now, returns)] },
        { OR: [{ postponedUntil: { not: null } }, { nextFollowUpAt: { not: null } }] },
        ...(only ? [only] : []),
      ],
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: RETRY_SCAN_PAGE,
    // «No line at or after the date» is a question of the NEWEST line alone: one line per order is read, never the whole history.
    select: { id: true, createdAt: true, postponedUntil: true, nextFollowUpAt: true, contactAttempts: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true } } },
  });
  warnScan('promise', rows.length);
  return firstPromiseByDate(rows, now);
}

/**
 * STEP 4a (the cadence only; the planner's ruling 2): of the READY orders that carry a due on a «لا يرد» line, the one whose due is the oldest. Two phases — Prisma cannot sort an order
 * by a max over a relation: the database narrows to the ready orders with a due line (the very `readyToPullWhere` the counters read, plus one `some`), and the rank is made here.
 * Nothing is written, and the claim that follows is the same compare-and-set as ever.
 */
export async function pickMostOverdueRetry(
  tx: Tx,
  scope: QueueScope,
  now: Date,
  forUserId: string | undefined,
  returns: ReturnsMode,
  /** Request Q5b: the routing filter of this puller; absent = main's. */
  only?: Prisma.OrderWhereInput
): Promise<string | null> {
  return (await pickRetryWithDue(tx, scope, now, forUserId, returns, undefined, only))?.id ?? null;
}

/** 4a with its due: the same read and the same rank as `pickMostOverdueRetry` (which is this, id only), for the aging rule of step D, which asks how long the retry has waited. */
export async function pickRetryWithDue(
  tx: Tx,
  scope: QueueScope,
  now: Date,
  forUserId: string | undefined,
  returns: ReturnsMode,
  /** Request Q5a: only the orders an owner's «هالطلبات أول» rule names (`PriorityBoost.RETRY`). Absent = every ready retry, main's query byte for byte. */
  boosted?: Prisma.OrderWhereInput,
  /** Request Q5b: only the orders the routing rules let this puller take. Absent = main's query byte for byte. */
  only?: Prisma.OrderWhereInput
): Promise<{ id: string; due: number } | null> {
  const since = returns.cadence?.since;
  if (!since) return null;
  const lines = cadenceDueLineWhere(since);
  const ready = { ...readyToPullWhere(scope, forUserId, now, returns), contactAttempts: { some: lines } };
  const extra = [...(boosted ? [boosted] : []), ...(only ? [only] : [])];
  const rows = await tx.order.findMany({
    where: extra.length ? { AND: [ready, ...extra] } : ready,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: RETRY_SCAN_PAGE,
    select: { id: true, createdAt: true, contactAttempts: { where: lines, select: { result: true, createdAt: true, nextFollowUpAt: true } } },
  });
  warnScan('retry', rows.length);
  return firstRetryWithDue(rows, since);
}

/**
 * WHAT QUEUE PRIORITY v2 DECIDED FOR THIS PULL (step D1, `queue-priority.ts`): the time-of-day mode, and — in the ordinary mode — whether it is the backlog's turn for this agent.
 * Null where the owner's key is off or anything it needs could not be read: then the pull is the old one.
 */
export interface PriorityPlan {
  mode: QueueMode;
  backlogTurn: boolean;
  /** «Fresh» is younger than this many minutes — the rule in force's (request Q3b), read with the plan before the transaction. Absent = the setting's default (`fresh-order.ts`). */
  freshMinutes?: number;
  /**
   * «هالطلبات أول» (request Q5a): the orders the owner's PRIORITY rules in force put first INSIDE each tier of the pick (`priority-rules.ts`), made from the pull's one
   * cached read of the rules. Absent — no such rule in force, or one that names every order — and the pick is main's, statement for statement.
   */
  boost?: PriorityBoost;
}

/** Read the plan before the pull's transaction (cached reads). Any failure is «no plan»: the old pull. */
export async function priorityPlanFor(
  client: Tx,
  scope: QueueScope,
  userId: string,
  cal: BusinessCalendar,
  now: Date,
  /** The rule in force as the caller asks it (request Q3b) — left out, read here (cached). Asked only with the key on. */
  rule?: RuleNow,
  /** The owner's own rules as the caller already reads them (request Q5a: the pull's one cached read) — left out, read here (cached). Asked only in the ordinary mode. */
  rules?: RulesNow
): Promise<PriorityPlan | null> {
  try {
    if (!(await queuePrioritySwitch(client, scope.companyId, now.getTime())).enabled) return null;
    // Request Q3b: the fresh minutes of the rule in force, read here — BEFORE the pull's transaction — and carried in the plan, so the pick adds no statement. Carried only
    // when they differ from the default: with the default rule the plan is main's object, key for key (absent = the default in `freshSince`).
    const read = (await (rule ?? confirmationRuleOnce(client, scope.companyId, now.getTime()))()).freshMinutes;
    const fresh = read === QUEUE_PRIORITY.freshMinutes ? {} : { freshMinutes: read };
    const local = zonedParts(now, cal.timezone);
    // The owner's hours for the two modes (step D2); the study's where none are saved.
    const mode = queueModeAt(local.hour * 60 + local.minute, modesInMinutes(await readQueueModes(client, scope.companyId, now.getTime())));
    if (mode !== 'NORMAL') return { mode, backlogTurn: false, ...fresh };
    const [reading, recent, ownRules] = await Promise.all([
      readBacklogShare(client, scope, now, OPEN_CONFIRMATION),
      recentPullLanes(client, userId),
      (rules ?? confirmationRulesOnce(client, scope.companyId, now.getTime()))(),
    ]);
    // Request Q5a: carried only when a PRIORITY rule in force reorders something — otherwise the plan is main's object, key for key.
    // A rule that cannot be read into a filter costs only itself: no boost, and the plan stands.
    let boost: PriorityBoost | null = null;
    try {
      boost = priorityBoostOf(ownRules, { companyId: scope.companyId, storeId: scope.storeId, now, timezone: cal.timezone });
    } catch {
      boost = null;
    }
    return { mode, backlogTurn: wantsBacklog(reading.result.share, recent), ...fresh, ...(boost ? { boost } : {}) };
  } catch {
    return null;
  }
}

/**
 * WHAT ONE PICK HAS ALREADY READ (perf, 17/11). The v2 pick and the old order after it ask the same two ranking scans — the promises and the retries by due, each up to
 * `RETRY_SCAN_PAGE` (2,000) orders — over the same rows, in the same transaction, at the same `now`, with nothing written between them. When the v2 pick answers «nothing for me»
 * (a night with no new order, a turn that is not the backlog's), the old order asked both a second time: four scans for one pull. The v2 pick leaves what it read here and the old
 * order reads it back. Undefined = not asked yet (the old order asks, as it always did); null = asked, and there was none.
 */
interface ScanMemo {
  promise?: string | null;
  retry?: { id: string; due: number } | null;
}

/**
 * THE v2 PICK, ordinary mode only (the two named modes are the plain base order, which the code after it already is): the customer's promise · a FRESH new order (under
 * `QUEUE_PRIORITY.freshMinutes`) · a retry that has waited past `agingHours` · then the agent's lane — the backlog's turn takes the retry with the oldest due, then a postponed
 * order due, and falls back to a new order when none is due; every other turn takes the oldest new order. Null = «nothing for me»: the old order below decides.
 * Reads only the predicates the counters read, so the pile it draws from is the pile `waitingCount` shows.
 */
async function pickByPriority(
  tx: Tx,
  scope: QueueScope,
  now: Date,
  forUserId: string | undefined,
  returns: ReturnsMode | undefined,
  plan: PriorityPlan,
  memo: ScanMemo = {},
  /** Request Q5b: the routing filter of this puller (`routing-rules.ts`), ANDed into every query below. Absent = main's statements. */
  only?: Prisma.OrderWhereInput
): Promise<string | null> {
  if (plan.mode !== 'NORMAL') return null;
  const routed = <W extends object>(w: W) => (only ? { AND: [w, only] } : w);
  const neverRung = { ...(returns ? readyToPullWhere(scope, forUserId, now, returns) : readyToPullWhere(scope, forUserId, now)), contactAttempts: { none: {} } };
  const oldestNew = async (extra: object = {}) =>
    (await tx.order.findFirst({ where: routed({ ...neverRung, ...extra }), orderBy: { createdAt: 'asc' }, select: { id: true } }))?.id ?? null;
  // «هالطلبات أول» (request Q5a): inside a tier, the boosted orders first — the tier's own query with the rule's filter beside it (`AND`, so no key of the
  // tier's predicate is replaced), then the tier as on main. No boost = never asked: the statements are main's.
  const boost = plan.boost;
  const oldestNewBoosted = async (extra: object = {}) =>
    boost?.NEW
      ? (await tx.order.findFirst({ where: { AND: [{ ...neverRung, ...extra }, boost.NEW, ...(only ? [only] : [])] }, orderBy: { createdAt: 'asc' }, select: { id: true } }))?.id ?? null
      : null;

  // The customer's promise is never boosted and never passed: its order is the customer's date.
  if (returns?.cadence) {
    const promised = await pickPromiseArrived(tx, scope, now, forUserId, returns, only);
    memo.promise = promised;
    if (promised) return promised;
  }
  const freshWhere = freshCreatedWhere(now, plan.freshMinutes);
  const fresh = (await oldestNewBoosted(freshWhere)) ?? (await oldestNew(freshWhere));
  if (fresh) return fresh;

  const retry = returns?.cadence ? await pickRetryWithDue(tx, scope, now, forUserId, returns, undefined, only) : null;
  if (returns?.cadence) memo.retry = retry;
  // The boosted retries are a part of the ready ones: with none ready there is none boosted, and their scan is not asked.
  const boostedRetry = retry && boost?.RETRY && returns ? await pickRetryWithDue(tx, scope, now, forUserId, returns, boost.RETRY, only) : null;
  // The aged tier: a boosted retry that is aged first. One that is not aged is not in this tier — it waits for the backlog's turn like any other retry.
  if (boostedRetry && isAged(boostedRetry.due, now)) return boostedRetry.id;
  if (retry && isAged(retry.due, now)) return retry.id;

  if (plan.backlogTurn) {
    if (boostedRetry) return boostedRetry.id;
    if (retry) return retry.id;
    const postponedWhere = returns ? duePostponedWhere(scope, now, returns) : duePostponedWhere(scope, now);
    const boostedPostponed = boost?.ANY
      ? await tx.order.findFirst({ where: { AND: [postponedWhere, boost.ANY, ...(only ? [only] : [])] }, orderBy: [{ postponedUntil: 'asc' }, { nextFollowUpAt: 'asc' }], select: { id: true } })
      : null;
    if (boostedPostponed) return boostedPostponed.id;
    const postponed = await tx.order.findFirst({
      where: routed(postponedWhere),
      orderBy: [{ postponedUntil: 'asc' }, { nextFollowUpAt: 'asc' }],
      select: { id: true },
    });
    if (postponed) return postponed.id;
  }
  return (await oldestNewBoosted()) ?? oldestNew();
}

/** Which step of the pick dealt an order — written on the pull's history line as `why` (the centre's stage 2: «why» on every assignment). */
export type PullStep = 'HELD_FOR_HER' | 'PRIORITY' | 'NEW' | 'PROMISE' | 'POSTPONED_DUE' | 'RETRY_DUE' | 'OLDEST' | 'WINBACK_NEW' | 'WINBACK_OLD' | 'WINBACK_RETURN';

/**
 * A STORE'S OWN ORDER (the centre, stage 2): handed to the pull by its door when the store saved a pull order or forced hours (`confirmation-center/center-pull.ts`,
 * server only — this file reaches client components). It REPLACES the order below, never runs beside it; what is held for her stays first.
 */
export type CenterPick = (
  tx: Tx,
  ask: { scope: QueueScope; now: Date; forUserId?: string; returns?: ReturnsMode; only?: Prisma.OrderWhereInput; boost?: PriorityBoost; leadDays?: number }
  // `meta` is OPTIONAL and only the rules engine fills it (RE2a2): it is written to the history line under `engine`, so the line of any other pick is what it always was.
  // `list`: the win-back bucket dealt it from HER OWN win-back list — the claim takes it off the list into her hand.
) => Promise<{ id: string; step: PullStep; forced: boolean; meta?: Record<string, unknown>; list?: boolean } | null>;

/**
 * The next order to work on, in this order (the owner, 7/11: «الأولوية دائما للطلبات الجديدة لما يسحبو الطلبات»):
 *
 *   1. what is held for her (a returning customer's order, a twin of the one she pulled) — still first;
 *   2. a NEW order — one nobody has rung yet — the oldest first. Not behind any switch: with «نظام الجولات» on or off alike;
 *   3. a postponed order due within the lead days, the nearest date first. With the cadence on (`returns.cadence`) this step is the PROMISE (the planner 15/11,
 *      ruling 13, `pickPromiseArrived`): any pullable order — of any status — whose customer-asked date arrived with nothing logged since, the promise
 *      whose date came first first (ties: the older order), and an order that is both a promise and a ready retry is a promise. The postponed orders that
 *      group leaves (a line was logged after their date) keep today's step 3 right after it;
 *   4. the oldest of the rest — the ones that were rung already. With the cadence on (`returns.cadence`): first the RETRY with the oldest
 *      due (4a, `pickMostOverdueRetry` — ties: the older order), then the oldest of the rest (4b, today's query).
 *
 * Every step draws from the two predicates the counter uses (`duePostponedWhere` and `readyToPullWhere`), so the number
 * `waitingCount` shows is exactly the pile this picks from — the steps only decide the ORDER inside it.
 *
 * «الطلب يرجع للطابور فوراً» (`opts.returns`, the mode when the caller read it) changes only READINESS and the lead of a date, never the
 * order of the four steps: step 3 is a promise whose date has ARRIVED (no two-day lead), step 4 a returned order whose three
 * working hours are over, and an order a date or a «لا يرد» still holds back is in neither — nobody pulls from that bucket.
 */
export async function pickNextCandidate(
  tx: Tx,
  scope: QueueScope,
  now = new Date(),
  forUserId?: string,
  /** The caller already asked `pickHeldForHer` and found none (the pull does, to know whether the cap grows). */
  opts: {
    heldForHerAsked?: boolean;
    returns?: ReturnsMode | null;
    priority?: PriorityPlan | null;
    /**
     * «هالطلبات بس لهالموظفات» (request Q5b): the puller's routing filter (`routingWhereForPuller`), ANDed into every query of the pick below — never into what is held
     * for her. Absent or null = main's statements, byte for byte.
     */
    routing?: Prisma.OrderWhereInput | null;
    /** Filled with the step that dealt the order. It is only written to: no query asks it anything. */
    told?: { step?: PullStep; forced?: boolean; meta?: Record<string, unknown>; list?: boolean };
    /** The store's own order (`CenterPick`). Absent or null = the order below, statement for statement. */
    center?: CenterPick | null;
  } = {}
) {
  const says = (step: PullStep, id: string) => {
    if (opts.told) opts.told.step = step;
    return id;
  };
  const returns = opts.returns ?? undefined;
  const only = opts.routing ?? undefined;
  const routed = <W extends object>(w: W) => (only ? { AND: [w, only] } : w);
  // THE ORDER HELD FOR HER COMES FIRST: the customer is a returning one and she is the person he spoke to.
  if (forUserId && !opts.heldForHerAsked) {
    const mine = await pickHeldForHer(tx, scope, forUserId, now);
    if (mine) return says('HELD_FOR_HER', mine);
  }

  if (opts.center) {
    const dealt = await opts.center(tx, { scope, now, forUserId, returns, only, boost: opts.priority?.boost });
    if (!dealt) return null;
    if (dealt.forced && opts.told) opts.told.forced = true;
    if (dealt.meta && opts.told) opts.told.meta = dealt.meta;
    if (dealt.list && opts.told) opts.told.list = true;
    return says(dealt.step, dealt.id);
  }

  // QUEUE PRIORITY v2 (step D1) — only with the owner's key on (`opts.priority` is null otherwise, and then none of this runs). It answers an order or nothing; nothing falls
  // through to the order below, which is also what the two time-of-day modes are.
  const memo: ScanMemo = {};
  if (opts.priority) {
    const dealt = await pickByPriority(tx, scope, now, forUserId, returns, opts.priority, memo, only);
    if (dealt) return says('PRIORITY', dealt);
  }

  // A NEW ORDER BEFORE ANY OTHER: nobody has rung the customer yet. A due postponed order waits behind it.
  const neverRung = await tx.order.findFirst({
    where: routed({ ...(returns ? readyToPullWhere(scope, forUserId, now, returns) : readyToPullWhere(scope, forUserId, now)), contactAttempts: { none: {} } }),
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  if (neverRung) return says('NEW', neverRung.id);

  // THE CUSTOMER'S PROMISE, ANY STATUS (the planner 15/11, ruling 13) — with the cadence on, a pullable order whose customer-asked date has arrived with nothing logged since goes before every retry,
  // whatever its status (POSTPONED, FOLLOW_UP_REQUIRED, a returned retry the customer asked about…): the pull-side face of the tag on the desk (`promiseArrived`). One read, only under the plan —
  // the legacy mode and OFF never reach it, so their four queries are the old ones. The POSTPONED orders it leaves (a line was logged after their date: they are retries now) are still step 3's, below.
  if (returns?.cadence) {
    const promised = memo.promise !== undefined ? memo.promise : await pickPromiseArrived(tx, scope, now, forUserId, returns, only);
    if (promised) return says('PROMISE', promised);
  }

  // The same two predicates the counter uses — kept as separate queries only
  // because they are ordered differently: a promise by its date, and
  // everything else by its age.
  const duePostponed = await tx.order.findFirst({
    where: routed(returns ? duePostponedWhere(scope, now, returns) : duePostponedWhere(scope, now)),
    orderBy: [{ postponedUntil: 'asc' }, { nextFollowUpAt: 'asc' }],
    select: { id: true },
  });
  if (duePostponed) return says('POSTPONED_DUE', duePostponed.id);

  // THE RETRIES BY THEIR DUE (the planner's ruling 2) — with the cadence on, a ready retry is ranked by the instant its last counted press made it due, not by its age. A new order and a
  // promise still come before it; an order with no due on a line (legacy returns, an idle release) falls through to the oldest-first query below, exactly as before.
  if (returns?.cadence) {
    const retry = memo.retry !== undefined ? memo.retry?.id ?? null : await pickMostOverdueRetry(tx, scope, now, forUserId, returns, only);
    if (retry) return says('RETRY_DUE', retry);
  }

  const oldest = await tx.order.findFirst({
    where: routed(returns ? readyToPullWhere(scope, forUserId, now, returns) : readyToPullWhere(scope, forUserId, now)),
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  return oldest ? says('OLDEST', oldest.id) : null;
}

/**
 * HOW LONG A PULL MAY WAIT, AND HOW LONG IT MAY RUN (RV711).
 *
 * Prisma's defaults are 2 s to get a connection and 5 s for the whole interactive transaction. Since the pull takes the
 * customer's lock (`lockCustomerForPull`), it can wait behind a colleague's WHOLE pull of the same customer: up to five
 * attempts, then up to `MAX_TWINS_HELD` hold updates and as many history rows — about 130 statements — and behind more than
 * one colleague on a busy morning. Five seconds left no margin; past it the pull failed with P2028 and the agent read
 * «حدث خطأ داخلي».
 *
 * Not the 20 s / 30 s the statement doors use: the screen gives up on its own request after 15 s (`REQUEST_TIMEOUT_MS` in
 * `api-client.ts`). A transaction allowed to run past that would end after nobody is listening — she would read «انتهت مهلة
 * الطلب» and could not tell whether the order was hers. Both bounds together stay under the screen's wait, so a pull that runs
 * out of time reaches her as the route's «الطابور مشغول» sentence instead.
 */
export const PULL_TRANSACTION_OPTIONS = { maxWait: 3_000, timeout: 10_000 } as const;

/** The lane an order was dealt from: one that has been rung before is the backlog's, one nobody has rung is new. */
async function laneOfOrder(tx: Tx, orderId: string): Promise<PullLane> {
  return (await tx.orderContactAttempt.count({ where: { orderId } })) > 0 ? 'BACKLOG' : 'NEW';
}

export interface PullResult {
  ok: boolean;
  orderId?: string;
  refusal?: PullRefusal;
  released?: number;
  waiting?: number;
}

/** Is another open win-back of this customer in a colleague's hand or on a colleague's list? */
async function colleagueHoldsAWinbackOf(tx: Tx, scope: QueueScope, customerId: string, except: string, userId: string): Promise<boolean> {
  const other = await tx.order.findFirst({
    where: {
      ...scope, ...winbackOrderWhere, customerId, id: { not: except }, confirmationStatus: { in: OPEN_CONFIRMATION }, shippingStatus: 'NOT_READY',
      AND: [{ claimedById: { not: null } }, { claimedById: { not: userId } }],
    },
    select: { id: true },
  });
  return other !== null;
}

/**
 * Pull the next order for this agent. The claim is taken with a conditional
 * update, so two agents pulling at the same instant can never get the same
 * order — the loser simply takes the next one. And never the same CUSTOMER:
 * the claim waits on a per-customer lock, and the winner's claim holds his
 * other waiting orders for her (`twins-follow-the-pull.ts`).
 */
export async function pullNextOrder(
  scope: QueueScope,
  user: { id: string; role: string },
  cal: BusinessCalendar,
  now = new Date(),
  /**
   * «هالطلبات بس لهالموظفات» (request Q5b): the puller's routing filter, asked by the DOOR before the pull (`routingWhereForPuller` in `routing-staff.ts`, server only —
   * this file is reached by client components, so it never imports what reads people). Absent or null = main's pick, statement for statement.
   */
  opts: { routing?: Prisma.OrderWhereInput | null; center?: CenterPick | null } = {}
): Promise<PullResult> {
  // «نظام الجولات»: read before the transaction (a cached read), so the pull never waits on a second connection for it.
  const rounds = await roundsSwitch(db, scope.companyId);
  // Request Q3b: the rule in force, asked ONCE for the whole pull and only by what needs a figure of it (a cached read BEFORE the transaction; with both switches off it is
  // never asked). Every number below — the idle cut, the hand, the fresh minutes, the notice's figure — is this one rule's.
  const rule = confirmationRuleOnce(db, scope.companyId, now.getTime());
  // Request Q4b: the owner's own rules, read ONCE for the whole pull, before the transaction (cached thirty seconds: on a warm cache no statement). Her hand, her pace
  // and each holder's idle minutes in the release below come from them; with no rule they are the base numbers, line for line.
  const rules = confirmationRulesOnce(db, scope.companyId, now.getTime());
  await rules();
  const her: HerAsk = { userId: user.id, storeId: scope.storeId, timezone: cal.timezone, rules };
  // «الطلب يرجع للطابور فوراً»: read the same way (a cached read, and not even asked while the rounds are off). `null` = off, and then
  // everything below is today's, line for line.
  const returns = await readReturnsMode(db, scope.companyId, { now, calendar: () => cal, rounds, rule });
  // The hand limit the mode hands to every cap question below — HERS (Q4b); left out, each one asks the cap of 500 and says today's words.
  const hand = returns ? (await returnsLimits(db, scope.companyId, now.getTime(), rule, her)).handLimit : undefined;
  // Her pace (Q4b): the base 40 unless a rule names another for her.
  const perHour = (await pullPaceOf(db, scope.companyId, now.getTime(), her, rule)).value;
  // «أرقام اللعبة»: the owner's two caps of the hand (the cached reader; the defaults are the old 500 and 40).
  const gn = await readGameNumbers(db, scope.companyId, now.getTime());
  // QUEUE PRIORITY v2 (step D1): decided before the transaction, from cached reads; null (the key off, or a read failed) = the old order, query for query.
  const priority = await priorityPlanFor(db, scope, user.id, cal, now, rule, rules);
  // «هالطلبات بس لهالموظفات» (request Q5b): which orders the owner's routing rules let HER take — handed in by the door. null = main's pick, statement for statement.
  const routing = opts.routing ?? null;
  // The rule's reading has been made (or was not needed) before the transaction: the release below re-uses it, so the transaction asks the database nothing new.
  return db.$transaction(async (tx) => {
    const released = await releaseStaleClaims(tx, scope, cal, now, { rounds, roundsLimit: PULL_ROUNDS_RELEASE_LIMIT, returns, rule, rules });

    const counts = await ownedCounts(tx, scope, user.id, now);
    // Both caps at their defaults and no hand limit: the call main made, argument for argument; otherwise the same refusal at the owner's numbers.
    const capsAsShipped = gn.claimTotal === CLAIM_CAPS.total && gn.claimWithoutAttempt === CLAIM_CAPS.withoutAttempt;
    const refusal =
      hand === undefined && capsAsShipped ? pullRefusal(counts) : pullRefusal(counts, undefined, hand, { total: gn.claimTotal, withoutAttempt: gn.claimWithoutAttempt });
    if (refusal) return { ok: false, refusal, released };
    // «الشغل أول» — after every refusal above, before anything is taken: the calls she owes come before a new order. «نظام الجولات»
    // on only; one read of her held orders, the predicate shared with the desk (`work-first.ts`). Claim-by-id never asks it.
    // «الطلب يرجع للطابور فوراً» silences it: her hand holds at most five and nothing waits in it, so nothing is owed to hold her back.
    const owed = await workFirstGate(tx, { scope, userId: user.id, cal, now, rounds, open: OPEN_CONFIRMATION, room: gn.claimTotal, held: counts.total, returns });
    if (owed) return { ok: false, refusal: owed, released };
    // THE PACE, LAST among the refusals (the owner, 8/11): the untouched order and the caps above are the more useful sentence, and keep
    // theirs. A refusal here returns before anything is picked — no lock, no claim, no row.
    const tooFast = pullPaceRefusal(await recentPullTimes(tx, user.id, now), now, perHour);
    if (tooFast) return { ok: false, refusal: tooFast, released };
    // AT THE CAP WITH HOLDS (RV706): only an order held for her — it is already counted, so taking it does not grow the load.
    const atCap = capLoad(counts) >= (hand ?? gn.claimTotal);

    for (let attempt = 0; attempt < 5; attempt++) {
      const hers = await pickHeldForHer(tx, scope, user.id, now);
      const told: { step?: PullStep; forced?: boolean; meta?: Record<string, unknown>; list?: boolean } = {};
      const candidate = hers ?? (atCap ? null : await pickNextCandidate(tx, scope, now, user.id, { heldForHerAsked: true, returns, priority, told, center: opts.center, ...(routing ? { routing } : {}) }));
      if (!candidate) {
        // At the cap and nothing held for her is left to take (a hold let go between the count and here): the cap's sentence.
        if (atCap) return { ok: false, released, refusal: capRefusal(counts, false, hand, gn.claimTotal)! };
        return {
          ok: false,
          released,
          waiting: 0,
          // A routing rule kept some orders for colleagues: the sentence says so (the code is the same).
          refusal: { code: 'QUEUE_EMPTY', message: routing ? ROUTED_EMPTY_MESSAGE : 'لا توجد طلبات بانتظار التأكيد الآن.' },
        };
      }

      // Whose order it is, read by its id: the customer is the lock's key and his other orders' owner; the number is what
      // their history names.
      const picked = await tx.order.findFirst({ where: { id: candidate }, select: { customerId: true, orderNumber: true } });
      // ONE CUSTOMER, ONE AGENT (`twins-follow-the-pull.ts`): wait here while a colleague is taking one of his orders, so that
      // when the claim below runs, his other orders are already held for her and this pull moves on to somebody else's.
      if (picked?.customerId) await lockCustomerForPull(tx, picked.customerId);
      // ONE CUSTOMER, ONE WIN-BACK, asked again under his lock: a colleague who took another of his between the pick and here keeps him.
      if (!hers && told.step?.startsWith('WINBACK_') && picked?.customerId && (await colleagueHoldsAWinbackOf(tx, scope, picked.customerId, candidate, user.id))) continue;
      // From her own win-back list: it is claimed by her already, and this claim moves it off the list into her hand.
      const fromList = !hers && told.list === true;

      const taken = await tx.order.updateMany({
        // «Not held for somebody else» is asked again at the write: the hold may have been made between the pick and here.
        // And «still open, still not shipping» too: an order decided by hand between the pick and here (a manager's yes, a
        // cancel) is not turned back into IN_PROGRESS by this write.
        where: {
          id: candidate,
          ...(fromList ? { claimedById: user.id, winbackListUserId: user.id } : { claimedById: null, AND: [notHeldForOthersWhere(user.id, now)] }),
          confirmationStatus: { in: OPEN_CONFIRMATION },
          shippingStatus: 'NOT_READY',
        },
        data: {
          ...(fromList ? OFF_THE_LIST : {}),
          claimedById: user.id,
          claimedAt: now,
          currentOwnerId: user.id,
          confirmationStatus: 'IN_PROGRESS',
          status: 'IN_PROGRESS',
          version: { increment: 1 },
        },
      });
      if (taken.count !== 1) continue; // someone else won the race — try the next one

      await tx.orderClaimHistory.create({
        data: {
          companyId: scope.companyId,
          orderId: candidate,
          userId: user.id,
          action: 'CLAIMED',
          reason: PULL_NEXT_REASON,
          // Under v2 the line also says which lane the pull was dealt from (`queue-priority.ts`), so the next pull of hers keeps the ratio; off, the line is what it always was.
          // `why`: the step of the pick that dealt it (`PullStep`).
          // `forced`: her forced hour of the store's own order dealt it.
          metadata: JSON.stringify({ role: user.role, ...(priority ? { lane: await laneOfOrder(tx, candidate) } : {}), why: hers ? 'HELD_FOR_HER' : told.step, ...(told.forced ? { forced: true } : {}), ...(!hers && told.meta ? { engine: told.meta } : {}) }),
        },
      });
      await tx.orderStatusLog.create({
        data: {
          companyId: scope.companyId,
          orderId: candidate,
          statusType: 'CONFIRMATION',
          previousValue: null,
          newValue: 'IN_PROGRESS',
          changedById: user.id,
          changedByRole: user.role,
          note: 'سحب من الطابور',
        },
      });
      // His other orders that are still waiting and nobody's come to her, never more than the cap leaves room for (RV706): the room
      // is counted before this pull over what is in her hands AND held for her; an order taken from the pool adds one, an order
      // that was held for her only moves from one to the other.
      // P2: the owner's rule «توأم الطلب يلحق السحب» (TWINS off) is read from the pick's own note; no rule that speaks of it = the twins follow, as they always did.
      if (told.meta?.twins !== false)
        await holdTwinsForPuller(tx, {
          scope,
          customerId: picked?.customerId,
          pulled: { id: candidate, orderNumber: picked?.orderNumber },
          agentId: user.id,
          room: capRoom(counts, hand) - (hers ? 0 : 1),
          now,
        });
      return { ok: true, orderId: candidate, released };
    }
    return { ok: false, released, refusal: { code: 'QUEUE_EMPTY', message: 'تعذر سحب طلب، حاول مجدداً.' } };
  }, PULL_TRANSACTION_OPTIONS);
}
