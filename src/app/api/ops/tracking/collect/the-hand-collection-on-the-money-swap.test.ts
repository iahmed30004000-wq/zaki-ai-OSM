import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv from 'ajv';
import { readdirSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — S30 · the hand collection (`POST /api/ops/tracking/collect`) on the money swap — the REAL door and the REAL outbox writer over an in-memory database.
 *
 *  · OFF: today's door, effect for effect — pinned by `a-hand-collection-writes.golden.json`, which was written against the door as it stood BEFORE S30 (`A_COLLECT_WRITE_GOLDEN=1`
 *    with that file in place) and is never rewritten here. An `erpWalletId` in an OFF body is ignored.
 *  · ON: the orders are claimed SETTLED and made payable as always, ONE `collection.recorded` per order is staged in the same transaction, NO `wallet_movements` row is written and the local
 *    wallet is not even read. The ERP wallet must be active, linked to THIS store and in the orders' currency; the link must be on; an amount that differs from the expected, an order at
 *    zero, a product the ERP cannot key: each refused with a code and NOTHING written.
 *  · SHADOW: today's door AND the facts when an `erpWalletId` is sent; without it today's door alone.
 *  · Every payload passes the contract's schema and the customer-key guard.
 *
 * BLOCKERS: CI red or an old test red · money arithmetic changed (the per-order figure is `expectedAmountFor`, the settlement's own) · a migration (none) · customer data out (none).
 * ═════════════════════════════════════════════════════════════════
 */

type Row = Record<string, any>;
const h = vi.hoisted(() => {
  const state = {
    settings: new Map<string, string>(),
    wallets: [] as Row[],
    erpWallets: [] as Row[],
    erpLinks: [] as Row[],
    orders: [] as Row[],
    items: [] as Row[],
    settled: new Set<string>(),
    committed: { movements: [] as Row[], outbox: [] as Row[], claims: [] as Row[], activities: [] as Row[], payable: [] as string[][] },
    log: [] as { op: string; args: unknown }[],
    reads: [] as string[],
  };
  const makeTx = () => {
    const staged = { outbox: [] as Row[], claims: [] as Row[], activities: [] as Row[], payable: [] as string[][], movements: [] as Row[] };
    const tx = {
      staged,
      statementLine: { findMany: async () => [] },
      settlementMatch: { findMany: async () => [] },
      order: {
        updateMany: async ({ where, data }: Row) => {
          const ids: string[] = where.id.in;
          const take = ids.filter((id) => !state.settled.has(id));
          staged.claims.push({ where, data });
          return { count: take.length };
        },
      },
      orderActivity: { create: async ({ data }: Row) => { staged.activities.push(data); return data; } },
      orderItem: { findMany: async ({ where }: Row) => state.items.filter((i) => where.orderId.in.includes(i.orderId)) },
      orderAddOn: { findMany: async () => [] },
      systemSetting: { findUnique: async ({ where }: Row) => (state.settings.has(where.key) ? { value: state.settings.get(where.key) } : null) },
      $queryRaw: async (_s: TemplateStringsArray, companyId: string, type: string, key: string | null, payload: string) => {
        staged.outbox.push({ companyId, type, key, payload: JSON.parse(payload) });
        return [{ id: BigInt(staged.outbox.length) }];
      },
      $executeRaw: async () => 0,
    };
    return tx;
  };
  const db = {
    systemSetting: { findUnique: async ({ where }: Row) => (state.settings.has(where.key) ? { value: state.settings.get(where.key) } : null) },
    wallet: { findFirst: vi.fn(async () => { state.reads.push('wallet'); return state.wallets[0] ?? null; }) },
    erpWallet: { findFirst: async ({ where }: Row) => state.erpWallets.find((w) => w.companyId === where.companyId && w.id === where.id && w.isActive === where.isActive) ?? null },
    erpWalletStore: { findFirst: async ({ where }: Row) => state.erpLinks.find((l) => l.companyId === where.companyId && l.walletRef === where.walletRef && l.storeId === where.storeId) ?? null },
    order: { findMany: vi.fn(async () => state.orders) },
    $transaction: async (fn: (tx: any) => Promise<unknown>) => {
      const tx = makeTx();
      const out = await fn(tx); // a throw leaves `committed` untouched
      state.committed.outbox.push(...tx.staged.outbox);
      state.committed.claims.push(...tx.staged.claims);
      state.committed.activities.push(...tx.staged.activities);
      state.committed.payable.push(...tx.staged.payable);
      return out;
    },
  };
  const recordMovement = vi.fn(async (_tx: unknown, args: Row) => { state.log.push({ op: 'recordMovement', args }); state.committed.movements.push(args); return { id: 'mv1' }; });
  const markPayableForOrders = vi.fn(async (_tx: unknown, _c: string, ids: string[]) => { state.log.push({ op: 'markPayableForOrders', args: ids }); });
  return { state, db, recordMovement, markPayableForOrders, logAudit: vi.fn(), requireContext: vi.fn(), requirePermission: vi.fn() };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => h.requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => h.requirePermission(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => { h.state.log.push({ op: 'logAudit', args: a }); return h.logAudit(...a); } }));
vi.mock('@/lib/wallets', () => ({ recordMovement: (...a: [unknown, Row]) => h.recordMovement(...a) }));
vi.mock('@/lib/commission', () => ({ markPayableForOrders: (...a: [unknown, string, string[]]) => h.markPayableForOrders(...a) }));
vi.mock('@/lib/apps/events', () => ({ emitErpPoke: async () => 0 }));

import { POST } from './route';
import { customerKeysIn } from '@/lib/erp/pii-guard';

const S = h.state;
const W = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const O1 = '11111111-1111-4111-8111-111111111111';
const O2 = '22222222-2222-4222-8222-222222222222';
const post = (body: unknown) => POST(new Request('http://x.test/api/ops/tracking/collect', { method: 'POST', body: JSON.stringify(body) }));
const json = async (r: Response) => (await r.json()) as Row;
const base = { orderIds: [O1, O2], walletId: W, note: 'استلمت من المندوب' };
const order = (id: string, n: number, total: number, fee: number) => ({
  id, orderNumber: `ORD-${n}`, currency: 'JOD', settlementStatus: 'PENDING_COLLECTION', merchantRef: null, trackingNumber: null, deliveryProviderId: null, deliveryProvider: null,
  shippingStatus: 'DELIVERED', totalAmount: total, collectedAmount: null, deliveryFee: fee, priceIncludesDelivery: true,
  items: [{ quantity: 1, freeQuantity: 0, unitPrice: total, discountShare: 0, lineTotal: total, deliveredQty: null }], addOns: [], returnReceipt: null,
});
const nothingWritten = () => {
  expect(S.committed.movements).toEqual([]);
  expect(S.committed.outbox).toEqual([]);
  expect(S.committed.claims).toEqual([]);
  expect(h.logAudit).not.toHaveBeenCalled();
};
const GOLDEN = join(__dirname, 'a-hand-collection-writes.golden.json');

beforeEach(() => {
  vi.clearAllMocks();
  S.settings.clear();
  S.settled = new Set();
  S.committed = { movements: [], outbox: [], claims: [], activities: [], payable: [] };
  S.log = [];
  S.reads = [];
  S.wallets = [{ id: W, name: 'الصندوق', currencyCode: 'JOD', countryId: 'k1', country: { name: 'الأردن' } }];
  S.erpWallets = [
    { companyId: 'c1', id: 'ew1', name: 'بنك الإدارة', currency: 'JOD', isActive: true },
    { companyId: 'c1', id: 'ew-usd', name: 'دولار', currency: 'USD', isActive: true },
    { companyId: 'c1', id: 'ew-off', name: 'موقوفة', currency: 'JOD', isActive: false },
    { companyId: 'c1', id: 'ew-other', name: 'متجر تاني', currency: 'JOD', isActive: true },
  ];
  S.erpLinks = [
    { companyId: 'c1', walletRef: 'ew1', storeId: 's1' },
    { companyId: 'c1', walletRef: 'ew-usd', storeId: 's1' },
    { companyId: 'c1', walletRef: 'ew-off', storeId: 's1' },
    { companyId: 'c1', walletRef: 'ew-other', storeId: 's2' },
  ];
  // two delivered orders: 30 − 3 = 27 and 12 − 2 = 10 expected; one product each, the ERP knows both
  S.orders = [order(O1, 1, 30, 3), order(O2, 2, 12, 2)];
  S.items = [
    { id: 'i1', orderId: O1, quantity: 1, freeQuantity: 0, deliveredQty: null, product: { erpItemId: 'itemA' }, variants: [] },
    { id: 'i2', orderId: O2, quantity: 1, freeQuantity: 0, deliveredQty: null, product: { erpItemId: 'itemB' }, variants: [] },
  ];
  h.requireContext.mockResolvedValue({
    user: { id: 'u1' }, companyId: 'c1', storeId: 's1', countryId: 'k1',
    country: { id: 'k1', currencyCode: 'JOD', minorUnit: 3, timezone: 'Asia/Amman' },
  });
  h.requirePermission.mockResolvedValue({});
  S.settings.set('erp.link:c1', '{"on":true}');
});

describe('OFF — today\'s door, effect for effect', () => {
  it('writes what it always wrote (the golden file, written against the door before S30)', async () => {
    const res = await post(base);
    const body = await json(res);
    const observed = JSON.parse(JSON.stringify({ status: res.status, body, effects: S.log, claims: S.committed.claims, activities: S.committed.activities }));
    if (process.env.A_COLLECT_WRITE_GOLDEN === '1') writeFileSync(GOLDEN, JSON.stringify(observed, null, 2) + '\n');
    expect(existsSync(GOLDEN), 'the golden file written against the door before S30').toBe(true);
    expect(observed).toEqual(JSON.parse(readFileSync(GOLDEN, 'utf8')));
    expect(res.status).toBe(200);
    expect(S.committed.outbox).toEqual([]);
  });

  it('an erpWalletId in the body is ignored while the country is OFF (and so is a missing mode)', async () => {
    const res = await post({ ...base, erpWalletId: 'ew-other' });
    expect(res.status).toBe(200);
    expect(S.committed.movements).toHaveLength(1);
    expect(S.committed.outbox).toEqual([]);
  });
});

describe('ON — the ERP wallet only', () => {
  beforeEach(() => S.settings.set('erp.money.mode:k1', '{"mode":"ON"}'));
  const on = (over: Row = {}) => post({ orderIds: base.orderIds, note: base.note, erpWalletId: 'ew1', ...over });

  it('claims the orders and makes them payable, writes NO wallet movement, never reads the local wallet, and stages ONE collection.recorded per order in the same transaction', async () => {
    const res = await on();
    expect(res.status).toBe(200);
    expect(S.committed.movements).toEqual([]);
    expect(h.recordMovement).not.toHaveBeenCalled();
    expect(S.reads).not.toContain('wallet');
    expect(S.committed.claims).toHaveLength(1);
    expect(h.markPayableForOrders).toHaveBeenCalledTimes(1);
    expect(S.committed.activities).toHaveLength(2);
    expect(JSON.parse(S.committed.activities[0].metadata)).toMatchObject({ wallet: 'بنك الإدارة', movementId: null });
    expect(S.committed.outbox.map((r) => r.type)).toEqual(['collection.recorded', 'collection.recorded']);
    expect(S.committed.outbox.map((r) => r.key)).toEqual([`c1:collection.recorded:${O1}`, `c1:collection.recorded:${O2}`]);
    const [a, b] = S.committed.outbox.map((r) => r.payload);
    expect(a).toEqual({
      order_id: O1, store_id: 's1', wallet_id: 'ew1', amount: '27.000', currency: 'JOD',
      occurred_on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      lines: [{ order_item_id: 'i1', item_key: 'itemA', variant_key: '', delivered_pieces: 1 }],
    });
    expect(b.amount).toBe('10.000');
    for (const p of [a, b]) {
      expect(customerKeysIn(p)).toEqual([]);
      const ajv = new Ajv({ allErrors: true, format: false, schemaId: 'auto' });
      const dir = join(process.cwd(), 'contracts', 'oms-erp.v1', 'schemas');
      for (const n of readdirSync(dir).filter((f) => f.endsWith('.json'))) ajv.addSchema(JSON.parse(readFileSync(join(dir, n), 'utf8')));
      const v = ajv.getSchema('event.collection.recorded.json')!;
      expect(v(p), JSON.stringify(v.errors)).toBe(true);
    }
    expect(h.logAudit).toHaveBeenCalledTimes(1);
    expect(h.logAudit.mock.calls[0][0]).toMatchObject({ action: 'MANUAL_COLLECTION', entity: 'Order', entityId: O1, newData: { wallet: 'بنك الإدارة', erpWalletId: 'ew1', announced: 2 } });
  });

  it('a second press on the same orders is refused as always (ALREADY_SETTLED) and tells nothing', async () => {
    S.settled = new Set([O1, O2]);
    const res = await on();
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe('ALREADY_SETTLED'); // refused by the claim, in the transaction: nothing of it stays
    nothingWritten();
  });

  it('refuses with a code and writes nothing: no ERP wallet · an unknown, inactive, unlinked (another store\'s) or other-currency wallet · the link off', async () => {
    const cases: [Row, number, string][] = [
      [{ erpWalletId: undefined }, 400, 'ERP_WALLET_REQUIRED'],
      [{ erpWalletId: 'nope' }, 404, 'ERP_WALLET_NOT_FOUND'],
      [{ erpWalletId: 'ew-off' }, 404, 'ERP_WALLET_NOT_FOUND'],
      [{ erpWalletId: 'ew-other' }, 403, 'WALLET_NOT_LINKED_TO_STORE'],
      [{ erpWalletId: 'ew-usd' }, 409, 'WALLET_CURRENCY_MISMATCH'],
    ];
    for (const [over, status, code] of cases) {
      const res = await on(over);
      expect(res.status, code).toBe(status);
      expect((await json(res)).code).toBe(code);
      nothingWritten();
    }
    S.settings.set('erp.link:c1', '{"on":false}');
    const res = await on();
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe('ERP_LINK_OFF');
    nothingWritten();
  });

  it('refuses an amount that is not the expected one, an order at zero, and an order whose product the ERP cannot key', async () => {
    let res = await on({ amount: 30 });
    expect((await json(res)).code).toBe('ERP_AMOUNT_DIFFERS');
    nothingWritten();

    S.orders = [order(O1, 1, 30, 3), order(O2, 2, 12, 12)]; // 12 − 12 = 0 expected
    res = await on({ orderIds: [O1, O2] });
    expect((await json(res)).code).toBe('ERP_ORDER_NOT_POSITIVE');
    nothingWritten();

    S.orders = [order(O1, 1, 30, 3), order(O2, 2, 12, 2)];
    S.items[1].product.erpItemId = null;
    res = await on();
    const body = await json(res);
    expect(res.status).toBe(409);
    expect(body).toMatchObject({ code: 'ERP_ORDER_NOT_LINKED', orders: ['ORD-2'] });
    nothingWritten(); // the claim and the first fact went with the transaction
  });

  it('an order that carries money while NO piece of it is recorded as delivered is refused with its own word — nothing written (16/12, the ERP has nothing to split it by)', async () => {
    S.orders = [order(O1, 1, 30, 3), order(O2, 2, 12, 2)];
    S.items[1].deliveredQty = 0;
    const res = await on();
    const body = await json(res);
    expect(res.status).toBe(409);
    expect(body).toMatchObject({ code: 'ERP_ORDER_NO_PIECES', orders: ['ORD-2'] });
    expect(body.error).toMatch(/صحّح القطع المسلَّمة/);
    nothingWritten();
  });
});

describe('SHADOW — today\'s door, and the facts when an ERP wallet is sent', () => {
  beforeEach(() => S.settings.set('erp.money.mode:k1', '{"mode":"SHADOW"}'));

  it('with an erpWalletId: the local movement AND the facts, in one transaction', async () => {
    const res = await post({ ...base, erpWalletId: 'ew1' });
    expect(res.status).toBe(200);
    expect(S.committed.movements).toHaveLength(1);
    expect(S.committed.movements[0]).toMatchObject({ walletId: W, amount: 37, category: 'COURIER_SETTLEMENT' });
    expect(S.committed.outbox).toHaveLength(2);
    expect(h.logAudit.mock.calls[0][0]).toMatchObject({ entity: 'WalletMovement', entityId: 'mv1', newData: { wallet: 'الصندوق', erpWalletId: 'ew1', announced: 2 } });
  });

  it('without it: exactly today\'s door, nothing staged', async () => {
    const res = await post(base);
    expect(res.status).toBe(200);
    expect(S.committed.movements).toHaveLength(1);
    expect(S.committed.outbox).toEqual([]);
  });

  it('an ERP wallet that is not this store\'s is refused before anything is written, the local wallet included', async () => {
    const res = await post({ ...base, erpWalletId: 'ew-other' });
    expect(res.status).toBe(403);
    expect((await json(res)).code).toBe('WALLET_NOT_LINKED_TO_STORE');
    nothingWritten();
  });

  it('the local wallet is still required and judged as always', async () => {
    S.wallets = [];
    const res = await post({ ...base, erpWalletId: 'ew1' });
    expect(res.status).toBe(404);
    nothingWritten();
  });
});
