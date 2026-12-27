import type { Prisma } from '@prisma/client';
import { updateCompanySettings } from './company-settings';
import type { db } from './db';
import { courierSaidAgainst, type CourierSaidRow } from './couriers/courier-said-read';
import { AUTO_DELIVERY_NOTE_AR, AUTO_RETURN_NOTE_AR } from './automation-actors';

type Client = Prisma.TransactionClient | typeof db;

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «التسليم التلقائي» — WHEN THE COMPANY SAYS «تم التوصيل», THE ORDER IS «مسلَّم» BY ITSELF (the owner, 26/12).
 *
 * Until now a courier's «تم التوصيل» was a line beside the parcel (`COURIER_SAID`) and the order stayed «خرج للتوصيل» until a person
 * pressed «استلم» or the statement came. With this switch ON for a courier in a store, the two-minute sweep records the delivery itself,
 * through the very door «استلم المحدد» uses (`deliverMany` → `recordPartialDelivery`, every check of it). It changes the rule
 * `COURIER_CANNOT_ASSERT` for ONE word only — «تم التوصيل» — and only where the owner turned it on. Partial, cancelled, postponed and an
 * unknown code never move by themselves; «راجع» has its own rule, later.
 *
 * No money is written: the order becomes «مسلَّم» and «بانتظار التحصيل», and the company's statement alone proves the cash.
 *
 * ── WHERE IT LIVES ──
 *
 * `Company.settings.autoDelivery`, no column and no migration (the twin of `per-line-settlement-switch.ts`): a mode per courier per
 * store, and the owner's three numbers. Read under a row lock on save (`updateCompanySettings`), cached a few seconds per company.
 *
 * ── OFF UNLESS IT IS PLAINLY ON ──
 *
 * A missing key, a broken document, a mode this build does not know, and a read that FAILS are all OFF: every rule exactly as today.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const AUTO_DELIVERY_KEY = 'autoDelivery';
export const AUTO_DELIVERY_CACHE_MS = 10_000;

/** OFF: as today. TRIAL: counts and shows what it would do, writes nothing. ON: records the delivery. */
export const AUTO_MODES = ['OFF', 'TRIAL', 'ON'] as const;
export type AutoMode = (typeof AUTO_MODES)[number];

/**
 * The name the sweep signs the delivery with (defined with the other automatic writers' names). Its note heads the order's note, its
 * delivery attempt and its activity row, so a reader tells it from a person's press.
 */
export { AUTO_DELIVERY_NOTE_AR, AUTO_RETURN_NOTE_AR };

/**
 * The structured mark on a delivery row the sweep wrote (`partial-delivery.ts` `automatedBy`) as it reads inside the JSON. A person's note
 * cannot carry it: JSON escapes the quotes of anything typed.
 */
export const AUTO_MARK_METADATA = '"automatedBy":"AUTO_DELIVERY"';

/** Where a delivery row is the sweep's own. */
export const AUTO_MARK_WHERE = { action: 'PARTIAL_DELIVERY_RECORDED', metadata: { contains: AUTO_MARK_METADATA } } as const;

export interface AutoDeliverySettings {
  /** `${providerId}:${storeId}` → mode. Absent = OFF. */
  modes: Record<string, AutoMode>;
  /** Minutes the company's «تم التوصيل» must have stood before the order moves (0 = at once). */
  delayMinutes: number;
  /** Days an auto-delivered parcel that is not settled is still asked about, so a changed word is caught. */
  watchDays: number;
  /**
   * A delivery is told to the other systems («تسليم ومرتجع المكاتب: مين بيسمع؟») only when the company's word is this fresh — so the
   * first run over a backlog of old «تم التوصيل» does not send the ad platform a pile of old events.
   */
  announceWithinHours: number;
  /**
   * `${providerId}:${storeId}` → until when (ISO) the parcels it delivered by itself are still watched after it was taken off ON. Turning
   * it off stops new deliveries, not the eye on the ones already made.
   */
  watchUntil: Record<string, string>;
  /**
   * «النظام ما بيبطّل يسأل» (item ب): `${providerId}:${storeId}` → true. The sweep keeps asking this courier about the orders we closed —
   * delivered and not settled, returned and not counted by the returns desk — for `keepAskingDays`, after the parcels on the road. It
   * never moves a status; a word against ours raises a red alert. Absent = OFF, as today.
   */
  keepAsking: Record<string, true>;
  /** Days a closed order is still asked about (item ب). The owner's default: 30. */
  keepAskingDays: number;
}

/** The owner's defaults (the prompt of 26/12). Every one of them is changed from the courier's screen. */
export const AUTO_DELIVERY_DEFAULTS: AutoDeliverySettings = {
  modes: {}, delayMinutes: 0, watchDays: 14, announceWithinHours: 24, watchUntil: {}, keepAsking: {}, keepAskingDays: 30,
};

