import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-45 (A-118) — THE MORNING REMINDER OF POSTPONED ORDERS READS ITS WHOLE WINDOW, SAYS THE STORE'S DAY, AND TELLS NOBODY TWICE.
 *
 * The fake order table honours what PostgreSQL would: the window on `postponedUntil` (`gte` · `lte`), the order of the read
 * (`postponedUntil`, then `id`, each in its direction), and Prisma's cursor paging (`cursor` + `skip: 1`). The notification table answers
 * on every field the job asks about, `createdAt` included.
 */

type Order = { id: string; orderNumber: string; postponedUntil: Date; claimedById: string | null; storeId: string };
type Note = { companyId: string; storeId: string; userId: string; type: string; message: string; createdAt: Date };

const { world, findMany } = vi.hoisted(() => {
  const world = { orders: [] as Order[], notes: [] as Note[], now: new Date(0), stores: [] as { id: string; tz: string }[] };
  const cmp = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);
  const findMany = vi.fn(
    async (args: {
      where: { storeId: string; postponedUntil?: { gte?: Date; lte?: Date } };
      orderBy?: { postponedUntil?: 'asc' | 'desc'; id?: 'asc' | 'desc' }[];
      take?: number;
      skip?: number;
      cursor?: { id: string };
    }) => {
      const w = args.where.postponedUntil ?? {};
      let rows = world.orders.filter(
        (o) => o.storeId === args.where.storeId && (!w.gte || o.postponedUntil >= w.gte) && (!w.lte || o.postponedUntil <= w.lte)
      );
      const keys = (args.orderBy ?? []).flatMap((by) => Object.entries(by)) as [keyof Order, 'asc' | 'desc'][];
      rows = [...rows].sort((a, b) => {
        for (const [col, dir] of keys) {
          const x = a[col] instanceof Date ? +(a[col] as Date) : (a[col] as string);
          const y = b[col] instanceof Date ? +(b[col] as Date) : (b[col] as string);
          const d = (dir === 'desc' ? -1 : 1) * cmp(x, y);
          if (d) return d;
        }
        return 0;
      });
      if (args.cursor) rows = rows.slice(rows.findIndex((o) => o.id === args.cursor!.id));
      if (args.skip) rows = rows.slice(args.skip);
      return rows.slice(0, args.take ?? Infinity).map(({ id, orderNumber, postponedUntil, claimedById }) => ({ id, orderNumber, postponedUntil, claimedById }));
    }
  );
  return { world, findMany };
});

vi.mock('@/lib/db', () => {
  const db = {
    store: { findMany: async () => world.stores.map((s) => ({ id: s.id, companyId: 'c1', countryId: 'x', isTest: false, country: { timezone: s.tz } })) },
    order: { findMany },
    notification: {
      findFirst: async ({ where }: { where: { companyId: string; storeId: string; type: string; message: string; createdAt?: { lt: Date } } }) =>
        world.notes.find(
          (n) =>
            n.companyId === where.companyId &&
            n.storeId === where.storeId &&
            n.type === where.type &&
            n.message === where.message &&
            (!where.createdAt || n.createdAt < where.createdAt.lt)
        ) ?? null,
    },
  };
  return { db, default: db };
});
vi.mock('@/lib/notification-audience', () => ({ resolveAudience: async () => [{ id: 'sup1' }] }));
vi.mock('@/lib/notification', () => ({
  createNotification: async (n: { companyId: string; storeId: string; type: string; message: string; recipients: { id: string }[] }) => {
    for (const r of n.recipients) world.notes.push({ companyId: n.companyId, storeId: n.storeId, userId: r.id, type: n.type, message: n.message, createdAt: world.now });
    return n.recipients.length;
  },
}));

import { LEGACY_WORDING_UNTIL, POSTPONED_LOOKBACK_DAYS, surfacePostponed } from '@/lib/jobs/definitions/surface-postponed';

