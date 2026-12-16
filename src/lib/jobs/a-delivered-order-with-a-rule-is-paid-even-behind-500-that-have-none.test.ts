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
 *
 * TAUGHT FOR F-07 (no assertion changed): the fix reads the store's live per-order rules once and screens each page with `partiesOf` /
 * `ruleFor` before it opens a transaction, so this world now has what that read asks for — one live per-order rule for moderators that
 * starts before every order, each order's delivery date and its two seats (the order that must be paid has a moderator the rule pays; the
 * others have nobody, the «landing-page order with no moderator» of the case), the `deliveredAt` clause of the two sweeps, the resume clause
 * of a page (`AND` of the question and `deliveredAt > last OR (deliveredAt = last AND id > last id)`, or `id > last id`), and the count of
 * what the bound leaves out (`deliveredAt < earliest`).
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

/** Taught for F-07: the one live per-order rule of the store, and the day every order was delivered (after the rule's start). */
const { RULE, DELIVERED_ON } = vi.hoisted(() => ({
  RULE: {
    id: 'r1', companyId: 'c1', storeId: 's1', isActive: true, appliesToRole: 'MODERATOR', appliesToUserId: null, type: 'FIXED', value: 1,
    effectiveFrom: new Date('2026-01-01T00:00:00Z'), effectiveTo: null, metric: 'ORDER_DELIVERED', period: 'PER_ORDER', tiers: null, currency: null,
  },
  DELIVERED_ON: new Date('2026-12-01T10:00:00Z'),
}));

vi.mock('@/lib/db', () => {
  const findMany = async (args: {
    where?: {
      commissions?: { none?: unknown };
      id?: { notIn?: string[]; gt?: string };
      deliveredAt?: null | { gte?: Date };
      AND?: [unknown, { id?: { gt: string }; OR?: [{ deliveredAt: { gt: Date } }, { deliveredAt: Date; id: { gt: string } }] }];
    };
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
    // Taught for F-07: a later page is `AND: [question, resume]` — every order here was delivered on DELIVERED_ON, so it resumes on the id.
    const and = args.where?.AND;
    const question = (and ? and[0] : args.where) as { deliveredAt?: null | { gte?: Date } } | undefined;
    if (and) {
      const resume = and[1];
      const after = resume.id?.gt ?? resume.OR?.[1].id.gt;
      const laterDay = resume.OR && resume.OR[0].deliveredAt.gt < DELIVERED_ON;
      if (!laterDay && after !== undefined) rows = rows.filter((o) => o.id > after);
    }
    // Taught for F-07: the dated sweep and the sweep of the orders with no delivery date (every order here has one).
    const delivered = question?.deliveredAt;
    if (delivered === null) rows = [];
    else if (delivered?.gte) rows = rows.filter(() => DELIVERED_ON >= delivered.gte!);
    const order = JSON.stringify(args.orderBy ?? '');
    if (order.includes('desc')) rows = [...rows].reverse();
    if (args.cursor) {
      const at = rows.findIndex((o) => o.id === args.cursor!.id);
      rows = at >= 0 ? rows.slice(at) : rows;
    }
    if (args.skip) rows = rows.slice(args.skip);
    if (args.take !== undefined) rows = rows.slice(0, args.take);
    // Taught for F-07: the delivery date and the two seats the screen reads — a moderator the rule pays on the order that must be paid, nobody on the rest.
    return rows.map((o) => ({
      id: o.id,
      deliveredAt: DELIVERED_ON,
      moderator: o.accruable ? { id: 'mod', role: 'MODERATOR', commissionCurrency: null } : null,
      confirmer: null,
    }));
  };
  const db = {
    order: {
      findMany,
      // Taught for F-07: the count of what the bound leaves out (`deliveredAt < earliest`) — none here, every order was delivered after the rule began.
      count: async (args?: { where?: { deliveredAt?: { lt?: Date } } }) => {
        const before = args?.where?.deliveredAt?.lt;
        return world.orders.filter((o) => !world.paid.has(o.id) && (before === undefined || DELIVERED_ON < before)).length;
      },
    },
    // Taught for F-07: the store's rules.
    commissionRule: { findMany: async () => [RULE] },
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
