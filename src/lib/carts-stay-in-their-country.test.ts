import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/types/auth';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «كل بلد إله لحاله … والطلبات والسلات المهجورة» — THE OWNER, 2/12.
 *
 * Syria's abandoned carts never reach a Jordan-only agent, and Jordan's never a Syria-only one: not in the list, not in the
 * count on the menu, not as one cart opened by its id, not in the list of people a cart may be given to, and not by an
 * assignment. The store being worked is what `requireContext` returns (the agent can only enter her own country's stores);
 * the rules asked here are the ones the doors use, with the database mocked to EVALUATE their `where`.
 * ═══════════════════════════════════════════════════════════════════════
 */

type Cart = { id: string; productId: string | null; productStoreId: string | null; country: string | null; assignedToId: string | null; status: string };

const h = vi.hoisted(() => ({
  carts: [] as Cart[],
  people: new Map<string, string[]>(),
  db: {
    abandonedCart: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn(), groupBy: vi.fn(), update: vi.fn() },
    abandonedCartActivity: { create: vi.fn() },
    user: { findFirst: vi.fn(), findMany: vi.fn() },
    customer: { findMany: vi.fn(async () => []) },
    customerBlock: { findMany: vi.fn(async () => []) },
    order: { findMany: vi.fn(async () => []) },
    product: { findMany: vi.fn(async () => []) },
  },
  requireContext: vi.fn(),
  resolveAudience: vi.fn(),
  logAudit: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: async () => undefined }));
vi.mock('@/lib/geo-context', async (orig) => ({
  ...(await orig<typeof import('@/lib/geo-context')>()),
  requireContext: (...a: unknown[]) => h.requireContext(...a),
}));
vi.mock('@/lib/notification-audience', () => ({ resolveAudience: (...a: unknown[]) => h.resolveAudience(...a) }));

import { actOnCart, cartColleagues, cartStoreWhereFor } from './abandoned-carts';
import { GET as listCarts } from '@/app/api/abandoned-carts/route';
import { GET as cartSummary } from '@/app/api/abandoned-carts/summary/route';
import { GET as readCart } from '@/app/api/abandoned-carts/[id]/route';

/** A tiny evaluator of the `where` the cart doors build — enough of Prisma's shape to answer «would this row come back». */
function matches(row: Cart, w: unknown): boolean {
  if (!w || typeof w !== 'object') return true;
  return Object.entries(w as Record<string, unknown>).every(([k, v]) => {
    if (k === 'AND') return (v as unknown[]).every((x) => matches(row, x));
    if (k === 'OR') return (v as unknown[]).some((x) => matches(row, x));
    if (k === 'companyId') return true;
    if (k === 'product') return row.productStoreId === (v as { storeId: string }).storeId;
    if (k === 'productId' && v && typeof v === 'object') return row.productId !== null; // { not: null }
    if (k === 'id') return row.id === v;
    return (row as unknown as Record<string, unknown>)[k] === v;
  });
}
const pick = (a: { where: unknown }) => h.carts.filter((c) => matches(c, a.where));

type Grants = Record<string, { scope: string }>;
const person = (id: string, grants: Grants, role = 'EMPLOYEE'): SessionUser =>
  ({ id, name: id, email: `${id}@x.test`, role, status: 'ACTIVE', companyId: 'c1', permissions: [], effectiveGrants: { fullAccess: false, grants } }) as unknown as SessionUser;
const ALL = { scope: 'ALL_COMPANY' };
/** A Jordan-only supervisor of carts: sees the store's carts, works them and assigns them. */
const joSupervisor = person('jo-sup', { 'orders.view': ALL, 'orders.edit': ALL, 'orders.assign': ALL });
/** A Jordan-only agent. */
const joAgent = person('jo-agent', { 'orders.view': { scope: 'ASSIGNED' }, 'orders.contact_log': ALL });
/** A Syria-only agent. */
const syAgent = person('sy-agent', { 'orders.view': { scope: 'ASSIGNED' }, 'orders.contact_log': ALL });

const JO_STORE = { companyId: 'c1', storeId: 'store-jo', countryId: 'jo', country: { code: 'JO', timezone: 'Asia/Amman' } };
const SY_STORE = { companyId: 'c1', storeId: 'store-sy', countryId: 'sy', country: { code: 'SY', timezone: 'Asia/Damascus' } };

beforeEach(() => {
  vi.clearAllMocks();
  h.carts = [
    { id: 'jo-1', productId: 'p-jo', productStoreId: 'store-jo', country: 'JO', assignedToId: null, status: 'NEW' },
    { id: 'jo-2', productId: null, productStoreId: null, country: 'JO', assignedToId: null, status: 'NEW' },
    { id: 'sy-1', productId: 'p-sy', productStoreId: 'store-sy', country: 'SY', assignedToId: null, status: 'NEW' },
    { id: 'sy-2', productId: null, productStoreId: null, country: 'SY', assignedToId: null, status: 'NEW' },
    // A Syrian page's visitor whose product and country Zaki pages did not send: no country's to see but the owner's.
    { id: 'nowhere', productId: null, productStoreId: null, country: null, assignedToId: null, status: 'NEW' },
  ];
  h.db.abandonedCart.groupBy.mockImplementation(async (a: { where: unknown; by: string[] }) => {
    const rows = pick(a);
    return a.by[0] === 'status' ? [{ status: 'NEW', _count: { _all: rows.length } }] : rows.map((r) => ({ productId: r.productId }));
  });
  h.db.abandonedCart.findMany.mockImplementation(async (a: { where: unknown }) =>
    pick(a).map((c) => ({ ...c, phone: '0791234567', phoneNormalized: '791234567', region: null, product: null, assignedTo: null, order: null }))
  );
  h.db.abandonedCart.count.mockImplementation(async (a: { where: unknown }) => pick(a).length);
  h.db.abandonedCart.findFirst.mockImplementation(async (a: { where: unknown }) => pick(a)[0] ?? null);
  h.db.abandonedCart.update.mockResolvedValue({});
  h.db.user.findFirst.mockImplementation(async (a: { where: { id: string } }) => ({ id: a.where.id }));
  // Who reaches which store — what `resolveAudience` answers from the reach rule.
  h.people = new Map([
    ['store-jo', ['jo-sup', 'jo-agent']],
    ['store-sy', ['sy-agent']],
  ]);
  h.resolveAudience.mockImplementation(async (q: { storeId: string }) => (h.people.get(q.storeId) ?? []).map((id) => ({ id, name: id })));
});

