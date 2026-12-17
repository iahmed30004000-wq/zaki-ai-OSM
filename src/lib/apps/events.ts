import crypto from 'crypto';
import { db } from '../db';
import { decryptSecret } from '../secrets';
import { webhookAddressRefusal } from './webhook-address';

/**
 * TELLING AN APP WHAT HAPPENED.
 *
 * An external app is told; it is not given the keys. That is the whole of
 * its power for now, and it is deliberate: a webhook can be pointed at a
 * wrong URL and leak a phone number, but it cannot delete an order, move
 * money, or read a customer it was never told about.
 *
 * Every attempt is written down before it is made. A webhook that fails
 * silently is an integration that stops silently — the seller believes the
 * two systems are in step and the developer has no way to find out they are
 * not. A delivery row says what was sent, where, how many times, and what
 * came back.
 *
 * Delivery is never inline with the thing that happened. An order must not
 * fail to save because somebody's server is down, so the row is written and
 * the worker does the sending.
 */

/** What an app may ask to hear about. */
export const APP_EVENTS = [
  'order.created',
  'order.confirmed',
  'order.shipped',
  'order.delivered',
  'order.returned',
  'order.cancelled',
] as const;

export type AppEvent = (typeof APP_EVENTS)[number];

export const APP_EVENT_AR: Record<AppEvent, string> = {
  'order.created': 'طلب جديد',
  'order.confirmed': 'تأكيد طلب',
  'order.shipped': 'شحن طلب',
  'order.delivered': 'تسليم طلب',
  'order.returned': 'إرجاع طلب',
  'order.cancelled': 'إلغاء طلب',
};

export function isAppEvent(v: string): v is AppEvent {
  return (APP_EVENTS as readonly string[]).includes(v);
}

/**
 * THE EVENT THAT IS NOT ONE OF THE SIX — «اوقف» from the owner (the media buyer's doors, PR-B, O5).
 *
 * `APP_EVENTS` is the replies system's contract (`contracts/oms-app-events.v1`: the schema's enum IS this list, held by `events.test.ts`), so it stays exactly six.
 * The owner's stop request is a different kind of thing: it is not something that happened to an order, it is a command the owner typed to the bot, and it is
 * meant for ONE app — the media buyer, registered as an installed app — never for every listener. It travels through the SAME installed-apps machinery
 * (the app's URL and secret, the delivery log, the retries, the page `/apps/installed`) and nothing new: `emitOwnerStop` writes the same `AppDelivery` row
 * `emitAppEvent` does. An app hears it only if it registered for it by name; the replies system did not and never gets it.
 */
export const OWNER_STOP_EVENT = 'owner.stop_requested' as const;

/**
 * THE ORDER-STATUS EVENT FOR ZAKI PAGES (2026-11-21) — a second extra, for the same reason as the stop request: the six
 * stay exactly the replies contract's, untouched. Zaki Pages sends some orders' custom conversions to Meta itself
 * (`cc_sender: "pages"`), so it must hear when such an order is confirmed, delivered and paid, cancelled or returned.
 *
 * Only for an order that came from Zaki Pages (it carries `externalLandingPageId`), only to an app that registered for
 * this name (the «صفحات ذكي» card on /settings/tracking registers it), and with NO personal data: the order's id and
 * number, the page's id, the status and its moment. Same machinery as the six — the app's URL and secret, the signed
 * delivery (`X-Zaki-*`, «<timestamp ms>.<body>»), the retries and the log on /apps/installed — plus one idempotency key per
 * (company, order, status) on the row, so a status announced twice is queued once.
 */
export const PAGES_ORDER_STATUS_EVENT = 'pages.order_status' as const;
/** The installed app the owner's «صفحات ذكي» card writes (`/api/settings/pages-link`). */
export const PAGES_APP_CODE = 'ZAKI_PAGES';

/**
 * The «الإدارة العامة» app's poke (S23): «في أحداث جديدة». The body is `{event, at, data:{latest_seq}}`, nothing else — the ERP pulls the events
 * themselves from `GET /api/v1/erp/events`. See `contracts/oms-erp.v1`.
 */
export const ERP_POKE_EVENT = 'erp.events_available' as const;

