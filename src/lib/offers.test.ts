import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

vi.mock('./db', () => ({ db: {} }));

import {
  foldOfferBody,
  offerInputSchema,
  offerPatchSchema,
  clearOtherDefaults,
  liveOfferWhere,
  toOfferView,
} from './offers';
import { computeCod } from './money';
import { zodMessage } from './zod-message';

/**
 * Offers used to exist twice: on the product and again on every landing page.
 * Merging them into one place removes the drift, but it puts every price a
 * customer sees behind this one schema — so the ways it can be wrong are all
 * ways of charging the wrong amount.
 */

describe('what an offer may say', () => {
  it('accepts a bundle whose wording says «gift»: it is just its pieces', () => {
    const parsed = offerInputSchema.parse({
      name: 'ثلاث قطع + واحدة هدية',
      quantity: 3,
      sellingPrice: 150,
      compareAtPrice: 240,
    });
    expect(parsed.quantity).toBe(3);
    // 7/12: the gift is wording — an offer of «2 + 1» is three pieces, freeQuantity 0 (the schema has no such field)
    expect('freeQuantity' in parsed).toBe(false);
    expect(parsed.deliveryIncluded).toBe(true);
  });

  it('a caller that still sends a free field has it folded into the pieces, never lost', () => {
    // 7/12: the gift is wording — an offer of «2 + 1» is three pieces, freeQuantity 0
    const body = foldOfferBody({ name: 'قطعتين + قطعة هدية', quantity: 2, freeQuantity: 1, sellingPrice: 150 });
    const parsed = offerInputSchema.parse(body);
    expect(parsed.quantity).toBe(3);
    expect('freeQuantity' in parsed).toBe(false);
  });

  it('refuses an offer of nothing', () => {
    expect(offerInputSchema.safeParse({ name: 'x', quantity: 0, sellingPrice: 10 }).success).toBe(false);
  });

  it('refuses a nameless offer, which a customer cannot tell apart', () => {
    expect(offerInputSchema.safeParse({ name: '', quantity: 1, sellingPrice: 10 }).success).toBe(false);
  });

  it('refuses a negative price rather than paying the customer', () => {
    expect(offerInputSchema.safeParse({ name: 'x', quantity: 1, sellingPrice: -5 }).success).toBe(false);
  });

  it('reads numbers that arrive as strings from a form', () => {
    const parsed = offerInputSchema.parse({ name: 'x', quantity: '2', sellingPrice: '35.5' });
    expect(parsed.quantity).toBe(2);
    expect(parsed.sellingPrice).toBe(35.5);
  });

  it('defaults a plain offer to one unit, active', () => {
    const parsed = offerInputSchema.parse({ name: 'قطعة', sellingPrice: 20 });
    // 7/12: the gift is wording — an offer of «2 + 1» is three pieces, freeQuantity 0 (there is no free field at all)
    expect(parsed).toMatchObject({ quantity: 1, discount: 0, status: 'ACTIVE' });
    expect('freeQuantity' in parsed).toBe(false);
  });
});