/** The limits a number is held to; a stored number outside them reads as the default. */
export const AUTO_DELIVERY_LIMITS = {
  delayMinutes: { min: 0, max: 7 * 24 * 60 },
  watchDays: { min: 1, max: 90 },
  announceWithinHours: { min: 0, max: 24 * 30 },
  keepAskingDays: { min: 1, max: 180 },
} as const;

export const modeKey = (providerId: string, storeId: string): string => `${providerId}:${storeId}`;

const isMode = (v: unknown): v is AutoMode => typeof v === 'string' && (AUTO_MODES as readonly string[]).includes(v);

function intIn(v: unknown, lim: { min: number; max: number }, fallback: number): number {
  return typeof v === 'number' && Number.isInteger(v) && v >= lim.min && v <= lim.max ? v : fallback;
}

/** A stored value as this build understands it. Anything it cannot read is the default, and every mode it cannot read is OFF. */
export function parseAutoDelivery(raw: unknown): AutoDeliverySettings {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const modes: Record<string, AutoMode> = {};
  if (o.modes && typeof o.modes === 'object') {
    for (const [k, v] of Object.entries(o.modes as Record<string, unknown>)) if (isMode(v) && v !== 'OFF' && /^[^:]+:[^:]+$/.test(k)) modes[k] = v;
  }
  const watchUntil: Record<string, string> = {};
  if (o.watchUntil && typeof o.watchUntil === 'object') {
    for (const [k, v] of Object.entries(o.watchUntil as Record<string, unknown>)) {
      if (typeof v === 'string' && /^[^:]+:[^:]+$/.test(k) && !Number.isNaN(Date.parse(v))) watchUntil[k] = v;
    }
  }
  const keepAsking: Record<string, true> = {};
  if (o.keepAsking && typeof o.keepAsking === 'object') {
    for (const [k, v] of Object.entries(o.keepAsking as Record<string, unknown>)) if (v === true && /^[^:]+:[^:]+$/.test(k)) keepAsking[k] = true;
  }
  const d = AUTO_DELIVERY_DEFAULTS;
  return {
    modes,
    keepAsking,
    keepAskingDays: intIn(o.keepAskingDays, AUTO_DELIVERY_LIMITS.keepAskingDays, d.keepAskingDays),
    delayMinutes: intIn(o.delayMinutes, AUTO_DELIVERY_LIMITS.delayMinutes, d.delayMinutes),
    watchDays: intIn(o.watchDays, AUTO_DELIVERY_LIMITS.watchDays, d.watchDays),
    announceWithinHours: intIn(o.announceWithinHours, AUTO_DELIVERY_LIMITS.announceWithinHours, d.announceWithinHours),
    watchUntil,
  };
}

/** Is what this courier delivered by itself in this store still watched — it is ON, or was taken off ON less than `watchDays` ago? */
export function isWatched(s: AutoDeliverySettings, providerId: string, storeId: string | null | undefined, now: Date): boolean {
  if (!storeId) return false;
  const k = modeKey(providerId, storeId);
  if (s.modes[k] === 'ON') return true;
  const until = s.watchUntil[k];
  return !!until && Date.parse(until) > now.getTime();
}

/** Does the sweep keep asking this courier in this store about the orders we closed (item ب)? */
export function keepsAsking(s: AutoDeliverySettings, providerId: string, storeId: string | null | undefined): boolean {
  return !!storeId && s.keepAsking[modeKey(providerId, storeId)] === true;
}

export function autoModeOf(s: AutoDeliverySettings, providerId: string, storeId: string | null | undefined): AutoMode {
  return storeId ? (s.modes[modeKey(providerId, storeId)] ?? 'OFF') : 'OFF';
}

const cache = new Map<string, { value: AutoDeliverySettings; at: number }>();

/** The company's settings — cached, and the defaults (all OFF) on any failure. */
export async function autoDeliverySettings(client: Client, companyId: string, nowMs: number = Date.now()): Promise<AutoDeliverySettings> {
  const hit = cache.get(companyId);
  if (hit && nowMs - hit.at < AUTO_DELIVERY_CACHE_MS) return hit.value;
  let value = AUTO_DELIVERY_DEFAULTS;
  try {
    const company = await client.company.findUnique({ where: { id: companyId }, select: { settings: true } });
    value = parseAutoDelivery((company?.settings ? JSON.parse(company.settings) : {})[AUTO_DELIVERY_KEY]);
  } catch {
    value = AUTO_DELIVERY_DEFAULTS;
  }
  cache.set(companyId, { value, at: nowMs });
  return value;
}

export function forgetAutoDelivery(companyId?: string): void {
  if (companyId) cache.delete(companyId);
  else cache.clear();
}

export interface AutoDeliveryChange {
  /** The courier and the store whose mode changes (both, or neither). */
  providerId?: string;
  storeId?: string;
  mode?: AutoMode;
  delayMinutes?: number;
  watchDays?: number;
  announceWithinHours?: number;
  /** Item ب: keep asking this courier (with `providerId`) in this store about closed orders. */
  keepAsking?: boolean;
  keepAskingDays?: number;
}

