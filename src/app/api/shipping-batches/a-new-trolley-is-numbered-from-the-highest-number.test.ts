import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';

/**
 * F-16 · A-043 — the «دفعة جديدة» door names a new batch after the highest `SB-<year>-` number that exists (never a count of rows), and runs again when another press took it.
 */

const { db, requireContext, can, table } = vi.hoisted(() => ({
  db: {
    deliveryProvider: { findFirst: vi.fn() },
    shippingBatch: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn(), create: vi.fn() },
  },
  requireContext: vi.fn(),
  can: vi.fn(),
  table: { numbers: [] as string[] },
}));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ can: (...a: unknown[]) => can(...a), requirePermission: vi.fn() }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/shipment-warehouse', async (orig) => ({ ...(await orig<typeof import('@/lib/shipment-warehouse')>()), shipmentPlace: async () => null }));

import { POST } from './route';

const YEAR = new Date().getFullYear();
const sb = (n: number) => `SB-${YEAR}-${String(n).padStart(5, '0')}`;
const press = () => POST(new Request('http://localhost/api/shipping-batches', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) }));

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u1', name: 'موظف تجريبي' }, companyId: 'c1', storeId: 's1' });
  can.mockReturnValue(true);
  table.numbers = [sb(1), sb(3)]; // 2 was deleted
  db.shippingBatch.findFirst.mockResolvedValue(null);
  db.shippingBatch.count.mockImplementation(async () => table.numbers.length); // the old way: would say 2 → «SB-…-00003» (taken)
  db.shippingBatch.findMany.mockImplementation(async ({ where }: { where: { batchNumber: { startsWith: string } } }) =>
    table.numbers.filter((n) => n.startsWith(where.batchNumber.startsWith)).map((batchNumber) => ({ batchNumber }))
  );
  db.shippingBatch.create.mockImplementation(async ({ data }: { data: { batchNumber: string } }) => {
    if (table.numbers.includes(data.batchNumber)) throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' });
    table.numbers.push(data.batchNumber);
    return { id: 'b-new', batchNumber: data.batchNumber, provider: null };
  });
});

describe('POST /api/shipping-batches', () => {
  it('after a batch in the middle was deleted, the new one is the highest + 1 and is created', async () => {
    const res = await press();
    expect(res.status).toBe(200);
    expect((await res.json()).batch.batchNumber).toBe(sb(4));
  });

  it('a number another press took first: read again, and the batch is created with the next one', async () => {
    let first = true;
    const real = db.shippingBatch.create.getMockImplementation()!;
    db.shippingBatch.create.mockImplementation(async (args: { data: { batchNumber: string } }) => {
      if (first) {
        first = false;
        table.numbers.push(args.data.batchNumber); // the other press inserted it between our read and our insert
      }
      return real(args);
    });
    const res = await press();
    expect(res.status).toBe(200);
    expect((await res.json()).batch.batchNumber).toBe(sb(5));
  });
});
