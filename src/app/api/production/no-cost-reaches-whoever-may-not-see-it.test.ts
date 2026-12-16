import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-12 · A-062 (the owner's D-08, option أ) — A HOLDER OF `production.view` WITHOUT `costs.view` RECEIVES NO COST FIELD
 * FROM `GET /api/production`.
 *
 * Every other door that shows a cost asks `maySeeCost(user)` (`src/lib/cost-visibility.ts`): the stock balances, the
 * products, a product's stock. This one sent every batch with its six cost columns and its named cost lines to anybody who
 * could open «التصنيع». Now the cost is OMITTED (not zeroed) from every run — the folded twins too — and the answer says
 * `seesCost: false` so the screen draws «—».
 *
 * The person is a real session shape and `can` is the real one: the only thing that differs between the two cases is
 * whether `costs.view` is among her grants.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext } = vi.hoisted(() => ({
  db: { productionBatch: { findMany: vi.fn() } },
  requireContext: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', async (orig) => ({
  ...(await orig<typeof import('@/lib/authorization')>()),
  requirePermission: vi.fn(),
}));
vi.mock('@/lib/placed-warehouse-choices', () => ({ placedWarehouseChoices: vi.fn(async () => null) }));

import { GET } from './route';

const COST_KEYS = ['totalProductionCost', 'costPerUnit', 'manufacturingCost', 'packagingCost', 'rawMaterialCost', 'otherCosts', 'costLines'];

const run = (id: string, over: Record<string, unknown> = {}) => ({
  id, batchNumber: `BATCH-${id}`, companyId: 'c1', storeId: 's1', productId: 'p1', splitFromBatchId: null,
  quantityProduced: 100, quantitySold: 10, quantityRemaining: 90, productionDate: new Date('2026-12-01'),
  manufacturingCost: 200, packagingCost: 50, rawMaterialCost: 150, otherCosts: 0, totalProductionCost: 400, costPerUnit: 4,
  product: { id: 'p1', name: 'كريم', sku: 'K-1', sourceType: 'MANUFACTURED', basePrice: 12 },
  costLines: [{ label: 'كهربا', amount: 25 }],
  ...over,
});

const viewer = (grants: string[]) => ({
  id: 'u1', name: 'مسؤول تصنيع', role: 'CUSTOM', status: 'ACTIVE', companyId: 'c1',
  effectiveGrants: { fullAccess: false, grants: Object.fromEntries(grants.map((g) => [g, 'ALL'])) },
  permissions: grants,
});

const ask = async (grants: string[]) => {
  requireContext.mockResolvedValue({ user: viewer(grants), companyId: 'c1', storeId: 's1', country: { currencyCode: 'JOD' } });
  const res = await GET(new Request('http://x/api/production'));
  expect(res.status).toBe(200);
  return (await res.json()) as { batches: Record<string, unknown>[]; seesCost?: boolean };
};

beforeEach(() => {
  vi.clearAllMocks();
  // A run and a twin split off it (W2c): the twin is folded into the run, and a twin whose run is gone stands alone.
  db.productionBatch.findMany.mockResolvedValue([
    run('b1'),
    run('b1-twin', { splitFromBatchId: 'b1', quantityProduced: 0, quantitySold: 0, quantityRemaining: 5 }),
    run('orphan-twin', { splitFromBatchId: 'gone', quantityProduced: 0 }),
  ]);
});

describe('GET /api/production', () => {
  it('a holder of production.view WITHOUT costs.view receives no cost field — on any run, folded or alone', async () => {
    const body = await ask(['production.view']);
    expect(body.seesCost).toBe(false);
    expect(body.batches.length).toBeGreaterThan(0);
    for (const b of body.batches) for (const key of COST_KEYS) expect(b, `${String(b.id)} · ${key}`).not.toHaveProperty(key);
    // What she may see is still there: the quantities, the product, its selling price.
    expect(body.batches.find((b) => b.id === 'b1')).toMatchObject({ quantityProduced: 100, quantityRemaining: 95, product: { name: 'كريم', basePrice: 12 } });
    expect(JSON.stringify(body)).not.toContain('كهربا');
  });

  it('control — a holder of production.view AND costs.view receives the costs, as before', async () => {
    const body = await ask(['production.view', 'costs.view']);
    expect('seesCost' in body).toBe(false); // with the key the answer carries no new key
    expect(body.batches.find((b) => b.id === 'b1')).toMatchObject({ totalProductionCost: 400, costPerUnit: 4, costLines: [{ label: 'كهربا', amount: 25 }] });
  });
});
