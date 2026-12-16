import { describe, expect, it, vi } from 'vitest';

/**
 * F-20 — «تراجع عن التسليم» AFTER THE DESK'S DELIVERY WAS ANNOUNCED: THE SAME AS AFTER THE ORDER WINDOW'S.
 *
 * The order window's delivery tells the apps and the ad platform, and its undo recalls neither — it says so, in «what stays». A desk
 * delivery told with the company's option on (`apps/desk-announce.ts`) is undone the same way: nothing is recalled, and the dialog says
 * it, naming only who was told. A desk delivery recorded with the option OFF says nothing about it, exactly as before.
 */

vi.mock('./db', () => ({ db: {}, default: {} }));

import { measureUndo, type UndoFacts } from './delivery-undo';
import { DOOR_MARK, UNDO_STAYS_AR } from './delivery-undo-words';

const facts = (announced?: string, shippingStatus = 'DELIVERED'): UndoFacts => ({
  order: {
    id: 'o1', orderNumber: 'ORD-1', merchantRef: null, trackingNumber: null, deliveryProviderId: 'p1', customerId: 'cu1', currency: 'JOD',
    courier: 'الباشا', shippingStatus, settlementStatus: 'PENDING_COLLECTION', status: 'SHIPPED', version: 3, hasCollectedAmount: false,
    items: [], hasReturnReceipt: false,
  },
  marks: [
    {
      id: 'm1', action: DOOR_MARK, previousStatus: null, newStatus: shippingStatus,
      metadata: JSON.stringify({ expectedCollection: 25, deliveredValue: 20, ...(announced ? { announced } : {}) }),
    },
  ],
  shippingLog: [],
  commission: [],
  shelf: { out: 2, back: 0 },
  customer: { deliveredOrders: 3, totalPurchaseValue: 90 },
  named: null,
});
const events = (f: UndoFacts) => measureUndo(f).stays.find((l) => l.key === 'EVENTS')?.text ?? null;

describe('the undo of a desk delivery says what its announcement left behind', () => {
  it('told to the apps and the ad platform: the window’s own sentence, last among what stays', () => {
    const m = measureUndo(facts('APPS_AND_CONVERSIONS'));
    expect(m.allowed).toBe(true);
    expect(m.stays.at(-1)).toEqual({ key: 'EVENTS', text: UNDO_STAYS_AR.events });
  });

  it('told to the apps only: the sentence names the apps and not the ad platform', () => {
    expect(events(facts('APPS'))).toBe(UNDO_STAYS_AR.eventsAppsOnly);
    expect(UNDO_STAYS_AR.eventsAppsOnly).not.toContain('الإعلانات');
  });

  it('GUARD — recorded with the option OFF (no word in the mark), or a word it does not know: nothing is said, as before', () => {
    expect(events(facts())).toBeNull();
    expect(events(facts('SOMETHING'))).toBeNull();
  });

  it('a partial delivery was never announced, whatever the mark says', () => {
    expect(events(facts('APPS_AND_CONVERSIONS', 'PARTIALLY_DELIVERED'))).toBeNull();
  });

  it('the press is the same press: the fingerprint does not depend on the announcement', () => {
    expect(measureUndo(facts('APPS')).fingerprint).toBe(measureUndo(facts()).fingerprint);
  });
});
