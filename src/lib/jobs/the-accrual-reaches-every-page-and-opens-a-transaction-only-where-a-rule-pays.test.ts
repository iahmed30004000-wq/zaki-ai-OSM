import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-07 (A-068) — THE COMMISSION ACCRUAL REACHES EVERY DELIVERED ORDER, AND AN ORDER NO RULE PAYS COSTS A ROW, NOT A TRANSACTION.
 *
 * The real job, the real «احتساب» door and the real `accrueForOrder`, over a fake table that honours exactly the clauses the read sends —
 * the store, DELIVERED, A-081's `ORDER_AWAITING_COMMISSION` (an OR of two `commissions` filters), the legacy-import exclusion, `deliveredAt`
 * (NULL, `gte` the bound, `lt` it for the count, `gt` / the same instant to resume), `id: { gt }`, `AND`, an `orderBy` of `(deliveredAt, id)`
 * or `id`, and `take` — and throws on any other, so a read that changes shape fails loudly here. Rows come back in the order they were
 * inserted unless `orderBy` asks otherwise, as a heap does.
 */

type Row = Record<string, unknown>;
type Seat = { id: string; role: string; commissionCurrency: string | null } | null;

const { db, world } = vi.hoisted(() => {
  const world = {
    orders: [] as Row[],
    entries: [] as Row[],
    rules: [] as Row[],
    /** Every `where` the order table was asked with, in order. */
    asked: [] as Row[],
    /** …and every `orderBy`. */
    orders_by: [] as unknown[],
    /** Every `where` the rules table was asked with. */
    rulesAsked: [] as unknown[],
  };
  const live = (orderId: unknown) => world.entries.filter((e) => e.orderId === orderId);

  function takes(o: Row, where: Row): boolean {
    return Object.entries(where).every(([key, cond]) => {
      if (key === 'OR') return (cond as Row[]).some((branch) => takes(o, branch));
      if (key === 'AND') return (cond as Row[]).every((part) => takes(o, part));
      if (key === 'commissions') {
        const c = cond as Row;
        // This world writes no reversal: «no standing entry» is «no entry», and «a cancelled entry not yet replaced» never holds.
        if ('none' in c) return live(o.id).length === 0;
        if ('some' in c) return false;
      }
      const value = o[key];
      if (cond === null) return value === null;
      if (cond instanceof Date) return value instanceof Date && value.getTime() === cond.getTime();
      if (typeof cond !== 'object') return value === cond;
      const c = cond as Row;
      if ('not' in c) return value !== c.not;
      if ('in' in c) return (c.in as unknown[]).includes(value);
      if ('gte' in c) return value instanceof Date && value.getTime() >= (c.gte as Date).getTime();
      if ('lt' in c) return value instanceof Date && value.getTime() < (c.lt as Date).getTime();
      if ('gt' in c && c.gt instanceof Date) return value instanceof Date && value.getTime() > c.gt.getTime();
      if ('gt' in c) return typeof value === 'string' && value > (c.gt as string);
      throw new Error(`the fake does not know the condition on «${key}»: ${JSON.stringify(cond)}`);
    });
  }

  const order = {
    findMany: vi.fn(async ({ where, orderBy, take }: { where: Row; orderBy?: Row | Row[]; take?: number }) => {
      world.asked.push(where);
      world.orders_by.push(orderBy);
      let rows = world.orders.filter((o) => takes(o, where));
      if (orderBy) {
        const keys = (Array.isArray(orderBy) ? orderBy : [orderBy]).map((k) => Object.entries(k)[0] as [string, string]);
        if (keys.some(([col, dir]) => !['id', 'deliveredAt'].includes(col) || dir !== 'asc')) throw new Error(`the fake does not know the order ${JSON.stringify(orderBy)}`);
        const at = (v: unknown) => (v instanceof Date ? v.getTime() : -Infinity);
        rows = [...rows].sort((a, b) => {
          for (const [col] of keys) {
            const d = col === 'id' ? ((a.id as string) < (b.id as string) ? -1 : (a.id as string) > (b.id as string) ? 1 : 0) : at(a[col]) - at(b[col]);
            if (d) return d;
          }
          return 0;
        });
      }
      return (typeof take === 'number' ? rows.slice(0, take) : rows).map((o) => ({ ...o }));
    }),
    count: vi.fn(async ({ where }: { where: Row }) => world.orders.filter((o) => takes(o, where)).length),
    findFirst: vi.fn(async ({ where }: { where: Row }) => world.orders.find((o) => o.id === where.id && o.companyId === where.companyId) ?? null),
  };
  const db = {
    order,
    store: { findMany: vi.fn(async () => [{ id: 's1', companyId: 'c1', isTest: false, country: { minorUnit: 3, currencyCode: 'JOD' } }]) },
    commissionRule: {
      findMany: vi.fn(async (args: { where: Row }) => {
        world.rulesAsked.push(args);
        const { where } = args;
        return world.rules.filter((r) => r.companyId === where.companyId && r.storeId === where.storeId && r.isActive === where.isActive);
      }),
    },
    commissionEntry: {
      findFirst: vi.fn(async ({ where }: { where: Row }) => {
        // The «cancelled entry to replace» read: this world has none.
        if (where.reversedBy) return null;
        return live(where.orderId).find((e) => e.userId === where.userId) ?? null;
      }),
      create: vi.fn(async ({ data }: { data: Row }) => {
        world.entries.push(data);
        return data;
      }),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  return { db, world };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'boss' }, companyId: 'c1', storeId: 's1', country: { currencyCode: 'JOD', minorUnit: 3 } }),
}));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined }));
vi.mock('@/lib/audit', () => ({ logAudit: async () => undefined }));

