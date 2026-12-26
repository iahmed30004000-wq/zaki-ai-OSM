import type { ShippingStatus } from '@/lib/shipping-workflow';
import { limitFor, paced } from '../outbound-limit';
import { errorClassOfHttpStatus, markOutcomeUnknown } from './types';
import type {
  CourierAdapter,
  CourierErrorClass,
  CourierEvent,
  CourierShipmentRequest,
  CourierShipmentResult,
} from './types';

/**
 * BOSTA (EGYPT).
 *
 * Built from their published API reference (docs.bosta.co, `api.yaml`, read 26/12/2026). Base
 * `https://app.bosta.co/api/v2`; the key goes RAW in the `Authorization` header (no «Bearer»), as their own examples send it.
 *
 * Endpoints used:
 *   POST   /deliveries?apiVersion=1                         create a parcel (type 10 = Send)
 *   GET    /deliveries/business/{trackingNumber}            one parcel, with `state.code`
 *   DELETE /deliveries/business/{trackingNumber}/terminate  cancel — needs a «Full Access» key (their DELETE scope)
 *   GET    /pickup-locations                                read-only: the account's pickup points (the account test)
 *
 * WHAT IS SENT AND WHY:
 *   · `cod` is what the driver collects from the customer — our COD, delivery included, exactly as the order says. Their
 *     fees are settled with the business, not added to the customer's sum.
 *   · `businessReference` is our order number: the key their statement and their screens come back with.
 *   · `dropOffAddress` needs one of THEIR districts (`districtId`) and their city name; both come from the area the order
 *     was confirmed with (`couriers/bosta-places`), so dispatch never calls this without them.
 *   · `businessLocationId` — where they collect from — only when the account names one; without it they use the
 *     account's default pickup location (and refuse with error 1073 when it has none, which the account test warns about).
 *
 * Like every adapter here: it REPORTS what Bosta observed and never decides. Delivered, returned and cancelled are mapped
 * so the timeline can say what they said, and the seam (`COURIER_CANNOT_ASSERT`) refuses to apply them on its own.
 */

export interface BostaConfig {
  apiKey: string;
  baseUrl?: string;
  /** Their pickup location id; blank = the account's default. */
  businessLocationId?: string;
  /** The courier's own display name, so a refusal reads «Bosta رفض: …». */
  courierName?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export const BOSTA_DEFAULT_BASE = 'https://app.bosta.co/api/v2';
export const BOSTA_TIMEOUT_MS = 30_000;
/**
 * The network errors that happen before a request leaves this machine — no address, nobody at the door. Only these say
 * for certain that Bosta did nothing; every other failure of a write is «maybe done».
 */
const NEVER_LEFT_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ERR_INVALID_URL']);
function neverLeft(e: unknown): boolean {
  const code = (x: unknown) => (x && typeof x === 'object' ? String((x as { code?: unknown }).code ?? '') : '');
  return NEVER_LEFT_CODES.has(code(e)) || NEVER_LEFT_CODES.has(code((e as { cause?: unknown } | null)?.cause));
}

/** A status question gives up sooner, as LogesTechs' does: the poll asks again in two minutes. */
export const BOSTA_STATUS_TIMEOUT_MS = 10_000;
export const BOSTA_TIMEOUT_PREFIX = 'BOSTA_TIMEOUT';

/**
 * Only Bosta's own hosts over https: the key and the customer's address go wherever this points, and the account test
 * echoes what comes back, so a typed address can never aim them at another server (security review, 26/12).
 */
export function isBostaHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'bosta.co' || h.endsWith('.bosta.co');
}

/** Blank = their official address; anything that is not https on a bosta.co host falls back to it. */
export function bostaBase(raw: string | null | undefined): string {
  return bostaBaseOrNull(raw) ?? BOSTA_DEFAULT_BASE;
}

/**
 * The typed address in its one written form — or null when it is not https on a bosta.co host. The account screen
 * refuses on null and stores this form (so «APP.BOSTA.CO/api/v2» is accepted and kept as https://app.bosta.co/api/v2).
 */
