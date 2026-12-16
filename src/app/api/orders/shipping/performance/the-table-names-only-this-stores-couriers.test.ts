import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-12 · A-126 — THE COURIERS' TABLE NAMES ONLY THIS STORE'S COURIERS.
 *
 * `GET /api/orders/shipping/performance` listed the couriers by `{ companyId }`: every store's courier came back with its
 * id, name and code — the source of the id the eight doors then accepted. The counts were already this store's; the list
 * now is too: `courierScope(companyId, storeId)`, the one rule of `src/lib/couriers/scope.ts`. A courier switched off
 * still has its record, so it stays listed (it is a read).
 *
 * The courier table answers `findMany` by the `where` it is given.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext } = vi.hoisted(() => ({
  db: { deliveryProvider: { findMany: vi.fn() }, order: { groupBy: vi.fn(), findMany: vi.fn() } },
  requireContext: vi.fn(),
}));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ can: () => true }));

import { GET } from './route';

const COURIERS = [
  { id: 'ours', companyId: 'c1', storeId: 's1', isActive: true, name: 'شركة هذا المتجر', code: 'ONE' },
  { id: 'ours-off', companyId: 'c1', storeId: 's1', isActive: false, name: 'شركة موقوفة', code: 'OFF' },
  { id: 'next-door', companyId: 'c1', storeId: 's2', isActive: true, name: 'شركة متجر آخر', code: 'TWO' },
  { id: 'nowhere', companyId: 'c1', storeId: null, isActive: true, name: 'شركة غير مُسنَدة', code: 'NUL' },
];

function findMany(where: Record<string, unknown>) {
  return COURIERS.filter((r) =>
    Object.entries(where).every(([k, v]) => {
      if (v === null || ['string', 'boolean', 'number'].includes(typeof v)) return (r as Record<string, unknown>)[k] === v;
      if (v && typeof v === 'object' && 'in' in (v as object)) return ((v as { in: unknown[] }).in ?? []).includes((r as Record<string, unknown>)[k]);
      return true;
    })
  ).map(({ id, name, code, isActive }) => ({ id, name, code, isActive }));
}

const listed = async (query = '') => {
  const res = await GET(new Request(`http://localhost/api/orders/shipping/performance${query}`));
  const body = (await res.json()) as { providers: { provider: { id: string } }[] };
  return body.providers.map((p) => p.provider.id).sort();
};

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u1', role: 'MANAGER' }, companyId: 'c1', storeId: 's1' });
  db.deliveryProvider.findMany.mockImplementation(async ({ where }: { where: Record<string, unknown> }) => findMany(where));
  db.order.groupBy.mockResolvedValue([]);
  db.order.findMany.mockResolvedValue([]);
});

describe('standing in store s1', () => {
  it('the table lists this store’s couriers — the switched-off one too — and no other store’s, nor one placed nowhere', async () => {
    expect(await listed()).toEqual(['ours', 'ours-off']);
  });

  it('asking for another store’s courier by its id lists nothing', async () => {
    expect(await listed('?providerId=next-door')).toEqual([]);
  });

  it('control — asking for this store’s courier by its id lists it', async () => {
    expect(await listed('?providerId=ours')).toEqual(['ours']);
  });
});