import { accrueCommission } from '@/lib/jobs/definitions/accrue-commission';
import { POST } from '@/app/api/finance/commission/route';
import { CANDIDATE_PAGE, mayEarn, readPerOrderRules } from '@/lib/commission-candidates';
import { accrueForOrder, type RuleLike } from '@/lib/commission';

const MOD: Seat = { id: 'sara', role: 'MODERATOR', commissionCurrency: null };
const NOBODY_PAID: Seat = { id: 'ali', role: 'WAREHOUSE', commissionCurrency: null };

const id = (n: number) => `o${String(n).padStart(6, '0')}`;
const delivered = (n: number, over: Row = {}): Row => ({
  id: id(n), companyId: 'c1', storeId: 's1', shippingStatus: 'DELIVERED', source: 'Landing page',
  deliveredAt: new Date('2026-12-05T10:00:00Z'), currency: 'JOD', totalAmount: 26.5, deliveryFee: 2.5, priceIncludesDelivery: false,
  moderatorId: null, claimedById: null, confirmedById: null, moderator: null, confirmer: null, ...over,
});
const withModerator = (n: number, over: Row = {}) => delivered(n, { moderatorId: 'sara', moderator: MOD, ...over });

/** 1.000 JOD per delivered order for a moderator, from 1 December. */
const PER_ORDER_RULE: Row = {
  id: 'r1', companyId: 'c1', storeId: 's1', isActive: true, appliesToRole: 'MODERATOR', appliesToUserId: null, type: 'FIXED', value: 1,
  effectiveFrom: new Date('2026-12-01T00:00:00Z'), effectiveTo: null, metric: 'ORDER_DELIVERED', period: 'PER_ORDER', tiers: null, currency: null,
};

const night = () => accrueCommission.run({ now: new Date('2026-12-10T20:00:00Z') } as never);
const paid = () => new Set(world.entries.map((e) => e.orderId));
const pagesRead = () => db.order.findMany.mock.calls.length;

beforeEach(() => {
  world.orders.length = 0;
  world.entries.length = 0;
  world.rules.length = 0;
  world.asked.length = 0;
  world.orders_by.length = 0;
  world.rulesAsked.length = 0;
  vi.clearAllMocks();
});