const NOW = new Date('2026-12-10T05:00:00.000Z'); // 08:00 in Amman
const DAY = 86_400_000;
const order = (n: number, until: Date, storeId = 's1'): Order => ({ id: `o${String(n).padStart(4, '0')}`, orderNumber: `JO-${n}`, postponedUntil: until, claimedById: null, storeId });
const said = () => world.notes.map((n) => n.message);
const run = (now = NOW) => {
  world.now = now;
  return surfacePostponed.run({ now } as never);
};

beforeEach(() => {
  world.orders = [];
  world.notes = [];
  world.stores = [{ id: 's1', tz: 'Asia/Amman' }];
  findMany.mockClear();
});

describe('the morning reminder of postponed orders', () => {
  it('450 orders inside the window: every one announced once, page after page', async () => {
    for (let n = 1; n <= 450; n++) world.orders.push(order(n, new Date(NOW.getTime() - (n % 5) * DAY)));
    await run();
    expect(said()).toHaveLength(450);
    expect(new Set(said()).size).toBe(450);
    expect(findMany, 'القراءة ما مشت صفحة ورا صفحة').toHaveBeenCalledTimes(3);
    // …and the next morning nobody is told again.
    await run(new Date(NOW.getTime() + DAY));
    expect(said()).toHaveLength(450);
  });

  it('says the STORE’s day: 22:00 UTC on the 10th is the 11th in Amman', async () => {
    world.orders.push(order(1, new Date('2026-12-10T22:00:00.000Z')));
    await run();
    expect(said()).toEqual(['الطلب JO-1 مؤجَّل حتى 2026-12-11']);
  });

  it(`looks back ${POSTPONED_LOOKBACK_DAYS} days: an order due 6 days ago is announced, one due 8 days ago no longer is (a change, AU-F45-6)`, async () => {
    world.orders.push(order(1, new Date(NOW.getTime() - 6 * DAY)), order(2, new Date(NOW.getTime() - 8 * DAY)));
    await run();
    expect(said().join(' | ')).toContain('JO-1');
    expect(said().join(' | ')).not.toContain('JO-2');
  });

  it('an order told in the OLD wording (the UTC day) before the change is not told again in the new one', async () => {
    world.orders.push(order(1, new Date('2026-12-10T22:00:00.000Z')));
    world.notes.push({ companyId: 'c1', storeId: 's1', userId: 'sup1', type: 'POSTPONED_DUE', message: 'الطلب JO-1 مؤجَّل حتى 2026-12-10', createdAt: new Date(NOW.getTime() - DAY) });
    await run();
    expect(said()).toHaveLength(1);
  });

  it('a row written AFTER the change never counts as the old wording: an order postponed again across midnight is announced', async () => {
    const later = new Date(LEGACY_WORDING_UNTIL.getTime() + 30 * DAY + 5 * 3600_000); // 08:00 in Amman, a month after the change
    const day = later.toISOString().slice(0, 10);
    // Told yesterday for «day» 10:00; then postponed again to 01:00 the next store day, which is 22:00 UTC on «day».
    world.notes.push({ companyId: 'c1', storeId: 's1', userId: 'sup1', type: 'POSTPONED_DUE', message: `الطلب JO-1 مؤجَّل حتى ${day}`, createdAt: new Date(later.getTime() - DAY) });
    world.orders.push(order(1, new Date(`${day}T22:00:00.000Z`)));
    await run(later);
    expect(said(), 'الطلب المؤجَّل لموعد جديد ما انعلن').toHaveLength(2);
  });

  it('a store whose zone the runtime does not know is told in the UTC day, and the stores after it are still served', async () => {
    world.stores = [{ id: 's1', tz: 'Not/AZone' }, { id: 's2', tz: 'Asia/Amman' }];
    world.orders.push(order(1, new Date('2026-12-10T22:00:00.000Z')), order(2, new Date('2026-12-10T22:00:00.000Z'), 's2'));
    await run();
    expect(said().sort()).toEqual(['الطلب JO-1 مؤجَّل حتى 2026-12-10', 'الطلب JO-2 مؤجَّل حتى 2026-12-11']);
  });
});
