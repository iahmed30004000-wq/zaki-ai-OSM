import { zonedParts, zonedTimeToInstant } from '../../../business-calendar';
import { CONFIRMATION_REFUSED, DELIVERED_SHIPPING, RETURNED_SHIPPING } from '../../../order-state';
import type { TwinFacts } from '../registry';

/**
 * ═════════════════════════════════════════════════════════════════
 * THE SHAPE OF AN ORDER FOR THE DUPLICATES RULE (P4). Pure: no clock, no database. The caller (the one door function, or yesterday's dry run) reads the order and its lines and hands
 * them over as an `OrderShape`; this file turns the new order and its twins into the CODES a rule may ask about (`situationOf` → `TwinFacts`). The name and the address are in the shape
 * ONLY to be compared with each other here — what leaves is `SAME` / `DIFFERENT`, never the text.
 * ═════════════════════════════════════════════════════════════════
 */

export interface ShapeLine {
  productId: string;
  quantity: number;
  /** What the line says about its pieces (size, colour…), as the order recorded it; null = nothing chosen. */
  variant: string | null;
}

export interface OrderShape {
  id: string;
  orderNumber: string;
  createdAtMs: number;
  confirmationStatus: string;
  shippingStatus: string;
  claimedById: string | null;
  /** A promised call-back, when there is one. */
  followUpAtMs: number | null;
  lines: ShapeLine[];
  price: number;
  offerId: string | null;
  name: string;
  address: string;
}

/**
 * What is NOT a twin: an order a person refused (the customer asked again after a refusal), one already delivered or returned (a repeat purchase, not a repeat order), one cancelled or
 * failed at the door. The database finder and the dry run both read these lists, so «in play» is one definition.
 */
export const OUT_OF_PLAY = { confirmation: [...CONFIRMATION_REFUSED], shipping: [...DELIVERED_SHIPPING, ...RETURNED_SHIPPING, 'CANCELLED', 'FAILED_DELIVERY'] } as const;
export const inPlay = (o: Pick<OrderShape, 'confirmationStatus' | 'shippingStatus'>): boolean =>
  !(OUT_OF_PLAY.confirmation as readonly string[]).includes(o.confirmationStatus) && !(OUT_OF_PLAY.shipping as readonly string[]).includes(o.shippingStatus);

/** Where the twins are looked for from: `hours` before the order, or the start of the order's own store-day. */
export function windowStartOf(at: Date, timezone: string, hours: number | null): Date {
  if (hours !== null) return new Date(at.getTime() - hours * 3_600_000);
  const p = zonedParts(at, timezone);
  return zonedTimeToInstant(timezone, p.year, p.month, p.day, 0, 0);
}

export const STAGES = ['OPEN', 'CONFIRMED', 'SHIPPED'] as const;
export type Stage = (typeof STAGES)[number];

/** On the road: handed to the courier and not yet delivered, returned or failed (those are not twins at all — the finder leaves them out). */
const ON_THE_ROAD = new Set(['SHIPPED', 'OUT_FOR_DELIVERY']);

export const stageOf = (o: Pick<OrderShape, 'confirmationStatus' | 'shippingStatus'>): Stage =>
  ON_THE_ROAD.has(o.shippingStatus) ? 'SHIPPED' : o.confirmationStatus === 'CONFIRMED' ? 'CONFIRMED' : 'OPEN';

export const units = (o: Pick<OrderShape, 'lines'>): number => o.lines.reduce((n, l) => n + l.quantity, 0);

/** Oldest first, the id breaking a tie — the one order of «the first» used everywhere, so the answer never depends on the order the rows came back in. */
export const byAge = (a: OrderShape, b: OrderShape): number => a.createdAtMs - b.createdAtMs || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export type Containment = 'SAME' | 'NEW_INSIDE' | 'NEW_CONTAINS' | 'PARTIAL';

const productsOf = (lines: readonly ShapeLine[]): Set<string> => new Set(lines.map((l) => l.productId));
const within = (inner: Set<string>, outer: Set<string>): boolean => [...inner].every((p) => outer.has(p));

/** One order's products against another's: the same set, one fully inside the other, or only some in common. The units are the `quantity` fact's business, not this one's. */
export function containment(neo: Pick<OrderShape, 'lines'>, twin: Pick<OrderShape, 'lines'>): Containment {
  const a = productsOf(neo.lines);
  const b = productsOf(twin.lines);
  const inside = within(a, b);
  const contains = within(b, a);
  return inside && contains ? 'SAME' : inside ? 'NEW_INSIDE' : contains ? 'NEW_CONTAINS' : 'PARTIAL';
}

const words = (s: string): Set<string> => new Set(s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 1));
/** Two non-empty texts that share no word at all: «clearly different». Empty on either side is no evidence. */
const clearlyDifferent = (a: string, b: string): boolean => {
  const x = words(a);
  const y = words(b);
  return x.size > 0 && y.size > 0 && ![...x].some((w) => y.has(w));
};

const sameVariant = (neo: OrderShape, twin: OrderShape): boolean => {
  const of = (o: OrderShape) => new Map(o.lines.map((l) => [l.productId, (l.variant ?? '').trim()]));
  const a = of(neo);
  const b = of(twin);
  return [...a].every(([p, v]) => !b.has(p) || b.get(p) === v);
};

/** The twins at the furthest stage, oldest first: the order the rule's «compared with» facts are read against. */
export function referenceOf(twins: readonly OrderShape[]): OrderShape[] {
  const far = Math.max(...twins.map((t) => STAGES.indexOf(stageOf(t))));
  return twins.filter((t) => STAGES.indexOf(stageOf(t)) === far).sort(byAge);
}

/** The codes of this situation, or null when the order has no twin. */
export function situationOf(neo: OrderShape, twins: readonly OrderShape[]): TwinFacts | null {
  if (twins.length === 0) return null;
  const reference = referenceOf(twins);
  const primary = reference[0];
  const oldest = [...twins].sort(byAge)[0];
  const biggest = Math.max(...reference.map(units));
  return {
    stage: stageOf(primary),
    inHand: twins.some((t) => stageOf(t) === 'OPEN' && t.claimedById !== null) ? 'YES' : 'NO',
    quantity: units(neo) > biggest ? 'NEW_LARGER' : 'NEW_NOT_LARGER',
    variant: twins.every((t) => sameVariant(neo, t)) ? 'SAME' : 'DIFFERENT',
    offer: units(neo) === units(oldest) && (neo.price !== oldest.price || neo.offerId !== oldest.offerId) ? 'DIFFERENT' : 'SAME',
    lines: containment(neo, primary),
    identity: twins.some((t) => clearlyDifferent(neo.name, t.name) || clearlyDifferent(neo.address, t.address)) ? 'DIFFERENT' : 'SAME',
    count: twins.length,
  };
}