describe('the view a customer is shown', () => {
  // The dinar, three places — the currency the charged price is rounded with.
  const JOD = 3;
  const base = {
    id: 'o1', name: 'قطعتان', quantity: 2, freeQuantity: 0,
    sellingPrice: 108, compareAtPrice: 120, isDefault: true,
  };

  it('shows the bundle total as the price, never a unit price', () => {
    expect(toOfferView(base, JOD).price).toBe(108);
  });

  /**
   * THE RULE THAT CHANGED. A typed «was» price used to be shown as typed —
   * and the offers screen filled it in from `basePrice × (quantity + free)`,
   * so the saving a customer read was arithmetic about a price the shop had
   * never charged. Evidence now, or nothing.
   */
  it('shows nothing when no delivered order supports it', () => {
    expect(toOfferView(base, JOD).compareAtPrice).toBeNull();
    expect(toOfferView(base, JOD, undefined).compareAtPrice).toBeNull();
  });

  it('shows the evidenced price when orders support it', () => {
    expect(toOfferView(base, JOD, 120).compareAtPrice).toBe(120);
  });

  /** The seller's number is a ceiling. It may be lower; it may never be higher. */
  it('never shows more of a saving than the orders prove', () => {
    expect(toOfferView({ ...base, compareAtPrice: 200 }, JOD, 120).compareAtPrice).toBe(120);
  });

  it('honours a claim below the evidence', () => {
    expect(toOfferView({ ...base, compareAtPrice: 115 }, JOD, 120).compareAtPrice).toBe(115);
  });

  it('hides a "was" price that is not above the price', () => {
    // 108 was 108 is not a saving; it is a lie with extra steps.
    expect(toOfferView({ ...base, compareAtPrice: 108 }, JOD, 108).compareAtPrice).toBeNull();
    expect(toOfferView({ ...base, compareAtPrice: 90 }, JOD, 90).compareAtPrice).toBeNull();
  });

  /** A claim with no number at all still shows the evidence. */
  it('needs no claim to show what really happened', () => {
    expect(toOfferView({ ...base, compareAtPrice: null }, JOD, 120).compareAtPrice).toBe(120);
  });

  /*
   * WHAT THE CUSTOMER IS CHARGED, AND WHAT IT WAS BEFORE ITS OWN REDUCTION.
   *
   * Measured on the live app before any of this was written: the landing
   * page printed «25 JOD · 12.50 / قطعة» for a bundle the cart quote priced
   * at 22, and printed the identical 25 for the plain two-piece bundle
   * beside it. Two cards a customer cannot tell apart, three dinars apart
   * at the door — and the one whose own NAME says «بحسم ٣» was the cheap one.
   *
   * `price` is the charged figure now, which is what this file's own doc
   * and `struckThroughPrice`'s own argument have always said it was.
   */
  const discounted = { ...base, sellingPrice: 25, compareAtPrice: null, quantity: 2, discount: 3 };

  it('charges the bundle less its own reduction, and says what it was', () => {
    const v = toOfferView(discounted, JOD);
    expect(v.price).toBe(22);
    expect(v.listPrice).toBe(25);
  });

  it('and a bundle with no reduction has nothing to strike through', () => {
    const v = toOfferView({ ...discounted, discount: 0 }, JOD);
    expect(v.price).toBe(25);
    expect(v.listPrice).toBeNull();
    // Absent is the same as none — a caller that has not selected the column.
    expect(toOfferView({ ...base }, JOD).listPrice).toBeNull();
  });

  it('rounds the charge by the order’s own currency, not a global rule', () => {
    // 2.4 off 25 is 22.6 where the dinar has three places and 23 where the
    // lira has none. A file doing its own subtraction would answer 22.6 twice.
    expect(toOfferView({ ...discounted, discount: 2.4 }, JOD).price).toBe(22.6);
    expect(toOfferView({ ...discounted, discount: 2.4 }, 0).price).toBe(23);
  });

  it('rounds the REDUCTION before subtracting it, which is not the same answer', () => {
    /*
     * THE TEST THAT MADE A SOURCE GUARD UNNECESSARY.
     *
     * Replacing `allocateDiscount` with a hand-written
     * `Math.max(0, Math.min(discount, price))` left every other number in
     * this file unchanged — measured — so «the shared rule is used» was
     * pinned only by its own name appearing in the source. A name is not a
     * behaviour.
     *
     * The two differ wherever the reduction itself lands on a half: the
     * shared rule rounds the DISCOUNT by the currency and then subtracts,
     * the hand version subtracts and rounds once. In a whole-unit currency
     * a reduction of 2.5 off 25 is 22 the first way and 23 the second, and
     * 0.5 off 25 is 24 against 25 — a reduction that disappears entirely.
     */
    expect(toOfferView({ ...discounted, discount: 2.5 }, 0).price).toBe(22);
    expect(toOfferView({ ...discounted, discount: 1.5 }, 0).price).toBe(23);
    // The one that matters most: a small reduction must not round away to
    // nothing while the card still strikes a price through.
    expect(toOfferView({ ...discounted, discount: 0.5 }, 0).price).toBe(24);
  });

  it('never lets a reduction invert a price', () => {
    // `57eb1d6` refuses this at the door; the clamp is the second net.
    expect(toOfferView({ ...discounted, discount: 30 }, JOD).price).toBe(0);
    expect(toOfferView({ ...discounted, discount: 30 }, JOD).price).toBeGreaterThanOrEqual(0);
  });

  it('measures an evidenced «was» against what is CHARGED, not what is listed', () => {
    /*
     * 24 delivered before, 22 charged now: a true saving, and it used to be
     * hidden — `struckThroughPrice` compared it against the pre-discount 25
     * and 24 is not above that. The customer pays 22.
     */
    const v = toOfferView({ ...discounted, compareAtPrice: 24 }, JOD, 24);
    expect(v.price).toBe(22);
    expect(v.compareAtPrice).toBe(24);
  });

  it('carries the ending, so the countdown has one source', () => {
    const ends = new Date('2026-10-01T00:00:00.000Z');
    expect(toOfferView({ ...base, endsAt: ends }, JOD).endsAt).toBe(ends);
    expect(toOfferView(base, JOD).endsAt).toBeNull();
  });
});

