import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «نفس الزبون ما بينزل إله طلبين استرجاع مفتوحين» — SAME PHONE, SAME STORE, ASKED INSIDE THE TRANSACTION THAT CREATES THE ORDER (the owner, 2–3/12), at the ONE creator
 * every door comes through (`offerOne`). The database here is a small one that evaluates the creator's own question over rows, and gives its transactions the one thing
 * Postgres gives them: an advisory lock one of them holds until it ends.
 */

type Row = Record<string, unknown>;

const { state, db } = vi.hoisted(() => {
  type Row = Record<string, unknown>;
  const state = {
    orders: [] as Row[],
    customers: [] as Row[],
    /** What happened, in order: `lock <key>`, `asked`, `made`. */
    said: [] as string[],
    /** Runs once, as the next transaction opens: another door writing between a screen's read and the create. */
    beforeTx: null as null | (() => void),
  };
  const held = new Map<string, Promise<void>>();

  function matches(row: Row, where: Row): boolean {
    return Object.entries(where).every(([key, want]) => {
      if (key === 'AND') return (want as Row[]).every((w) => matches(row, w));
      if (key === 'OR') return (want as Row[]).some((w) => matches(row, w));
      if (key === 'customer') return matches(state.customers.find((c) => c.id === row.customerId) ?? {}, (want as { is: Row }).is);
      const value = row[key] ?? null;
      if (want === null || typeof want !== 'object') return value === want;
      const ask = want as { not?: null; in?: unknown[]; notIn?: unknown[]; startsWith?: string };
      if ('not' in ask) return value !== ask.not;
      if (ask.in) return ask.in.includes(value);
      if (ask.notIn) return !ask.notIn.includes(value);
      if (ask.startsWith !== undefined) return typeof value === 'string' && value.startsWith(ask.startsWith);
      throw new Error(`unknown question: ${key}`);
    });
  }

  const sources = (id: string) => ({
    id, companyId: 'c1', storeId: 's1', countryId: 'co', regionId: null, customerId: state.orders.find((o) => o.id === id)?.customerId, productId: 'p1', offerId: null,
    orderNumber: `N-${id}`, confirmationStatus: 'CANCELLED', shippingStatus: 'NOT_READY', rejectionReason: 'PRICE_TOO_HIGH', shippedAt: null, sellingPrice: 25, discountAmount: 0,
    quantity: 1, freeQuantity: 0, currency: 'JOD', estimatedCostOfGoods: 5, priceIncludesDelivery: false, productNameSnapshot: 'منتج', productImageSnapshot: null,
    moderatorId: null, source: null, customerNotes: null, createdAt: new Date(Date.now() - 31 * 86_400_000), replacedBy: null, replaces: null, returnReceipt: null,
    customer: { winbackNeverAt: null, ...(state.customers.find((c) => c.id === state.orders.find((o) => o.id === id)?.customerId) ?? {}) },
  });

  const reads = {
    order: {
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) => sources(where.id)),
      findMany: vi.fn(async ({ where }: { where: Row }) => (where.replacesOrderId ? state.orders.filter((o) => matches(o, where)) : [])),
    },
    orderStatusLog: { findFirst: vi.fn(async () => ({ createdAt: new Date(Date.now() - 30 * 86_400_000) })) },
    orderItem: { findMany: vi.fn(async () => []) },
    orderNote: { create: vi.fn(async () => ({})) },
    productFixedCost: { findMany: vi.fn(async () => []) },
  };

  const db = {
    ...reads,
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
      state.beforeTx?.();
      state.beforeTx = null;
      const mine: (() => void)[] = [];
      const writes: Row[] = [];
      const tx = {
        $executeRaw: async (_sql: TemplateStringsArray, key: string) => {
          while (held.has(key)) await held.get(key);
          let release = () => {};
          held.set(key, new Promise<void>((done) => (release = done)));
          mine.push(() => {
            held.delete(key);
            release();
          });
          state.said.push(`lock ${key}`);
          return 1;
        },
        order: {
          findMany: async ({ where }: { where: Row }) => {
            state.said.push('asked');
            // A turn of the loop between the question and the write, as a real database has.
            await new Promise((done) => setTimeout(done, 5));
            return state.orders.filter((o) => matches(o, where));
          },
          create: async ({ data }: { data: Row }) => {
            const row = { id: `new${state.orders.length}`, shippingStatus: 'NOT_READY', ...data };
            writes.push(row);
            state.said.push('made');
            return { id: row.id, orderNumber: 'N-new' };
          },
        },
        orderItem: { createMany: async () => ({ count: 1 }) },
      };
      try {
        const out = await fn(tx);
        state.orders.push(...writes);
        return out;
      } finally {
        mine.forEach((release) => release());
      }
    }),
  };
  return { state, db };
});

