import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «كل بلد إله لحاله … التوكن … وما في أي إشي مشترك» — THE OWNER, 2/12.
 *
 * A confirmed order of store A reaches Meta with store A's token ONLY: never store B's, and never the company-wide one
 * once store A holds a token of its own. A store nobody has given a token keeps the company-wide one, exactly as it
 * worked before (the fallback), and loses it the moment it gets its own. Meta itself is never called: the HTTP client
 * (`sendEvents`) is mocked, and the tokens are sealed and opened with the application's real key.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, sendEvents } = vi.hoisted(() => ({
  db: {
    order: { findFirst: vi.fn() },
    customConversion: { findMany: vi.fn() },
    trackingPixel: { findMany: vi.fn() },
    conversionDelivery: { createMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  },
  sendEvents: vi.fn(),
}));
vi.mock('../db', () => ({ db }));
vi.mock('./meta-capi', async (orig) => ({
  ...(await orig<typeof import('./meta-capi')>()),
  sendEvents: (...a: unknown[]) => sendEvents(...a),
}));

import { encryptSecret } from '../secrets';
import { deliverConversion, queueConversions } from './emit';
import { nearestServerPixels } from '../tracking/tracking-types';

type Px = { id: string; pixelId: string; storeId: string | null; countryId: string | null; token: string; enc?: string };

const STORE_A = { storeId: 'store-a', countryId: 'sy' };
const STORE_B = { storeId: 'store-b', countryId: 'jo' };

let PIXELS: Px[];

/** One conversion per pixel, at confirmation. */
const conversionOf = (p: Px) => ({ id: `conv-${p.id}`, pixelId: p.id, pixel: { scope: 'GLOBAL', storeId: p.storeId, countryId: p.countryId } });

function world(pixels: Px[]) {
  db.customConversion.findMany.mockResolvedValue(pixels.map(conversionOf));
  db.trackingPixel.findMany.mockResolvedValue(pixels.map((p) => ({ id: p.id, storeId: p.storeId, countryId: p.countryId })));
}

/** Queue the order's conversions, then send every row that was queued — and say which tokens left. */
async function confirmAndSend(origin: { storeId: string; countryId: string }, pixels: Px[]): Promise<string[]> {
  world(pixels);
  db.order.findFirst.mockResolvedValue({ source: 'Landing Page', landingPageId: 'lp-1', ccSender: null, ...origin });
  await queueConversions('co', 'order.confirmed', 'o1');
  const rows = (db.conversionDelivery.createMany.mock.calls.at(-1)?.[0]?.data ?? []) as { conversionId: string; eventId: string }[];
  for (const r of rows) {
    const p = pixels.find((x) => `conv-${x.id}` === r.conversionId)!;
    db.conversionDelivery.findUnique.mockResolvedValueOnce({
      id: `d-${p.id}`, eventId: r.eventId, attempts: 0,
      conversion: {
        eventName: 'ConfirmedOrder', trigger: 'order.confirmed', valueSource: 'ORDER_TOTAL',
        pixel: { pixelId: p.pixelId, capiDatasetId: null, capiToken: p.enc, capiTestCode: null, platform: 'META' },
      },
      order: {
        id: 'o1', orderNumber: 'SY-1', totalAmount: 25, collectedAmount: null, currency: 'SYP',
        createdAt: new Date(), confirmedAt: new Date(), deliveredAt: null,
        productId: 'p1', landingPageId: 'lp-1', landingPage: { slug: 'offer' }, country: { code: 'SY' },
        customer: { id: 'c1', fullName: 'زبون', phone: '0931234567', rawPhone: null, city: 'دمشق' },
        fbcEnc: null, fbpEnc: null, clientUserAgent: null, ccSender: null,
      },
    });
    await deliverConversion(`d-${p.id}`);
  }
  return sendEvents.mock.calls.map((c) => c[1] as string);
}

beforeAll(() => {
  process.env.APP_ENCRYPTION_KEY = 'd'.repeat(64);
});

