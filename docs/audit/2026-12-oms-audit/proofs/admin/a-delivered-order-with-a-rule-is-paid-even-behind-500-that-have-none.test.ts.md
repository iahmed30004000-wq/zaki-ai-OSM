# a-delivered-order-with-a-rule-is-paid-even-behind-500-that-have-none.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-068** — The nightly commission accrual re-reads the same 500 delivered orders for ever; once a store holds 500 delivered orders that no rule pays, no new order earns commission

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * admin-02 — A DELIVERED ORDER THAT HAS A RULE GETS ITS COMMISSION, HOWEVER MANY
 * DELIVERED ORDERS BEFORE IT HAVE NONE.
 *
 * `accrue-commission` (src/lib/jobs/definitions/accrue-commission.ts) reads
 * `take: 500` delivered orders that have no commission entry — with no
 * `orderBy` and no cursor — and calls `accrueForOrder` for each. For an order
 * no rule covers, `accrueForOrder` answers `{ created: 0, skipped: 'NO_RULE' }`
 * and WRITES NOTHING (src/lib/commission.ts:255), so the order is a candidate
 * again the next night, and the night after. Once a store holds 500 such
 * orders they fill the batch every night and a later delivery that DOES have a
 * rule is never looked at. The file's own comment describes this for the
 * imported history («10,391 such rows would fill this 500-row batch every
 * night») and excludes only that one source.
 *
 * The fake database is a list of delivered orders in the order they were
 * delivered (what a table gives when nobody asks for an order) and it honours
 * `take`, `skip`, `cursor` and `orderBy`, so any honest fix passes: paging
 * through the whole set, marking what was looked at, or asking for the rest.
 */

interface FakeOrder { id: string; n: number; accruable: boolean }

const { world, accrueForOrder } = vi.hoisted(() => {
  const world = { orders: [] as FakeOrder[], paid: new Set<string>(), looked: [] as string[] };
  const accrueForOrder = vi.fn(async (_tx: unknown, p: { orderId: string }) => {
    world.looked.push(p.orderId);
    const order = world.orders.find((o) => o.id === p.orderId)!;
    // The real function's two answers, exactly (commission.ts:255-256).
    if (!order.accruable) return { created: 0, skipped: 'NO_RULE' as const };
    world.paid.add(order.id);
    return { created: 1, skipped: null, amount: 1 };
  });
  return { world, accrueForOrder };
});

vi.mock('@/lib/db', () => {
  const findMany = async (args: {
    where?: { commissions?: { none?: unknown }; id?: { notIn?: string[]; gt?: string } };
    take?: number;
    skip?: number;
    cursor?: { id: string };
    orderBy?: unknown;
  }) => {
    let rows = world.orders.filter((o) => !world.paid.has(o.id));
    const notIn = args.where?.id?.notIn;
    if (notIn) rows = rows.filter((o) => !notIn.includes(o.id));
    const gt = args.where?.id?.gt;
    if (gt) rows = rows.filter((o) => o.id > gt);
    const order = JSON.stringify(args.orderBy ?? '');
    if (order.includes('desc')) rows = [...rows].reverse();
    if (args.cursor) {
      const at = rows.findIndex((o) => o.id === args.cursor!.id);
      rows = at >= 0 ? rows.slice(at) : rows;
    }
    if (args.skip) rows = rows.slice(args.skip);
    if (args.take !== undefined) rows = rows.slice(0, args.take);
    return rows.map((o) => ({ id: o.id }));
  };
  const db = {
    order: { findMany, count: async () => world.orders.filter((o) => !world.paid.has(o.id)).length },
    $transaction: async (fn: (tx: unknown) => unknown) => fn({}),
  };
  return { db, default: db };
});

vi.mock('@/lib/commission', async (orig) => ({
  ...(await orig<typeof import('@/lib/commission')>()),
  accrueForOrder: (...a: [unknown, { orderId: string }]) => accrueForOrder(...a),
}));

vi.mock('@/lib/jobs/definitions/shared', async (orig) => ({
  ...(await orig<typeof import('@/lib/jobs/definitions/shared')>()),
  activeStores: async () => [
    { id: 's1', companyId: 'c1', isTest: false, country: { minorUnit: 3, currencyCode: 'JOD' } },
  ],
}));

import { accrueCommission } from '@/lib/jobs/definitions/accrue-commission';

const id = (n: number) => `o${String(n).padStart(5, '0')}`;

beforeEach(() => {
  world.orders = [];
  world.paid.clear();
  world.looked = [];
  accrueForOrder.mockClear();
});

describe('the nightly commission run reaches every delivered order', () => {
  it('500 delivered orders no rule covers, then one a rule covers: the one is paid within three nights', async () => {
    // e.g. landing-page orders with no moderator, in a store whose only rule pays moderators.
    for (let n = 1; n <= 500; n++) world.orders.push({ id: id(n), n, accruable: false });
    // Delivered later, taken by a moderator the rule pays.
    world.orders.push({ id: id(501), n: 501, accruable: true });

    for (let night = 1; night <= 3; night++) {
      await accrueCommission.run({ now: new Date(`2026-12-1${night}T20:00:00.000Z`) } as never);
    }

    expect(
      world.paid.has(id(501)),
      'طلب مُسلَّم له قاعدة عمولة لم يُحتسَب بعد ثلاث ليالٍ: الدفعة امتلأت كل ليلة بالطلبات التي لا قاعدة لها'
    ).toBe(true);
  });

  it('NEGATIVE: with 499 such orders ahead of it the same order IS paid on the first night (today’s behaviour, kept)', async () => {
    for (let n = 1; n <= 499; n++) world.orders.push({ id: id(n), n, accruable: false });
    world.orders.push({ id: id(500), n: 500, accruable: true });
    await accrueCommission.run({ now: new Date('2026-12-11T20:00:00.000Z') } as never);
    expect(world.paid.has(id(500))).toBe(true);
  });
});
```