describe('what «on sale right now» means', () => {
  const now = new Date('2026-09-30T12:00:00.000Z');

  /**
   * ONE PREDICATE. Three reads used to spell `status: 'ACTIVE'` themselves —
   * this one and the two in storefront.ts — so adding an ending would have
   * been three edits, and the forgotten one would have gone on selling a
   * bundle that had finished.
   */
  it('is active, and either endless or not yet over', () => {
    expect(liveOfferWhere(now)).toEqual({
      status: 'ACTIVE',
      // AND NOT THE OFFER AFTER THE ORDER. «العرض بعد الطلب» is a live
      // bundle with a live price — it is simply not for sale AT THE DOOR,
      // and every caller of this predicate is a door: the storefront
      // grid's from-price, the product page's picker, and
      // `activeOffersFor`, which is what an order is priced from. See
      // `the-offer-after-the-order.test.ts` for why the exclusion lives
      // in the predicate rather than in its three callers.
      postOrderOffer: false,
      // AND NOT THE HIDDEN RESCUE BUNDLE (2026-12-04) — sold only when an order names it.
      hidden: false,
      OR: [{ endsAt: null }, { endsAt: { gt: now } }],
    });
  });

  it('asks the database, not the page', () => {
    // A finished offer must be unreachable by guessing its id, the same way
    // an inactive one is — so the rule is a `where`, never a filter after.
    expect(Object.keys(liveOfferWhere(now))).toEqual(['status', 'postOrderOffer', 'hidden', 'OR']);
  });
});

describe('an ending must be one', () => {
  const ok = { name: 'عرض', sellingPrice: 20 };

  it('accepts no ending at all', () => {
    expect(offerInputSchema.parse(ok).endsAt).toBeUndefined();
  });

  it('accepts an ending', () => {
    const parsed = offerInputSchema.parse({ ...ok, endsAt: '2026-12-31T21:00:00.000Z' });
    expect(parsed.endsAt).toBeInstanceOf(Date);
  });

  it('refuses something that is not a moment', () => {
    expect(offerInputSchema.safeParse({ ...ok, endsAt: 'قريباً' }).success).toBe(false);
  });
});

