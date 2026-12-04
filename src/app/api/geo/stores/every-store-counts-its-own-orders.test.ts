import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «كل متجر بيعدّ طلباته» (the owner, 3/12/2026): «اي متجر جديد يبدا يعد الطلبات من جديد».
 *
 * The order number's prefix was the COUNTRY's, and both countries said «ORD», so every store of the company shared one
 * counter (ORD-2026-10034). Now each store has its own prefix — SY1, SY2, JO1 — and `nextOrderNumber` continues from
 * the highest number OF THAT PREFIX, so a store counts from 0001 by itself.
 *
 * These are the two doors that give a store its prefix: a new store gets the first free one of its country, and the
 * owner may change it on the store's row — never to one another store holds, which would share a counter again.
 */

const { db, logAudit } = vi.hoisted(() => ({
  db: {
    store: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), create: vi.fn(), count: vi.fn() },
    country: { findFirst: vi.fn() },
    storePage: { createMany: vi.fn() },
    landingPage: { findFirst: vi.fn() },
    product: { count: vi.fn() },
    $transaction: vi.fn(),
  },
  logAudit: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/auth', () => ({ requireCompanyTenant: async () => ({ user: { id: 'u1' }, companyId: 'c1' }) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined }));
vi.mock('@/lib/geo-context', () => ({ geoReach: async () => null, standingStoreId: async () => null }));
vi.mock('@/lib/landing-domain', () => ({ validateDomain: (d: string) => ({ ok: true, domain: d }), forgetHost: vi.fn(), dashboardHosts: () => [] }));

import { PATCH } from './[id]/route';
import { POST } from './route';

const ID = '11111111-1111-4111-8111-111111111111';
const SY = '22222222-2222-4222-8222-222222222222';
const patch = (body: unknown) =>
  PATCH(new Request('http://localhost/x', { method: 'PATCH', body: JSON.stringify(body) }), { params: Promise.resolve({ id: ID }) });
const post = (body: unknown) => POST(new Request('http://localhost/x', { method: 'POST', body: JSON.stringify(body) }));

/** The company's stores and their prefixes. */
let stores: { id: string; name: string; orderPrefix: string | null }[];
let before: Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  before = {
    id: ID, companyId: 'c1', slug: 'mine', name: 'كاما', type: 'MULTI_PRODUCT', status: 'ACTIVE',
    storefrontEnabled: false, landingPageId: null, domain: null, isTest: false, orderPrefix: 'SY1',
  };
  stores = [
    { id: ID, name: 'كاما', orderPrefix: 'SY1' },
    { id: 's2', name: 'البيتشو', orderPrefix: 'SY2' },
    { id: 's3', name: 'متجر الأردن', orderPrefix: 'JO1' },
  ];
  db.store.findFirst.mockImplementation(async ({ where }: { where: Record<string, any> }) => {
    if (where.id === ID) return before;
    if (where.orderPrefix) {
      return stores.find((s) => s.orderPrefix === where.orderPrefix && s.id !== where.id?.not) ?? null;
    }
    return null;
  });
  db.store.findMany.mockImplementation(async ({ where }: { where: Record<string, any> }) =>
    stores.filter((s) => s.orderPrefix?.startsWith(where.orderPrefix.startsWith)).map((s) => ({ orderPrefix: s.orderPrefix }))
  );
  db.store.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ ...before, ...data }));
  db.store.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'new', ...data }));
  db.store.count.mockResolvedValue(1);
  db.product.count.mockResolvedValue(0);
  db.landingPage.findFirst.mockResolvedValue(null);
  db.country.findFirst.mockResolvedValue({ id: SY, code: 'SY' });
  db.$transaction.mockImplementation(async (fn: any) => fn(db));
});

describe('a new store gets its own counter', () => {
  it('the first free prefix of its country: SY1 and SY2 are taken, so «SY3»', async () => {
    const res = await post({ countryId: SY, name: 'متجر جديد', slug: 'new-shop' });
    expect(res.status).toBe(201);
    expect(db.store.create.mock.calls[0][0].data.orderPrefix).toBe('SY3');
    // Looked up in THIS company only.
    expect(db.store.findMany.mock.calls[0][0].where).toMatchObject({ companyId: 'c1', orderPrefix: { startsWith: 'SY' } });
  });

  it('the first store of a country is «…1»', async () => {
    db.country.findFirst.mockResolvedValue({ id: SY, code: 'IQ' });
    await post({ countryId: SY, name: 'متجر العراق', slug: 'iraq' });
    expect(db.store.create.mock.calls[0][0].data.orderPrefix).toBe('IQ1');
  });

  it('a gap is filled, never a taken one reused', async () => {
    stores = [{ id: 'a', name: 'a', orderPrefix: 'SY1' }, { id: 'c', name: 'c', orderPrefix: 'SY3' }];
    await post({ countryId: SY, name: 'متجر', slug: 'gap' });
    expect(db.store.create.mock.calls[0][0].data.orderPrefix).toBe('SY2');
  });

  it('the body cannot choose it at creation — the door gives it', async () => {
    const res = await post({ countryId: SY, name: 'متجر', slug: 'pick', orderPrefix: 'SY1' });
    // The create schema drops it; the store still gets a free one, never another store's.
    expect(res.status).toBe(201);
    expect(db.store.create.mock.calls[0][0].data.orderPrefix).toBe('SY3');
  });
});

describe('the owner changes it on the store row', () => {
  it('saves a free prefix, in capitals', async () => {
    const res = await patch({ orderPrefix: 'kama' });
    expect(res.status).toBe(200);
    expect(db.store.update.mock.calls[0][0].data).toEqual({ orderPrefix: 'KAMA' });
  });

  it('refuses one another store holds — in words, naming that store — and writes nothing', async () => {
    const res = await patch({ orderPrefix: 'SY2' });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('ORDER_PREFIX_TAKEN');
    expect(body.error).toContain('البيتشو');
    expect(db.store.update).not.toHaveBeenCalled();
  });

  it('saving its own prefix again is not a clash', async () => {
    expect((await patch({ orderPrefix: 'SY1' })).status).toBe(200);
  });

  it('refuses a prefix an order number cannot carry', async () => {
    for (const bad of ['S', 'SY-1', 'TOOLONG7', 'سوريا', '']) {
      expect((await patch({ orderPrefix: bad })).status, bad).toBe(400);
    }
    expect(db.store.update).not.toHaveBeenCalled();
  });
});
