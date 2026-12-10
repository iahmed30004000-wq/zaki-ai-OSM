# a-postponed-order-due-today-is-announced-behind-200-old-ones.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-118** — The morning reminder of postponed orders goes silent once a store holds 200 old postponed orders

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * admin-10 — A POSTPONED ORDER WHOSE DAY HAS COME IS ANNOUNCED, HOWEVER MANY OLD
 * POSTPONED ORDERS THE STORE STILL HOLDS.
 *
 * `surface-postponed` (src/lib/jobs/definitions/surface-postponed.ts) reads
 * `take: 200` orders that are POSTPONED with `postponedUntil <= now + 2 days` —
 * no lower bound, no `orderBy`, no cursor — and skips every one it already
 * announced («already → continue»). An order that was postponed and never
 * decided stays POSTPONED with its old date for ever, so once a store holds 200
 * of those they are the 200 rows read every morning, all already announced, and
 * the order that comes due today is never read.
 *
 * The fake table gives its rows in the order they were written (what a table
 * gives when nobody asks for an order) and honours `take`, `skip`, `cursor`,
 * `orderBy`, a lower bound on `postponedUntil` and `id notIn`, so paging,
 * ordering or bounding the read all pass.
 */

interface Row { id: string; orderNumber: string; postponedUntil: Date; claimedById: string | null }

const { world, createNotification } = vi.hoisted(() => {
  const world = { orders: [] as Row[], announced: new Set<string>() };
  const createNotification = vi.fn(async (n: { message: string }) => {
    world.announced.add(n.message);
    return true;
  });
  return { world, createNotification };
});

vi.mock('@/lib/db', () => {
  const findMany = async (args: {
    where?: { postponedUntil?: { lte?: Date; gte?: Date; gt?: Date }; id?: { notIn?: string[] } };
    take?: number; skip?: number; cursor?: { id: string }; orderBy?: unknown;
  }) => {
    const w = args.where?.postponedUntil ?? {};
    let rows = world.orders.filter(
      (o) =>
        (!w.lte || o.postponedUntil <= w.lte) &&
        (!w.gte || o.postponedUntil >= w.gte) &&
        (!w.gt || o.postponedUntil > w.gt) &&
        !(args.where?.id?.notIn ?? []).includes(o.id)
    );
    if (JSON.stringify(args.orderBy ?? '').includes('desc')) rows = [...rows].reverse();
    if (args.cursor) {
      const at = rows.findIndex((o) => o.id === args.cursor!.id);
      if (at >= 0) rows = rows.slice(at);
    }
    if (args.skip) rows = rows.slice(args.skip);
    if (args.take !== undefined) rows = rows.slice(0, args.take);
    return rows;
  };
  const db = {
    order: { findMany },
    notification: {
      findFirst: async (a: { where: { message: string } }) => (world.announced.has(a.where.message) ? { id: 'n' } : null),
    },
  };
  return { db, default: db };
});
vi.mock('@/lib/notification', () => ({ createNotification: (n: { message: string }) => createNotification(n) }));
vi.mock('@/lib/notification-audience', () => ({ resolveAudience: async () => [{ id: 'sup1' }] }));
vi.mock('@/lib/jobs/definitions/shared', async (orig) => ({
  ...(await orig<typeof import('@/lib/jobs/definitions/shared')>()),
  activeStores: async () => [{ id: 's1', companyId: 'c1', isTest: false, country: { timezone: 'Asia/Amman' } }],
}));

import { surfacePostponed } from '@/lib/jobs/definitions/surface-postponed';

const NOW = new Date('2026-12-10T05:00:00.000Z'); // 08:00 in the store

beforeEach(() => {
  world.orders = [];
  world.announced.clear();
  createNotification.mockClear();
});

describe('the morning reminder of postponed orders', () => {
  it('200 old postponed orders, all announced long ago, then one due today: today’s is announced', async () => {
    for (let n = 1; n <= 200; n++) {
      const until = new Date(Date.UTC(2026, 8, 1 + (n % 28), 9));
      world.orders.push({ id: `old${n}`, orderNumber: `JO-${n}`, postponedUntil: until, claimedById: null });
      world.announced.add(`الطلب JO-${n} مؤجَّل حتى ${until.toISOString().slice(0, 10)}`);
    }
    world.orders.push({ id: 'new', orderNumber: 'JO-9001', postponedUntil: new Date('2026-12-10T09:00:00.000Z'), claimedById: null });

    await surfacePostponed.run({ now: NOW } as never);

    const said = createNotification.mock.calls.map(([n]) => n.message).join(' | ');
    expect(said, 'طلب مؤجَّل حان موعده اليوم لم يُعلَن: القراءة امتلأت بمئتي طلب قديم مُعلَن عنها').toContain('JO-9001');
  });

  it('NEGATIVE: with 199 old ones ahead of it the same order IS announced (today’s behaviour, kept)', async () => {
    for (let n = 1; n <= 199; n++) {
      const until = new Date(Date.UTC(2026, 8, 1 + (n % 28), 9));
      world.orders.push({ id: `old${n}`, orderNumber: `JO-${n}`, postponedUntil: until, claimedById: null });
      world.announced.add(`الطلب JO-${n} مؤجَّل حتى ${until.toISOString().slice(0, 10)}`);
    }
    world.orders.push({ id: 'new', orderNumber: 'JO-9001', postponedUntil: new Date('2026-12-10T09:00:00.000Z'), claimedById: null });
    await surfacePostponed.run({ now: NOW } as never);
    expect(createNotification.mock.calls.map(([n]) => n.message).join(' | ')).toContain('JO-9001');
  });
});
```
