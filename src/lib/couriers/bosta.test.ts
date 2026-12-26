import { describe, expect, it, beforeEach } from 'vitest';
import { forgetOutboundLimits } from '../outbound-limit';
import { isOutcomeUnknown, isAutoApplicable, COURIER_CANNOT_ASSERT } from './types';
import {
  BostaAdapter,
  BostaRefusal,
  BOSTA_DEFAULT_BASE,
  BOSTA_STATUS,
  BOSTA_STATUS_AR,
  bostaBase,
  bostaFirstLine,
  bostaFromCredentials,
  bostaName,
  isBostaCredentials,
} from './bosta';
import { adapterFor, COURIER_PLATFORMS, manualAdapter } from './index';
import type { CourierShipmentRequest } from './types';

/**
 * BOSTA, AGAINST ITS OWN PUBLISHED CONTRACT (docs.bosta.co `api.yaml`): what goes on the wire, what comes back, and the
 * one rule every adapter keeps — a courier reports, it never decides delivered, returned or cancelled.
 */

const KEY = 'bosta-test-key-0123456789';

interface Seen {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

function fakeFetch(reply: (seen: Seen) => { status?: number; body?: unknown; text?: string } | Promise<never>) {
  const seen: Seen[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    const s: Seen = {
      url,
      method: String(init.method ?? 'GET'),
      headers: init.headers as Record<string, string>,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    };
    seen.push(s);
    const r = await reply(s);
    const text = r.text ?? (r.body === undefined ? '' : JSON.stringify(r.body));
    return new Response(text, { status: r.status ?? 200 });
  }) as unknown as typeof fetch;
  return { impl, seen };
}

const request = (over: Partial<CourierShipmentRequest> = {}): CourierShipmentRequest => ({
  orderId: 'o1',
  merchantRef: 'EG1-2026-0001',
  codAmount: 450,
  currencyCode: 'EGP',
  customer: { fullName: 'محمد أحمد علي', phone: '01012345678', altPhone: '01112345678', address: 'شارع التحرير عمارة 5', regionName: 'القاهرة' },
  pieces: 3,
  note: 'اتصل قبل',
  district: { districtId: 'KV9fhG8LRCU', cityId: 'FceDyHXwpSYYF9zGW', cityName: 'Cairo', name: 'وسط البلد' },
  ...over,
});

beforeEach(() => forgetOutboundLimits());