describe('exactly one default per product', () => {
  const tx = { offer: { updateMany: vi.fn() } } as never;
  beforeEach(() => vi.clearAllMocks());

  it('clears the others when one is made default', async () => {
    await clearOtherDefaults(tx, { id: 'b', productId: 'p1', companyId: 'c1', isDefault: true });
    const args = (tx as any).offer.updateMany.mock.calls[0][0];
    expect(args.where).toMatchObject({ companyId: 'c1', productId: 'p1', isDefault: true });
    expect(args.where.id).toEqual({ not: 'b' });
    expect(args.data).toEqual({ isDefault: false });
  });

  it('touches nothing when the offer is not the default', async () => {
    await clearOtherDefaults(tx, { id: 'b', productId: 'p1', companyId: 'c1', isDefault: false });
    expect((tx as any).offer.updateMany).not.toHaveBeenCalled();
  });

  it('never clears defaults of another product', async () => {
    // Two defaults across products is correct; two within one product means
    // the landing page and the order screen quote different prices.
    await clearOtherDefaults(tx, { id: 'b', productId: 'p1', companyId: 'c1', isDefault: true });
    expect((tx as any).offer.updateMany.mock.calls[0][0].where.productId).toBe('p1');
  });
});

/**
 * ───────────────────────────────────────────────────────────────────────────
 * A DISCOUNT BIGGER THAN THE PRICE IT REDUCES.
 *
 * `discount` is ABSOLUTE money, and the ceiling on it was a million — never
 * the offer's own price. `sellingPrice: 25, discount: 30` was therefore a
 * storable row, and four doors read it four ways: three clamp it to the
 * subtotal and charge nothing, while AI intake's write path reads the
 * clamped 0 as «no price given» and charges the product's base price.
 *
 * These tests assert the REFUSAL, with the numbers. Deleting the
 * `superRefine` from offers.ts makes every one of them fail saying 25 and
 * 30 — none of them merely checks that a rule exists somewhere by name.
 * ───────────────────────────────────────────────────────────────────────────
 */
