import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-12 · A-126 — A COURIER'S STATEMENT IS IMPORTED ONLY FOR A COURIER OF THIS STORE.
 *
 * `POST /api/finance/statements` looked the courier up by `{ id, companyId }` and wrote the statement under THIS store
 * against it: a statement on another store's courier — whose money belongs to another set of books. Now the courier is
 * found by `courierScope(companyId, storeId)`. A courier of this store that was SWITCHED OFF is still accepted: its last
 * statement is money it still owes, and refusing it would stop that money coming in.
 *
 * Mocks from `an-imported-statement-is-told-in-money-not-in-floats.test.ts`.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext, created, couriers } = vi.hoisted(() => ({
  created: { statements: [] as Record<string, unknown>[] },
  couriers: { rows: [] as Record<string, unknown>[] },
  db: {
    deliveryProvider: { findFirst: vi.fn() },
    courierStatement: { findFirst: vi.fn() },
    $transaction: vi.fn(),
  },
  requireContext: vi.fn(),
}));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: vi.fn() }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/api-error', () => ({ apiErrorResponse: (e: unknown) => new Response(String(e), { status: 500 }) }));

import { POST } from './route';

const OURS = '11111111-1111-4111-8111-111111111101';
const OTHER_STORE = '11111111-1111-4111-8111-111111111102';
const NOT_PLACED = '11111111-1111-4111-8111-111111111103';
const SWITCHED_OFF = '11111111-1111-4111-8111-111111111104';

function findCourier(where: Record<string, unknown>) {
  return (
    couriers.rows.find((r) =>
      Object.entries(where).every(([k, v]) => {
        if (v === null || ['string', 'boolean', 'number'].includes(typeof v)) return r[k] === v;
        if (v && typeof v === 'object' && 'in' in (v as object)) return ((v as { in: unknown[] }).in ?? []).includes(r[k]);
        return true;
      })
    ) ?? null
  );
}

const post = (deliveryProviderId: string) =>
  POST(
    new Request('http://x/api/finance/statements', {
      method: 'POST',
      body: JSON.stringify({ deliveryProviderId, reference: 'ST-1', fileName: 's.csv', content: 'المرجع,الصافي\nR1000,5' }),
    })
  );

beforeEach(() => {
  vi.clearAllMocks();
  created.statements = [];
  couriers.rows = [
    { id: OURS, companyId: 'co', storeId: 'st', isActive: true, name: 'شركة هذا المتجر' },
    { id: OTHER_STORE, companyId: 'co', storeId: 'st-2', isActive: true, name: 'شركة متجر آخر' },
    { id: NOT_PLACED, companyId: 'co', storeId: null, isActive: true, name: 'شركة غير مُسنَدة' },
    { id: SWITCHED_OFF, companyId: 'co', storeId: 'st', isActive: false, name: 'شركة موقوفة' },
  ];
  requireContext.mockResolvedValue({
    user: { id: 'u1' }, companyId: 'co', storeId: 'st', country: { minorUnit: 2, currencyCode: 'USD' },
  });
  db.deliveryProvider.findFirst.mockImplementation(async ({ where }: { where: Record<string, unknown> }) => findCourier(where));
  db.courierStatement.findFirst.mockResolvedValue(null);
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) =>
    fn({
      courierStatement: {
        create: async ({ data }: { data: Record<string, unknown> }) => (created.statements.push(data), { id: 's1', ...data }),
      },
      statementLine: { createMany: async () => ({ count: 0 }) },
    })
  );
});

describe('a statement imported in store st', () => {
  it('control — on this store’s courier, switched on: the statement is written on it', async () => {
    const res = await post(OURS);
    expect(res.status).toBe(201);
    expect(created.statements.map((s) => s.deliveryProviderId)).toEqual([OURS]);
  });

  it('a courier of this store SWITCHED OFF still has its statement imported — the money it still owes comes in', async () => {
    const res = await post(SWITCHED_OFF);
    expect(res.status).toBe(201);
    expect(created.statements.map((s) => s.deliveryProviderId)).toEqual([SWITCHED_OFF]);
  });

  it.each([
    ['a courier of ANOTHER store of the company', OTHER_STORE],
    ['a courier placed in no store', NOT_PLACED],
  ])('refuses %s — 404, nothing is imported', async (_name, courier) => {
    const res = await post(courier);
    expect(res.status).toBe(404);
    expect(created.statements).toEqual([]);
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