vi.mock('./db', () => ({ db }));
vi.mock('./audit', () => ({ logAudit: async () => {} }));
vi.mock('./order-ref', () => ({ orderRefFields: async () => ({ orderNumber: 'N-new' }) }));
vi.mock('./winback-rule', async () => ({ winbackRule: async () => (await import('./winback')).DEFAULT_WINBACK_RULE }));
vi.mock('./winback-policy', () => ({ winbackPolicy: async () => null }));
vi.mock('./winback-customer', () => ({ customerWinbackVerdicts: async () => new Map() }));

import { WINBACK_NOTE_LEAD, offerOne } from './winback-creator';

const offer = (orderId = 'lost2') => offerOne({ companyId: 'c1', storeId: 's1', country: { orderPrefix: 'N', minorUnit: 2 }, user: { id: 'u1', name: 'ألف' } }, { orderId, discount: 0 });
const lost = (id: string, customerId: string): Row => ({ id, companyId: 'c1', storeId: 's1', customerId, replacesOrderId: null, confirmationStatus: 'CANCELLED', shippingStatus: 'NOT_READY' });
const winback = (extra: Row = {}): Row => ({ id: 'w', companyId: 'c1', storeId: 's1', customerId: 'cu1', replacesOrderId: 'lost1', winbackListAt: new Date(), confirmationStatus: 'NEW', shippingStatus: 'NOT_READY', ...extra });
const made = () => state.orders.filter((o) => String(o.id).startsWith('new'));
const REFUSED = { ok: false, status: 409, body: { code: 'WINBACK_ALREADY_OPEN' } };

beforeEach(() => {
  vi.clearAllMocks();
  state.said = [];
  state.beforeTx = null;
  state.customers = [{ id: 'cu1', phone: '962790000001', altPhone: null }, { id: 'cu1-twin', phone: '962790000001', altPhone: null }, { id: 'cu2', phone: '962790000002', altPhone: null }];
  state.orders = [lost('lost1', 'cu1'), lost('lost2', 'cu1'), lost('lost3', 'cu1-twin')];
});

describe('one open win-back per customer', () => {
  it('NEGATIVE: a living one refuses the second, and nothing is written', async () => {
    state.orders.push(winback());
    expect(await offer()).toMatchObject(REFUSED);
    expect(made()).toEqual([]);
  });

  it('THE SAME PHONE under another customer record of the store is the same person', async () => {
    state.orders.push(winback());
    expect(await offer('lost3')).toMatchObject(REFUSED);
    expect(made()).toEqual([]);
  });

  it('ASKED INSIDE THE TRANSACTION, under a lock taken first: a win-back that appears as the offer reaches the write stops it', async () => {
    state.beforeTx = () => void state.orders.push(winback());
    expect(await offer()).toMatchObject(REFUSED);
    expect(made()).toEqual([]);
    expect(state.said).toEqual(['lock winback-open:s1:962790000001', 'asked']);
  });

  it('TWO OFFERS IN THE SAME INSTANT, two lost orders of one phone: they queue on the lock and one win-back is made', async () => {
    const both = await Promise.all([offer('lost2'), offer('lost3')]);
    expect(both.filter((o) => o.ok)).toHaveLength(1);
    expect(both.find((o) => !o.ok)).toMatchObject(REFUSED);
    expect(made()).toHaveLength(1);
  });

  it('one raised without the mark (the single press under the old rules) is known by its note', async () => {
    state.orders.push(winback({ winbackListAt: null, internalNotes: `${WINBACK_NOTE_LEAD}N-lost1 (x)` }));
    expect(await offer()).toMatchObject(REFUSED);
  });

  it.each([
    ['lost again', winback({ confirmationStatus: 'CANCELLED' })],
    ['delivered', winback({ confirmationStatus: 'CONFIRMED', shippingStatus: 'DELIVERED' })],
    ['in another store', winback({ storeId: 's2' })],
    ['of another phone', winback({ customerId: 'cu2' })],
    ['a replacement of another kind (no mark, no note)', winback({ winbackListAt: null, internalNotes: 'استبدال' })],
    ['an ordinary order of the customer’s', winback({ replacesOrderId: null, winbackListAt: null })],
  ])('%s stops nothing', async (_what, row) => {
    state.orders.push(row);
    expect(await offer()).toMatchObject({ ok: true });
    expect(made()).toHaveLength(1);
  });
});