describe('a discount may not swallow the price it reduces', () => {
  const ok = { name: 'قطعتان', quantity: 2, sellingPrice: 25 };

  it('refuses 30 off a price of 25 — the row the four doors disagreed about', () => {
    expect(offerInputSchema.safeParse({ ...ok, discount: 30 }).success).toBe(false);
  });

  it('says what is wrong and what the limit is, in Arabic, naming both numbers', () => {
    const r = offerInputSchema.safeParse({ ...ok, discount: 30 });
    expect(r.success).toBe(false);
    if (r.success) return;
    const issue = r.error.issues[0];
    // The person reads «30», «25» and that the discount must be below it — a
    // message that said «قيمة غير صالحة» would leave them guessing which of
    // two numbers to change.
    expect(issue.message).toContain('30');
    expect(issue.message).toContain('25');
    expect(issue.message).toContain('الخصم');
    // On the discount field, so a form can point at the box that is wrong
    // rather than at the offer as a whole.
    expect(issue.path).toEqual(['discount']);
  });

  /**
   * AND THE SENTENCE THE PERSON ACTUALLY READS.
   *
   * The offers screen prints the route’s `error` string, which is
   * `zodMessage()` of this issue — so a message that translator swallows or
   * rewrites is a save button that does nothing with no explanation beside
   * it. This pins the sentence end to end, short of the browser.
   */
  it('reaches the screen through the route translator, numbers intact', () => {
    const r = offerInputSchema.safeParse({ ...ok, discount: 30 });
    expect(r.success).toBe(false);
    if (r.success) return;
    const sentence = zodMessage(r.error);
    expect(sentence).toContain('30');
    expect(sentence).toContain('25');
    expect(sentence).toContain('الخصم');
  });

  /**
   * THE CREATE DOOR EXTENDS THIS SCHEMA RATHER THAN USING IT AS IT IS.
   *
   * `POST /api/offers` parses `offerInputSchema.extend({ productId })`. A
   * refinement that did not survive that extension would leave the rule
   * passing here and absent at the only door that creates offers.
   */
  it('survives the create route’s own .extend({ productId })', () => {
    const atTheDoor = offerInputSchema.extend({ productId: z.string().min(10).max(64) });
    const row = { ...ok, productId: 'p-axxxxxxxxxx' };
    expect(atTheDoor.safeParse({ ...row, discount: 30 }).success).toBe(false);
    expect(atTheDoor.safeParse({ ...row, discount: 3 }).success).toBe(true);
  });

  it('refuses a discount that exactly equals the price — 25 off 25 is not a price', () => {
    expect(offerInputSchema.safeParse({ ...ok, discount: 25 }).success).toBe(false);
  });

  it('refuses it when the numbers arrive as strings from a form', () => {
    expect(offerInputSchema.safeParse({ ...ok, sellingPrice: '25', discount: '30' }).success).toBe(false);
  });

  it('accepts a real reduction — 3 off 25 still stores, and stores as 3', () => {
    const parsed = offerInputSchema.parse({ ...ok, discount: 3 });
    expect(parsed.discount).toBe(3);
    expect(parsed.sellingPrice).toBe(25);
  });

  it('accepts a reduction one minor unit under the price', () => {
    expect(offerInputSchema.parse({ ...ok, discount: 24.999 }).discount).toBe(24.999);
  });

  /**
   * NO DISCOUNT AT ALL IS NOT A DISCOUNT TOO BIG. A free bundle
   * (`sellingPrice: 0`) is a pricing decision somebody may make, and only a
   * POSITIVE discount is measured — otherwise this rule would quietly refuse
   * that while claiming to be about typos.
   */
  it('leaves an offer with no reduction alone, at any price', () => {
    expect(offerInputSchema.parse({ ...ok, discount: 0 }).discount).toBe(0);
    expect(offerInputSchema.parse(ok).discount).toBe(0);
    expect(offerInputSchema.safeParse({ ...ok, sellingPrice: 0 }).success).toBe(true);
  });

  it('still refuses a positive discount on a free bundle', () => {
    expect(offerInputSchema.safeParse({ ...ok, sellingPrice: 0, discount: 5 }).success).toBe(false);
  });

  /**
   * WHY IT IS REFUSED AT ALL, in the four doors' own arithmetic.
   *
   * `computeCod` is the one money function and the clamp lives inside it, in
   * `allocateDiscount`. The two expressions below are what the three
   * clamping doors and the AI-intake write path would each make of this one
   * row — 0 and 99 — which is the reason the row is refused rather than
   * reinterpreted. Three decimals, like the JOD store this was measured on.
   */
  it('is refused because no door can be right about it', () => {
    const clamped = computeCod({
      lines: [{ quantity: 1, unitPrice: 25 }],
      discount: 30,
      minorUnit: 3,
    }).cod;
    // Three doors: the discount is clamped to the subtotal, so nothing is due.
    expect(clamped).toBe(0);
    // The fourth: `p.finalPrice || product.basePrice` on that same 0.
    expect(clamped || 99).toBe(99);
    // So the row is never stored in the first place.
    expect(offerInputSchema.safeParse({ ...ok, discount: 30 }).success).toBe(false);
  });

  it('leaves money at the door for every reduction it does accept', () => {
    // The guarantee is `discount < sellingPrice`, so a basket of one bundle
    // always has something left to collect — in a three-decimal currency.
    // (In a currency with NO minor unit a discount within half a unit of the
    // price still rounds the amount due to 0; the schema cannot see that, and
    // it is reported as a finding rather than asserted here.)
    for (const [price, discount] of [[25, 24.999], [25, 3], [10, 9.5], [9, 0]]) {
      const o = offerInputSchema.parse({ name: 'x', sellingPrice: price, discount });
      const { cod } = computeCod({
        lines: [{ quantity: 1, unitPrice: o.sellingPrice }],
        discount: o.discount,
        minorUnit: 3,
      });
      expect(cod, `${price} less ${discount}`).toBeGreaterThan(0);
    }
  });
});

