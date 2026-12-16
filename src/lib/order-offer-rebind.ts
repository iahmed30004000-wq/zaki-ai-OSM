import { offerBoundToLine, type LiveOfferTerms } from './offer-line-price';
import { offersSayDeliveryIncluded } from './offer-delivery';
import type { LineAuditEntry } from './order-line-apply';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * AFTER AN EDIT OF THE LINES, WHICH OFFER IS THE ORDER SOLD ON? (F-10 · A-007 · D-03 «أ»)
 *
 * Read only when the company has turned on «تعديل السطور بيربط الطلب بالعرض الجديد» (`offer-follows-lines-switch.ts`). Off, the
 * edit door never calls any of this, and every figure it writes is the one it wrote before.
 *
 * PURE: no database, no clock. The door reads the live offers, the stored lines and the store's policy, and asks these.
 *
 *   · WHICH OFFER A LINE IS SOLD ON is read from its FIGURE, the way the order window already reads it (`offerBoundToLine`): a
 *     whole number of a live offer's bundles at that offer's price (before or after its own reduction). The screen sends no offer
 *     id (the door's item schema has none — `the-offer-the-line-carried.test.ts`): what the picker chose reaches the door as its
 *     count and its price, and those name the offer. Two offers that fit one figure are told apart by the order's own offer, as
 *     the window does. A price typed over an offer, or a count that leaves the bundle, is bound to NOTHING, and the order's offer
 *     is cleared. The gift is not part of the match:
 *     since 2026-12-07 an offer hands over pieces and gives none (`foldOfferGift`), and a product's gift stays what the order held.
 *   · THE ORDER'S OWN OFFER is carried by the line it was sold on while that line is unchanged — even when the offer has ended
 *     or was paused since, and no live figure can name it any more (`planRebind`).
 *   · The offer MOVES only when a line's offer really changes. Then the order's offer is the first line's, as the create door
 *     names it (`offerId || items.find(l => l.offerId)`), and «شامل التوصيل» is derived again by the rule of a manual order with
 *     no box of its own: an offer that says yes makes it yes, anything else is the store's policy (`promiseAfter`). An edit that
 *     keeps the offer keeps the promise — including one a person ticked by hand on the form.
 *   · Nothing moves at all unless the GOODS moved (a product, a count or a line's figure): a save of the notes alone, through the
 *     same card, binds nothing again.
 *
 * THE GIFT (P-01, unanswered): the owner's rule of 21/10 stands — the product's gift stays, summed once onto its first line
 * (`carryGiftsByProduct`, the rule the lines save has always applied). What ON adds is that the order's own gift total follows
 * its lines, as an approved request already makes it.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** Said when the live offers cannot be read while the switch is on: which offer the order is sold on cannot be told, so nothing is saved. */
export const OFFERS_UNREAD_AR = 'ما قدرنا نقرا العروض هلّق، فما منعرف الطلب على أي عرض بيصير — ما انحفظ شي. جرّب كمان شوي.';

/** A live offer as the re-bind reads it: the matcher's terms and its delivery promise. */
export interface RebindOffer extends LiveOfferTerms {
  deliveryIncluded: boolean;
}

/** A line as the re-bind reads it: its goods and its total BEFORE the order's discount. */
export interface RebindLine {
  productId: string;
  quantity: number;
  total: number;
}

/** Half a minor unit: two figures within it are the same figure at this currency's precision. */
const near = (a: number, b: number, minorUnit: number): boolean =>
  Math.abs(a - b) <= 0.5 / 10 ** Math.max(0, minorUnit) + 1e-9;

/** Did the goods move? Another product, count or figure on any line, or another number of lines. */
export function goodsMoved(stored: readonly RebindLine[], next: readonly RebindLine[], minorUnit: number): boolean {
  if (stored.length !== next.length) return true;
  return next.some((l, i) => {
    const was = stored[i];
    return !was || was.productId !== l.productId || was.quantity !== l.quantity || !near(was.total, l.total, minorUnit);
  });
}

/** The live offer each line is sold on, by its figure; null for a line that fits none. */
export function offersOfLines(
  lines: readonly RebindLine[],
  offersByProduct: ReadonlyMap<string, readonly RebindOffer[]>,
  minorUnit: number,
  preferId: string | null
): Array<RebindOffer | null> {
  return lines.map((l) => {
    const bound = offerBoundToLine(
      { quantity: l.quantity, freeQuantity: 0, total: l.total },
      offersByProduct.get(l.productId) ?? [],
      minorUnit,
      preferId
    );
    return bound ? (bound.offer as RebindOffer) : null;
  });
}

/** An offer a line is read as sold on: its id and its delivery promise. */
type Bound = { id: string; deliveryIncluded: boolean } | null;

const sortedIds = (bound: ReadonlyArray<Bound>): string =>
  bound
    .map((o) => o?.id ?? '')
    .sort()
    .join('|');

/** Two lines are the same line when the product, the count and the figure (to half a minor unit) are the same. */
const sameLine = (a: RebindLine | undefined, b: RebindLine, minorUnit: number): boolean =>
  !!a && a.productId === b.productId && a.quantity === b.quantity && near(a.total, b.total, minorUnit);

/**
 * THE ORDER'S OWN OFFER, AS THE ORDER HOLDS IT — read from its row, live or not: an offer that ended or was paused since the order
 * was taken is no longer among the live ones, so no figure can name it, and yet the order IS sold on it.
 */
export interface RebindOrderOffer {
  id: string;
  productId: string;
  deliveryIncluded: boolean;
}

export interface RebindPlan {
  /** The goods moved: without it nothing below is written. */
  goodsMoved: boolean;
  /** A line's offer really changed: the order's offer and «شامل التوصيل» are derived again. */
  offerMoved: boolean;
  /** The order's offer after the edit: the first line's offer when the offer moved, the order's own otherwise. */
  offerId: string | null;
  /** What the new lines' offers say about delivery (`offersSayDeliveryIncluded`): yes, no, or nothing. */
  offersSay: boolean | undefined;
  /** The offer of each new line, for the record. */
  lineOffers: Array<string | null>;
}

/**
 * WHICH OFFER EACH LINE IS SOLD ON, BEFORE AND AFTER — and whether one really changed.
 *
 *   · A stored line is bound to the live offer its figure fits. The order's OWN offer, when no stored line's figure names it
 *     (it ended, it was paused, the line was typed over it), is CARRIED by the first stored line of its product that no live
 *     offer explains — the line it was sold on.
 *   · A new line that is the stored line at its place, unchanged, keeps what that line was bound to (the carried offer
 *     included); any other new line is bound by its figure to a live offer, or to none.
 *   · The offer MOVED only when the lines' offers are not the ones they were. Then the order's offer is the first new line's,
 *     as the create door names it; otherwise it stays the order's own, whatever else the edit touched.
 */
export function planRebind(input: {
  stored: readonly RebindLine[];
  next: readonly RebindLine[];
  offersByProduct: ReadonlyMap<string, readonly RebindOffer[]>;
  minorUnit: number;
  /** `Order.offerId` as it is now. */
  orderOfferId: string | null;
  /** That offer's row, live or not (null: no offer, or it cannot be read). */
  orderOffer?: RebindOrderOffer | null;
}): RebindPlan {
  const mu = input.minorUnit;
  const orderOfferId = input.orderOfferId ?? null;
  const moved = goodsMoved(input.stored, input.next, mu);
  const before: Bound[] = offersOfLines(input.stored, input.offersByProduct, mu, orderOfferId);
  const own = input.orderOffer && input.orderOffer.id === orderOfferId ? input.orderOffer : null;
  if (own && !before.some((o) => o?.id === own.id)) {
    const carrier = input.stored.findIndex((l, i) => before[i] === null && l.productId === own.productId);
    if (carrier >= 0) before[carrier] = { id: own.id, deliveryIncluded: own.deliveryIncluded };
  }
  const live: Bound[] = offersOfLines(input.next, input.offersByProduct, mu, orderOfferId);
  const after: Bound[] = input.next.map((l, j) => (sameLine(input.stored[j], l, mu) ? before[j] : live[j]));
  const offerMoved = moved && sortedIds(before) !== sortedIds(after);
  return {
    goodsMoved: moved,
    offerMoved,
    offerId: offerMoved ? (after.find((o) => o !== null)?.id ?? null) : orderOfferId,
    offersSay: offersSayDeliveryIncluded(after.map((o) => (o ? o.deliveryIncluded : undefined))),
    lineOffers: after.map((o) => o?.id ?? null),
  };
}

/**
 * «شامل التوصيل» AFTER THE EDIT — the rule of a manual order with no box of its own (`priceIncludesDeliveryFor`): an offer that
 * says yes makes it yes, anything else is the store's policy. Asked only when the offer MOVED; otherwise the order keeps its own.
 */
export function promiseAfter(plan: Pick<RebindPlan, 'offerMoved' | 'offersSay'>, storeIncludes: boolean, includesNow: boolean): boolean {
  if (!plan.offerMoved) return includesNow;
  return plan.offersSay === true ? true : storeIncludes;
}

/**
 * THE GIFT SURVIVES THE EDIT — ONE PRODUCT, ONE GIFT (the owner, 21/10; the lines save's own rule, moved here unchanged so the
 * re-bind can read it before the write).
 *
 * What the stored lines held is summed per product, and the sum goes once, to the product's first line in the set that was sent;
 * its other lines, and a product that was not on the order, start at none.
 */
export function carryGiftsByProduct(
  stored: ReadonlyArray<{ productId: string; freeQuantity: number }>,
  next: ReadonlyArray<{ productId: string }>
): number[] {
  const giftByProduct = new Map<string, number>();
  for (const it of stored) {
    giftByProduct.set(it.productId, (giftByProduct.get(it.productId) ?? 0) + it.freeQuantity);
  }
  return next.map((line) => {
    const gift = giftByProduct.get(line.productId) ?? 0;
    giftByProduct.delete(line.productId);
    return gift;
  });
}

/**
 * WHAT MOVED, PRODUCT BY PRODUCT — the entries `costAfterEdit` reads, for a direct save whose lines carry no ids to pair.
 *
 * A direct save replaces the set, so a line cannot be matched to the line it was. Per product it can: the units (paid and gift)
 * each product had and has. A product that left takes its units off at the order's own average, a new one puts its units on at
 * today's figure — the cost rule itself is `costAfterEdit`'s, unchanged. Only products whose units or figure moved are listed.
 */
export function unitsMovedByProduct(
  stored: ReadonlyArray<{ productId: string; quantity: number; freeQuantity: number; total: number }>,
  next: ReadonlyArray<{ productId: string; quantity: number; freeQuantity: number; total: number }>
): LineAuditEntry[] {
  const sum = (rows: typeof stored) => {
    const out = new Map<string, { qty: number; gift: number; total: number }>();
    for (const r of rows) {
      const was = out.get(r.productId) ?? { qty: 0, gift: 0, total: 0 };
      out.set(r.productId, { qty: was.qty + r.quantity, gift: was.gift + r.freeQuantity, total: was.total + r.total });
    }
    return out;
  };
  const before = sum(stored);
  const after = sum(next);
  const ids = [...new Set([...before.keys(), ...after.keys()])];
  const entries: LineAuditEntry[] = [];
  for (const productId of ids) {
    const b = before.get(productId) ?? { qty: 0, gift: 0, total: 0 };
    const a = after.get(productId) ?? { qty: 0, gift: 0, total: 0 };
    if (b.qty === a.qty && b.gift === a.gift && b.total === a.total) continue;
    entries.push({
      productId,
      qtyBefore: b.qty,
      qtyAfter: a.qty,
      totalBefore: b.total,
      totalAfter: a.total,
      giftBefore: b.gift,
      giftAfter: a.gift,
    });
  }
  return entries;
}