beforeEach(() => {
  vi.clearAllMocks();
  PIXELS = [
    { id: 'px-a', pixelId: '111111111111111', ...STORE_A, token: 'TOKEN-OF-STORE-A-xxxxxxxx' },
    { id: 'px-b', pixelId: '222222222222222', ...STORE_B, token: 'TOKEN-OF-STORE-B-xxxxxxxx' },
    { id: 'px-co', pixelId: '333333333333333', storeId: null, countryId: null, token: 'TOKEN-SHARED-COMPANY-xxxx' },
  ].map((p) => ({ ...p, enc: encryptSecret(p.token) }));
  db.conversionDelivery.createMany.mockImplementation(async (a: { data: unknown[] }) => ({ count: a.data.length }));
  db.conversionDelivery.update.mockResolvedValue({});
  sendEvents.mockResolvedValue({ received: 1, traceId: 't' });
});

describe('a confirmed order is sent with its own store’s token', () => {
  it('store A’s order → store A’s token only: never store B’s, never the shared one', async () => {
    const tokens = await confirmAndSend(STORE_A, PIXELS);
    expect(tokens).toEqual(['TOKEN-OF-STORE-A-xxxxxxxx']);
    expect(sendEvents.mock.calls[0][0]).toBe('111111111111111');
  });

  it('store B’s order → store B’s token only', async () => {
    const tokens = await confirmAndSend(STORE_B, PIXELS);
    expect(tokens).toEqual(['TOKEN-OF-STORE-B-xxxxxxxx']);
  });

  it('a store with no token of its own keeps the shared one, as before — and never borrows another store’s', async () => {
    const tokens = await confirmAndSend({ storeId: 'store-c', countryId: 'sy' }, PIXELS);
    expect(tokens).toEqual(['TOKEN-SHARED-COMPANY-xxxx']);
    expect(tokens).not.toContain('TOKEN-OF-STORE-A-xxxxxxxx');
  });

  it('with no shared token either, a store without its own sends nothing at all', async () => {
    const tokens = await confirmAndSend({ storeId: 'store-c', countryId: 'sy' }, PIXELS.filter((p) => p.id !== 'px-co'));
    expect(tokens).toEqual([]);
    expect(db.conversionDelivery.createMany).not.toHaveBeenCalled();
  });

  it('a store’s pixel with its token SWITCHED OFF (or removed) gives the store back to the shared one', async () => {
    // `queueConversions` reads only pixels that are on and hold a token; px-a is not one any more.
    const withoutA = PIXELS.filter((p) => p.id !== 'px-a');
    const tokens = await confirmAndSend(STORE_A, withoutA);
    expect(tokens).toEqual(['TOKEN-SHARED-COMPANY-xxxx']);
  });

  it('the pixels the rule reads are the ones that can send: Meta, on, holding a token — whatever their conversions', async () => {
    await confirmAndSend(STORE_A, PIXELS);
    expect(db.trackingPixel.findMany.mock.calls[0][0].where).toEqual({ companyId: 'co', platform: 'META', enabled: true, capiToken: { not: null } });
    // The token never leaves this query: only where the pixel fires.
    expect(db.trackingPixel.findMany.mock.calls[0][0].select).toEqual({ id: true, storeId: true, countryId: true });
  });
});

describe('the rule itself — the nearest scope holding a token', () => {
  const px = (id: string, storeId: string | null, countryId: string | null) => ({ id, storeId, countryId });
  const all = [px('a', 'store-a', null), px('sy', null, 'sy'), px('jo', null, 'jo'), px('co', null, null)];
  const ids = (o: { storeId: string | null; countryId: string | null }, list = all) => nearestServerPixels(list, o).map((p) => p.id);

  it('own store › its country › the company — and never another store or country', () => {
    expect(ids({ storeId: 'store-a', countryId: 'sy' })).toEqual(['a']);
    expect(ids({ storeId: 'store-x', countryId: 'sy' })).toEqual(['sy']);
    expect(ids({ storeId: 'store-y', countryId: 'jo' })).toEqual(['jo']);
    expect(ids({ storeId: 'store-z', countryId: 'eg' })).toEqual(['co']);
    expect(ids({ storeId: null, countryId: null })).toEqual(['co']);
    expect(ids({ storeId: 'store-z', countryId: 'eg' }, all.filter((p) => p.id !== 'co'))).toEqual([]);
  });

  it('two pixels of the same store both hear it — both are its own', () => {
    expect(ids({ storeId: 'store-a', countryId: 'sy' }, [...all, px('a2', 'store-a', null)])).toEqual(['a', 'a2']);
  });
});
