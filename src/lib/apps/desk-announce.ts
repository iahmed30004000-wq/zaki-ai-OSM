import type { Prisma } from '@prisma/client';
import { db } from '../db';
import { updateCompanySettings } from '../company-settings';
import { queueConversions } from '../conversions/emit';
import { emitAppEvent, PAGES_ORDER_STATUS_EVENT, type AppEvent } from './events';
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
 * The option is read ONCE per request (or press of fifty parcels). With it OFF nothing else is read. With it on, a desk that moved
 * parcels asks, once, whether any installed app listens at all and whether any delivered conversion exists — when neither does,
 * nothing per order is read or written («a store with no app installed queues nothing»).
 * ═══════════════════════════════════════════════════════════════════════
 */

type Client = Pick<Prisma.TransactionClient, 'company'> | typeof db;

/** The company's answer. Never throws: a missing key, a broken document or a failed read are all OFF. */
export async function deskAnnounceMode(client: Client, companyId: string): Promise<DeskAnnounceMode> {
  try {
    const company = await client.company.findUnique({ where: { id: companyId }, select: { settings: true } });
    const all: unknown = company?.settings ? JSON.parse(company.settings) : {};
    return parseDeskAnnounce(all && typeof all === 'object' ? (all as Record<string, unknown>)[DESK_ANNOUNCE_KEY] : undefined);
  } catch {
    return 'OFF';
  }
}

/** Save the answer, and return what it was before (read under the same lock). The only writer. */
export async function saveDeskAnnounceMode(companyId: string, mode: DeskAnnounceMode): Promise<{ before: DeskAnnounceMode; after: DeskAnnounceMode }> {
  if (!(DESK_ANNOUNCE_MODES as readonly string[]).includes(mode)) throw new Error(`not a desk announce mode: ${String(mode)}`);
  let before: DeskAnnounceMode = 'OFF';
  const saved = await updateCompanySettings<{ mode: DeskAnnounceMode }>(companyId, DESK_ANNOUNCE_KEY, (current) => {
    before = parseDeskAnnounce(current);
    return { mode };
  });
  return { before, after: parseDeskAnnounce(saved) };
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
    const wantsConversions = mode === 'APPS_AND_CONVERSIONS' && told.some((m) => m.to === 'DELIVERED');
    const [installs, conversionsOwed] = await Promise.all([
      db.appInstall.findMany({
        where: { companyId, enabled: true, app: { status: 'ACTIVE', webhookUrl: { not: null } } },
        select: { app: { select: { events: true } } },
      }),
      wantsConversions
        ? db.customConversion.count({
            where: { companyId, trigger: 'order.delivered', enabled: true, pixel: { enabled: true, capiToken: { not: null } } },
          })
        : Promise.resolve(0),
    ]);
    // Somebody listens to one of these events, or Zaki Pages listens to its own order-status event (which `emitAppEvent` also sends).
    const someoneListens = installs.some((i) => {
      try {
        const heard = JSON.parse(i.app?.events ?? '[]');
        return Array.isArray(heard) && heard.some((e) => events.includes(e) || e === PAGES_ORDER_STATUS_EVENT);
      } catch {
        return false;
      }
    });
    if (!someoneListens && conversionsOwed === 0) return none;

    const orders = await db.order.findMany({
      where: { id: { in: told.map((m) => m.orderId) }, companyId },
      select: { id: true, orderNumber: true, totalAmount: true, currency: true, trackingNumber: true },
    });
    const byId = new Map(orders.map((o) => [o.id, o]));

    let sent = 0;
    let queued = 0;
    for (const m of told) {
      const order = byId.get(m.orderId);
      if (!order) continue;
      if (someoneListens) {
        // The order window's fields, field for field — the contract's four required ones and its two optional statuses.
        sent += await emitAppEvent(companyId, DESK_EVENT_FOR[m.to] as AppEvent, {
          orderId: order.id,
          orderNumber: order.orderNumber,
          shippingStatus: m.to,
          previousStatus: m.from,
          total: Number(order.totalAmount),
          currency: order.currency,
          trackingNumber: order.trackingNumber ?? null,
        });
      }
      if (conversionsOwed > 0 && m.to === 'DELIVERED') queued += await queueConversions(companyId, 'order.delivered', order.id);
    }
    return { events: sent, conversions: queued };
  } catch (e) {
    console.error('announceDeskMoves failed (non-fatal):', (e as Error)?.name || 'unknown');
    return none;
  }
}
