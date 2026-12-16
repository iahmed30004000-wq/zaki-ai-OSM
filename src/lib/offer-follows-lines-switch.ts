import type { Prisma } from '@prisma/client';
import { updateCompanySettings } from './company-settings';
import type { db } from './db';

type Client = Prisma.TransactionClient | typeof db;

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «تعديل السطور بيربط الطلب بالعرض الجديد (شامل التوصيل والهدية)» — WHERE THE SWITCH LIVES: `Company.settings.offerFollowsLines`.
 *
 * F-10 of the audit (A-007). An edit of an order's lines saves counts and prices only: the order keeps the offer it was taken on,
 * its «السعر شامل التوصيل», its gift total and its cost estimate. So a fee is added on top of an offer that includes delivery, or
 * not added to one that does not. The owner has not ruled on it yet (D-03), so the re-bind is an OPTION and OFF is today's door,
 * figure for figure.
 *
 * ON (D-03 «أ»): a lines save binds the order to the offer its new lines are sold on (`order-offer-rebind.ts`), re-derives
 * «شامل التوصيل» from that offer and the store's policy when the offer moved, and writes the order's gift total and cost estimate
 * the way an approved request already does. The gift of a product stays what the order held (the owner's rule of 21/10, P-01).
 *
 * The twin of `per-line-settlement-switch.ts`: no column and no migration, `{ enabled, enabledAt }` written under the company
 * row's lock (`updateCompanySettings`), cached for a few seconds per company in this process, a save replaces the cache.
 *
 * ── OFF UNLESS IT IS PLAINLY ON ──
 *
 * A missing key, a broken document, a stored value that is not a real `true` with a real date, and a read that FAILS are all
 * OFF. A switch that moves what a customer is charged must never turn itself on by an error.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const OFFER_FOLLOWS_LINES_KEY = 'offerFollowsLines';
export const OFFER_FOLLOWS_LINES_CACHE_MS = 10_000;

export interface OfferFollowsLinesSwitch {
  enabled: boolean;
  /** When it went on (the SERVER's clock); null while it is off. */
  enabledAt: Date | null;
}

export const OFFER_FOLLOWS_LINES_OFF: OfferFollowsLinesSwitch = { enabled: false, enabledAt: null };

interface Stored {
  enabled: boolean;
  enabledAt: string | null;
}

const cache = new Map<string, { value: OfferFollowsLinesSwitch; at: number }>();

/** A stored value as this build understands it — anything but a plain «on, since a valid date» is off. */
export function parseOfferFollowsLines(raw: unknown): OfferFollowsLinesSwitch {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (o.enabled !== true || typeof o.enabledAt !== 'string') return OFFER_FOLLOWS_LINES_OFF;
  const when = new Date(o.enabledAt);
  return Number.isNaN(when.getTime()) ? OFFER_FOLLOWS_LINES_OFF : { enabled: true, enabledAt: when };
}

/** The switch for this company — cached, and OFF on any failure (a missing table in a test's fake included). */
export async function offerFollowsLinesSwitch(
  client: Client,
  companyId: string,
  nowMs: number = Date.now()
): Promise<OfferFollowsLinesSwitch> {
  const hit = cache.get(companyId);
  if (hit && nowMs - hit.at < OFFER_FOLLOWS_LINES_CACHE_MS) return hit.value;
  let value: OfferFollowsLinesSwitch = OFFER_FOLLOWS_LINES_OFF;
  try {
    const company = await client.company.findUnique({ where: { id: companyId }, select: { settings: true } });
    const settings = typeof company?.settings === 'string' && company.settings ? JSON.parse(company.settings) : {};
    value = parseOfferFollowsLines(settings?.[OFFER_FOLLOWS_LINES_KEY]);
  } catch {
    value = OFFER_FOLLOWS_LINES_OFF;
  }
  cache.set(companyId, { value, at: nowMs });
  return value;
}

/** Does a lines save re-bind the order's offer for this company? The one question the edit door asks. */
export async function offerFollowsLinesOn(client: Client, companyId: string): Promise<boolean> {
  return (await offerFollowsLinesSwitch(client, companyId)).enabled;
}

/** Forget what was read — a save does it, and so may a test. */
export function forgetOfferFollowsLines(companyId?: string): void {
  if (companyId) cache.delete(companyId);
  else cache.clear();
}

/** Turn it on or off. Turning it on while it is on keeps the first moment; off clears it. */
export async function saveOfferFollowsLines(
  companyId: string,
  enabled: boolean,
  now: Date = new Date()
): Promise<OfferFollowsLinesSwitch> {
  const stored = await updateCompanySettings<Stored>(companyId, OFFER_FOLLOWS_LINES_KEY, (current) => {
    const was = parseOfferFollowsLines(current);
    if (!enabled) return { enabled: false, enabledAt: null };
    return { enabled: true, enabledAt: (was.enabled && was.enabledAt ? was.enabledAt : now).toISOString() };
  });
  const value = parseOfferFollowsLines(stored);
  cache.set(companyId, { value, at: Date.now() });
  return value;
}
