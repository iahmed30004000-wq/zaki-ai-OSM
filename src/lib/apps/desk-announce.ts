import type { Prisma } from '@prisma/client';
import { db } from '../db';
import { updateCompanySettings } from '../company-settings';
import { queueConversionsMany } from '../conversions/emit';
import { emitAppEvents, listensTo, PAGES_ORDER_STATUS_EVENT, readEventInstalls, type AppEvent } from './events';
import {
  DESK_ANNOUNCE_KEY, DESK_ANNOUNCE_MODES, DESK_EVENT_FOR, deskMoveAnnounces, parseDeskAnnounce, type DeskAnnounceMode, type DeskMove,
} from './desk-announce-mode';

export { DESK_ANNOUNCE_MODES, deskMoveAnnounces, parseDeskAnnounce, type DeskAnnounceMode, type DeskMove };

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «تسليم ومرتجع المكاتب: مين بيسمع؟» — A DELIVERY OR A RETURN RECORDED AT THE OPS DESKS, ANNOUNCED (F-20, A-049, D-16).
 *
 * Until now only the order window's door (`/api/orders/[id]/shipping`) told the installed apps that a parcel was delivered or
 * came back, and queued the ad platform's «delivered» conversion. «استلم», «استلم المحدد», «رفض / ملغى», «استلام مرتجع»,
 * «استلام الكل» and the courier statement's own deliveries told nobody. The owner has not ruled yet (D-16 has three answers),
 * so it is an OPTION of the company with exactly those three answers — never a fixed behaviour:
 *
 *   OFF                    today, byte for byte: the desks announce nothing (the default, and what anything unreadable means)
 *   APPS                   the installed apps hear `order.delivered` / `order.returned` — no conversion for the ad platform
 *   APPS_AND_CONVERSIONS   the apps hear it AND the delivery's conversion is queued, exactly as the order window queues it
 *
 * Stored in `Company.settings.deskAnnouncements` (no column, no migration), under the row lock of `updateCompanySettings`.
 *
 * ── THE SAME ANNOUNCER, NOT A SECOND ONE ──
 *
 * Every desk hands its moves to `announceDeskMoves` AFTER its transaction committed, and that calls the very `emitAppEvent` and
 * `queueConversions` the order window calls, with the window's own fields: same envelope, same headers, the same six names, the
 * contract untouched. The rule of WHICH move is told is the window's too: DELIVERED → `order.delivered` (and the conversion),
 * RETURNED → `order.returned`, nothing for a partial delivery, and nothing when the status did not change (once per order).
 *
 * ── THE COST ──
 *
 * The option is read ONCE per request (or press of fifty parcels), and kept for a few seconds per company in this process like the
 * other settings switches (`per-line-settlement-switch.ts`): with it OFF a warm press reads nothing at all, and a save replaces the
 * cached answer at once. With it on, a desk that moved parcels reads the installed apps ONCE — when none listens and the option does
 * not also tell the ad platform, nothing per order is read or written («a store with no app installed queues nothing»). Otherwise the
 * whole press is announced in a handful of queries whatever its size: one read of the orders, then `emitAppEvents` (one insert, plus
 * one read and one insert for Zaki Pages) and `queueConversionsMany` (one read of the conversions, one of the orders, at most two
 * inserts) — the batch twins of `emitAppEvent` / `queueConversions`, writing the same rows byte for byte.
 * ═══════════════════════════════════════════════════════════════════════
 */

type Client = Pick<Prisma.TransactionClient, 'company'> | typeof db;

/** The same few seconds the other settings switches keep their answer. */
export const DESK_ANNOUNCE_CACHE_MS = 10_000;
const cache = new Map<string, { value: DeskAnnounceMode; at: number }>();

/** The company's answer — cached, and never throws: a missing key, a broken document or a failed read are all OFF. */
export async function deskAnnounceMode(client: Client, companyId: string, nowMs: number = Date.now()): Promise<DeskAnnounceMode> {
  const hit = cache.get(companyId);
  if (hit && nowMs - hit.at < DESK_ANNOUNCE_CACHE_MS) return hit.value;
  let value: DeskAnnounceMode = 'OFF';
  try {
    const company = await client.company.findUnique({ where: { id: companyId }, select: { settings: true } });
    const all: unknown = company?.settings ? JSON.parse(company.settings) : {};
    value = parseDeskAnnounce(all && typeof all === 'object' ? (all as Record<string, unknown>)[DESK_ANNOUNCE_KEY] : undefined);
  } catch {
    value = 'OFF';
  }
  cache.set(companyId, { value, at: nowMs });
  return value;
}