/**
 * THE EDIT DOOR, measured against the row being edited.
 *
 * `{ discount: 30 }` on its own says nothing about the price it has to stay
 * under, so the stored row supplies what the request leaves out. A rule that
 * read only the fields that were sent would shut the create door and leave
 * this one wide open — the same row, in by another door.
 */
describe('editing an offer obeys the same rule', () => {
  const stored = { sellingPrice: 25, discount: 3 };

  it('refuses a discount of 30 sent alone against a stored price of 25', () => {
    const r = offerPatchSchema(stored).safeParse({ discount: 30 });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0].message).toContain('25');
      expect(r.error.issues[0].path).toEqual(['discount']);
    }
  });

  /**
   * DROPPING THE PRICE UNDER A STORED DISCOUNT.
   *
   * `{ sellingPrice: 2 }` alone leaves the stored discount of 3 standing,
   * so the row it would land is 2 with a reduction of 3 — the exact thing
   * the rule exists to refuse, arriving from the other direction.
   *
   * This used to PASS, and the test that stood here recorded why: zod kept
   * each field's `.default()` through `.partial()`, so the omitted discount
   * arrived as 0, the route wrote that 0, and the row that landed had no
   * reduction left to measure. The default-wipe is fixed — see
   * `omittedMeansOmitted` in offers.ts — so the omitted discount is now
   * genuinely absent, the stored 3 is what the rule reads, and the edit is
   * refused.
   */
  it('refuses a price dropped under the discount the row already has', () => {
    const lowered = offerPatchSchema(stored).safeParse({ sellingPrice: 2 });
    expect(lowered.success).toBe(false);
    if (!lowered.success) {
      expect(lowered.error.issues[0].path).toEqual(['discount']);
      // The stored discount, not a default of 0, is the number in the message.
      expect(lowered.error.issues[0].message).toContain('3');
    }
    // And both numbers together — which is what the offers screen sends —
    // is refused when they disagree.
    expect(offerPatchSchema(stored).safeParse({ sellingPrice: 2, discount: 3 }).success).toBe(
      false
    );
    // Dropping the price AND the discount together is a legal edit.
    expect(offerPatchSchema(stored).safeParse({ sellingPrice: 2, discount: 1 }).success).toBe(
      true
    );
  });

  it('accepts a reduction below the stored price', () => {
    const r = offerPatchSchema(stored).safeParse({ discount: 5 });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.discount).toBe(5);
  });

  it('accepts both numbers changed together when they agree', () => {
    expect(offerPatchSchema(stored).safeParse({ sellingPrice: 40, discount: 30 }).success).toBe(true);
  });

  it('lets an unrelated edit through without resending the prices', () => {
    // Reordering, activating and choosing the default are the edits the
    // screen sends on their own; none may be blocked by a rule about money.
    expect(offerPatchSchema(stored).safeParse({ sortOrder: 2 }).success).toBe(true);
    expect(offerPatchSchema(stored).safeParse({ status: 'INACTIVE' }).success).toBe(true);
    expect(offerPatchSchema(stored).safeParse({ isDefault: true }).success).toBe(true);
  });

  it('demands nothing the editor did not send, and invents nothing either', () => {
    const r = offerPatchSchema(stored).safeParse({});
    expect(r.success).toBe(true);
    if (!r.success) return;
    // An empty edit is an empty edit. This used to parse to a whole default
    // row — `{ quantity: 1, freeQuantity: 0, discount: 0,
    // deliveryIncluded: true, isDefault: false, sortOrder: 0,
    // status: 'ACTIVE' }` — because `.partial()` keeps every `.default()`,
    // and the route wrote all of it.
    expect(r.data).toEqual({});
    expect(Object.keys(r.data)).toEqual([]);
  });

  /**
   * THE EDIT THE OFFERS SCREEN SENDS ON ITS OWN, AND WHAT IT MAY TOUCH.
   *
   * Dragging a bundle up the list is `PATCH { sortOrder: 1 }`. It used to
   * come back out of the schema as a whole row of defaults, and the route
   * wrote every one of them: «قطعتان بحسم ٣» — quantity 2, discount 3, the
   * preselected bundle — came back one piece, no discount, not the default
   * and forced ACTIVE. Measured, on the stored row below.
   */
  it('a reorder carries the new position and NOT a single other field', () => {
    const row = { sellingPrice: 25, discount: 3, quantity: 2, isDefault: true, sortOrder: 5 };
    const r = offerPatchSchema(row).safeParse({ sortOrder: 1 });
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data).toEqual({ sortOrder: 1 });
    // Static as well as measured: stripping the defaults must not have cost
    // the output its types, or the route would be writing `unknown` into
    // every column. This line does not compile if it did.
    const typed: { sortOrder?: number; quantity?: number; status?: 'ACTIVE' | 'INACTIVE' } = r.data;
    expect(typed.sortOrder).toBe(1);
    // Named one by one, because each is a column the route would have
    // written: the quantity, the discount, the preselection, the status.
    expect('quantity' in r.data).toBe(false);
    expect('discount' in r.data).toBe(false);
    expect('isDefault' in r.data).toBe(false);
    expect('status' in r.data).toBe(false);
    expect('freeQuantity' in r.data).toBe(false);
    expect('deliveryIncluded' in r.data).toBe(false);
  });

  /**
   * THE SAME GUARANTEE FOR A FIELD NOBODY HAS WRITTEN YET.
   *
   * The fix is not «these seven fields had their defaults removed», it is
   * «this schema cannot produce a value the caller did not send». So the
   * guard walks the schema's own shape rather than a list copied out of it:
   * add a field to `offerFields` tomorrow with a `.default()`, a
   * `.prefault()` or a `.catch()`, and this fails here instead of wiping a
   * seller's configuration in production.
   */
  it('no field of the patch schema — present or future — makes a value out of nothing', () => {
    const shape = offerPatchSchema(stored).shape;
    const fields = Object.keys(shape);
    // The shape really was read: every field of the create door is here.
    expect(fields.sort()).toEqual(
      [
        // 7/12: the gift is wording — an offer of «2 + 1» is three pieces, freeQuantity 0: no free field in the shape
        'compareAtPrice', 'deliveryIncluded', 'discount', 'endsAt', 'hidden',
        'isDefault', 'name', 'postOrderOffer', 'quantity', 'sellingPrice', 'sortOrder',
        'status',
      ].sort()
    );
    for (const field of fields) {
      const r = shape[field as keyof typeof shape].safeParse(undefined);
      // Reported as a triple so a failure names the offending field.
      expect([field, r.success, r.success ? r.data : 'refused']).toEqual([field, true, undefined]);
    }
  });

  /**
   * AND THE CREATE DOOR STILL FILLS A ROW IN.
   *
   * The defaults are right on POST — an unstated quantity on a new bundle
   * really is 1 — so stripping them for the edit door must not have
   * stripped them there. If this ever passes while the guards above pass,
   * the fix was applied to the wrong schema.
   */
  it('leaves the create door applying every default', () => {
    const created = offerInputSchema.parse({ name: 'قطعة', sellingPrice: 25 });
    expect(created).toEqual({
      name: 'قطعة',
      sellingPrice: 25,
      quantity: 1,
      discount: 0,
      deliveryIncluded: true,
      // «العرض بعد الطلب» — false on a new bundle, which is also what the
      // column says, so an unstated flag is an ordinary bundle on sale at
      // the door rather than one hidden until an order exists.
      postOrderOffer: false,
      // «عرض مخفي» (2026-12-04) — false on a new bundle, as the column says: an ordinary bundle on sale at the door.
      hidden: false,
      isDefault: false,
      sortOrder: 0,
      status: 'ACTIVE',
    });
  });
});
