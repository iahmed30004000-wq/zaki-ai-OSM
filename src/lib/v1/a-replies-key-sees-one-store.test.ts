import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — ONE STORE PER REPLIES KEY (2026-12-03, Zaki AI Replies per Facebook page)
 *
 *  1. Every replies route (products, customers/lookup, orders, an order by id, its notes, amend, cancel) asks
 *     `requireSystemToken` with `REPLIES_DOOR`, so a key bound to one store or country is accepted there.
 *  2. A key bound to nothing (every key made before) behaves exactly as before: no query is narrowed and the
 *     idempotency key is stored as it was.
 *  3. A store-bound key: the catalogue it reads is its store's; an order it places is priced from its store's products
 *     only (another store's code is PRODUCT_UNKNOWN); an order by id, a note, an amend or a cancel reaches only its
 *     store's orders (another's is 404 «No such order»); the customer history is its store's; its idempotency keys are
 *     its own.
 *  4. The media buyer's door still refuses a bound key.
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => ({
  db: {
    product: { findMany: vi.fn() },
    order: { findFirst: vi.fn(), aggregate: vi.fn() },
    customer: { findMany: vi.fn() },
    store: { findMany: vi.fn() },
  },
  requireSystemToken: vi.fn(),
  claimIdempotency: vi.fn(),
  rememberIdempotency: vi.fn(),
  releaseIdempotency: vi.fn(),
  activeOffersFor: vi.fn(),
  availableStock: vi.fn(),
  activeBlock: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/v1/system-token', async () => {
  const real = await vi.importActual<typeof import('./system-token')>('./system-token');
  return { ...real, requireSystemToken: (...a: unknown[]) => h.requireSystemToken(...a) };
});
vi.mock('@/lib/v1/idempotency', async () => {
  const real = await vi.importActual<typeof import('./idempotency')>('./idempotency');
  return {
    ...real,
    claimIdempotency: (...a: unknown[]) => h.claimIdempotency(...a),
    rememberIdempotency: (...a: unknown[]) => h.rememberIdempotency(...a),
    releaseIdempotency: (...a: unknown[]) => h.releaseIdempotency(...a),
  };
});
vi.mock('@/lib/offers', async () => {
  const real = await vi.importActual<typeof import('../offers')>('../offers');
  return { ...real, activeOffersFor: (...a: unknown[]) => h.activeOffersFor(...a) };
});
vi.mock('@/lib/reservation', async () => {
  const real = await vi.importActual<typeof import('../reservation')>('../reservation');
  return { ...real, availableStock: (...a: unknown[]) => h.availableStock(...a) };
});
vi.mock('@/lib/blacklist', async () => {
  const real = await vi.importActual<typeof import('../blacklist')>('../blacklist');
  return { ...real, activeBlock: (...a: unknown[]) => h.activeBlock(...a) };
});

import { GET as listProducts } from '@/app/api/v1/products/route';
import { GET as lookup } from '@/app/api/v1/customers/lookup/route';
import { POST as placeOrder } from '@/app/api/v1/orders/route';
import { GET as readOrder } from '@/app/api/v1/orders/[id]/route';
import { POST as addNote } from '@/app/api/v1/orders/[id]/notes/route';
import { loadOwnOrder } from './order-amend';
import { REPLIES_DOOR, idempotencySlot, ordersInScope } from './landing-country';
import { REPLIES_SCOPES, type SystemCaller } from './system-token';

const JO = 'jo-country';
const STORE = 'store-a';

const caller = (bound: { countryId?: string; storeId?: string } = {}): SystemCaller =>
  ({ tokenId: 't1', companyId: 'c1', system: 'replies', scopes: [...REPLIES_SCOPES], ...bound }) as SystemCaller;