/** Events an external app may register for beyond the six of the replies contract. */
export const EXTRA_APP_EVENTS = [OWNER_STOP_EVENT, PAGES_ORDER_STATUS_EVENT, ERP_POKE_EVENT] as const;
export type ExtraAppEvent = (typeof EXTRA_APP_EVENTS)[number];

export const EXTRA_APP_EVENT_AR: Record<ExtraAppEvent, string> = {
  'owner.stop_requested': 'طلب إيقاف من المالك («اوقف …» للبوت)',
  'pages.order_status': 'حالة طلب من صفحات ذكي (تأكّد · استلم ودفع · ملغي · راجع)',
  'erp.events_available': 'في أحداث جديدة للإدارة العامة (إشارة فقط، بلا بيانات)',
};

/** The four moments Zaki Pages hears, by the app event that announces each. */
export const PAGES_ORDER_STATUSES = {
  'order.confirmed': 'confirmed',
  'order.delivered': 'delivered',
  'order.cancelled': 'cancelled',
  'order.returned': 'returned',
} as const satisfies Partial<Record<AppEvent, string>>;
export type PagesOrderStatus = (typeof PAGES_ORDER_STATUSES)[keyof typeof PAGES_ORDER_STATUSES];

/** One fact, one key — and the company is in it, so two companies' orders can never share one. */
export function pagesStatusKey(companyId: string, orderId: string, status: PagesOrderStatus): string {
  return `${PAGES_ORDER_STATUS_EVENT}:${companyId}:${orderId}:${status}`;
}

/** The whole body of one order-status event — nothing about the customer, by construction. */
export function pagesStatusBody(
  key: string,
  order: { id: string; orderNumber: string; externalLandingPageId: string },
  status: PagesOrderStatus,
  at: Date
): string {
  const iso = at.toISOString();
  return JSON.stringify({
    event: PAGES_ORDER_STATUS_EVENT,
    at: iso,
    data: {
      idempotency_key: key,
      order_id: order.id,
      order_number: order.orderNumber,
      page_id: order.externalLandingPageId,
      status,
      status_at: iso,
    },
  });
}

/**
 * Queue the order-status event for Zaki Pages, when this is one of the four moments and the order came from Zaki Pages.
 * Never throws; returns how many rows were queued (0 for a repeat). Logs an error NAME only.
 */
export async function emitPagesOrderStatus(companyId: string, event: AppEvent, orderId: unknown): Promise<number> {
  const status = (PAGES_ORDER_STATUSES as Partial<Record<AppEvent, PagesOrderStatus>>)[event];
  if (!status || typeof orderId !== 'string' || !orderId) return 0;
  try {
    const order = await db.order.findFirst({
      where: { id: orderId, companyId, externalLandingPageId: { not: null } },
      select: { id: true, orderNumber: true, externalLandingPageId: true },
    });
    if (!order?.externalLandingPageId) return 0;

    const listening = (await readEventInstalls(companyId)).filter((i) => listensTo(i, PAGES_ORDER_STATUS_EVENT));
    if (listening.length === 0) return 0;

    const { count } = await db.appDelivery.createMany({
      data: pagesStatusRows(companyId, listening, { ...order, externalLandingPageId: order.externalLandingPageId }, status),
      // THE GUARANTEE: the same status of the same order, announced twice, is one row per app.
      skipDuplicates: true,
    });
    return count;
  } catch (e) {
    console.error('emitPagesOrderStatus failed (non-fatal):', (e as Error)?.name || 'unknown');
    return 0;
  }
}

/** The order-status rows of one order — one per listening app, keyed so a repeat is one row. Shared by the one and the batch. */
function pagesStatusRows(
  companyId: string,
  listening: readonly AppEventInstall[],
  order: { id: string; orderNumber: string; externalLandingPageId: string },
  status: PagesOrderStatus
) {
  const key = pagesStatusKey(companyId, order.id, status);
  const body = pagesStatusBody(key, order, status, new Date());
  return listening.map((i) => ({ ...deliveryRow(companyId, i, PAGES_ORDER_STATUS_EVENT, body), idempotencyKey: key }));
}