/** Forget what was read — a save does it, and so may a test. */
export function forgetDeskAnnounceMode(companyId?: string): void {
  if (companyId) cache.delete(companyId);
  else cache.clear();
}

/** Raised inside the save's lock when the STORED answer tells the ad platform and the person may not touch that. */
export class DeskAnnounceNeedsTracking extends Error {
  constructor() {
    super('DESK_ANNOUNCE_NEEDS_TRACKING');
  }
}

/**
 * Save the answer, and return what it was before (read under the same lock). The only writer. `mayTellAdPlatform` is whether the person
 * holds the tracking key: without it they can neither choose «التطبيقات ومنصة الإعلانات» nor move away from it — the stored answer is
 * read under the company row's lock, so two saves racing cannot slip past it. Refused: `DeskAnnounceNeedsTracking`, nothing written.
 */
export async function saveDeskAnnounceMode(
  companyId: string,
  mode: DeskAnnounceMode,
  mayTellAdPlatform = true
): Promise<{ before: DeskAnnounceMode; after: DeskAnnounceMode }> {
  if (!(DESK_ANNOUNCE_MODES as readonly string[]).includes(mode)) throw new Error(`not a desk announce mode: ${String(mode)}`);
  if (mode === 'APPS_AND_CONVERSIONS' && !mayTellAdPlatform) throw new DeskAnnounceNeedsTracking();
  let before: DeskAnnounceMode = 'OFF';
  const saved = await updateCompanySettings<{ mode: DeskAnnounceMode }>(companyId, DESK_ANNOUNCE_KEY, (current) => {
    before = parseDeskAnnounce(current);
    if (before === 'APPS_AND_CONVERSIONS' && before !== mode && !mayTellAdPlatform) throw new DeskAnnounceNeedsTracking();
    return { mode };
  });
  const after = parseDeskAnnounce(saved);
  cache.set(companyId, { value: after, at: Date.now() });
  return { before, after };
}

/**
 * Tell the installed apps (and, with APPS_AND_CONVERSIONS, queue the conversions) for what the desks moved. Called AFTER the
 * desk's transaction committed. Never throws: an announcement cannot undo what was recorded.
 */
export async function announceDeskMoves(
  companyId: string,
  mode: DeskAnnounceMode,
  moves: readonly DeskMove[]
): Promise<{ events: number; conversions: number }> {
  const none = { events: 0, conversions: 0 };
  if (mode === 'OFF') return none;
  // Once per order: the last move a desk reported for it is the one that stands.
  const byOrder = new Map<string, DeskMove>();
  for (const m of moves) byOrder.set(m.orderId, m);
  const told = [...byOrder.values()].filter(deskMoveAnnounces);
  if (told.length === 0) return none;

  try {
    const events = [...new Set(told.map((m) => DESK_EVENT_FOR[m.to] as AppEvent))];
    const delivered = mode === 'APPS_AND_CONVERSIONS' ? told.filter((m) => m.to === 'DELIVERED').map((m) => m.orderId) : [];
    const installs = await readEventInstalls(companyId);
    // Somebody listens to one of these events, or Zaki Pages listens to its own order-status event (which `emitAppEvents` also sends).
    const someoneListens = installs.some((i) => events.some((e) => listensTo(i, e)) || listensTo(i, PAGES_ORDER_STATUS_EVENT));
    if (!someoneListens && delivered.length === 0) return none;

    let sent = 0;
    if (someoneListens) {
      const orders = await db.order.findMany({
        where: { id: { in: told.map((m) => m.orderId) }, companyId },
        select: { id: true, orderNumber: true, totalAmount: true, currency: true, trackingNumber: true },
      });
      const byId = new Map(orders.map((o) => [o.id, o]));
      const said = told.flatMap((m) => {
        const order = byId.get(m.orderId);
        return order ? [{ m, order }] : [];
      });
      // The order window's fields, field for field — the contract's four required ones and its two optional statuses.
      sent = await emitAppEvents(
        companyId,
        said.map(({ m, order }) => ({
          event: DESK_EVENT_FOR[m.to] as AppEvent,
          payload: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            shippingStatus: m.to,
            previousStatus: m.from,
            total: Number(order.totalAmount),
            currency: order.currency,
            trackingNumber: order.trackingNumber ?? null,
          },
        })),
        installs
      );
    }
    const queued = delivered.length > 0 ? await queueConversionsMany(companyId, 'order.delivered', delivered) : 0;
    return { events: sent, conversions: queued };
  } catch (e) {
    console.error('announceDeskMoves failed (non-fatal):', (e as Error)?.name || 'unknown');
    return none;
  }
}
