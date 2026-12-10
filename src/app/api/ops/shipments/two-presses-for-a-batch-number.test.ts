import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';

/**
 * AUDIT (shipping) — SHIPPING-01.
 *
 * The owner may delete an EMPTY open batch («احذف الدفعة», DELETE /api/shipping-batches/[id]). The next «إنشاء شحنة»
 * that has to open a NEW batch names it `BATCH-<year>-<count + 1>` from the NUMBER OF ROWS the company has
 * (`src/app/api/ops/shipments/route.ts:455-462`). After a delete the count is one short, so the name it builds is the
 * name of a batch that still exists, and the table's own rule (`@@unique([companyId, batchNumber])`) refuses it.
 *
 * The CORRECT behaviour asserted here: after an empty batch was deleted, the next shipment is created (201) on a batch
 * whose number no other batch of the company carries.
 *
 * The batch table below is a faithful little copy of the real one: `count` counts its rows, `create` refuses a number
 * that is already there exactly like the unique index does (Prisma P2002), `deleteMany` removes an empty READY row.
 */

const { db, requireContext, shipmentBlocks, resolveDeliveryFee, logAudit, table } = vi.hoisted(() => ({
  db: {
    store: { findFirst: vi.fn() },
    deliveryProvider: { findFirst: vi.fn() },
    order: { findMany: vi.fn(), update: vi.fn() },
    shippingBatch: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
    orderStatusLog: { create: vi.fn() },
    orderActivity: { create: vi.fn() },
    $transaction: vi.fn(),
  },
  requireContext: vi.fn(),
  shipmentBlocks: vi.fn(),
  resolveDeliveryFee: vi.fn(),
  logAudit: vi.fn(),
  table: { rows: [] as { id: string; batchNumber: string; deliveryProviderId: string; status: string; orders: number }[] },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: vi.fn(), can: () => true, authorize: vi.fn(() => ({ allowed: true })) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: vi.fn() }));
vi.mock('@/lib/apps/events', () => ({ emitAppEvent: vi.fn() }));
vi.mock('@/lib/operations', () => ({
  shipmentBlocks: (...a: unknown[]) => shipmentBlocks(...a),
  redactCustomerForWarehouse: (x: unknown) => x,
}));
vi.mock('@/lib/delivery-fees', async (orig) => ({
  ...(await orig<typeof import('@/lib/delivery-fees')>()),
  resolveDeliveryFee: (...a: unknown[]) => resolveDeliveryFee(...a),
}));

import { POST as createShipment } from '@/app/api/ops/shipments/route';

const COURIER_A = '11111111-1111-4111-8111-11111111111a';
const COURIER_B = '11111111-1111-4111-8111-11111111111b';
const ORDER_ID = '22222222-2222-4222-8222-222222222222';
const EMPTY_BATCH = '33333333-3333-4333-8333-333333333302';
const YEAR = new Date().getFullYear();
const numbered = (n: number) => `BATCH-${YEAR}-${String(n).padStart(4, '0')}`;

const order = () => ({
  id: ORDER_ID, orderNumber: 'JO-2026-0101', companyId: 'c1', storeId: 's1', customerId: 'cu1', regionId: 'r1',
  confirmationStatus: 'CONFIRMED', shippingStatus: 'NOT_READY', shippedAt: null, labelPrintedAt: null,
  shippingBatchId: null, priceIncludesDelivery: false, deliveryProviderId: null, version: 4,
  shipHoldUntil: null, shipHoldReason: null,
  items: [{ quantity: 1, freeQuantity: 0, reservedQty: 1, unitPrice: 20, discountShare: 0, lineTotal: 20 }],
  addOns: [],
});

