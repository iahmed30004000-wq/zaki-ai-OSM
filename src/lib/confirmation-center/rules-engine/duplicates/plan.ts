import type { DuplicateVerdict } from '../registry';
import { byAge, containment, stageOf, units, referenceOf, type OrderShape } from './shape';

/**
 * ═════════════════════════════════════════════════════════════════
 * WHAT A VERDICT MEANS FOR THESE ORDERS (P4). The owner's rule picks the verdict; this file only knows how to MAKE each plan — which order stays, which go, who is told. Pure.
 * A plan is a decision, not an act: P4 records it and tells the people (the alert, the history row, «جرّب على أمس»); the writer that really cancels is P7's.
 *
 * What no verdict can do, whatever the rule says (proved by a property test):
 *   · cancel an order that was confirmed or shipped — only open orders are ever in `cancelIds`;
 *   · cancel an order from under a girl who is on it (in progress, claimed) — she is told instead (`tellUserIds`);
 *   · hand an order to anybody the orders did not already name.
 * ═════════════════════════════════════════════════════════════════
 */

export interface DuplicatePlan {
  verdict: DuplicateVerdict;
  /** The order that stays (null = the verdict names none). */
  keepId: string | null;
  /** The orders the rule would cancel, with the code DUPLICATE_ORDER and «مكرر من طلب #…». Open ones only, none of them with a girl mid-call. */
  cancelIds: string[];
  /** Girls whose order the rule would have cancelled but who are on it now: told, not cancelled. */
  tellUserIds: string[];
  /** The kept order goes to this girl: she held one of the orders that would go. */
  handToUserId: string | null;
  /** The girl who confirmed the earlier order, asked «بدك تزيد الكمية؟». */
  askUserId: string | null;
  /** The order whose variant is cleared so confirmation is blocked until one is chosen. */
  clearVariantOf: string | null;
  /** The earlier order is on the road: the follow-up team gets a button to be told. */
  notifyFollowUp: boolean;
  /** Orders whose promised call-back moves to the kept one. */
  callbackFromIds: string[];
}

const onIt = (o: OrderShape): boolean => o.claimedById !== null && o.confirmationStatus === 'IN_PROGRESS';
const best = (a: OrderShape, b: OrderShape): number => units(b) - units(a) || byAge(a, b);

const blank = (verdict: DuplicateVerdict): DuplicatePlan => ({ verdict, keepId: null, cancelIds: [], tellUserIds: [], handToUserId: null, askUserId: null, clearVariantOf: null, notifyFollowUp: false, callbackFromIds: [] });

/** Keeps `keep` out of `group`; the rest go, except the ones a girl is on. */
function keepOne(plan: DuplicatePlan, group: readonly OrderShape[], keep: OrderShape): DuplicatePlan {
  const rest = group.filter((o) => o.id !== keep.id).sort(byAge);
  const holder = rest.find((o) => o.claimedById !== null);
  return {
    ...plan,
    keepId: keep.id,
    cancelIds: rest.filter((o) => !onIt(o)).map((o) => o.id),
    tellUserIds: [...new Set(rest.filter(onIt).map((o) => o.claimedById as string))].sort(),
    handToUserId: keep.claimedById === null && holder ? holder.claimedById : null,
    callbackFromIds: rest.filter((o) => o.followUpAtMs !== null && !onIt(o)).map((o) => o.id),
  };
}

export function planOf(verdict: DuplicateVerdict, neo: OrderShape, twins: readonly OrderShape[]): DuplicatePlan {
  const plan = blank(verdict);
  if (twins.length === 0) return plan;
  const open = [neo, ...twins].filter((o) => stageOf(o) === 'OPEN');
  const primary = referenceOf(twins)[0];
  // The new order goes only while it is still open and nobody is on it — the protections hold whatever the verdict says.
  const cancelsNew = stageOf(neo) === 'OPEN' && !onIt(neo);
  // A girl on the new order is told when the verdict would have cancelled it (the same rule `keepOne` follows).
  const toldAboutNew = stageOf(neo) === 'OPEN' && onIt(neo) ? [neo.claimedById as string] : [];
  // None of the orders is open (the new one is already past «open» too): a «keep one» verdict has nothing to cancel, and the reference order is the one kept.
  // Without this the three cases below took `[...open].sort(...)[0]` of an empty list and threw.
  if (open.length === 0 && (verdict === 'KEEP_BEST_CANCEL_REST' || verdict === 'KEEP_OLDEST' || verdict === 'KEEP_ONE_CLEAR_VARIANT')) return { ...plan, keepId: primary.id };
  switch (verdict) {
    case 'KEEP_BEST_CANCEL_REST':
      return keepOne(plan, open, [...open].sort(best)[0]);
    case 'KEEP_OLDEST':
      return keepOne(plan, open, [...open].sort(byAge)[0]);
    case 'KEEP_ONE_CLEAR_VARIANT': {
      const keep = [...open].sort(byAge)[0];
      return { ...keepOne(plan, open, keep), clearVariantOf: keep.id };
    }
    case 'CANCEL_NEW':
      return { ...plan, keepId: primary.id, cancelIds: cancelsNew ? [neo.id] : [], tellUserIds: toldAboutNew };
    case 'CANCEL_CONTAINED': {
      const c = containment(neo, primary);
      if (c === 'NEW_INSIDE' || c === 'SAME') return { ...plan, keepId: primary.id, cancelIds: cancelsNew ? [neo.id] : [], tellUserIds: toldAboutNew };
      if (c === 'PARTIAL') return { ...plan, keepId: neo.id };
      const inside = twins.filter((t) => stageOf(t) === 'OPEN' && containment(neo, t) === 'NEW_CONTAINS').sort(byAge);
      return {
        ...plan,
        keepId: neo.id,
        cancelIds: inside.filter((t) => !onIt(t)).map((t) => t.id),
        tellUserIds: [...new Set(inside.filter(onIt).map((t) => t.claimedById as string))].sort(),
      };
    }
    case 'ASK_RAISE_QTY':
      return { ...plan, keepId: primary.id, askUserId: primary.claimedById };
    case 'KEEP_NEW':
      return { ...plan, keepId: neo.id, notifyFollowUp: stageOf(primary) === 'SHIPPED' };
  }
}