const listed = async (user: SessionUser, ctx: typeof JO_STORE) => {
  h.requireContext.mockResolvedValue({ ...ctx, user });
  const res = await listCarts(new Request('https://x.test/api/abandoned-carts'));
  return (await res.json()) as { carts: { id: string }[]; facts: { all: number }; people: { id: string }[] };
};

describe('the list, the count and one cart — each country its own', () => {
  it('a Jordan-only agent sees Jordan’s carts and none of Syria’s — nor the cart of no known country', async () => {
    const body = await listed(joAgent, JO_STORE);
    expect(body.carts.map((c) => c.id).sort()).toEqual(['jo-1', 'jo-2']);
    expect(body.facts.all).toBe(2);
  });

  it('a Syria-only agent sees Syria’s and none of Jordan’s', async () => {
    const body = await listed(syAgent, SY_STORE);
    expect(body.carts.map((c) => c.id).sort()).toEqual(['sy-1', 'sy-2']);
  });

  it('the number on the menu counts the store’s own country only', async () => {
    h.requireContext.mockResolvedValue({ ...JO_STORE, user: joAgent });
    expect(await (await cartSummary()).json()).toEqual({ new: 2 });
  });

  it('NEGATIVE: a Syrian cart opened by its id from a Jordan store is «not found»', async () => {
    h.requireContext.mockResolvedValue({ ...JO_STORE, user: joAgent });
    for (const id of ['sy-1', 'sy-2', 'nowhere']) {
      const res = await readCart(new Request(`https://x.test/api/abandoned-carts/${id}`), { params: Promise.resolve({ id }) });
      expect(res.status, id).toBe(404);
    }
  });

  it('the cart of no known country stays visible to the owner (who sees every country) — never lost to everybody', () => {
    const owner = person('owner', { 'orders.view': ALL, 'geo.manage': ALL });
    expect(h.carts.filter((c) => matches(c, cartStoreWhereFor(owner, 'store-jo', 'JO'))).map((c) => c.id)).toContain('nowhere');
    expect(h.carts.filter((c) => matches(c, cartStoreWhereFor(joAgent, 'store-jo', 'JO'))).map((c) => c.id)).not.toContain('nowhere');
  });
});

describe('who a cart may be given to — each country its own', () => {
  it('the list of colleagues for a Jordan store has no Syria-only agent', async () => {
    const body = await listed(joSupervisor, JO_STORE);
    expect(body.people.map((p) => p.id)).toEqual(['jo-agent', 'jo-sup']);
    expect(h.resolveAudience).toHaveBeenCalledWith({ companyId: 'c1', storeId: 'store-jo', audience: { permission: 'orders.view' } });
    // Never the whole company's staff.
    expect(h.db.user.findMany).not.toHaveBeenCalled();
  });

  it('NEGATIVE: a Jordan cart cannot be assigned to a Syria-only agent — refused, nothing written', async () => {
    const r = await actOnCart(joSupervisor, 'c1', { id: 'jo-1', status: 'NEW', assignedToId: null }, { action: 'assign', userId: 'sy-agent' }, 'store-jo');
    expect(r).toMatchObject({ ok: false, status: 400 });
    expect(h.db.abandonedCart.update).not.toHaveBeenCalled();
  });

  it('…and the other way round: a Syrian cart is never given to a Jordan agent', async () => {
    const r = await actOnCart(joSupervisor, 'c1', { id: 'sy-1', status: 'NEW', assignedToId: null }, { action: 'assign', userId: 'jo-agent' }, 'store-sy');
    expect(r).toMatchObject({ ok: false, status: 400 });
  });

  it('a colleague of the same store is assigned as before', async () => {
    const r = await actOnCart(joSupervisor, 'c1', { id: 'jo-1', status: 'NEW', assignedToId: null }, { action: 'assign', userId: 'jo-agent' }, 'store-jo');
    expect(r).toMatchObject({ ok: true });
    expect(h.db.abandonedCart.update.mock.calls[0][0].data.assignedToId).toBe('jo-agent');
  });

  it('the assignment door passes the store being worked', async () => {
    const { PATCH } = await import('@/app/api/abandoned-carts/[id]/route');
    h.requireContext.mockResolvedValue({ ...JO_STORE, user: joSupervisor });
    const res = await PATCH(
      new Request('https://x.test/api/abandoned-carts/jo-1', { method: 'PATCH', body: JSON.stringify({ action: 'assign', userId: 'sy-agent' }) }),
      { params: Promise.resolve({ id: 'jo-1' }) }
    );
    expect(res.status).toBe(400);
    expect(h.db.abandonedCart.update).not.toHaveBeenCalled();
  });

  it('cartColleagues is sorted and asks the reach rule for the store', async () => {
    h.people.set('store-jo', ['zeina', 'amal']);
    expect((await cartColleagues('c1', 'store-jo')).map((p) => p.id)).toEqual(['amal', 'zeina']);
  });
});