export function bostaBaseOrNull(raw: string | null | undefined): string | null {
  const typed = (raw ?? '').trim();
  if (!typed) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'https:' || !isBostaHost(url.hostname) || url.username || url.password || url.port || url.search || url.hash) {
      return null;
    }
    return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

/** A refusal: the screen's sentence, their own words (the key scrubbed out), and the HTTP status. */
export class BostaRefusal extends Error {
  constructor(message: string, readonly status: number, readonly said: string, readonly errorCode: string | null) {
    super(message);
    this.name = 'BostaRefusal';
  }
}

/**
 * THEIR STATE CODES (`state.code`), FROM THEIR OWN TABLE — mapped ONLY where the meaning is unambiguous for a parcel we
 * SENT (type «Send»). The same code means something else on a parcel coming back (41 is «out for delivery» on a Send and
 * «out for return» on a return), so `fetchEvents` prefixes the code with the parcel's type when it is not a Send, and a
 * prefixed code is in no table: a human reads it.
 *
 * 47 «Exception» is an attempt that did not land (not answering, postponed, refused at the door…) — FAILED_DELIVERY, the
 * same reading LogesTechs' «مؤجلة» gets. 45/46/48/49 are mapped so the timeline can name them; the seam never applies them.
 */
export const BOSTA_STATUS: Record<string, ShippingStatus | null> = {
  '10': 'READY_FOR_PICKUP', // Pickup requested
  '11': 'READY_FOR_PICKUP', // Waiting for route
  '20': 'READY_FOR_PICKUP', // Route assigned
  '21': 'SHIPPED', // Picked up from business
  '24': 'SHIPPED', // Received at warehouse
  '30': 'SHIPPED', // In transit between hubs
  '41': 'OUT_FOR_DELIVERY', // Picked up — out for delivery (on a Send)
  '45': 'DELIVERED', // Delivered
  '46': 'RETURNED', // Returned to business
  '47': 'FAILED_DELIVERY', // Exception
  '48': 'CANCELLED', // Terminated
  '49': 'CANCELLED', // Canceled
  '22': null, // Picking up from consignee (a return)
  '23': null, // Picked up from consignee (a return)
  '25': null, // Fulfilled (their warehouse)
  '40': null, // Picking up (cash collection)
  '60': null, // Returned to stock (their warehouse)
  '100': null, // Lost — a human decides
  '101': null, // Damaged — a human decides
  '102': null, // Investigation
  '103': null, // Awaiting your action
  '104': null, // Archived
  '105': null, // On hold
};

/** Arabic names for the timeline, for the codes above. */
export const BOSTA_STATUS_AR: Record<string, string> = {
  '10': 'طلب استلام',
  '11': 'بانتظار خط سير',
  '20': 'تعيّن خط السير',
  '21': 'استُلمت من المتجر',
  '22': 'جاري الاستلام من العميل',
  '23': 'استُلمت من العميل',
  '24': 'وصلت المستودع',
  '25': 'جُهّزت',
  '30': 'بين الفروع',
  '40': 'جاري الاستلام',
  '41': 'مع المندوب',
  '45': 'تم التوصيل',
  '46': 'رجعت للمتجر',
  '47': 'مشكلة بالتوصيل',
  '48': 'أُنهيت',
  '49': 'أُلغيت',
  '60': 'رجعت للمخزون',
  '100': 'مفقودة',
  '101': 'تالفة',
  '102': 'قيد التحقيق',
  '103': 'بانتظار قرارك',
  '104': 'مؤرشفة',
  '105': 'معلّقة',
};

/** Their «Send» type code: the only type whose state codes the table above reads. */
const SEND_TYPE = 10;

