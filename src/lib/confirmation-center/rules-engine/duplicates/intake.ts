import type { Prisma } from '@prisma/client';
import { zonedParts } from '../../../business-calendar';
import type { db } from '../../../db';
import { flagRecentTwins } from '../../../recent-twin-order';
import { carryAlerts } from '../effects';
import { INTAKE_DOORS, type OrderFacts } from '../registry';
import { momentOf } from '../resolve';
import { readEngineNow } from '../storage';
import { carryOutDuplicatePlan } from './carry-out';
import { ALERT_ONLY_DOORS, decideDuplicates, isDuplicatesRule, windowHoursOf, type DuplicateDecision } from './decide';
import { OUT_OF_PLAY, windowStartOf, type OrderShape } from './shape';

type Client = Prisma.TransactionClient | typeof db;

/**
 * ═════════════════════════════════════════════════════════════════
 * THE ONE DUPLICATES FUNCTION — every door that takes an order calls `handleIntakeDuplicates` once, after the order is saved (P4).
 *
 *   «نفس الزبون» (the normalised phone: the customer row) + «نفس المنتج» + «نفس يوم المتجر» (or the owner's window) → the twins → the owner's rules «لما يدخل طلب» →
 *   a decision (a verdict, its plan, the alerts), told to the people and written on the new order's history.
 *
 * The seven doors: the landing page and the storefront (PUBLIC_ORDER) · the order form (MANUAL_FORM) · the AI intake · the systems door (API_V1) · Telegram · the abandoned
 * cart · the file import (alert only, on the order's own date: `ALERT_ONLY_DOORS`). The test `the-seven-doors-call-the-one-duplicates-function` names them all.
 *
 * What it does NOT do: it never throws, never refuses, never touches the order's lines or its price. The decision it writes is carried out by `carry-out.ts` (P7: the cancel, through `endOrder`,
 * with the readers of refusal statistics and ad attribution told not to count it — `duplicate-cancel.ts`). With no duplicates rule the only thing it does is the advisory flag the doors
 * have always written (`flagRecentTwins`).
 * ═════════════════════════════════════════════════════════════════
 */

export type IntakeDoor = (typeof INTAKE_DOORS)[number];

/** The history row of a decision: ids and numbers of ORDERS only — never a name, a phone or an address. */
export const DECISION_ACTION = 'DUPLICATE_DECISION';

/** Candidates are read with a ceiling: a customer ringing the shop a hundred times needs the first of them, not a hundred rows. */
const MAX_CANDIDATES = 50;

export const ORDER_SELECT = {
  id: true, companyId: true, orderNumber: true, createdAt: true, confirmationStatus: true, shippingStatus: true, claimedById: true, nextFollowUpAt: true,
  quantity: true, productId: true, totalAmount: true, offerId: true, deliveryAddress: true, replacesOrderId: true,
  source: true, regionId: true, currency: true, storeId: true, customerId: true,
  customer: { select: { fullName: true, address: true, duplicatesExemptAt: true } },
  items: { select: { productId: true, quantity: true, variantSummary: true } },
  country: { select: { timezone: true } },
} satisfies Prisma.OrderSelect;
type Row = Prisma.OrderGetPayload<{ select: typeof ORDER_SELECT }>;

export function shapeOfRow(r: Row): OrderShape {
  const lines = r.items.length > 0
    ? r.items.map((i) => ({ productId: i.productId, quantity: i.quantity, variant: i.variantSummary }))
    : [{ productId: r.productId, quantity: r.quantity, variant: null }];
  return {
    id: r.id, orderNumber: r.orderNumber, createdAtMs: r.createdAt.getTime(), confirmationStatus: r.confirmationStatus, shippingStatus: r.shippingStatus,
    claimedById: r.claimedById, followUpAtMs: r.nextFollowUpAt ? r.nextFollowUpAt.getTime() : null, lines, price: r.totalAmount, offerId: r.offerId,
    name: r.customer?.fullName ?? '', address: r.deliveryAddress ?? r.customer?.address ?? '',
  };
}