const get = (path: string) => new Request(`https://oms.test${path}`);
const post = (path: string, body: unknown, key = 'k-1') =>
  new Request(`https://oms.test${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'idempotency-key': key },
    body: JSON.stringify(body),
  });
const params = (id: string) => ({ params: Promise.resolve({ id }) });

const ORDER_BODY = {
  customer: { name: 'زبون تجربة', phone: '0790000000', city: 'عمان', address: 'شارع ١' },
  items: [{ product_code: 'OTHER-STORE-SKU', quantity: 1 }],
};

beforeEach(() => {
  vi.clearAllMocks();
  h.db.product.findMany.mockResolvedValue([]);
  h.db.order.findFirst.mockResolvedValue(null);
  h.db.customer.findMany.mockResolvedValue([]);
  h.db.store.findMany.mockResolvedValue([]);
  h.claimIdempotency.mockResolvedValue(null);
  h.activeBlock.mockResolvedValue(null);
});

describe('1 · every replies route opens with REPLIES_DOOR', () => {
  it('so a bound key is let in at the replies door', async () => {
    h.requireSystemToken.mockResolvedValue(caller({ countryId: JO, storeId: STORE }));
    await listProducts(get('/api/v1/products'));
    await lookup(get('/api/v1/customers/lookup?phone=0790000000'));
    await placeOrder(post('/api/v1/orders', ORDER_BODY));
    await readOrder(get('/api/v1/orders/o1'), params('o1'));
    await addNote(post('/api/v1/orders/o1/notes', { note: 'اتصلنا فيه' }), params('o1'));
    const opts = h.requireSystemToken.mock.calls.map((c) => c[2]);
    expect(opts).toHaveLength(5);
    for (const o of opts) expect(o).toBe(REPLIES_DOOR);
    expect(REPLIES_DOOR).toEqual({ countryAware: true });
  });
});

describe('2 · a key bound to nothing reads exactly what it read before', () => {
  beforeEach(() => h.requireSystemToken.mockResolvedValue(caller()));

  it('products: the same WHERE as before', async () => {
    await listProducts(get('/api/v1/products'));
    expect(h.db.product.findMany.mock.calls[0][0].where).toEqual({ companyId: 'c1', status: 'ACTIVE', store: { isTest: false } });
  });

  it('an order: priced from the whole company, its idempotency key unchanged', async () => {
    const res = await placeOrder(post('/api/v1/orders', ORDER_BODY, 'key-unbound'));
    expect(res.status).toBe(422);
    expect(h.db.product.findMany.mock.calls[0][0].where).toEqual({
      companyId: 'c1',
      sku: { in: ['OTHER-STORE-SKU'] },
      status: 'ACTIVE',
      store: { isTest: false },
    });
    expect(h.claimIdempotency.mock.calls[0][1]).toBe('key-unbound');
    expect(h.releaseIdempotency).toHaveBeenCalledWith('c1', 'key-unbound');
  });

  it('an order by id, and the order amend/cancel load: id and company only', async () => {
    await readOrder(get('/api/v1/orders/o1'), params('o1'));
    expect(h.db.order.findFirst.mock.calls[0][0].where).toEqual({ id: 'o1', companyId: 'c1' });
    await expect(loadOwnOrder(caller(), 'o2')).rejects.toMatchObject({ status: 404 });
    expect(h.db.order.findFirst.mock.calls[1][0].where).toEqual({ id: 'o2', companyId: 'c1', source: 'replies' });
  });

  it('the customer lookup: the company’s real stores', async () => {
    await lookup(get('/api/v1/customers/lookup?phone=0790000000'));
    const where = h.db.customer.findMany.mock.calls[0][0].where;
    expect(where.store).toEqual({ isTest: false });
    expect(where.AND).toBeUndefined();
  });

  it('and the scope helper adds nothing at all', () => {
    expect(ordersInScope({ countryId: null, storeId: null })).toEqual({});
  });
});

describe('3 · a store-bound key sees and writes its store only', () => {
  beforeEach(() => h.requireSystemToken.mockResolvedValue(caller({ countryId: JO, storeId: STORE })));

  it('the catalogue is its store’s', async () => {
    await listProducts(get('/api/v1/products'));
    expect(h.db.product.findMany.mock.calls[0][0].where).toEqual({
      companyId: 'c1',
      status: 'ACTIVE',
      store: { isTest: false },
      AND: [{ store: { countryId: JO, id: STORE } }],
    });
  });

  it('an order is priced from its store only: another store’s code is PRODUCT_UNKNOWN, and the key is its own', async () => {
    const res = await placeOrder(post('/api/v1/orders', ORDER_BODY, 'key-bound'));
    expect(res.status).toBe(422);
    expect((await res.json()).error.code).toBe('PRODUCT_UNKNOWN');
    expect(h.db.product.findMany.mock.calls[0][0].where.AND).toEqual([{ store: { countryId: JO, id: STORE } }]);
    const slot = idempotencySlot(caller({ countryId: JO, storeId: STORE }), 'key-bound');
    expect(slot).not.toBe('key-bound');
    expect(h.claimIdempotency.mock.calls[0][1]).toBe(slot);
    expect(h.releaseIdempotency).toHaveBeenCalledWith('c1', slot);
  });

  it('an order by id, a note, an amend or a cancel reach only its store’s orders — another’s is 404', async () => {
    const res = await readOrder(get('/api/v1/orders/o1'), params('o1'));
    expect(res.status).toBe(404);
    const note = await addNote(post('/api/v1/orders/o1/notes', { note: 'اتصلنا فيه' }), params('o1'));
    expect(note.status).toBe(404);
    await expect(loadOwnOrder(caller({ countryId: JO, storeId: STORE }), 'o1')).rejects.toMatchObject({ status: 404 });
    const scoped = { AND: [{ storeId: STORE }, { OR: [{ countryId: JO }, { countryId: null, store: { countryId: JO } }] }] };
    for (const [args] of h.db.order.findFirst.mock.calls) expect(args.where).toMatchObject(scoped);
    // A 404 burns no key.
    expect(h.claimIdempotency).not.toHaveBeenCalled();
  });

  it('the customer history is its store’s; the blacklist stays the company’s', async () => {
    const res = await lookup(get('/api/v1/customers/lookup?phone=0790000000'));
    expect(res.status).toBe(200);
    expect(h.db.customer.findMany.mock.calls[0][0].where.AND).toEqual([{ store: { countryId: JO, id: STORE } }]);
    expect(h.activeBlock).toHaveBeenCalledWith(expect.anything(), 'c1', '0790000000');
  });
});

describe('3b · a key bound to a country only', () => {
  it('reads that country’s orders: the order’s own country, else its store’s', () => {
    expect(ordersInScope({ countryId: JO })).toEqual({
      AND: [{ OR: [{ countryId: JO }, { countryId: null, store: { countryId: JO } }] }],
    });
  });
});

describe('4 · the media buyer’s door still refuses a bound key', () => {
  it('requireSystemToken without REPLIES_DOOR', async () => {
    const real = await vi.importActual<typeof import('./system-token')>('./system-token');
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const src = readFileSync(join(process.cwd(), 'src/app/api/v1/orders/attribution/route.ts'), 'utf8');
    expect(src).not.toMatch(/REPLIES_DOOR|LANDING_DOOR|countryAware/);
    expect(typeof real.requireSystemToken).toBe('function');
  });
});