describe('creating a parcel', () => {
  it('sends their documented body: type 10, our COD, our order number, their district and city, the raw key', async () => {
    const { impl, seen } = fakeFetch(() => ({ body: { success: true, data: { _id: 'abc', trackingNumber: '5108002' } } }));
    const a = new BostaAdapter({ apiKey: KEY, fetchImpl: impl });
    const res = await a.createShipment(request());

    expect(res.trackingNumber).toBe('5108002');
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe(`${BOSTA_DEFAULT_BASE}/deliveries?apiVersion=1`);
    expect(seen[0].method).toBe('POST');
    // Raw, as their examples send it — no «Bearer».
    expect(seen[0].headers.Authorization).toBe(KEY);
    expect(seen[0].body).toEqual({
      type: 10,
      cod: 450,
      businessReference: 'EG1-2026-0001',
      notes: 'اتصل قبل',
      specs: { packageType: 'Parcel', packageDetails: { itemsCount: 3 } },
      dropOffAddress: { city: 'Cairo', districtId: 'KV9fhG8LRCU', firstLine: 'شارع التحرير عمارة 5' },
      receiver: { firstName: 'محمد', lastName: 'أحمد علي', phone: '01012345678', secondPhone: '01112345678' },
    });
  });

  it('names the pickup point only when the account has one', async () => {
    const { impl, seen } = fakeFetch(() => ({ body: { success: true, data: { trackingNumber: 7 } } }));
    await new BostaAdapter({ apiKey: KEY, fetchImpl: impl, businessLocationId: ' loc_1 ' }).createShipment(request());
    expect((seen[0].body as Record<string, unknown>).businessLocationId).toBe('loc_1');
  });

  it('never calls them without one of their districts or without an address', async () => {
    const { impl, seen } = fakeFetch(() => ({ body: { success: true, data: { trackingNumber: '1' } } }));
    const a = new BostaAdapter({ apiKey: KEY, fetchImpl: impl });
    await expect(a.createShipment(request({ district: undefined }))).rejects.toThrow(/قائمة Bosta/);
    await expect(a.createShipment(request({ customer: { ...request().customer, address: '  ' } }))).rejects.toThrow(/بلا عنوان/);
    expect(seen).toHaveLength(0);
  });

  it('a refusal is a refusal in their words, with the key scrubbed out and nothing marked «maybe sent»', async () => {
    const { impl } = fakeFetch(() => ({ status: 400, body: { success: false, message: `District Not Found for ${KEY}`, errorCode: 3003 } }));
    const err = await new BostaAdapter({ apiKey: KEY, fetchImpl: impl, courierName: 'بوسطة' }).createShipment(request()).catch((e) => e);
    expect(err).toBeInstanceOf(BostaRefusal);
    expect(err.message).toContain('بوسطة رفض');
    expect(err.message).toContain('[3003]');
    expect(err.message).not.toContain(KEY);
    expect(isOutcomeUnknown(err)).toBe(false);
  });

  it('a 200 that says success:false is still a refusal', async () => {
    const { impl } = fakeFetch(() => ({ status: 200, body: { success: false, message: 'Business location is required', errorCode: 1073 } }));
    const err = await new BostaAdapter({ apiKey: KEY, fetchImpl: impl }).createShipment(request()).catch((e) => e);
    expect(err).toBeInstanceOf(BostaRefusal);
    expect(err.errorCode).toBe('1073');
  });

  it('a yes without a tracking number may be a parcel: marked «outcome unknown», never retried into a second one', async () => {
    const { impl } = fakeFetch(() => ({ body: { success: true, data: { _id: 'x' } } }));
    const err = await new BostaAdapter({ apiKey: KEY, fetchImpl: impl }).createShipment(request()).catch((e) => e);
    expect(isOutcomeUnknown(err)).toBe(true);
  });

  it('a yes we cannot read, or a 5xx from their edge, may be a parcel: «outcome unknown»', async () => {
    for (const reply of [{ status: 200, text: '<html>ok</html>' }, { status: 502, text: 'Bad Gateway' }, { status: 504, body: { message: 'timeout' } }]) {
      const { impl } = fakeFetch(() => reply);
      const err = await new BostaAdapter({ apiKey: KEY, fetchImpl: impl }).createShipment(request()).catch((e) => e);
      expect(isOutcomeUnknown(err), JSON.stringify(reply)).toBe(true);
    }
  });

  it('a connection dropped after sending may be a parcel; a door nobody answered is a clear no', async () => {
    const failing = (code: string) =>
      (async () => {
        throw Object.assign(new TypeError('fetch failed'), { cause: { code } });
      }) as unknown as typeof fetch;
    const reset = await new BostaAdapter({ apiKey: KEY, fetchImpl: failing('ECONNRESET') }).createShipment(request()).catch((e) => e);
    expect(isOutcomeUnknown(reset)).toBe(true);
    const refused = await new BostaAdapter({ apiKey: KEY, fetchImpl: failing('ECONNREFUSED') }).createShipment(request()).catch((e) => e);
    expect(isOutcomeUnknown(refused)).toBe(false);
  });

  it('a create that times out is «outcome unknown»', async () => {
    const impl = ((_u: string, init: RequestInit) =>
      new Promise((_r, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted'))))) as unknown as typeof fetch;
    const err = await new BostaAdapter({ apiKey: KEY, fetchImpl: impl, timeoutMs: 20 }).createShipment(request()).catch((e) => e);
    expect(isOutcomeUnknown(err)).toBe(true);
    expect(String(err.message)).toContain('BOSTA_TIMEOUT');
  });
});

describe('reading a parcel', () => {
  it('maps a Send by its state code and keeps the code verbatim', async () => {
    const { impl, seen } = fakeFetch(() => ({ body: { success: true, data: { state: { code: 41, value: 'Picked up' }, type: { code: 10, value: 'Send' } } } }));
    const [e] = await new BostaAdapter({ apiKey: KEY, fetchImpl: impl }).fetchEvents(['5108002']);
    expect(seen[0].url).toBe(`${BOSTA_DEFAULT_BASE}/deliveries/business/5108002`);
    expect(e.rawStatus).toBe('41');
    expect(e.status).toBe('OUT_FOR_DELIVERY');
    expect(e.note).toContain(BOSTA_STATUS_AR['41']);
    expect(e.collectedAmount).toBeNull();
  });

  it('the same number on a parcel coming back is prefixed with its type and read by no table', async () => {
    const { impl } = fakeFetch(() => ({ body: { success: true, data: { state: { code: 41 }, type: { code: 20, value: 'RTO' } } } }));
    const [e] = await new BostaAdapter({ apiKey: KEY, fetchImpl: impl }).fetchEvents(['1']);
    expect(e.rawStatus).toBe('T20-41');
    expect(e.status).toBeNull();
  });

  it('a parcel whose type they do not name, or name in words, is not read as a Send', async () => {
    for (const [type, expected] of [[undefined, 'T?-41'], [{ code: 'RTO' }, 'TRTO-41'], [{ code: '10' }, '41']] as const) {
      forgetOutboundLimits();
      const { impl } = fakeFetch(() => ({ body: { success: true, data: { state: { code: 41 }, ...(type ? { type } : {}) } } }));
      const [e] = await new BostaAdapter({ apiKey: KEY, fetchImpl: impl }).fetchEvents(['1']);
      expect(e.rawStatus).toBe(expected);
      expect(e.status).toBe(expected === '41' ? 'OUT_FOR_DELIVERY' : null);
    }
  });

  it('tells the three failures apart: 404 unknown parcel, other 4xx refused, a dead server unreachable', async () => {
    for (const [status, cls] of [[404, 'UNKNOWN_PARCEL'], [401, 'REFUSED'], [503, 'UNREACHABLE']] as const) {
      forgetOutboundLimits();
      const { impl } = fakeFetch(() => ({ status, body: { success: false, message: 'x' } }));
      const [e] = await new BostaAdapter({ apiKey: KEY, fetchImpl: impl }).fetchEvents(['1']);
      expect(e.rawStatus).toBe('ERROR');
      expect(e.errorClass).toBe(cls);
    }
  });
});

describe('the rule every courier keeps', () => {
  it('delivered, returned and cancelled are named but never applied by the feed', () => {
    for (const code of ['45', '46', '48', '49']) {
      const status = BOSTA_STATUS[code]!;
      expect(COURIER_CANNOT_ASSERT).toContain(status);
      expect(isAutoApplicable({ trackingNumber: '1', rawStatus: code, occurredAt: new Date(), status })).toBe(false);
    }
  });

  it('an unknown code is null, never a near match; every mapped code has an Arabic name', () => {
    const a = new BostaAdapter({ apiKey: KEY });
    expect(a.mapStatus('999')).toBeNull();
    expect(a.mapStatus('')).toBeNull();
    for (const code of Object.keys(BOSTA_STATUS)) expect(BOSTA_STATUS_AR[code]).toBeTruthy();
  });
});

describe('cancelling', () => {
  it('asks their terminate door, and only a clear yes resolves', async () => {
    const { impl, seen } = fakeFetch(() => ({ body: { success: true, message: 'Delivery has been terminated successfully.' } }));
    await new BostaAdapter({ apiKey: KEY, fetchImpl: impl }).cancelShipment('5108002');
    expect(seen[0].method).toBe('DELETE');
    expect(seen[0].url).toBe(`${BOSTA_DEFAULT_BASE}/deliveries/business/5108002/terminate`);

    const refused = fakeFetch(() => ({ status: 403, body: { success: false, message: 'Access to the requested resource is forbidden', errorCode: 1008 } }));
    await expect(new BostaAdapter({ apiKey: KEY, fetchImpl: refused.impl }).cancelShipment('1')).rejects.toBeInstanceOf(BostaRefusal);
  });
});

describe('the account', () => {
  it('only a complete stored Bosta blob makes an adapter; a LogesTechs blob is not one', () => {
    expect(bostaFromCredentials({ platform: 'BOSTA', apiKey: KEY })).toBeInstanceOf(BostaAdapter);
    expect(bostaFromCredentials({ platform: 'BOSTA', apiKey: 'short' })).toBeNull();
    expect(bostaFromCredentials({ email: 'a@b.c', password: 'x', companyId: 1 })).toBeNull();
    expect(isBostaCredentials({ email: 'a@b.c' })).toBe(false);
  });

  it('a courier on Bosta with no readable account stays manual', () => {
    expect(adapterFor({ code: 'BOSTA', adapterCode: 'BOSTA', apiEnabled: true, apiCredentials: null })).toBe(manualAdapter);
    expect(adapterFor({ code: 'BOSTA', adapterCode: 'BOSTA', apiEnabled: false })).toBe(manualAdapter);
  });

  it('is offered on the courier screen as a platform', () => {
    expect(COURIER_PLATFORMS.some((p) => p.code === 'BOSTA' && p.automated)).toBe(true);
  });

  it('the pickup points are read from their list door', async () => {
    const { impl, seen } = fakeFetch(() => ({ body: { success: true, data: { list: [{ _id: 'yfWPU0tP2', locationName: 'المستودع', isDefault: true }] } } }));
    const points = await new BostaAdapter({ apiKey: KEY, fetchImpl: impl }).pickupLocations();
    expect(seen[0].url).toBe(`${BOSTA_DEFAULT_BASE}/pickup-locations`);
    expect(points).toEqual([{ id: 'yfWPU0tP2', name: 'المستودع', isDefault: true }]);
  });
});

describe('small rules', () => {
  it('a blank or broken API address is the official one', () => {
    expect(bostaBase('')).toBe(BOSTA_DEFAULT_BASE);
    expect(bostaBase(undefined)).toBe(BOSTA_DEFAULT_BASE);
    expect(bostaBase('app.bosta.co/api/v2/')).toBe('https://app.bosta.co/api/v2');
    expect(bostaBase('https://stg-app.bosta.co/api/v2')).toBe('https://stg-app.bosta.co/api/v2');
    expect(bostaBase('ftp://x')).toBe(BOSTA_DEFAULT_BASE);
  });

  it('never points the key at a host that is not theirs, nor over plain http', () => {
    for (const bad of [
      'http://app.bosta.co/api/v2',
      'https://169.254.169.254/latest/meta-data',
      'https://10.0.0.5/x',
      'https://evil.com/app.bosta.co',
      'https://app.bosta.co.evil.com/api/v2',
      'https://evilbosta.co/api',
      'https://user:pw@app.bosta.co/api/v2',
      'https://app.bosta.co:8443/api/v2',
      'https://app.bosta.co/api/v2?x=1',
    ]) {
      expect(bostaBase(bad)).toBe(BOSTA_DEFAULT_BASE);
    }
  });

  it('a short street is joined to the district, since their first line must be more than five characters', () => {
    expect(bostaFirstLine('ش 5', 'مدينة نصر')).toBe('مدينة نصر - ش 5');
    expect(bostaFirstLine('شارع عباس العقاد', 'مدينة نصر')).toBe('شارع عباس العقاد');
  });

  it('a one-word name is a first name with no last name', () => {
    expect(bostaName('محمد')).toEqual({ firstName: 'محمد', lastName: '' });
    expect(bostaName(' محمد  عبد الله ')).toEqual({ firstName: 'محمد', lastName: 'عبد الله' });
  });
});