/** Is this a name an external app may register for — one of the six, or an extra? */
export function isRegisterableEvent(v: string): v is AppEvent | ExtraAppEvent {
  return isAppEvent(v) || (EXTRA_APP_EVENTS as readonly string[]).includes(v);
}

/**
 * The timestamp header of a delivery, in the unit the RECEIVER reads.
 *
 * The six order events keep the milliseconds their published contract says (`X-Zaki-Timestamp` in ms — the replies system reads it that way). The media buyer's
 * contract (`oms.stop-event`) says «unix seconds, rejected when more than five minutes old», and its verifier (`verifySignature` in its `step-exec.ts`) divides
 * the clock by 1000 before comparing — a millisecond value would be rejected as 50,000 years old. The signature is over the same string either way
 * (`<timestamp>.<body>`), so it is the timestamp that is in the receiver's unit.
 */
export function deliveryTimestamp(event: string, nowMs: number): string {
  return event === OWNER_STOP_EVENT ? String(Math.floor(nowMs / 1000)) : String(nowMs);
}

/** The company whose installed app listens to the stop request — only when it is exactly one (the owner's chat does not name a company). */
export async function companyListeningToStop(): Promise<string | null> {
  const installs = await db.appInstall.findMany({
    where: { enabled: true, app: { status: 'ACTIVE', webhookUrl: { not: null } } },
    select: { companyId: true, app: { select: { events: true } } },
  });
  const companies = new Set<string>();
  for (const i of installs) {
    try {
      const events = JSON.parse(i.app?.events ?? '[]');
      if (Array.isArray(events) && events.includes(OWNER_STOP_EVENT)) companies.add(i.companyId);
    } catch {
      // an unreadable list listens to nothing
    }
  }
  return companies.size === 1 ? [...companies][0] : null;
}

/**
 * Queue the owner's stop request for every installed app of this company that registered for it. Never throws; returns how many apps will be told.
 *
 * The same text typed twice within two minutes is one request: Telegram re-sends an update it did not hear an answer to, and a stop must not be queued twice for it.
 */
export async function emitOwnerStop(
  companyId: string,
  data: { query: string; source_chat: 'owner' | 'allowed' }
): Promise<number> {
  try {
    const installs = await db.appInstall.findMany({
      where: { companyId, enabled: true, app: { status: 'ACTIVE', webhookUrl: { not: null } } },
      select: { id: true, app: { select: { events: true, webhookUrl: true } } },
    });
    const listening = installs.filter((i) => {
      try {
        const events = JSON.parse(i.app?.events ?? '[]');
        return Array.isArray(events) && events.includes(OWNER_STOP_EVENT);
      } catch {
        return false;
      }
    });
    if (listening.length === 0) return 0;

    const marker = JSON.stringify(data);
    const recent = await db.appDelivery.findMany({
      where: {
        companyId,
        event: OWNER_STOP_EVENT,
        installId: { in: listening.map((i) => i.id) },
        createdAt: { gte: new Date(Date.now() - 2 * 60_000) },
      },
      select: { installId: true, payload: true },
    });
    const fresh = listening.filter((i) => !recent.some((r) => r.installId === i.id && r.payload.includes(`"data":${marker}`)));
    if (fresh.length === 0) return listening.length;

    const body = JSON.stringify({ event: OWNER_STOP_EVENT, at: new Date().toISOString(), data });
    await db.appDelivery.createMany({
      data: fresh.map((i) => ({
        companyId,
        installId: i.id,
        event: OWNER_STOP_EVENT,
        payload: body,
        url: i.app!.webhookUrl!,
        status: 'PENDING',
        nextAttemptAt: new Date(),
      })),
    });
    return listening.length;
  } catch (e) {
    console.error('emitOwnerStop failed (non-fatal):', (e as Error)?.name || 'unknown');
    return 0;
  }
}

/** One poke per installed app at most every two seconds. */
export const ERP_POKE_WINDOW_MS = 2000;

/**
 * Tell every installed app that registered for `erp.events_available` that the outbox has something new. Never throws; returns how many apps
 * were queued. Coalesced: an app that was queued a poke in the last two seconds gets none (the ERP also pulls every minute on its own).
 * The body carries the latest `seq` and nothing else.
 */
