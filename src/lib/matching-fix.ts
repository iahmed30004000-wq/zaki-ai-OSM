import { WHY } from './settlement-decisions';

/**
 * «صلّح الطلب» ON A MATCHING CARD THE SETTLEMENT REFUSES (the owner, 8/12) — WHICH CORRECTION, AND IN WHICH ORDER. Pure: no database, no clock.
 *
 * `decisionMatrix` refuses an answer on a card whose ORDER is in the wrong state for what the company says. Two refusals are a mistake on OUR side that a
 * person can put right with doors that already exist, and each is a short road of those doors — never a new one, never a money path:
 *
 *   RETURNED_BUT_DELIVERED   the order is «مرتجع» but the company's line carries money («سطر بمبلغ على طلب مرتجع»).
 *                            1. «تراجع عن المرتجع» (`undo-return`: the return recorded by mistake, taken back with its reason)
 *                            2. the delivery form of the card (`deliver` with the statement): all taken = delivered, part = partial.
 *   SETTLED_BUT_RETURNED     the order is settled («الطلب مُسوّى أصلاً») but the company says the parcel came back.
 *                            1. «تراجع عن إقفال القديمة» (`undo-legacy-close`: the no-money settle; money recorded refuses, in its own words)
 *                            2. the same form, nothing taken = recorded returned (it undoes the delivery first, in one operation).
 *
 * Each press is ONE step; the card is read again after it and offers the next. Which step is next is read from the order's state NOW — never remembered —
 * so a person who stopped half way, or a colleague who did the first step, lands on the right one: once the first step is done the card is no longer
 * refused and the card's own delivery form («تسليم جزئي», which is also the full delivery and the return) is the way on — the dialog opens it right after the first step. A refused card that is neither case has no fix: its own
 * sentence stays and nothing is offered that would not work.
 */
type FixCase = 'RETURNED_BUT_DELIVERED' | 'SETTLED_BUT_RETURNED';
export type FixStep = 'CORRECT_RECEIPT' | 'UNDO_RETURN' | 'RECORD_DELIVERY' | 'UNDO_LEGACY_CLOSE' | 'RECORD_RETURN';

export interface FixFacts {
  shippingStatus: string | null;
  settlementStatus: string | null;
  /** The company's word, read through the one phrase table (`courierWord.outcome`). */
  courierOutcome: string | null;
  /** The matrix's verdict on «اعتُمد رقم الشركة» — its sentence is what says which refusal this is. */
  acceptedWhy: string | null;
  /** The returns desk already counted the parcel back (a receipt exists): «تراجع عن المرتجع» refuses it, and the correction of the receipt is the road. */
  hasReturnReceipt?: boolean;
  /** Somebody already answered the line: it is no open question any more. */
  resolution: string | null;
}

export interface FixPlan {
  case: FixCase;
  titleAr: string;
  /** What is wrong, in one sentence. */
  whyAr: string;
  steps: { key: FixStep; labelAr: string }[];
  /** The step to press now; null when the road is blocked (the sentence says why). */
  next: FixStep | null;
  /** Said when there is no step to press. */
  blockedAr: string | null;
}

export const FIX_AR = {
  button: 'صلّح الطلب',
  returnedButDelivered: {
    title: 'الطلب مسجّل مرتجع والشركة بتقول سلّمته',
    why: 'الشركة كاتبة مبلغ على الطرد، بس طلبنا مسجّل «مرتجع». لازم يتصلّح الطلب: سلّمه كامل أو جزئي حسب اللي استلمه الزبون.',
    blockedRequested: 'عالطلب «طلب إرجاع» لسا مفتوح — خلّصيه من شاشة المتابعة بعدين اضغطي صلّح الطلب.',
  },
  settledButReturned: {
    title: 'الطلب مسوّى والشركة بتقول الطرد رجع',
    why: 'الطلب انسوّى كأنه سُلِّم، بس الشركة بتقول إنه رجع. لازم يرجع مفتوح بعدين ينسجّل «مرتجع».',
    blockedMoney: 'إذا انسوّى بمصاري انحطّت بمحفظة، الطلب ما بيتفتح من هون — التصحيح بكشف تسوية.',
  },
  receivedReturn: {
    title: 'المرتجع انستلم بالمستودع كامل والشركة بتقول سلّمت جزء',
    why: 'المستودع سجّل استلام الطرد كامل وانرجعت كل القطع للمخزون، بس الشركة كاتبة مبلغ لجزء منه. بتسجّل شو استلم الزبون فعلاً: القطع المسلَّمة بتنزل من المخزون (حركة عكسية موثّقة)، والراجعة بتضل، والطلب بيصير «مسلَّم جزئي».',
  },
  steps: {
    CORRECT_RECEIPT: 'صحّح الاستلام وسجّل التسليم الجزئي',
    UNDO_RETURN: 'تراجع عن المرتجع',
    RECORD_DELIVERY: 'سجّل التسليم (كامل أو جزئي)',
    UNDO_LEGACY_CLOSE: 'تراجع عن إقفال الطلب',
    RECORD_RETURN: 'سجّل الطلب مرتجع',
  },
  stepOf: (n: number, of: number) => `الخطوة ${n} من ${of}`,
} as const;

const RETURNED_STATES = ['RETURNED', 'RETURN_REQUESTED'];

function fixCaseOf(f: FixFacts): FixCase | null {
  // A row somebody answered is no open question: the answer is the person's, not a fix for the order.
  if (f.resolution) return null;
  if (f.acceptedWhy === WHY.amountOnReturn && f.shippingStatus && RETURNED_STATES.includes(f.shippingStatus)) return 'RETURNED_BUT_DELIVERED';
  if (f.acceptedWhy === WHY.settled && f.settlementStatus === 'SETTLED' && f.courierOutcome === 'RETURNED') return 'SETTLED_BUT_RETURNED';
  return null;
}

const step = (key: FixStep) => ({ key, labelAr: FIX_AR.steps[key] });

export function fixPlanOf(f: FixFacts): FixPlan | null {
  const kind = fixCaseOf(f);
  if (kind === 'RETURNED_BUT_DELIVERED') {
    const asked = f.shippingStatus === 'RETURN_REQUESTED';
    // A return the desk already received cannot be «taken back»; its own correction is one step, and it records the delivery too.
    if (f.hasReturnReceipt && f.shippingStatus === 'RETURNED') {
      return {
        case: kind,
        titleAr: FIX_AR.receivedReturn.title,
        whyAr: FIX_AR.receivedReturn.why,
        steps: [step('CORRECT_RECEIPT')],
        next: 'CORRECT_RECEIPT',
        blockedAr: null,
      };
    }
    return {
      case: kind,
      titleAr: FIX_AR.returnedButDelivered.title,
      whyAr: FIX_AR.returnedButDelivered.why,
      steps: [step('UNDO_RETURN'), step('RECORD_DELIVERY')],
      next: asked ? null : 'UNDO_RETURN',
      blockedAr: asked ? FIX_AR.returnedButDelivered.blockedRequested : null,
    };
  }
  if (kind === 'SETTLED_BUT_RETURNED') {
    return {
      case: kind,
      titleAr: FIX_AR.settledButReturned.title,
      whyAr: FIX_AR.settledButReturned.why,
      steps: [step('UNDO_LEGACY_CLOSE'), step('RECORD_RETURN')],
      next: 'UNDO_LEGACY_CLOSE',
      blockedAr: FIX_AR.settledButReturned.blockedMoney,
    };
  }
  return null;
}
