import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * finance-01 — THE NIGHTLY ACCRUAL READS THE SAME 500 ORDERS EVERY NIGHT.
 *
 * `accrue-commission` (23:00) asks for `shippingStatus: 'DELIVERED', commissions: { none: {} }` with `take: 500`, no `orderBy`
 * and no mark. An order no rule pays (delivered before the first rule's `effectiveFrom`, or whose people no rule names) gets no
 * entry (`accrueForOrder` → `NO_RULE`, nothing written) and therefore stays in that set for ever. Once a store holds 500 of
 * them, they are the whole window, night after night, and an order delivered today never reaches `accrueForOrder`.
 *
 * CORRECT behaviour asserted: an order delivered under a live rule earns its commission, however many older orders earn none.
 *
 * TAUGHT FOR F-07 (no assertion changed): since A-081 the job's question is `ORDER_AWAITING_COMMISSION` — an `OR` of «no standing entry» and
 * «a cancelled entry not yet replaced» — so the fake reads `OR` as any of its branches (this world has no cancelled entry, so its `commissions`
 * rule — «no entry at all» — answers both); the fix pages the dated orders on `(deliveredAt, id)` — an `AND` of the question and a resume
 * clause, a date compared by its instant, `lt` for the count of what the bound leaves out, an `orderBy` of two keys — and the undated ones on
 * `id`, so the fake sorts by every key it is given, a text column as text; and it counts (`order.count`).
 */

type Row = Record<string, unknown>;

const { db, world } = vi.hoisted(() => {
  const world = { orders: [] as Row[], entries: [] as Row[], rules: [] as Row[] };
  const entriesOf = (orderId: unknown) => world.entries.filter((e) => e.orderId === orderId);
  const takes = (o: Row, where: Row): boolean =>
    Object.entries(where).every(([key, cond]) => {
      if (key === 'OR') return (cond as Row[]).some((branch) => takes(o, branch)); // taught for F-07: A-081's ORDER_AWAITING_COMMISSION
      if (key === 'AND') return (cond as Row[]).every((part) => takes(o, part)); // taught for F-07: the resume clause of a page
      if (key === 'commissions') return entriesOf(o.id).length === 0; // { none: {} }
      const value = o[key];
      if (cond instanceof Date) return value instanceof Date && +value === +cond; // taught for F-07: the same instant
      if (cond && typeof cond === 'object') {
        const c = cond as Row;
        if ('not' in c) return value !== c.not;
        if ('in' in c) return (c.in as unknown[]).includes(value);
        if ('notIn' in c) return !(c.notIn as unknown[]).includes(value);
        if ('gte' in c) return +(value as Date) >= +(c.gte as Date);
        if ('gt' in c) return (value as string | number) > (c.gt as string | number);
        if ('lt' in c) return value instanceof Date && +value < +(c.lt as Date); // taught for F-07: what the bound leaves out
        throw new Error(`the fake does not know the condition on «${key}»`);
      }
      return value === cond;
    });
  const tx = {
    order: {
      // The table as the heap holds it: oldest rows first. `orderBy` on a date or the id is honoured, and so is `take`.
      findMany: vi.fn(async ({ where, take, orderBy }: { where: Row; take?: number; orderBy?: Row | Row[] }) => {
        let rows = world.orders.filter((o) => takes(o, where));
        // taught for F-07: every key of the order, in turn — a text column (`id`) compared as text, as PostgreSQL does
        const keys = (Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : []).map((by) => Object.entries(by)[0] as [string, string]);
        const cmp = (x: unknown, y: unknown) => (typeof x === 'string' ? (x < (y as string) ? -1 : x > (y as string) ? 1 : 0) : +(x as Date) - +(y as Date));
        if (keys.length) {
          rows = [...rows].sort((a, b) => {
            for (const [col, dir] of keys) {
              const d = (dir === 'desc' ? -1 : 1) * cmp(a[col], b[col]);
              if (d) return d;
            }
            return 0;
          });
        }
        return typeof take === 'number' ? rows.slice(0, take) : rows;
      }),
      findFirst: vi.fn(async ({ where }: { where: Row }) => world.orders.find((o) => o.id === where.id) ?? null),
      // taught for F-07: the one count of what the bound leaves out
      count: vi.fn(async ({ where }: { where: Row }) => world.orders.filter((o) => takes(o, where)).length),
    },
    commissionRule: { findMany: vi.fn(async () => world.rules) },
    commissionEntry: {
      findFirst: vi.fn(async ({ where }: { where: Row }) => entriesOf(where.orderId).find((e) => e.userId === where.userId) ?? null),
      create: vi.fn(async ({ data }: { data: Row }) => {
        world.entries.push(data);
        return data;
      }),
    },
  };
  const db = {
    ...tx,
    store: { findMany: vi.fn(async () => [{ id: 's1', companyId: 'c1', countryId: 'jo', isTest: false, country: { minorUnit: 3, currencyCode: 'JOD', timezone: 'Asia/Amman' } }]) },
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  return { db, world };
});

vi.mock('@/lib/db', () => ({ db }));

import { accrueCommission } from '@/lib/jobs/definitions/accrue-commission';

const SARA = { id: 'sara', role: 'MODERATOR', commissionCurrency: null };
const delivered = (id: string, deliveredAt: string): Row => ({
  id, companyId: 'c1', storeId: 's1', shippingStatus: 'DELIVERED', source: 'Landing page', deliveredAt: new Date(deliveredAt),
  currency: 'JOD', totalAmount: 26.5, deliveryFee: 2.5, priceIncludesDelivery: false,
  moderatorId: 'sara', claimedById: null, confirmedById: null, moderator: SARA, confirmer: null,
});

beforeEach(() => {
  world.orders.length = 0;
  world.entries.length = 0;
  world.rules.length = 0;
});

describe('an order delivered under a live rule earns its commission', () => {
  it('500 orders delivered before the rule existed do not keep the order of 5 December out — three nights later it has its 1.000 JOD', async () => {
    // October: 500 delivered orders, before any commission rule. No rule pays them — ever.
    for (let i = 0; i < 500; i++) world.orders.push(delivered(`old-${i}`, '2026-10-01T10:00:00Z'));
    // 1 December: the owner writes the first rule — 1.000 JOD per delivered order for a moderator.
    world.rules.push({
      id: 'r1', companyId: 'c1', storeId: 's1', isActive: true, appliesToRole: 'MODERATOR', appliesToUserId: null,
      type: 'FIXED', value: 1, effectiveFrom: new Date('2026-12-01T00:00:00Z'), effectiveTo: null,
      metric: 'ORDER_DELIVERED', period: 'PER_ORDER', tiers: null, minOrders: null, productId: null,
    });
    // 5 December: Sara's order is delivered.
    world.orders.push(delivered('new-1', '2026-12-05T10:00:00Z'));

    for (const night of ['2026-12-05T23:00:00Z', '2026-12-06T23:00:00Z', '2026-12-07T23:00:00Z']) {
      await accrueCommission.run({ now: new Date(night) } as never);
    }
    expect(world.entries.filter((e) => e.orderId === 'new-1')).toMatchObject([{ userId: 'sara', amount: 1, currencyCode: 'JOD', status: 'ACCRUED' }]);
  });
});
