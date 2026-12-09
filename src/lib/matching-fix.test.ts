import { describe, expect, it } from 'vitest';
import { WHY } from './settlement-decisions';
import { FIX_AR, fixPlanOf, type FixFacts } from './matching-fix';

/**
 * «صلّح الطلب» (8/12) — WHICH CORRECTION FITS WHICH REFUSED CARD. The two cases the owner named, each with the steps in order, and everything else
 * (a card that is not refused for the order's sake, a row somebody answered, a request still open) offering no wrong road.
 */
const facts = (over: Partial<FixFacts>): FixFacts => ({ shippingStatus: 'DELIVERED', settlementStatus: 'PENDING_COLLECTION', courierOutcome: 'DELIVERED', acceptedWhy: null, resolution: null, ...over });

describe('returned but the company says delivered', () => {
  const f = facts({ shippingStatus: 'RETURNED', acceptedWhy: WHY.amountOnReturn });
  it('takes the return back first, then records the delivery (all, or part)', () => {
    const plan = fixPlanOf(f)!;
    expect(plan.case).toBe('RETURNED_BUT_DELIVERED');
    expect(plan.steps.map((s) => s.key)).toEqual(['UNDO_RETURN', 'RECORD_DELIVERY']);
    expect(plan.next).toBe('UNDO_RETURN');
    expect(plan.blockedAr).toBeNull();
  });
  it('a return only REQUESTED has no step to press — it says why instead of offering one that fails', () => {
    const plan = fixPlanOf({ ...f, shippingStatus: 'RETURN_REQUESTED' })!;
    expect(plan.next).toBeNull();
    expect(plan.blockedAr).toBe(FIX_AR.returnedButDelivered.blockedRequested);
  });
});

describe('settled but the company says it came back', () => {
  const f = facts({ settlementStatus: 'SETTLED', courierOutcome: 'RETURNED', acceptedWhy: WHY.settled });
  it('takes the close back first, then records the return — and says money in a wallet is a settlement statement’s', () => {
    const plan = fixPlanOf(f)!;
    expect(plan.case).toBe('SETTLED_BUT_RETURNED');
    expect(plan.steps.map((s) => s.key)).toEqual(['UNDO_LEGACY_CLOSE', 'RECORD_RETURN']);
    expect(plan.next).toBe('UNDO_LEGACY_CLOSE');
    expect(plan.blockedAr).toBe(FIX_AR.settledButReturned.blockedMoney);
  });
  it('NEGATIVE: settled and the company says DELIVERED is not a return — nothing offered', () => {
    expect(fixPlanOf({ ...f, courierOutcome: 'DELIVERED' })).toBeNull();
  });
});

describe('no wrong road', () => {
  it('a row somebody already answered is not fixed from here', () => {
    expect(fixPlanOf(facts({ shippingStatus: 'RETURNED', acceptedWhy: WHY.amountOnReturn, resolution: 'UNDER_REVIEW' }))).toBeNull();
    expect(fixPlanOf(facts({ settlementStatus: 'SETTLED', courierOutcome: 'RETURNED', acceptedWhy: WHY.settled, resolution: 'ACCEPTED_COURIER' }))).toBeNull();
  });
  it.each([WHY.notSent, WHY.openRequest, WHY.heldElsewhere, WHY.zeroOnTheRoad, WHY.partialFirst, WHY.noOrder, WHY.approved, null])('the refusal «%s» has no fix', (why) => {
    expect(fixPlanOf(facts({ shippingStatus: 'SHIPPED', acceptedWhy: why }))).toBeNull();
  });
  it('the sentence that names the case must be the matrix’s own (a reworded refusal cannot silently switch the fix off)', () => {
    expect(WHY.amountOnReturn).toBeTruthy();
    expect(WHY.settled).toBeTruthy();
  });
});
