import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-12 · A-062 (the owner's D-08, option أ) — A HOLDER OF `production.manage` WITHOUT `costs.view` GETS NO COST FIELD
 * BACK FROM PATCH OR POST.
 *
 * The list stopped sending costs to whoever lacks «عرض التكلفة والهامش»; the two write doors still handed the batch
 * back whole — the six cost columns and the named cost lines. `PATCH {}` re-saves a batch unchanged and reads them back,
 * so the list's wall had a door beside it. Both now answer through `batchAsSeen`, with `seesCost`.
 *
 * Nothing here says who may WRITE a cost — that is BACKLOG F12-2. The person and `can` are real; only her grants differ.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext } = vi.hoisted(() => ({
  db: {
    product: { findFirst: vi.fn() },
    productionBatch: { findFirst: vi.fn(), findUnique: vi.fn(async () => null), update: vi.fn(), create: vi.fn(), findMany: vi.fn(async () => []), updateMany: vi.fn(), aggregate: vi.fn() },
    productionBatchCost: { deleteMany: vi.fn(), createMany: vi.fn() },
    inventoryMovement: { create: vi.fn() },
    $transaction: vi.fn(),
  },
  requireContext: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/authorization', async (orig) => ({
  ...(await orig<typeof import('@/lib/authorization')>()),
  requirePermission: vi.fn(),
}));
vi.mock('@/lib/warehouse-intake', async (orig) => ({
  ...(await orig<typeof import('@/lib/warehouse-intake')>()),
  intakePlace: vi.fn(async () => null),
}));

import { POST } from './route';
import { PATCH } from './[id]/route';

const COST_KEYS = ['totalProductionCost', 'costPerUnit', 'manufacturingCost', 'packagingCost', 'rawMaterialCost', 'otherCosts', 'costLines'];

const ROW = {
  id: 'b1', companyId: 'c1', storeId: 's1', productId: 'p1', batchNumber: 'RUN-1', splitFromBatchId: null,
  quantityProduced: 100, quantitySold: 0, quantityRemaining: 100, productionDate: new Date('2026-12-01'),
  manufacturingCost: 200, packagingCost: 50, rawMaterialCost: 150, otherCosts: 0, totalProductionCost: 400, costPerUnit: 4,
  costLines: [{ label: 'كهربا', amount: 25 }],
};

const viewer = (grants: string[]) => ({
  id: 'u1', name: 'مسؤول تصنيع', role: 'CUSTOM', status: 'ACTIVE', companyId: 'c1',
  effectiveGrants: { fullAccess: false, grants: Object.fromEntries(grants.map((g) => [g, 'ALL'])) },
  permissions: grants,
});

const as = (grants: string[]) =>
  requireContext.mockResolvedValue({ user: viewer(grants), companyId: 'c1', storeId: 's1', country: { currencyCode: 'JOD' } });

const patchEmpty = async () => {
  const res = await PATCH(new Request('http://x/api/production/b1', { method: 'PATCH', body: JSON.stringify({}) }), {
    params: Promise.resolve({ id: 'b1' }),
  });
  expect(res.status).toBe(200);
  return (await res.json()) as { batch: Record<string, unknown>; seesCost?: boolean };
};

const create = async () => {
  const res = await POST(
    new Request('http://x/api/production', {
      method: 'POST',
      body: JSON.stringify({
        productId: '11111111-1111-4111-8111-111111111111', batchNumber: 'RUN-2', quantityProduced: 100,
        manufacturingCost: 200, packagingCost: 50, rawMaterialCost: 150, otherCosts: 0,
      }),
    })
  );
  const body = (await res.json()) as { batch: Record<string, unknown>; seesCost?: boolean };
  expect(res.status, JSON.stringify(body)).toBe(200);
  return body;
};

beforeEach(() => {
  vi.clearAllMocks();
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(db));
  db.productionBatch.findFirst.mockResolvedValue({ ...ROW });
  db.productionBatch.update.mockResolvedValue({ ...ROW });
  db.productionBatch.findMany.mockResolvedValue([]);
  db.productionBatch.aggregate.mockResolvedValue({ _sum: { quantityRemaining: 100 } });
  db.product.findFirst.mockResolvedValue({ id: '11111111-1111-4111-8111-111111111111', companyId: 'c1', storeId: 's1', sourceType: 'MANUFACTURED', name: 'كريم' });
  db.productionBatch.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'b2', ...data, costLines: [{ label: 'كهربا', amount: 25 }] }));
  db.inventoryMovement.create.mockResolvedValue({});
});

describe('a holder of production.manage WITHOUT costs.view', () => {
  it('gets no cost field back from PATCH (an empty PATCH re-saves and used to read them back)', async () => {
    as(['production.view', 'production.manage']);
    const body = await patchEmpty();
    expect(body.seesCost).toBe(false);
    for (const key of COST_KEYS) expect(body.batch, key).not.toHaveProperty(key);
    expect(body.batch).toMatchObject({ id: 'b1', quantityProduced: 100 });
  });

  it('gets no cost field back from POST', async () => {
    as(['production.view', 'production.manage']);
    const body = await create();
    expect(body.seesCost).toBe(false);
    for (const key of COST_KEYS) expect(body.batch, key).not.toHaveProperty(key);
    expect(body.batch).toMatchObject({ batchNumber: 'RUN-2', quantityProduced: 100 });
  });
});

describe('control — with costs.view the write doors answer as before', () => {
  it('PATCH and POST hand the costs back', async () => {
    as(['production.view', 'production.manage', 'costs.view']);
    expect((await patchEmpty()).batch).toMatchObject({ totalProductionCost: 400, costLines: [{ label: 'كهربا', amount: 25 }] });
    expect((await create()).batch).toMatchObject({ manufacturingCost: 200, totalProductionCost: 400 });
  });
});