export async function emitErpPoke(companyId: string, beforeLatest?: (companyId: string) => Promise<unknown>): Promise<number> {
  try {
    const installs = await db.appInstall.findMany({
      where: { companyId, enabled: true, app: { status: 'ACTIVE', webhookUrl: { not: null } } },
      select: { id: true, app: { select: { events: true, webhookUrl: true } } },
    });
    const listening = installs.filter((i) => {
      try {
        const events = JSON.parse(i.app?.events ?? '[]');
        return Array.isArray(events) && events.includes(ERP_POKE_EVENT);
      } catch {
        return false;
      }
    });
    if (listening.length === 0) return 0;

    const recent = await db.appDelivery.findMany({
      where: {
        companyId,
        event: ERP_POKE_EVENT,
        installId: { in: listening.map((i) => i.id) },
        createdAt: { gte: new Date(Date.now() - ERP_POKE_WINDOW_MS) },
      },
      select: { installId: true },
    });
    const fresh = listening.filter((i) => !recent.some((r) => r.installId === i.id));
    if (fresh.length === 0) return 0;

    // The poke carries `latest_seq`: number what is staged first (S26a). Only here, after the coalescing, so a burst of commits costs one pass, not one each.
    if (beforeLatest) await beforeLatest(companyId).catch((e) => console.error('erp outbox sequencing failed (non-fatal):', (e as Error)?.name || 'unknown'));
    const latest = await db.erpOutboxSeq.findUnique({ where: { companyId }, select: { lastSeq: true } });
    const body = JSON.stringify({ event: ERP_POKE_EVENT, at: new Date().toISOString(), data: { latest_seq: Number(latest?.lastSeq ?? 0) } });
    await db.appDelivery.createMany({
      data: fresh.map((i) => ({
        companyId,
        installId: i.id,
        event: ERP_POKE_EVENT,
        payload: body,
        url: i.app!.webhookUrl!,
        status: 'PENDING',
        nextAttemptAt: new Date(),
      })),
    });
    return fresh.length;
  } catch (e) {
    console.error('emitErpPoke failed (non-fatal):', (e as Error)?.name || 'unknown');
    return 0;
  }
}

/** Retry schedule in seconds: quick, then patient, then give up. */
export const BACKOFF = [30, 120, 600, 3600, 21600];
export const MAX_ATTEMPTS = BACKOFF.length;

/**
 * Queue this event for every installed app that asked for it.
 *
 * Never throws. Announcing what happened must not be able to undo it: an
 * order that saved has saved, whatever any integration thinks about it.
 */
export async function emitAppEvent(
  companyId: string,
  event: AppEvent,
  payload: Record<string, unknown>
): Promise<number> {
  const n = await queueAppEvent(companyId, event, payload);
  // AFTER the six, and apart from them (2026-11-21): the order-status event Zaki Pages hears for its own orders. Never
  // throws, and does nothing for any other moment or any other order — see `emitPagesOrderStatus`.
  await emitPagesOrderStatus(companyId, event, payload.orderId);
  return n;
}

/** The six, to every installed app that asked for this one — exactly as `emitAppEvent` always did. */
async function queueAppEvent(
  companyId: string,
  event: AppEvent,
  payload: Record<string, unknown>
): Promise<number> {
  try {
    const listening = (await readEventInstalls(companyId)).filter((i) => listensTo(i, event));
    if (listening.length === 0) return 0;

    const body = appEventBody(event, payload);

    await db.appDelivery.createMany({
      data: listening.map((i) => deliveryRow(companyId, i, event, body)),
    });
    return listening.length;
  } catch (e) {
    console.error('emitAppEvent failed (non-fatal):', e);
    return 0;
  }
}

/** An installed app that may be told something: enabled, ACTIVE, with somewhere to send it. */
export interface AppEventInstall {
  id: string;
  app: { events: string | null; webhookUrl: string | null } | null;
}

/** The company's installed apps that can be told anything — the one read the one event and the batch share. */
export async function readEventInstalls(companyId: string): Promise<AppEventInstall[]> {
  return db.appInstall.findMany({
    where: { companyId, enabled: true, app: { status: 'ACTIVE', webhookUrl: { not: null } } },
    select: { id: true, app: { select: { events: true, webhookUrl: true } } },
  });
}