/**
 * Save a change under the row lock; what is not in the change is kept. OFF removes the courier's entry; leaving ON starts its watch window.
 * Answers what it was (read under the same lock, for the audit log) and what it is now.
 */
export async function saveAutoDelivery(
  companyId: string,
  change: AutoDeliveryChange,
  now: Date = new Date()
): Promise<{ before: AutoDeliverySettings; after: AutoDeliverySettings }> {
  let before = AUTO_DELIVERY_DEFAULTS;
  const stored = await updateCompanySettings<AutoDeliverySettings>(companyId, AUTO_DELIVERY_KEY, (current) => {
    const was = parseAutoDelivery(current);
    before = was;
    const modes = { ...was.modes };
    // Expired windows are dropped as they are passed.
    const watchUntil = Object.fromEntries(Object.entries(was.watchUntil).filter(([, v]) => Date.parse(v) > now.getTime()));
    const watchDays = change.watchDays ?? was.watchDays;
    if (change.providerId && change.storeId && change.mode) {
      const k = modeKey(change.providerId, change.storeId);
      if (was.modes[k] === 'ON' && change.mode !== 'ON') watchUntil[k] = new Date(now.getTime() + watchDays * 86_400_000).toISOString();
      if (change.mode === 'ON') delete watchUntil[k];
      if (change.mode === 'OFF') delete modes[k];
      else modes[k] = change.mode;
    }
    const keepAsking = { ...was.keepAsking };
    if (change.providerId && change.storeId && change.keepAsking !== undefined) {
      const k = modeKey(change.providerId, change.storeId);
      if (change.keepAsking) keepAsking[k] = true;
      else delete keepAsking[k];
    }
    return parseAutoDelivery({
      modes,
      keepAsking,
      keepAskingDays: change.keepAskingDays ?? was.keepAskingDays,
      delayMinutes: change.delayMinutes ?? was.delayMinutes,
      watchDays,
      announceWithinHours: change.announceWithinHours ?? was.announceWithinHours,
      watchUntil,
    });
  });
  const after = parseAutoDelivery(stored);
  cache.set(companyId, { value: after, at: Date.now() });
  return { before, after };
}

/** Why the sweep left a parcel whose company said «تم التوصيل» for a person — said on the tracking screen's line. */
export const AUTO_HOLD_AR = {
  WAITING: 'لسا ما خلصت مهلة الدقايق',
  UNDONE: 'شخص تراجع عن تسليمه قبل — بيضل لشخص',
  NOT_NOW: 'آخر رد مباشر من الشركة مش «تم التوصيل»',
  NOT_NOW_RETURN: 'آخر رد مباشر من الشركة مش «راجع»',
} as const;

export type AutoJudgement = { go: true } | { go: false; reason: string };

/**
 * THE SWEEP'S OWN QUESTIONS, BEFORE THE DOOR'S.
 *
 * The door («استلم المحدد», `deliverMany`) judges the order and the company's newest SAVED line, under the row lock. The sweep asks three
 * things more, and can only ever refuse more than the door:
 *   - the company's LIVE answer in this sweep is «تم التوصيل» (a word that came back as «بالمركبة» is not a delivery, whatever the saved
 *     line says — RV1670);
 *   - the word has stood the owner's minutes;
 *   - nobody ever took a delivery of this order back: once a person undid one, the order is a person's for good.
 */
export function judgeAuto(input: {
  /** The word this move stands on: «تم التوصيل» for a delivery, «راجع» for a return (item أ). Default: a delivery. */
  wanted?: 'DELIVERED' | 'RETURNED';
  liveStatus: string | null;
  shippingStatus: string;
  newestLine: CourierSaidRow | undefined;
  now: Date;
  delayMinutes: number;
  undoneBefore: boolean;
}): AutoJudgement {
  const wanted = input.wanted ?? 'DELIVERED';
  const notNow = wanted === 'RETURNED' ? AUTO_HOLD_AR.NOT_NOW_RETURN : AUTO_HOLD_AR.NOT_NOW;
  if (input.liveStatus !== wanted) return { go: false, reason: notNow };
  if (input.undoneBefore) return { go: false, reason: AUTO_HOLD_AR.UNDONE };
  const said = input.newestLine ? courierSaidAgainst(input.shippingStatus, input.newestLine, input.now) : null;
  if (!said || said.status !== wanted) return { go: false, reason: notNow };
  if (input.delayMinutes > 0 && input.now.getTime() - input.newestLine!.createdAt.getTime() < input.delayMinutes * 60_000) {
    return { go: false, reason: AUTO_HOLD_AR.WAITING };
  }
  return { go: true };
}

/** Was the word said recently enough for the delivery to be told to the other systems? */
export const wordIsFresh = (wordAt: Date, now: Date, withinHours: number): boolean => now.getTime() - wordAt.getTime() <= withinHours * 3_600_000;