/** First word / the rest — Arabic names have no surname slot; the full name stays readable on their label. */
export function bostaName(full: string): { firstName: string; lastName: string } {
  const parts = (full || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: '', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

/**
 * THEIR FIRST LINE MUST BE «MORE THAN 5 CHARACTERS» (their docs). A short street («ش ٥») is joined to the district name
 * rather than refused: the driver reads both, and the district is the part their routing uses anyway.
 */
export function bostaFirstLine(address: string, districtName: string): string {
  const a = address.trim();
  if (a.length > 5) return a;
  return [districtName.trim(), a].filter(Boolean).join(' - ');
}

/** A bucket name for the outbound pacing that is not the key itself (FNV-1a: no crypto module, the browser imports this file). */
function bucketOf(apiKey: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < apiKey.length; i++) {
    h ^= apiKey.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `bosta:${h.toString(36)}`;
}

export class BostaAdapter implements CourierAdapter {
  readonly code = 'BOSTA';
  readonly name = 'Bosta';
  readonly automated = true;
  readonly needsCourierDistrict = true;

  private readonly base: string;
  private readonly http: typeof fetch;
  private readonly timeoutMs: number;

  constructor(readonly config: BostaConfig) {
    this.base = bostaBase(config.baseUrl);
    this.http = config.fetchImpl ?? fetch;
    this.timeoutMs = config.timeoutMs ?? BOSTA_TIMEOUT_MS;
  }

  /** Their words with the key taken out — a server that echoes the request would otherwise carry it to a screen or a log. */
  private scrub(text: string): string {
    const k = this.config.apiKey;
    if (!k || k.length < 4) return text;
    let out = text;
    for (const form of new Set([k, JSON.stringify(k).slice(1, -1)])) out = out.split(form).join('***');
    return out;
  }

  private refusal(status: number, text: string): BostaRefusal {
    let said = '';
    let errorCode: string | null = null;
    try {
      const parsed = JSON.parse(text) as { message?: unknown; errorCode?: unknown };
      if (typeof parsed?.message === 'string' && parsed.message.trim()) said = this.scrub(parsed.message).trim().slice(0, 300);
      if (parsed?.errorCode !== undefined && parsed.errorCode !== null) errorCode = String(parsed.errorCode).slice(0, 20);
    } catch {
      /* not JSON — the plain form below */
    }
    const who = this.config.courierName?.trim() || 'Bosta';
    if (said) return new BostaRefusal(`${who} رفض: ${said}${errorCode ? ` [${errorCode}]` : ''} (${status})`, status, said, errorCode);
    const plain = this.scrub(text).slice(0, 300).trim();
    return new BostaRefusal(`${who} ${status}: ${plain}`, status, plain, null);
  }

  private async call<T>(path: string, init: RequestInit, timeoutMs: number = this.timeoutMs): Promise<T> {
    const budget = AbortSignal.timeout(timeoutMs);
    const signal = init.signal ? AbortSignal.any([init.signal, budget]) : budget;
    /**
     * A WRITE THAT MAY HAVE BEEN DONE IS MARKED, so nobody presses it into a second parcel (code review, 26/12): a timeout,
     * a dropped connection after the request left, a 5xx from their edge (502/504 come from the CDN in front of them, after
     * the request may have reached their server), and a 200 we cannot read. Only an answer that clearly says no — a 4xx,
     * or their envelope's `success: false` — releases the claim. A read that drops is not marked (the poll simply asks again); a timeout is marked on any call, harmlessly for a read.
     */
    const write = String(init.method ?? 'GET').toUpperCase() !== 'GET';
    const maybeDone = <E extends Error>(e: E): E => (write ? markOutcomeUnknown(e) : e) as E;

    let res: Response;
    try {
      res = await this.http(`${this.base}${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', Authorization: this.config.apiKey, ...(init.headers ?? {}) },
        signal,
      });
    } catch (e) {
      if (budget.aborted) {
        throw markOutcomeUnknown(new Error(`${BOSTA_TIMEOUT_PREFIX}: لم تردّ Bosta خلال ${Math.round(timeoutMs / 1000)} ثانية على ${path.split('?')[0]}`));
      }
      // The address never resolved or nobody answered the door: the request never left, so nothing was done.
      if (neverLeft(e)) throw e;
      throw maybeDone(e instanceof Error ? e : new Error(String(e)));
    }

    let text: string;
    try {
      text = await res.text();
    } catch (e) {
      if (budget.aborted) throw markOutcomeUnknown(new Error(`${BOSTA_TIMEOUT_PREFIX}: انقطع ردّ Bosta قبل اكتماله على ${path.split('?')[0]}`));
      throw maybeDone(e instanceof Error ? e : new Error(String(e)));
    }
    if (!res.ok) {
      const refused = this.refusal(res.status, text);
      throw res.status >= 500 ? maybeDone(refused) : refused;
    }

    let body: unknown;
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      // 200 with a body that is not JSON: they answered yes, but not with anything we can read — on a write, maybe done.
      throw maybeDone(new BostaRefusal(`Bosta ${res.status}: ردّ غير مفهوم`, 502, this.scrub(text).slice(0, 200), null));
    }
    // Their envelope can say no with a 200: `{ success: false, message, errorCode }`.
    if (body && typeof body === 'object' && (body as { success?: unknown }).success === false) throw this.refusal(422, text);
    return body as T;
  }

  async createShipment(req: CourierShipmentRequest): Promise<CourierShipmentResult> {
    const district = req.district;
    if (!district?.districtId || !district.cityName) {
      // Dispatch refuses such an order before the claim (NO_COURIER_AREA); this is the last line for any other caller.
      throw new Error('المنطقة مش من قائمة Bosta — افتح الطلب واختار المنطقة من القائمة');
    }
    const address = (req.customer.address ?? '').trim();
    if (!address) throw new Error('الطلب بلا عنوان — اكتب العنوان بالطلب وأعد الترحيل');

    const name = bostaName(req.customer.fullName);
    const body = {
      type: SEND_TYPE,
      cod: req.codAmount,
      businessReference: req.merchantRef,
      ...(req.note ? { notes: String(req.note).slice(0, 500) } : {}),
      specs: { packageType: 'Parcel', packageDetails: { itemsCount: Math.max(1, req.pieces) } },
      dropOffAddress: {
        city: district.cityName,
        districtId: district.districtId,
        firstLine: bostaFirstLine(address, district.name),
      },
      receiver: {
        firstName: name.firstName || req.customer.fullName || '-',
        ...(name.lastName ? { lastName: name.lastName } : {}),
        phone: req.customer.phone,
        ...(req.customer.altPhone ? { secondPhone: req.customer.altPhone } : {}),
      },
      ...(this.config.businessLocationId?.trim() ? { businessLocationId: this.config.businessLocationId.trim() } : {}),
    };

    const created = await this.call<{ data?: { _id?: string; trackingNumber?: string | number } }>(
      '/deliveries?apiVersion=1',
      { method: 'POST', body: JSON.stringify(body) },
    );
    const tracking = created?.data?.trackingNumber;
    if (tracking === undefined || tracking === null || String(tracking).trim() === '') {
      // They answered yes without a number: the parcel may exist. Marked, so nobody presses it into a second one.
      throw markOutcomeUnknown(new Error('BOSTA_NO_TRACKING: ردّت Bosta بلا رقم تتبّع — راجع لوحة Bosta قبل إعادة الترحيل'));
    }
    return { trackingNumber: String(tracking).trim(), labelUrl: null, raw: { _id: created.data?._id ?? null } };
  }

  async fetchEvents(trackingNumbers: string[]): Promise<CourierEvent[]> {
    return paced(bucketOf(this.config.apiKey), limitFor('BOSTA'), trackingNumbers, async (tn) => {
      try {
        const res = await this.call<{
          data?: {
            state?: { code?: number | string; value?: string; exception?: { reason?: string } };
            type?: { code?: number | string; value?: string };
            exceptionReason?: string;
          };
        }>(`/deliveries/business/${encodeURIComponent(tn)}`, { method: 'GET' }, Math.min(this.timeoutMs, BOSTA_STATUS_TIMEOUT_MS));
        const data = res?.data ?? {};
        const code = data.state?.code === undefined || data.state?.code === null ? '' : String(data.state.code).trim();
        const typeRaw = data.type?.code;
        // Read as a Send only when they SAY it is one: a missing or unfamiliar type is prefixed too, so a return's 41 or 47
        // is never applied as «out for delivery» or «failed» on the order (code review, 26/12; see BOSTA_STATUS).
        const isSend = typeRaw !== undefined && typeRaw !== null && String(typeRaw).trim() !== '' && Number(typeRaw) === SEND_TYPE;
        const rawStatus = code && !isSend ? `T${String(typeRaw ?? '?').trim().slice(0, 10) || '?'}-${code}` : code;
        const why = (data.exceptionReason ?? data.state?.exception?.reason ?? '').toString().trim();
        const named = BOSTA_STATUS_AR[code] ?? data.state?.value ?? null;
        return {
          trackingNumber: tn,
          rawStatus,
          occurredAt: new Date(),
          status: this.mapStatus(rawStatus),
          // Their cod on the parcel is what they expect to collect, not proof that they did.
          collectedAmount: null,
          note: [named, why].filter(Boolean).join(' — ').slice(0, 200) || null,
          raw: { state: data.state ?? null, type: data.type ?? null },
        };
      } catch (e) {
        const errorClass: CourierErrorClass = e instanceof BostaRefusal ? errorClassOfHttpStatus(e.status) : 'UNREACHABLE';
        return {
          trackingNumber: tn,
          rawStatus: 'ERROR',
          occurredAt: new Date(),
          status: null,
          note: e instanceof Error ? e.message : 'تعذّر الاستعلام',
          errorClass,
        };
      }
    });
  }

  async cancelShipment(trackingNumber: string): Promise<void> {
    await this.call(`/deliveries/business/${encodeURIComponent(trackingNumber)}/terminate`, { method: 'DELETE' });
  }

  /** The account's pickup points — read-only, used by «اختبر الاتصال». */
  async pickupLocations(): Promise<{ id: string; name: string; isDefault: boolean }[]> {
    const res = await this.call<{ data?: { list?: { _id?: string; locationName?: string; isDefault?: boolean }[] } }>(
      '/pickup-locations',
      { method: 'GET' },
      Math.min(this.timeoutMs, BOSTA_STATUS_TIMEOUT_MS),
    );
    return (res?.data?.list ?? []).map((l) => ({ id: String(l._id ?? ''), name: String(l.locationName ?? ''), isDefault: l.isDefault === true }));
  }

  mapStatus(rawStatus: string): ShippingStatus | null {
    // Unknown (and every type-prefixed) code → null, never a near match. A wrong mapping moves money.
    return BOSTA_STATUS[(rawStatus ?? '').trim()] ?? null;
  }
}

/** A courier's Bosta account, as stored (encrypted) on its row. */
export interface BostaCredentials {
  platform: 'BOSTA';
  apiKey: string;
  businessLocationId?: string;
  baseUrl?: string;
}

/** True when a stored blob is a Bosta account (the LogesTechs blob has no `platform`). */
export function isBostaCredentials(c: unknown): c is BostaCredentials {
  return !!c && typeof c === 'object' && (c as { platform?: unknown }).platform === 'BOSTA';
}

/** The adapter for a stored account, or null when it is incomplete. */
export function bostaFromCredentials(c: unknown, courierName?: string | null): BostaAdapter | null {
  if (!isBostaCredentials(c) || typeof c.apiKey !== 'string' || c.apiKey.trim().length < 10) return null;
  return new BostaAdapter({
    apiKey: c.apiKey.trim(),
    baseUrl: c.baseUrl,
    businessLocationId: c.businessLocationId,
    ...(courierName?.trim() ? { courierName: courierName.trim() } : {}),
  });
}