describe('the nightly run reads every page', () => {
  it('a second page is read when the first page writes nothing', async () => {
    world.rules.push(PER_ORDER_RULE);
    // A full first page of orders nobody on them is paid for, then one a rule pays.
    for (let n = 1; n <= CANDIDATE_PAGE; n++) world.orders.push(delivered(n));
    world.orders.push(withModerator(CANDIDATE_PAGE + 1));

    const run = await night();

    expect(paid(), 'the order behind a page that wrote nothing was never read').toEqual(new Set([id(CANDIDATE_PAGE + 1)]));
    const dated = world.asked.filter((w) => w.deliveredAt !== null && !(w.deliveredAt as Row | undefined)?.lt);
    expect(dated, 'the second page was never asked for').toHaveLength(2);
    expect((dated[1].AND as Row[])[1]).toEqual({
      OR: [{ deliveredAt: { gt: new Date('2026-12-05T10:00:00Z') } }, { deliveredAt: new Date('2026-12-05T10:00:00Z'), id: { gt: id(CANDIDATE_PAGE) } }],
    });
    expect(run.detail).toBe(`احتُسبت 1 عمولة · ${CANDIDATE_PAGE} بلا قاعدة عمولة تغطّيها`);
  });

  it('1,200 candidates are all visited in one run', async () => {
    world.rules.push(PER_ORDER_RULE);
    for (let n = 1; n <= 1200; n++) world.orders.push(withModerator(n));

    const run = await night();

    expect(world.entries).toHaveLength(1200);
    expect(run.processed).toBe(1200);
    // Three dated pages (500 + 500 + 200, the last short) and the one page of the orders with no delivery date.
    expect(pagesRead()).toBe(4);
  });

  it('nothing ends a store\'s sweep before its last page: the newest candidate is judged the same night', async () => {
    world.rules.push(PER_ORDER_RULE);
    // 1,700 orders nobody is paid for, inserted first; the newest delivery is the one a rule pays and it sorts last by id.
    for (let n = 1; n <= 1700; n++) world.orders.push(delivered(n));
    world.orders.push(withModerator(1701, { deliveredAt: new Date('2026-12-10T19:00:00Z') }));

    await night();

    expect(paid()).toEqual(new Set([id(1701)]));
  });

  it('a delivered order whose deliveredAt is NULL is still judged — and no read folds it in through an OR', async () => {
    world.rules.push(PER_ORDER_RULE);
    world.orders.push(withModerator(1, { deliveredAt: null }));

    await night();

    expect(world.entries).toMatchObject([{ orderId: id(1), userId: 'sara', amount: 1, status: 'ACCRUED' }]);
    // The count below the bound, then the two sweeps: one bounded below, one for NULL — the OR the read carries is A-081's, about entries, never about the date.
    expect(db.order.count.mock.calls.map(([a]) => (a as { where: Row }).where.deliveredAt)).toEqual([{ lt: PER_ORDER_RULE.effectiveFrom }]);
    expect(world.asked.map((w) => w.deliveredAt)).toEqual([{ gte: PER_ORDER_RULE.effectiveFrom }, null]);
    for (const w of world.asked) for (const branch of w.OR as Row[]) expect(Object.keys(branch)).toEqual(['commissions']);
  });

  it('an order no rule pays opens no transaction, and the run\'s sentence still counts it', async () => {
    world.rules.push(PER_ORDER_RULE);
    world.orders.push(delivered(1)); // nobody on it
    world.orders.push(delivered(2, { moderatorId: 'ali', moderator: NOBODY_PAID })); // a role no rule names
    world.orders.push(withModerator(3, { deliveredAt: null, moderatorId: 'ali', moderator: NOBODY_PAID }));

    const run = await night();

    expect(db.$transaction).not.toHaveBeenCalled();
    expect(world.entries).toEqual([]);
    expect(run).toEqual({ processed: 0, detail: '3 بلا قاعدة عمولة تغطّيها' });
  });

  it('an order delivered before the earliest rule starts is not read at all — the bound — and the sentence still counts it', async () => {
    world.rules.push(PER_ORDER_RULE);
    world.orders.push(withModerator(1, { deliveredAt: new Date('2026-11-30T23:59:59Z') }));
    world.orders.push(withModerator(2));

    const run = await night();

    expect(paid()).toEqual(new Set([id(2)]));
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(world.asked.some((w) => JSON.stringify(w).includes(id(1)))).toBe(false);
    expect(run.detail).toBe('احتُسبت 1 عمولة · 1 بلا قاعدة عمولة تغطّيها');
  });

  it('nothing waits but orders delivered before every rule: the sentence never says «nothing waits»', async () => {
    world.rules.push(PER_ORDER_RULE);
    for (let n = 1; n <= 4; n++) world.orders.push(withModerator(n, { deliveredAt: new Date('2026-10-01T10:00:00Z') }));

    const run = await night();

    expect(db.$transaction).not.toHaveBeenCalled();
    expect(run).toEqual({ processed: 0, detail: '4 بلا قاعدة عمولة تغطّيها' });
  });

  it('the dated sweep walks the index\'s order — (deliveredAt, id) — and the undated one the id', async () => {
    world.rules.push(PER_ORDER_RULE);
    world.orders.push(withModerator(1));
    await night();
    expect(world.orders_by).toEqual([[{ deliveredAt: 'asc' }, { id: 'asc' }], { id: 'asc' }]);
  });

  it('orders sharing one deliveredAt across page boundaries are each judged exactly once, and orders leaving the set mid-walk skip nothing', async () => {
    world.rules.push(PER_ORDER_RULE);
    // 1,300 orders on three instants, inserted out of order: 700 on the first (straddling the first page's end), 400 on the second
    // (straddling the second's), 200 on the third. Every other one is paid — it leaves the set the moment its entry is written.
    const instants = [new Date('2026-12-02T08:00:00Z'), new Date('2026-12-03T08:00:00Z'), new Date('2026-12-04T08:00:00Z')];
    const rows: Row[] = [];
    for (let n = 1; n <= 1300; n++) {
      const at = n <= 700 ? instants[0] : n <= 1100 ? instants[1] : instants[2];
      rows.push(n % 2 ? withModerator(n, { deliveredAt: at }) : delivered(n, { deliveredAt: at }));
    }
    world.orders.push(...rows.reverse());

    const run = await night();

    const judged = db.order.findFirst.mock.calls.map(([a]) => (a as { where: Row }).where.id);
    expect(judged).toHaveLength(650);
    expect(new Set(judged).size, 'an order was judged twice').toBe(650);
    expect(paid().size).toBe(650);
    expect(run.detail).toBe('احتُسبت 650 عمولة · 650 بلا قاعدة عمولة تغطّيها');
    // 500 + 500 + 300 dated rows, then the empty undated page
    expect(world.asked).toHaveLength(4);
  });

  it('imported history is never read, at the job', async () => {
    world.rules.push(PER_ORDER_RULE);
    world.orders.push(withModerator(1, { source: 'Legacy import' }));
    await night();
    expect(world.entries).toEqual([]);
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('a store with no live rule reads no candidate and its sentence still says how many are waiting', async () => {
    // A rule switched off, and a rule that counts a day (the scheduler's, not this job's): neither pays per order.
    world.rules.push({ ...PER_ORDER_RULE, id: 'off', isActive: false });
    world.rules.push({ ...PER_ORDER_RULE, id: 'daily', metric: 'ORDERS_CONFIRMED', period: 'DAILY' });
    for (let n = 1; n <= 7; n++) world.orders.push(withModerator(n));
    world.orders.push(withModerator(8, { source: 'Legacy import' }));

    const run = await night();

    expect(db.order.findMany, 'a candidate was read in a store nothing can be paid in').not.toHaveBeenCalled();
    expect(db.order.count).toHaveBeenCalledTimes(1);
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(run).toEqual({ processed: 0, detail: '7 بلا قاعدة عمولة تغطّيها' });
  });

  it('THE COST: 10,000 waiting orders no rule pays are 24 reads and not one transaction', async () => {
    world.rules.push(PER_ORDER_RULE);
    for (let n = 1; n <= 10_000; n++) world.orders.push(delivered(n));

    const run = await night();

    // 22 pages (20 full dated ones, the empty one that ends that sweep, the one page of the undated sweep), 1 read of the rules, 1 count below the bound.
    expect(pagesRead()).toBe(22);
    expect(db.commissionRule.findMany).toHaveBeenCalledTimes(1);
    expect(db.order.count).toHaveBeenCalledTimes(1);
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(run.detail).toBe('10000 بلا قاعدة عمولة تغطّيها');
  });
});

describe('the screen is never narrower than accrueForOrder', () => {
  afterEach(() => vi.useRealTimers());

  /** A small seeded generator: the same cases on every run. */
  function seeded(seed: number) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 2 ** 32;
    };
  }

  it('every order accrueForOrder would pay passes the screen', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-10T20:00:00Z'), toFake: ['Date'] });
    const rnd = seeded(2026_12_16);
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];

    const people: Seat[] = [
      null,
      { id: 'sara', role: 'MODERATOR', commissionCurrency: null },
      { id: 'sara', role: 'CONFIRMATION_AGENT', commissionCurrency: null },
      { id: 'omar', role: 'CONFIRMATION_AGENT', commissionCurrency: 'EGP' },
      // The supervisor of A-081's team share: a named person whose rule is TEAM_PERCENT with no metric — so it is a per-order rule to both.
      { id: 'boss', role: 'MANAGER', commissionCurrency: null },
      { id: 'ali', role: 'WAREHOUSE', commissionCurrency: null },
    ];
    const days = [null, new Date('2025-06-01T00:00:00Z'), new Date('2026-11-15T12:00:00Z'), new Date('2026-12-05T10:00:00Z'), new Date('2027-03-01T00:00:00Z')];
    const from = [new Date('2026-01-01T00:00:00Z'), new Date('2026-12-01T00:00:00Z'), new Date('2027-01-01T00:00:00Z')];
    const to = [null, new Date('2026-11-30T23:59:59Z'), new Date('2026-12-31T23:59:59Z')];
    const shapes: Array<() => Row> = [
      () => ({ appliesToRole: 'MODERATOR', appliesToUserId: null, type: 'FIXED', value: 1 }),
      () => ({ appliesToRole: 'CONFIRMATION_AGENT', appliesToUserId: null, type: 'PERCENT', value: 2 }),
      () => ({ appliesToRole: null, appliesToUserId: pick(['sara', 'omar', 'boss']), type: 'FIXED', value: 0.5, currency: pick([null, 'USD']) }),
      () => ({ appliesToRole: null, appliesToUserId: 'boss', type: 'TEAM_PERCENT', value: 20, metric: null, period: null }),
      () => ({ appliesToRole: 'MODERATOR', appliesToUserId: null, type: 'FIXED', value: 0, tiers: [{ from: 0, to: 20, value: 0 }, { from: 20, to: null, value: 3 }] }),
      () => ({ appliesToRole: pick(['MODERATOR', 'CONFIRMATION_AGENT']), appliesToUserId: null, type: 'FIXED', value: 0 }),
      () => ({ appliesToRole: 'MODERATOR', appliesToUserId: null, type: 'FIXED', value: 5, metric: 'ORDERS_CONFIRMED', period: 'DAILY' }),
    ];

    let paidCases = 0;
    let screenedOut = 0;
    for (let i = 0; i < 4000; i++) {
      world.rules.length = 0;
      world.entries.length = 0;
      world.orders.length = 0;
      const ruleCount = Math.floor(rnd() * 4);
      for (let r = 0; r < ruleCount; r++) {
        world.rules.push({
          id: `r${r}`, companyId: 'c1', storeId: 's1', isActive: rnd() > 0.15, metric: 'ORDER_DELIVERED', period: 'PER_ORDER', tiers: null,
          currency: null, effectiveFrom: pick(from), effectiveTo: pick(to), ...pick(shapes)(),
        });
      }
      const moderator = pick(people);
      const confirmer = pick(people);
      const order = delivered(i, {
        deliveredAt: pick(days), totalAmount: pick([10, 26.5, 45]), deliveryFee: pick([0, 2, 2.5]),
        moderatorId: moderator?.id ?? null, moderator, confirmedById: confirmer?.id ?? null, confirmer,
      });
      world.orders.push(order);

      const rules: RuleLike[] = await readPerOrderRules(db as never, { companyId: 'c1', storeId: 's1' });
      const passes = mayEarn(order as never, rules, new Date());
      const result = await accrueForOrder(db as never, { companyId: 'c1', orderId: order.id as string, minorUnit: 3 });

      if (result.created > 0) {
        paidCases++;
        expect(passes, `the screen held back an order accrueForOrder paid: ${JSON.stringify({ order: { moderator, confirmer, deliveredAt: order.deliveredAt }, rules: world.rules })}`).toBe(true);
      }
      if (!passes) screenedOut++;
    }
    // The generator really reaches both sides.
    expect(paidCases).toBeGreaterThan(300);
    expect(screenedOut).toBeGreaterThan(300);
  });

  it('the screen reads the rules with the very question accrueForOrder asks', async () => {
    world.rules.push(PER_ORDER_RULE);
    world.orders.push(withModerator(1));
    await readPerOrderRules(db as never, { companyId: 'c1', storeId: 's1' });
    await accrueForOrder(db as never, { companyId: 'c1', orderId: id(1), minorUnit: 3 });
    expect(world.rulesAsked).toHaveLength(2);
    expect(world.rulesAsked[0], 'the screen and accrueForOrder ask for different rules').toEqual(world.rulesAsked[1]);
  });

  it('a row whose seats were not read is let through: accrueForOrder reads it again', () => {
    expect(mayEarn({ id: 'x' }, [], new Date())).toBe(true);
    expect(mayEarn({ id: 'x', deliveredAt: null, moderator: null, confirmer: null }, [PER_ORDER_RULE as never], new Date())).toBe(false);
  });
});