const ship = (courier: string) =>
  createShipment(
    new Request('http://localhost/api/ops/shipments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deliveryProviderId: courier, orderIds: [ORDER_ID] }),
    })
  );

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({
    user: { id: 'u1', role: 'WAREHOUSE', name: 'موظف تجريبي' },
    companyId: 'c1', storeId: 's1',
    country: { minorUnit: 2, allowNegativeStock: false },
  });
  shipmentBlocks.mockResolvedValue([]);
  resolveDeliveryFee.mockResolvedValue({ fee: 3, lateThresholdDays: 5, returnFee: 0, source: 'TABLE' });
  db.deliveryProvider.findFirst.mockImplementation(async ({ where }: { where: { id: string } }) => ({ id: where.id, apiEnabled: false }));
  db.order.findMany.mockResolvedValue([order()]);
  db.order.update.mockResolvedValue({});
  db.orderStatusLog.create.mockResolvedValue({});
  db.orderActivity.create.mockResolvedValue({});
  logAudit.mockResolvedValue(undefined);
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(db));

  // The company's batches as the day starts: three, numbered in the order they were made.
  table.rows = [
    { id: '33333333-3333-4333-8333-333333333301', batchNumber: numbered(1), deliveryProviderId: COURIER_A, status: 'SHIPPED', orders: 5 },
    { id: EMPTY_BATCH, batchNumber: numbered(2), deliveryProviderId: COURIER_A, status: 'READY', orders: 0 },
    { id: '33333333-3333-4333-8333-333333333303', batchNumber: numbered(3), deliveryProviderId: COURIER_B, status: 'SHIPPED', orders: 7 },
  ];

  db.shippingBatch.count.mockImplementation(async () => table.rows.length);
  // The numbering reads the batch numbers of the year (F-16): the stand-in answers the `startsWith` filter like the table would.
  db.shippingBatch.findMany.mockImplementation(async ({ where }: { where: { batchNumber: { startsWith: string } } }) =>
    table.rows.filter((r) => r.batchNumber.startsWith(where.batchNumber.startsWith)).map((r) => ({ batchNumber: r.batchNumber }))
  );
  db.shippingBatch.findFirst.mockImplementation(async ({ where }: { where: { deliveryProviderId?: string; status?: string; id?: string } }) =>
    table.rows.find(
      (r) =>
        (where.id ? r.id === where.id : true) &&
        (where.deliveryProviderId ? r.deliveryProviderId === where.deliveryProviderId : true) &&
        (where.status ? r.status === where.status : true)
    ) ?? null
  );
  // The unique index of the real table: `@@unique([companyId, batchNumber])`.
  db.shippingBatch.create.mockImplementation(async ({ data }: { data: { batchNumber: string; deliveryProviderId: string } }) => {
    if (table.rows.some((r) => r.batchNumber === data.batchNumber)) {
      throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed on the fields: (`companyId`,`batchNumber`)', {
        code: 'P2002', clientVersion: 'test',
      });
    }
    const row = { id: '33333333-3333-4333-8333-3333333333ff', batchNumber: data.batchNumber, deliveryProviderId: data.deliveryProviderId, status: 'READY', orders: 0 };
    table.rows.push(row);
    return row;
  });
  // «احذف الدفعة»: only an empty READY batch goes (the door's own condition).
  db.shippingBatch.deleteMany.mockImplementation(async ({ where }: { where: { id: string } }) => {
    const before = table.rows.length;
    table.rows = table.rows.filter((r) => !(r.id === where.id && r.status === 'READY' && r.orders === 0));
    return { count: before - table.rows.length };
  });
});


describe('two presses at the same moment (F-16)', () => {
  it('two presses for two couriers at once both get a batch, with different numbers', async () => {
    // Neither courier has an open trolley (A's was handed over), so both presses open a batch. Both read the same highest number before either inserts: the stand-in hands the first two reads the same stale list.
    table.rows[1].status = 'SHIPPED';
    table.rows[1].orders = 2;
    const stale = table.rows.map((r) => ({ batchNumber: r.batchNumber }));
    let reads = 0;
    db.shippingBatch.findMany.mockImplementation(async ({ where }: { where: { batchNumber: { startsWith: string } } }) => {
      reads += 1;
      const rows = reads <= 2 ? stale : table.rows.map((r) => ({ batchNumber: r.batchNumber }));
      return rows.filter((r) => r.batchNumber.startsWith(where.batchNumber.startsWith));
    });
    const [a, b] = await Promise.all([ship(COURIER_A), ship(COURIER_B)]);
    expect([a.status, b.status]).toEqual([201, 201]);
    const numbers = table.rows.map((r) => r.batchNumber);
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(numbers.length).toBe(5); // three that were there + one new batch for each courier
  });

  it('a number another press took between the read and the insert runs the transaction again, and the batch is made', async () => {
    let first = true;
    const real = db.shippingBatch.create.getMockImplementation()!;
    db.shippingBatch.create.mockImplementation(async (args: { data: { batchNumber: string; deliveryProviderId: string } }) => {
      if (first) {
        first = false;
        // The other press inserts the number this one was about to use.
        table.rows.push({ id: '33333333-3333-4333-8333-3333333333aa', batchNumber: args.data.batchNumber, deliveryProviderId: COURIER_A, status: 'SHIPPED', orders: 1 });
      }
      return real(args);
    });
    const res = await ship(COURIER_B);
    expect(res.status).toBe(201);
    const numbers = table.rows.map((r) => r.batchNumber);
    expect(new Set(numbers).size).toBe(numbers.length);
  });
});