const day = (at: Date, timezone: string): string => {
  const p = zonedParts(at, timezone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
};

/** The facts of the order that came in, as the pull reads an order's (codes, counts, times). */
export function orderFactsOf(r: Row, timezone: string): OrderFacts {
  return {
    bucket: 'NEW', confirmationStatus: r.confirmationStatus, ageMinutes: 0, source: r.source, channelKind: null, productId: r.productId, offerId: r.offerId, cancelReason: null,
    regionId: r.regionId, attempts: 0, lastOutcome: null, promisedInMinutes: null, value: r.totalAmount, currency: r.currency, createdOn: day(r.createdAt, timezone), today: day(r.createdAt, timezone),
  };
}

/**
 * The orders of the same customer, for the same product, inside the window, that are still in play: not refused, not delivered or returned, not a replacement. A refused one is not a
 * duplicate (the customer asked again after a refusal); a delivered one is a repeat purchase, not a repeat order.
 */
export async function findTwinShapes(client: Client, neo: Row, from: Date): Promise<OrderShape[]> {
  const productIds = [...new Set([neo.productId, ...neo.items.map((i) => i.productId)])];
  const rows = await client.order.findMany({
    where: {
      companyId: neo.companyId,
      customerId: neo.customerId,
      id: { not: neo.id },
      createdAt: { gte: from, lte: neo.createdAt },
      confirmationStatus: { notIn: [...OUT_OF_PLAY.confirmation] },
      shippingStatus: { notIn: [...OUT_OF_PLAY.shipping] },
      replacesOrderId: null,
      OR: [{ productId: { in: productIds } }, { items: { some: { productId: { in: productIds } } } }],
    },
    orderBy: { createdAt: 'asc' },
    take: MAX_CANDIDATES,
    select: ORDER_SELECT,
  });
  return rows.map(shapeOfRow);
}

export interface IntakeDuplicatesAsk {
  door: IntakeDoor;
  companyId: string;
  orderId: string;
  userId?: string | null;
  /** What the advisory flag asks (`flagRecentTwins`): the live doors hand them over as they always did; the file import hands none (history — nobody is on the phone). */
  customerId?: string;
  productIds?: string[];
  at?: Date;
}

/** The people of the roles a rule names, for this store. */
async function peopleOf(client: Client, companyId: string, storeId: string, roleIds: readonly string[]): Promise<string[]> {
  if (roleIds.length === 0) return [];
  const rows = await client.confirmationJobRoleMember.findMany({ where: { companyId, jobRoleId: { in: [...roleIds] }, jobRole: { storeId, isActive: true } }, select: { userId: true } });
  return [...new Set(rows.map((r) => r.userId))];
}

/** Returns the decision (for the tests and the dry run's twin) or null. NEVER THROWS. */
export async function handleIntakeDuplicates(client: Client, ask: IntakeDuplicatesAsk): Promise<DuplicateDecision | null> {
  try {
    // The advisory flag every live door has always written — first, and from what the door already knows, so it is the same call as before whatever follows.
    if (!(ask.door in ALERT_ONLY_DOORS) && ask.customerId && ask.productIds && ask.at) {
      await flagRecentTwins(client, { companyId: ask.companyId, orderId: ask.orderId, customerId: ask.customerId, productIds: ask.productIds, at: ask.at, userId: ask.userId });
    }
    const order = await client.order.findFirst({ where: { id: ask.orderId, companyId: ask.companyId }, select: ORDER_SELECT });
    if (!order || order.replacesOrderId !== null) return null;
    if (!order.storeId) return null;
    // A wholesale customer (P7b): the owner marked him; the rule decides nothing about his orders — no twin, no verdict, no alert, no cancel.
    if (order.customer?.duplicatesExemptAt) return null;
    const read = await readEngineNow(client, ask.companyId, order.storeId, order.createdAt.getTime());
    const doc = read.unreadable ? null : read.inForce;
    if (!doc || !doc.enabled || !doc.rules.some(isDuplicatesRule)) return null;
    const timezone = order.country?.timezone ?? 'UTC';
    const moment = momentOf(order.createdAt, timezone);
    const facts = orderFactsOf(order, timezone);
    const hours = windowHoursOf(doc, { intake: { door: ask.door }, order: facts }, moment);
    const twins = await findTwinShapes(client, order, windowStartOf(order.createdAt, timezone, hours));
    if (twins.length === 0) return null;
    const roles = new Set<string>(doc.assignments.flatMap((a) => a.roleIds));
    const members = new Map<string, string[]>();
    for (const r of roles) members.set(r, await peopleOf(client, ask.companyId, order.storeId, [r]));
    const decision = decideDuplicates(doc, {
      door: ask.door, neo: shapeOfRow(order), twins, order: facts, moment, peopleOfRoles: (ids) => ids.flatMap((i) => members.get(i) ?? []),
    });
    if (!decision) return null;
    await carryAlerts(client, { companyId: ask.companyId, storeId: order.storeId, dayStart: windowStartOf(order.createdAt, timezone, null) }, decision.alerts);
    await client.orderActivity.create({
      data: {
        companyId: ask.companyId, orderId: order.id, userId: ask.userId ?? null, action: DECISION_ACTION,
        metadata: JSON.stringify({
          door: decision.door, verdict: decision.verdict, executable: decision.executable, ruleIds: decision.ruleIds, windowHours: hours, facts: decision.facts,
          twins: twins.map((t) => ({ id: t.id, orderNumber: t.orderNumber })), plan: decision.plan,
        }),
      },
    });
    // The decision is on record; now the plan is carried out (alert-only doors and plans with nothing to cancel do nothing here).
    await carryOutDuplicatePlan(client, { companyId: ask.companyId, storeId: order.storeId, decision });
    return decision;
  } catch (e) {
    // The order is saved; the decision is advice. Say that something went wrong, never what the customer typed.
    console.error('[orders] duplicates decision failed:', (e as Error)?.name || 'unknown');
    return null;
  }
}
