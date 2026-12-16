import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';

/**
 * AUDIT (shipping) — two presses on one parcel at the single door (`POST /api/ops/tracking/deliver`).
 *
 * The bulk door locks each parcel before it reads it (`src/lib/parcel-tracking/deliver-many.ts:133`,
 * `SELECT "id" FROM "orders" WHERE "id" = … FOR UPDATE`) and says why: «Without the lock both read «not recorded» and
 * both write». The single door — the «استلم» and «رفض / ملغى» presses of every row — has no lock and no condition:
 * `recordPartialDelivery` reads with a plain `findFirst` (`src/lib/partial-delivery.ts:180`), refuses only on what THAT
 * read saw (`:214`), and writes `tx.order.update({ where: { id } })` (`:319`), then `customer.update … increment` (`:358`).
 *
 * The CORRECT behaviour asserted here: of two presses that arrive together, exactly one is recorded; the customer's
 * counters and the delivery attempts are written once.
 *
 * The little database below is honest to PostgreSQL READ COMMITTED for this purpose: a plain read never waits; a
 * `FOR UPDATE` (`$queryRaw`) waits for the transaction that holds the row; an update/updateMany whose `where` names
 * `version`, `deliveredAt`, `returnedAt` or `shippingStatus` is judged against the row as it is NOW. So either fix — the
 * lock the bulk door takes, or a conditional write — makes this file pass.
 *
 * Mocks copied from `src/app/api/ops/tracking/deliver/deliver.test.ts`.
 */

type Row = {
  id: string; orderNumber: string; shippingStatus: string; deliveryFee: number; priceIncludesDelivery: boolean; customerId: string;
  deliveredAt: Date | null; returnedAt: Date | null; deliveryProviderId: string; settlementStatus: string; version: number;
  items: { id: string; productId: string; productName: string; quantity: number; freeQuantity: number; unitPrice: number; discountShare: number; lineTotal: number; deliveredQty: number | null; returnedQty?: number | null }[];
  addOns: never[];
};

const { db, requireContext, requirePermission, logAudit, consumeOrderStock, world } = vi.hoisted(() => ({
  db: {
    orderItem: { findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    order: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    orderActivity: { create: vi.fn(), findFirst: vi.fn(async () => null), findMany: vi.fn(async () => []) },
    orderNote: { create: vi.fn() },
    customer: { update: vi.fn() },
    deliveryAttempt: { findFirst: vi.fn(async () => null), create: vi.fn(), count: vi.fn(async () => 0) },
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
  },
  requireContext: vi.fn(),
  requirePermission: vi.fn(),
  logAudit: vi.fn(),
  consumeOrderStock: vi.fn(async () => ({ taken: 0, short: 0 })),
  world: {
    row: null as unknown,
    customer: { deliveredOrders: 0, cancelledOrders: 0 },
    attempts: 0,
    orderWrites: [] as string[],
    lockTail: Promise.resolve() as Promise<void>,
  },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a), can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/stock-consumption', () => ({ consumeOrderStock }));

import { POST } from '@/app/api/ops/tracking/deliver/route';

const ORDER = '44444444-4444-4444-8444-444444444444';
const I1 = '55555555-5555-4555-8555-555555555555';
const tick = () => new Promise<void>((r) => setTimeout(r, 0));
const row = () => world.row as Row;

const press = (outcome: 'ALL' | 'NONE') =>
  POST(
    new Request('http://localhost/x', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: ORDER, outcome }),
    })
  );

/** Does the row, as it is NOW, satisfy the conditions a writer put in its `where`? (id is always ours.) */
function holds(where: Record<string, unknown>): boolean {
  const r = row() as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(where)) {
    if (!['version', 'deliveredAt', 'returnedAt', 'shippingStatus'].includes(k)) continue;
    if (v && typeof v === 'object' && !(v instanceof Date) && 'in' in (v as object)) {
      if (!((v as { in: unknown[] }).in ?? []).includes(r[k])) return false;
    } else if (v && typeof v === 'object' && !(v instanceof Date) && 'not' in (v as object)) {
      if (r[k] === (v as { not: unknown }).not) return false;
    } else if (r[k] !== v) return false;
  }
  return true;
}

function apply(data: Record<string, unknown>) {
  const r = row() as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(data)) {
    if (k === 'version') r.version = (r.version as number) + 1;
    else r[k] = v;
  }
  world.orderWrites.push(String(r.shippingStatus));
}