/** Did this app register for this name? An unreadable list listens to nothing. */
export function listensTo(install: AppEventInstall, event: string): boolean {
  try {
    const events = JSON.parse(install.app?.events ?? '[]');
    return Array.isArray(events) && events.includes(event);
  } catch {
    return false;
  }
}

/** The envelope of the six, literal: `{ event, at, data }` — the contract's, never a field more. */
function appEventBody(event: AppEvent, payload: Record<string, unknown>): string {
  return JSON.stringify({ event, at: new Date().toISOString(), data: payload });
}

function deliveryRow(companyId: string, install: AppEventInstall, event: string, body: string) {
  return {
    companyId,
    installId: install.id,
    event,
    payload: body,
    url: install.app!.webhookUrl!,
    status: 'PENDING',
    nextAttemptAt: new Date(),
  };
}

/**
 * MANY ORDERS AT ONCE (F-20): what `emitAppEvent` writes for each item, row for row and byte for byte — the same envelope, the same
 * order-status rows for Zaki Pages with the same idempotency keys — but with ONE read of the installed apps (or none, when the caller
 * already read them with `readEventInstalls`), ONE insert of the six's rows, and for Zaki Pages one read of the orders and one insert.
 * For a desk press of fifty parcels that is a handful of queries, not fifty times four. Never throws; returns how many of the six's
 * rows were queued, as `emitAppEvent` does.
 */
export async function emitAppEvents(
  companyId: string,
  items: readonly { event: AppEvent; payload: Record<string, unknown> }[],
  installsRead?: readonly AppEventInstall[]
): Promise<number> {
  if (items.length === 0) return 0;
  let installs: readonly AppEventInstall[];
  try {
    installs = installsRead ?? (await readEventInstalls(companyId));
  } catch (e) {
    console.error('emitAppEvents failed (non-fatal):', (e as Error)?.name || 'unknown');
    return 0;
  }
  let queued = 0;
  try {
    const rows = items.flatMap(({ event, payload }) => {
      const listening = installs.filter((i) => listensTo(i, event));
      if (listening.length === 0) return [];
      const body = appEventBody(event, payload);
      return listening.map((i) => deliveryRow(companyId, i, event, body));
    });
    if (rows.length > 0) {
      await db.appDelivery.createMany({ data: rows });
      queued = rows.length;
    }
  } catch (e) {
    console.error('emitAppEvents failed (non-fatal):', (e as Error)?.name || 'unknown');
  }
  await emitPagesOrderStatuses(companyId, items, installs);
  return queued;
}

/** The Zaki Pages half of `emitAppEvents` — `emitPagesOrderStatus` for many orders, with one read of them. Never throws. */
async function emitPagesOrderStatuses(
  companyId: string,
  items: readonly { event: AppEvent; payload: Record<string, unknown> }[],
  installs: readonly AppEventInstall[]
): Promise<number> {
  const wanted = items.flatMap(({ event, payload }) => {
    const status = (PAGES_ORDER_STATUSES as Partial<Record<AppEvent, PagesOrderStatus>>)[event];
    const orderId = payload.orderId;
    return status && typeof orderId === 'string' && orderId ? [{ orderId, status }] : [];
  });
  if (wanted.length === 0) return 0;
  const listening = installs.filter((i) => listensTo(i, PAGES_ORDER_STATUS_EVENT));
  if (listening.length === 0) return 0;
  try {
    const orders = await db.order.findMany({
      where: { id: { in: [...new Set(wanted.map((w) => w.orderId))] }, companyId, externalLandingPageId: { not: null } },
      select: { id: true, orderNumber: true, externalLandingPageId: true },
    });
    const byId = new Map(orders.map((o) => [o.id, o]));
    const rows = wanted.flatMap(({ orderId, status }) => {
      const order = byId.get(orderId);
      return order?.externalLandingPageId
        ? pagesStatusRows(companyId, listening, { ...order, externalLandingPageId: order.externalLandingPageId }, status)
        : [];
    });
    if (rows.length === 0) return 0;
    const { count } = await db.appDelivery.createMany({ data: rows, skipDuplicates: true });
    return count;
  } catch (e) {
    console.error('emitPagesOrderStatus failed (non-fatal):', (e as Error)?.name || 'unknown');
    return 0;
  }
}