describe('the «احتساب» door asks the job\'s own question', () => {
  const press = async (body: unknown = {}) => (await POST(new Request('http://x/api/finance/commission', { method: 'POST', body: JSON.stringify(body) }))).json();

  it('one press of the manual door stops at its ceiling and says that more is left', async () => {
    world.rules.push(PER_ORDER_RULE);
    for (let n = 1; n <= 503; n++) world.orders.push(withModerator(n));

    const first = await press();
    expect(first).toMatchObject({ orders: 500, created: 500, more: true });
    expect(first.note).toMatch(/^وقف الاحتساب عند 500 طلب/);
    expect(db.$transaction).toHaveBeenCalledTimes(500);

    const second = await press();
    expect(second).toEqual({ orders: 3, created: 3, skipped: {} });
    expect(world.entries).toHaveLength(503);
  });

  it('the door reads past a ceiling\'s worth of orders no rule pays, skips imported history, and counts what it left out', async () => {
    world.rules.push(PER_ORDER_RULE);
    for (let n = 1; n <= 600; n++) world.orders.push(delivered(n));
    world.orders.push(withModerator(601, { source: 'Legacy import' }));
    world.orders.push(withModerator(602));

    const answer = await press();

    expect(answer).toEqual({ orders: 1, created: 1, skipped: { NO_RULE: 600 } });
    expect(paid()).toEqual(new Set([id(602)]));
  });

  it('one press stops reading at its ceiling of rows, says more is left, and says its «no rule» count is partial', async () => {
    world.rules.push(PER_ORDER_RULE);
    for (let n = 1; n <= 6000; n++) world.orders.push(delivered(n));
    world.orders.push(withModerator(6001, { deliveredAt: new Date('2026-12-09T10:00:00Z') }));

    const answer = await press();

    // 10 pages of 500 = 5,000 rows read, then it stops: no 11th page, no undated sweep, nothing accrued.
    expect(pagesRead()).toBe(10);
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(answer).toMatchObject({ orders: 0, created: 0, more: true, skipped: { NO_RULE: 5000 } });
    expect(answer.note).toMatch(/^وقفت القراءة عند 5000 طلب/);
    expect(answer.note).toContain('للي انقرا لحد ما وقف بس');
  });

  it('the orders a caller names are read as they always were', async () => {
    world.rules.push(PER_ORDER_RULE);
    world.orders.push(withModerator(1, { id: '00000000-0000-4000-8000-000000000001' }));
    world.orders.push(delivered(2, { id: '00000000-0000-4000-8000-000000000002' }));

    const answer = await press({ orderIds: ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'] });

    expect(answer).toEqual({ orders: 2, created: 1, skipped: { NO_RULE: 1 } });
    expect(world.asked).toEqual([
      { companyId: 'c1', storeId: 's1', shippingStatus: 'DELIVERED', id: { in: ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'] } },
    ]);
  });
});