beforeEach(() => {
  vi.clearAllMocks();
  world.row = {
    id: ORDER, orderNumber: 'JO-2026-0303', shippingStatus: 'OUT_FOR_DELIVERY', deliveryFee: 5, priceIncludesDelivery: false,
    customerId: 'cust-1', deliveredAt: null, returnedAt: null, deliveryProviderId: 'dp1', settlementStatus: 'PENDING_COLLECTION', version: 1,
    items: [{ id: I1, productId: 'p1', productName: 'منتج تجريبي', quantity: 3, freeQuantity: 0, unitPrice: 10, discountShare: 0, lineTotal: 30, deliveredQty: null }],
    addOns: [],
  } satisfies Row;
  world.customer = { deliveredOrders: 0, cancelledOrders: 0 };
  world.attempts = 0;
  world.orderWrites = [];
  world.lockTail = Promise.resolve();

  requireContext.mockResolvedValue({
    user: { id: 'u1', name: 'متابعة تجريبية', role: 'FOLLOW_UP', status: 'ACTIVE' },
    companyId: 'c1', storeId: 's1',
    country: { minorUnit: 2, currencyCode: 'JOD', allowNegativeStock: false },
  });
  requirePermission.mockResolvedValue({});
  logAudit.mockResolvedValue(undefined);

  // A plain read: never waits, sees what is committed now.
  db.order.findFirst.mockImplementation(async () => {
    await tick();
    const r = row();
    return { ...r, items: r.items.map((i) => ({ ...i })) };
  });
  db.order.update.mockImplementation(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
    await tick();
    if (!holds(where)) throw new Prisma.PrismaClientKnownRequestError('Record to update not found.', { code: 'P2025', clientVersion: 'test' });
    apply(data);
    return { ...row() };
  });
  db.order.updateMany.mockImplementation(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
    await tick();
    if (!holds(where)) return { count: 0 };
    apply(data);
    return { count: 1 };
  });
  db.orderItem.update.mockImplementation(async ({ data }: { data: { deliveredQty: number; returnedQty: number } }) => {
    await tick();
    Object.assign(row().items[0], data);
    return {};
  });
  db.orderItem.updateMany.mockResolvedValue({ count: 1 });
  // The route's own read of the lines for «استلم» / «رفض» (outcome ALL / NONE).
  db.orderItem.findMany.mockImplementation(async () => row().items.map((i) => ({ id: i.id, quantity: i.quantity, freeQuantity: i.freeQuantity })));
  db.orderActivity.create.mockResolvedValue({});
  db.orderNote.create.mockResolvedValue({});
  db.customer.update.mockImplementation(async ({ data }: { data: Record<string, { increment: number } | undefined> }) => {
    await tick();
    if (data.deliveredOrders) world.customer.deliveredOrders += data.deliveredOrders.increment;
    if (data.cancelledOrders) world.customer.cancelledOrders += data.cancelledOrders.increment;
    return {};
  });
  db.deliveryAttempt.create.mockImplementation(async () => {
    world.attempts += 1;
    return { id: `a${world.attempts}`, attemptNumber: world.attempts };
  });

  // A transaction: whatever row lock it takes (`SELECT … FOR UPDATE` through $queryRaw) is held until it ends.
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => {
    const releases: (() => void)[] = [];
    const lock = async () => {
      let release!: () => void;
      const before = world.lockTail;
      world.lockTail = new Promise<void>((r) => (release = r));
      await before;
      releases.push(release);
      return [{ id: ORDER }];
    };
    const tx = { ...db, $queryRaw: lock, $queryRawUnsafe: lock };
    try {
      return await fn(tx);
    } finally {
      releases.forEach((r) => r());
    }
  });
});

describe('two presses on the same parcel arrive together', () => {
  it('control — one press alone is recorded', async () => {
    const res = await press('ALL');
    expect(res.status).toBe(200);
    expect(world.customer).toEqual({ deliveredOrders: 1, cancelledOrders: 0 });
    expect(world.attempts).toBe(1);
  });

  it('«استلم» twice (two people, or the row and «استلم المحدد»): one is recorded, the other is told it was already recorded', async () => {
    const [a, b] = await Promise.all([press('ALL'), press('ALL')]);

    expect({
      recorded: [a.status, b.status].filter((s) => s === 200).length,
      customerDelivered: world.customer.deliveredOrders,
      attempts: world.attempts,
      orderWrites: world.orderWrites.length,
    }).toEqual({ recorded: 1, customerDelivered: 1, attempts: 1, orderWrites: 1 });
  });

  it('«استلم» and «رفض / ملغى» together: one of them stands, the parcel is not both delivered and returned', async () => {
    const [a, b] = await Promise.all([press('ALL'), press('NONE')]);

    expect({
      recorded: [a.status, b.status].filter((s) => s === 200).length,
      customer: world.customer.deliveredOrders + world.customer.cancelledOrders,
      orderWrites: world.orderWrites,
    }).toEqual({ recorded: 1, customer: 1, orderWrites: [row().shippingStatus] });
  });
});

/**
 * F-19 round 1 — the lock's own shape. `FOR NO KEY UPDATE`: it still waits for the bulk door's `FOR UPDATE` and for another single
 * press (so the two tests above hold), but not for a row that merely points to the order (KEY SHARE), and it does not fight the
 * receipt's own NO KEY UPDATE later in the transaction. Scoped to the session's company and store; the transaction says its limits.
 */
describe('the single door’s lock', () => {
  it('is FOR NO KEY UPDATE on this order of this company and store, in a transaction that says its limits', async () => {
    const asked: { sql: string; values: unknown[] }[] = [];
    let options: unknown;
    db.$transaction.mockImplementationOnce(async (fn: (tx: unknown) => unknown, opts?: unknown) => {
      options = opts;
      const lock = async (sql: TemplateStringsArray, ...values: unknown[]) => {
        asked.push({ sql: sql.join('?'), values });
        return [{ id: ORDER }];
      };
      return fn({ ...db, $queryRaw: lock, $queryRawUnsafe: lock });
    });

    const res = await press('ALL');

    expect(res.status).toBe(200);
    expect(asked).toHaveLength(1);
    expect(asked[0].sql).toMatch(/FOR NO KEY UPDATE$/);
    expect(asked[0].sql).toContain('"companyId" = ?');
    expect(asked[0].sql).toContain('"storeId" = ?');
    expect(asked[0].values).toEqual([ORDER, 'c1', 's1']);
    expect(options).toEqual({ timeout: 15_000, maxWait: 10_000 });
  });
});