/**
 * The signature an app checks.
 *
 * `sha256=<hex>` over `<timestamp>.<body>` with the app's secret. The
 * timestamp is inside the signed string so a captured request cannot be
 * replayed a week later with the same signature still valid.
 */
export function signPayload(secret: string, timestamp: string, body: string): string {
  return 'sha256=' + crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

/**
 * Send one pending delivery.
 *
 * Returns whether it landed. A 2xx is success; anything else is a retry
 * until the attempts run out, because a developer's server being down for
 * an hour should not lose them a day of orders.
 */
export async function deliverOne(deliveryId: string): Promise<boolean> {
  const delivery = await db.appDelivery.findUnique({
    where: { id: deliveryId },
    select: {
      id: true, url: true, payload: true, event: true, attempts: true,
      install: { select: { app: { select: { secret: true, code: true } } } },
    },
  });
  if (!delivery) return false;

  const attempt = delivery.attempts + 1;

  // A-129 (F-47): an address inside the server's own network is never dialled — whichever door wrote it, and however
  // long ago. FAILED at once (no retry: the address will not become public by waiting), with the reason in words and no
  // response code, because nothing was sent and nothing answered.
  const refused = webhookAddressRefusal(delivery.url);
  if (refused) {
    await db.appDelivery.update({
      where: { id: delivery.id },
      data: { status: 'FAILED', attempts: attempt, responseCode: null, error: `ADDRESS_REFUSED: ${refused.message}`, nextAttemptAt: null },
    });
    return false;
  }

  const timestamp = deliveryTimestamp(delivery.event, Date.now());

  let secret: string | null = null;
  try {
    secret = delivery.install.app?.secret ? decryptSecret(delivery.install.app.secret) : null;
  } catch {
    // An unreadable secret cannot be signed with, and sending unsigned would
    // teach the receiver to accept unsigned. Fail it loudly instead.
    await db.appDelivery.update({
      where: { id: delivery.id },
      data: { status: 'FAILED', attempts: attempt, error: 'SECRET_UNREADABLE', nextAttemptAt: null },
    });
    return false;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);

    const res = await fetch(delivery.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Zaki-Event': delivery.event,
        'X-Zaki-Delivery': delivery.id,
        'X-Zaki-Timestamp': timestamp,
        ...(secret ? { 'X-Zaki-Signature': signPayload(secret, timestamp, delivery.payload) } : {}),
      },
      body: delivery.payload,
      signal: controller.signal,
      redirect: 'manual', // a webhook that redirects is a webhook pointed somewhere else
    });
    clearTimeout(timer);

    const ok = res.status >= 200 && res.status < 300;
    await db.appDelivery.update({
      where: { id: delivery.id },
      data: ok
        ? { status: 'OK', attempts: attempt, responseCode: res.status, deliveredAt: new Date(), nextAttemptAt: null, error: null }
        : nextTry(attempt, `HTTP ${res.status}`, res.status),
    });
    return ok;
  } catch (e) {
    await db.appDelivery.update({
      where: { id: delivery.id },
      data: nextTry(attempt, e instanceof Error ? e.message.slice(0, 200) : 'network error', null),
    });
    return false;
  }
}

function nextTry(attempt: number, error: string, code: number | null) {
  const exhausted = attempt >= MAX_ATTEMPTS;
  return {
    status: exhausted ? 'FAILED' : 'PENDING',
    attempts: attempt,
    responseCode: code,
    error,
    nextAttemptAt: exhausted ? null : new Date(Date.now() + BACKOFF[attempt - 1] * 1000),
  };
}

/** Deliveries that are due now, oldest first. */
export async function dueDeliveries(limit = 50) {
  return db.appDelivery.findMany({
    where: { status: 'PENDING', nextAttemptAt: { lte: new Date() } },
    orderBy: { createdAt: 'asc' },
    take: limit,
    select: { id: true },
  });
}
