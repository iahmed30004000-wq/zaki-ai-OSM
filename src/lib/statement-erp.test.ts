import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import Ajv from 'ajv';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — S30 · the courier statement told to the ERP (`statement-erp.ts`), over an in-memory database and the REAL outbox writer.
 *
 * WHAT MUST WORK
 *   1. OFF: nothing is read but the country's switch, nothing is staged. SHADOW and ON: `statement.matched` is staged ONCE, the first time no line is left undecided — a re-run, a second
 *      door, a decision after it say nothing more; a line still a question holds it back until it is answered; the link off holds it back.
 *   2. `statement.order_corrected` is staged once per CHANGE of an order's told figures (its delivered pieces, its money), numbered per order, and says nothing when nothing changed or before the
 *      statement was told as matched. An order that stops carrying money is told at zero.
 *   3. The money is the match row's own: collected = net + fee, courier_fee = fee, `total` = Σ(collected − fee) to the last digit; delivered pieces are `deliveredQty` else the whole line; variants are
 *      spread in variant-key order; an order the ERP cannot key (an item or a variant with no ERP id) is not told at all.
 *   4. Every payload passes the contract's own JSON Schema and the customer-key guard; the code reads no customer column.
 *
 * THE EDGE CASES THAT MATTER: a line at zero or a return fee carries no money · «رقمنا هو المعتمد» is a claim, not income · an order two rows name is carried once · the door never throws.
 * BLOCKERS: CI red or an old test red · money arithmetic changed (none: the figures are the match row's) · a migration (none) · customer data out (none can leave).
 * ═════════════════════════════════════════════════════════════════
 */

type Row = Record<string, any>;
const h = vi.hoisted(() => {
  const state = {
    settings: new Map<string, string>(),
    statement: { id: 'st1', storeId: 's1', currencyCode: 'JOD', deliveryProviderId: 'p1', fileHash: 'abc', reference: 'STM-2026-0011', totalAmount: 37 } as Row,
    store: { id: 's1', country: { minorUnit: 3 } } as Row,
    courier: { code: 'BASHA', name: 'باشا' } as Row,
    matches: [] as Row[],
    items: [] as Row[],
    addOns: [] as Row[],
    outbox: [] as Row[],
    reads: [] as string[],
    erpWallets: [{ id: 'erpw-1', name: 'محفظة', currency: 'JOD', isActive: true }] as Row[],
    erpLinks: [{ walletRef: 'erpw-1', storeId: 's1' }] as Row[],
    queries: 0,
    likes: 0,
    seq: 0,
  };
  const open = (m: Row) => !m.resolution && (m.result === 'MISMATCHED' || (m.result === 'MISSING_IN_SYSTEM' && !m.orderId));
  const tx = {
    systemSetting: { findUnique: async ({ where }: { where: { key: string } }) => (state.settings.has(where.key) ? { value: state.settings.get(where.key) } : null) },
    courierStatement: { findFirst: async () => state.statement },
    store: { findFirst: async () => state.store },
    deliveryProvider: { findFirst: async () => state.courier },
    erpWallet: { findFirst: async ({ where }: { where: Row }) => state.erpWallets.find((w) => w.id === where.id && w.isActive) ?? null },
    erpWalletStore: { findFirst: async ({ where }: { where: Row }) => state.erpLinks.find((l) => l.walletRef === where.walletRef && l.storeId === where.storeId) ?? null },
    settlementMatch: {
      findMany: async ({ where }: { where: Row }) => {
        state.reads.push('match.findMany');
        return state.matches
          .filter((m) => (where.statementId === undefined || m.statementId === where.statementId) && m.orderId)
          .filter((m) => (where.orderId?.in ? where.orderId.in.includes(m.orderId) : typeof where.orderId === 'string' ? m.orderId === where.orderId : true))
          .map((m, i) => ({ ...m, _i: i }))
          .sort((a, b) => a._i - b._i);
      },
      count: async ({ where }: { where: Row }) => state.matches.filter((m) => m.statementId === where.statementId && (!where.OR || open(m))).length,
    },
    orderItem: { findMany: async ({ where }: { where: Row }) => state.items.filter((i) => where.orderId.in.includes(i.orderId)) },
    orderAddOn: { findMany: async ({ where }: { where: Row }) => state.addOns.filter((i) => where.orderId.in.includes(i.orderId)) },
    // eventByKey: (strings, companyId, key, companyId, key) · the writer's INSERT: (strings, companyId, type, key, payloadJson)
    $queryRaw: async (s: TemplateStringsArray, ...v: unknown[]) => {
      state.queries += 1;
      const sql = s.join('');
      if (sql.includes('LIKE')) {
        state.likes += 1;
        // the corrections of one statement in ONE read: (strings, companyId, like, companyId, like)
        const prefix = String(v[1]).replace(/%$/, '').replace(/\\(.)/g, '$1');
        return state.outbox.filter((r) => r.key?.startsWith(prefix)).map((r) => ({ key: r.key, payload: r.payload }));
      }
      if (sql.includes('INSERT')) {
        const [companyId, type, key, payload] = v as [string, string, string | null, string];
        if (key && state.outbox.some((r) => r.key === key)) {
          if (sql.includes('ON CONFLICT')) return [];
          throw new Error('duplicate key');
        }
        state.outbox.push({ companyId, type, key, payload: JSON.parse(payload) });
        return [{ id: BigInt(state.outbox.length) }];
      }
      const key = v[1] as string;
      const found = state.outbox.find((r) => r.key === key);
      return found ? [{ payload: found.payload }] : [];
    },
    $executeRaw: async () => 0,
  };
  const db = {
    ...tx,
    $transaction: async (fn: (t: any) => Promise<unknown>) => fn(tx),
  };
  return { state, db };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/apps/events', () => ({ emitErpPoke: async () => 0 }));

import { announceOrderChange, announceStatementMoney, stageApproval } from './statement-erp';
import { recordErpEvent } from './erp/outbox';
import { customerKeysIn } from './erp/pii-guard';

const S = h.state;
const CONTRACT = join(process.cwd(), 'contracts', 'oms-erp.v1');
const ajv = new Ajv({ allErrors: true, format: false, schemaId: 'auto' });
for (const n of readdirSync(join(CONTRACT, 'schemas')).filter((f) => f.endsWith('.json'))) ajv.addSchema(JSON.parse(readFileSync(join(CONTRACT, 'schemas', n), 'utf8')));
function errorsOf(schemaId: string, value: unknown): string[] {
  const v = ajv.getSchema(`${schemaId}.json`);
  if (!v) throw new Error(`no schema ${schemaId}`);
  v(value);
  return (v.errors ?? []).map((e) => `${e.dataPath} ${e.message}`);
}

const row = (orderId: string, net: number, fee: number, over: Row = {}) => ({ id: `m-${orderId}`, statementId: 'st1', orderId, result: 'MATCHED', resolution: null, statementAmount: net, statementFee: fee, ...over });
const item = (id: string, orderId: string, erp: string | null, quantity: number, over: Row = {}) => ({
  id, orderId, quantity, freeQuantity: 0, deliveredQty: null, product: { erpItemId: erp }, variants: [], ...over,
});
const go = (over: Row = {}) => announceStatementMoney({ companyId: 'c1', countryId: 'k1', statementId: 'st1', ...over });
const of = (type: string) => S.outbox.filter((r) => r.type === type);

beforeEach(() => {
  S.settings.clear();
  S.settings.set('erp.link:c1', '{"on":true}');
  S.settings.set('erp.money.mode:k1', '{"mode":"SHADOW"}');
  S.outbox = [];
  S.reads = [];
  S.queries = 0;
  S.likes = 0;
  S.erpWallets = [{ id: 'erpw-1', name: 'محفظة', currency: 'JOD', isActive: true }];
  S.erpLinks = [{ walletRef: 'erpw-1', storeId: 's1' }];
  S.statement = { id: 'st1', storeId: 's1', currencyCode: 'JOD', deliveryProviderId: 'p1', fileHash: 'abc', reference: 'STM-2026-0011', totalAmount: 37 };
  // three orders worth of a statement: o1 = 27 net + 3 fee for two products (A × 2, B × 1) · o2 = 10 net + 1.5 fee for one
  S.matches = [row('o1', 27, 3), row('o2', 10, 1.5)];
  S.items = [item('i1', 'o1', 'itemA', 2), item('i2', 'o1', 'itemB', 1), item('i3', 'o2', 'itemC', 1)];
  S.addOns = [];
});

describe('statement.matched', () => {
  it('OFF: nothing is read but the switch, nothing is staged', async () => {
    S.settings.set('erp.money.mode:k1', '{"mode":"OFF"}');
    await go();
    expect(S.outbox).toEqual([]);
    expect(S.reads).toEqual([]);
  });

  it('no mode written at all is OFF', async () => {
    S.settings.delete('erp.money.mode:k1');
    await go();
    expect(S.outbox).toEqual([]);
  });

  for (const mode of ['SHADOW', 'ON']) {
    it(`${mode}: staged ONCE with the contract's shape, the match rows' own money and the delivered pieces`, async () => {
      S.settings.set('erp.money.mode:k1', `{"mode":"${mode}"}`);
      await go();
      expect(of('statement.matched')).toHaveLength(1);
      const [ev] = of('statement.matched');
      expect(ev.key).toBe('c1:statement.matched:st1');
      expect(errorsOf('event.statement.matched', ev.payload)).toEqual([]);
      expect(ev.payload).toMatchObject({ statement_id: 'st1', store_id: 's1', courier_code: 'BASHA', courier_name: 'باشا', currency: 'JOD', total: '37.000' });
      expect(ev.payload.orders).toEqual([
        { order_id: 'o1', collected: '30.000', courier_fee: '3.000', lines: [
          { order_item_id: 'i1', item_key: 'itemA', variant_key: '', delivered_pieces: 2 },
          { order_item_id: 'i2', item_key: 'itemB', variant_key: '', delivered_pieces: 1 },
        ] },
        { order_id: 'o2', collected: '11.500', courier_fee: '1.500', lines: [{ order_item_id: 'i3', item_key: 'itemC', variant_key: '', delivered_pieces: 1 }] },
      ]);
      expect(customerKeysIn(ev.payload)).toEqual([]);
    });
  }

  it('a second door, a re-run of the matching, a decision after it: the same single fact', async () => {
    await go();
    await go();
    await go({ orderIds: ['o1'] });
    S.matches.push(row('o3', 5, 0, { id: 'late', result: 'MISMATCHED', resolution: 'ACCEPTED_COURIER' }));
    S.items.push(item('i4', 'o3', 'itemD', 1));
    await go({ orderIds: ['o3'] });
    expect(of('statement.matched')).toHaveLength(1);
  });

  it('a line still a question holds it back until it is answered, then it is told once', async () => {
    S.matches.push(row('o3', 5, 0, { id: 'q', result: 'MISMATCHED', resolution: null }));
    await go();
    expect(S.outbox).toEqual([]);
    S.matches.find((m) => m.id === 'q')!.resolution = 'OURS_STANDS';
    await go();
    expect(of('statement.matched')).toHaveLength(1);
    // «رقمنا هو المعتمد» is a claim on the company: not income, so not among the orders
    expect((of('statement.matched')[0].payload.orders as Row[]).map((o) => o.order_id)).toEqual(['o1', 'o2']);
  });

  it('a line with no order that nobody answered holds it back too; a parked one does not', async () => {
    S.matches.push({ id: 'free', statementId: 'st1', orderId: null, result: 'MISSING_IN_SYSTEM', resolution: null });
    await go();
    expect(S.outbox).toEqual([]);
    S.matches.find((m) => m.id === 'free')!.resolution = 'PARKED';
    await go();
    expect(of('statement.matched')).toHaveLength(1);
  });

  it('a statement with no rows, an open manual draft and a link that is off say nothing', async () => {
    S.matches = [];
    await go();
    S.matches = [row('o1', 27, 3)];
    S.statement.fileHash = 'manual:draft:xyz';
    await go();
    S.statement.fileHash = 'abc';
    S.settings.set('erp.link:c1', '{"on":false}');
    await go();
    expect(S.outbox).toEqual([]);
  });

  it('a line at zero or below (a returned parcel, the company\'s return fee) carries no money; an order two rows name is carried once', async () => {
    S.matches.push(row('o3', 0, 0, { id: 'z' }), row('o4', -2, 0, { id: 'rf', result: 'MISMATCHED', resolution: 'ACCEPTED_COURIER' }), row('o1', 99, 0, { id: 'dup' }));
    S.items.push(item('i5', 'o3', 'itemD', 1), item('i6', 'o4', 'itemE', 1));
    await go();
    const orders = of('statement.matched')[0].payload.orders as Row[];
    expect(orders.map((o) => o.order_id)).toEqual(['o1', 'o2']);
    expect(orders[0].collected).toBe('30.000');
  });

  it('total is the sum of collected − fee to the last digit, whatever the floats say', async () => {
    S.matches = [row('o1', 0.1, 0.2), row('o2', 0.2, 0.1), row('o3', 0.7, 0.05)];
    S.items = [item('i1', 'o1', 'a', 1), item('i2', 'o2', 'a', 1), item('i3', 'o3', 'a', 1)];
    await go();
    const p = of('statement.matched')[0].payload;
    const sum = (p.orders as Row[]).reduce((s, o) => s + Math.round(Number(o.collected) * 1000) - Math.round(Number(o.courier_fee) * 1000), 0);
    expect(p.total).toBe((sum / 1000).toFixed(3));
    expect(p.total).toBe('1.000');
  });

  it('delivered pieces: the partial delivery\'s figure, else the whole line (gifts included); variants in variant-key order; add-ons whole', async () => {
    S.matches = [row('o1', 27, 3)];
    S.items = [
      item('i1', 'o1', 'itemA', 3, { freeQuantity: 1, deliveredQty: 2 }),
      item('i2', 'o1', 'itemB', 3, { variants: [{ quantity: 2, freeQuantity: 0, variant: { erpVariantId: 'v-b' } }, { quantity: 1, freeQuantity: 0, variant: { erpVariantId: 'v-a' } }], deliveredQty: 2 }),
      item('i3', 'o1', 'itemC', 2, { freeQuantity: 1 }),
    ];
    S.addOns = [{ id: 'ad1', orderId: 'o1', quantity: 2, product: { erpItemId: 'itemD' } }];
    await go();
    const lines = (of('statement.matched')[0].payload.orders as Row[])[0].lines as Row[];
    expect(lines).toEqual([
      { order_item_id: 'ad1', item_key: 'itemD', variant_key: '', delivered_pieces: 2 },
      { order_item_id: 'i1', item_key: 'itemA', variant_key: '', delivered_pieces: 2 },
      // two delivered of 2 × v-b + 1 × v-a: filled in variant-key order — v-a first (1), then v-b (1)
      { order_item_id: 'i2', item_key: 'itemB', variant_key: 'v-a', delivered_pieces: 1 },
      { order_item_id: 'i2', item_key: 'itemB', variant_key: 'v-b', delivered_pieces: 1 },
      { order_item_id: 'i3', item_key: 'itemC', variant_key: '', delivered_pieces: 3 },
    ]);
    expect(errorsOf('event.statement.matched', of('statement.matched')[0].payload)).toEqual([]);
  });

  it('an order the ERP cannot key is not told at all (an item with no ERP id, a variant with none, variant pieces that do not add up)', async () => {
    for (const bad of [
      item('i1', 'o1', null, 1),
      item('i1', 'o1', 'a', 2, { variants: [{ quantity: 1, freeQuantity: 0, variant: { erpVariantId: null } }, { quantity: 1, freeQuantity: 0, variant: { erpVariantId: 'v' } }] }),
      item('i1', 'o1', 'a', 3, { variants: [{ quantity: 1, freeQuantity: 0, variant: { erpVariantId: 'v' } }] }),
    ]) {
      S.items = [bad, item('i3', 'o2', 'c', 1)];
      await go();
      expect(S.outbox).toEqual([]);
    }
    // fixed: the next door tells it
    S.items = [item('i1', 'o1', 'a', 1), item('i3', 'o2', 'c', 1)];
    await go();
    expect(of('statement.matched')).toHaveLength(1);
  });

  it('an order that carries money while NO piece of it reached the customer is not told at all (the ERP has nothing to split it by); put right, the next door tells it', async () => {
    // 16/12 — the ERP's review of S30: money with zero delivered pieces would stop the link there. Held back like an unkeyed order.
    for (const none of [
      [item('i1', 'o1', 'a', 2, { deliveredQty: 0 })],
      [item('i1', 'o1', 'a', 2, { variants: [{ quantity: 2, freeQuantity: 0, variant: { erpVariantId: 'v' } }], deliveredQty: 0 })],
      [item('i1', 'o1', 'a', 1, { deliveredQty: 0 }), item('i2', 'o1', 'b', 1, { deliveredQty: 0 })],
      [item('i1', 'o1', null, 2, { deliveredQty: 0 })], // its only line: a product the ERP does not know, nothing delivered
      [], // money and no line at all
    ]) {
      S.items = [...none, item('i3', 'o2', 'c', 1)];
      S.addOns = [];
      await go();
      expect(S.outbox).toEqual([]);
    }
    // an add-on that went out carries the order: one piece reached the customer
    S.items = [item('i1', 'o1', 'a', 2, { deliveredQty: 0 }), item('i3', 'o2', 'c', 1)];
    S.addOns = [{ id: 'ad1', orderId: 'o1', quantity: 1, product: { erpItemId: 'd' } }];
    await go();
    expect(of('statement.matched')).toHaveLength(1);
  });

  it('NEGATIVE: an order that carries NO money is not asked about its pieces — a returned parcel at zero still lets the fact through', async () => {
    S.matches = [row('o1', 0, 3), row('o2', 10, 3)];
    S.items = [item('i1', 'o1', 'a', 2, { deliveredQty: 0 }), item('i3', 'o2', 'c', 1)];
    S.addOns = [];
    await go();
    expect(of('statement.matched')).toHaveLength(1);
    expect((of('statement.matched')[0].payload.orders as Row[]).map((o) => o.order_id)).toEqual(['o2']);
  });

  it('never throws, whatever breaks', async () => {
    const was = h.db.store.findFirst;
    h.db.store.findFirst = async () => { throw new Error('db down'); };
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(go()).resolves.toBeUndefined();
    h.db.store.findFirst = was;
  });
});

describe('statement.order_corrected', () => {
  beforeEach(async () => {
    await go();
    S.outbox = S.outbox.filter((r) => r.type === 'statement.matched');
  });

  it('nothing changed → nothing told; before the matched fact there is nothing to correct', async () => {
    await go({ orderIds: ['o1', 'o2'] });
    expect(of('statement.order_corrected')).toEqual([]);
    S.outbox = [];
    S.items.find((i) => i.id === 'i1')!.deliveredQty = 1;
    await go({ orderIds: ['o1'] });
    // the matched fact is told now (it was not in the outbox any more), carrying the figures as they are — and still no correction
    expect(of('statement.order_corrected')).toEqual([]);
  });

  it('a later change of the delivered pieces is told once, numbered, with the NEW figures; the same state again is silence; the next change is the second', async () => {
    S.items.find((i) => i.id === 'i1')!.deliveredQty = 1; // a partial delivery recorded after the matching
    await go({ orderIds: ['o1'] });
    await go({ orderIds: ['o1'] });
    expect(of('statement.order_corrected')).toHaveLength(1);
    const [first] = of('statement.order_corrected');
    expect(first.key).toBe('c1:statement.order_corrected:st1:o1:1');
    expect(errorsOf('event.statement.order_corrected', first.payload)).toEqual([]);
    expect(first.payload).toMatchObject({ statement_id: 'st1', order_id: 'o1', collected: '30.000', courier_fee: '3.000' });
    expect((first.payload.lines as Row[]).map((l) => l.delivered_pieces)).toEqual([1, 1]);
    expect(customerKeysIn(first.payload)).toEqual([]);

    S.matches.find((m) => m.id === 'm-o1')!.statementAmount = 20; // a figure changed on the row (a decision)
    await go({ orderIds: ['o1'] });
    expect(of('statement.order_corrected').map((r) => r.key)).toEqual(['c1:statement.order_corrected:st1:o1:1', 'c1:statement.order_corrected:st1:o1:2']);
    expect(of('statement.order_corrected')[1].payload).toMatchObject({ collected: '23.000', courier_fee: '3.000' });
    // the other order was never touched
    await go({ orderIds: ['o2'] });
    expect(of('statement.order_corrected')).toHaveLength(2);
  });

  it('an order already told whose delivered pieces drop to NONE while it still carries money is not corrected (held back until put right)', async () => {
    for (const i of S.items.filter((x) => x.orderId === 'o1')) i.deliveredQty = 0;
    S.addOns = S.addOns.filter((a) => a.orderId !== 'o1');
    await go({ orderIds: ['o1'] });
    expect(of('statement.order_corrected')).toEqual([]);
  });

  it('an order that stops carrying money is told at zero, once', async () => {
    S.matches.find((m) => m.id === 'm-o2')!.result = 'MISMATCHED';
    S.matches.find((m) => m.id === 'm-o2')!.resolution = 'OURS_STANDS';
    await go({ orderIds: ['o2'] });
    await go({ orderIds: ['o2'] });
    const told = of('statement.order_corrected');
    expect(told).toHaveLength(1);
    expect(told[0].payload).toMatchObject({ order_id: 'o2', collected: '0.000', courier_fee: '0.000' });
    expect((told[0].payload.lines as Row[]).every((l) => l.delivered_pieces === 0)).toBe(true);
  });

  it('an order the matched fact never named but that carries money now is told as a correction', async () => {
    S.matches.push(row('o3', 4, 0, { id: 'm-o3', result: 'MATCHED' }));
    S.items.push(item('i9', 'o3', 'itemZ', 1));
    await go({ orderIds: ['o3'] });
    expect(of('statement.order_corrected')[0].payload).toMatchObject({ order_id: 'o3', collected: '4.000' });
  });

  it('the order doors ask every statement that names the order; OFF asks nothing', async () => {
    // (16/12: a change that keeps a piece delivered — money with NO delivered piece is held back, see «carries money while NO piece»)
    S.matches.find((m) => m.id === 'm-o2')!.statementAmount = 8;
    await announceOrderChange({ companyId: 'c1', countryId: 'k1', orderId: 'o2' });
    expect(of('statement.order_corrected')).toHaveLength(1);
    S.outbox = [];
    S.reads = [];
    S.settings.set('erp.money.mode:k1', '{"mode":"OFF"}');
    S.matches.find((m) => m.id === 'm-o2')!.statementAmount = 9;
    await announceOrderChange({ companyId: 'c1', countryId: 'k1', orderId: 'o2' });
    expect(S.outbox).toEqual([]);
    expect(S.reads).toEqual([]);
  });
});

describe('the code behind it', () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  const reader = strip(readFileSync(join(process.cwd(), 'src', 'lib', 'statement-erp.ts'), 'utf8'));
  const pure = strip(readFileSync(join(process.cwd(), 'src', 'lib', 'erp', 'statement-money.ts'), 'utf8'));

  it('reads no customer column and no order row — only the lines, the add-ons and the match rows', () => {
    for (const word of ['customer', 'fullName', 'phone', 'address', 'receiver', 'notes', 'note:', 'tx.order.', 'db.order.', 'totalAmount', 'unitPrice', 'include:']) expect(reader, word).not.toContain(word);
    expect(reader).toContain('deliveredQty: true');
  });

  it('the pure half has no database and no clock', () => {
    for (const word of ['db.', 'tx.', 'new Date', 'Date.now', 'Math.random', 'fetch(']) expect(pure, word).not.toContain(word);
  });
});


/**
 * S30b — `statement.approved`, staged in the approval's own transaction (`stageApproval`).
 *   ON: the ERP wallet is the only wallet — a fact that cannot be told is a refusal (nothing staged); SHADOW: told when it can be, otherwise a reason, never a refusal.
 */
describe('statement.approved (stageApproval)', () => {
  const rec = (over: Row = {}) => ({ id: 'r1', erpWalletId: 'erpw-1', amount: '37.000', currencyCode: 'JOD', receivedAt: new Date('2026-12-14T22:30:00Z'), ...over });
  const stage = (mode: 'SHADOW' | 'ON', over: Row = {}) =>
    h.db.$transaction((tx) => stageApproval(tx as never, { mode, companyId: 'c1', statementId: 'st1', timezone: 'Asia/Amman', minorUnit: 3, gap: 0, explained: false, receipts: [rec()], ...over } as never));

  for (const mode of ['SHADOW', 'ON'] as const) {
    it(`${mode}: a statement not told yet is told as matched FIRST, then approved — each once, both valid against the contract, in that order`, async () => {
      const r = await stage(mode);
      expect(r).toEqual({ ok: true, told: 'MATCHED_AND_APPROVED' });
      expect(S.outbox.map((e) => e.type)).toEqual(['statement.matched', 'statement.approved']);
      const [, ev] = S.outbox;
      expect(ev.key).toBe('c1:statement.approved:st1');
      expect(errorsOf('event.statement.approved', ev.payload)).toEqual([]);
      expect(ev.payload).toEqual({
        statement_id: 'st1',
        receipts: [{ receipt_id: 'r1', wallet_id: 'erpw-1', amount: '37.000', currency: 'JOD', occurred_on: '2026-12-15' }], // 22:30 UTC is already the 15th in Amman
        gap: '0.000',
        gap_explanation_code: null,
        // the statement's own header (the owner's order of 2/1/2027) — optional fields of v1
        statement_number: 'STM-2026-0011', store_id: 's1', courier_code: 'BASHA', courier_name: 'باشا', currency: 'JOD', amount_due: '37.000', receipt: 'received',
      });
    });
  }

  // ── «اعتماد الكشف بلا إيصال» (2/1/2027): no receipt typed — the ERP is told the statement and that the receipt is pending ──
  for (const mode of ['SHADOW', 'ON'] as const) {
    it(`${mode}: approved with NO receipt — one fact, valid against the contract, receipt «pending», the gap the ERP's to say (zero, unexplained), the statement's header`, async () => {
      const r = await stage(mode, { receipts: [], gap: -37, explained: true });
      expect(r).toEqual({ ok: true, told: 'MATCHED_AND_APPROVED' });
      const approved = of('statement.approved');
      expect(approved).toHaveLength(1);
      expect(errorsOf('event.statement.approved', approved[0].payload)).toEqual([]);
      expect(approved[0].payload).toEqual({
        statement_id: 'st1', receipts: [], gap: '0.000', gap_explanation_code: null,
        statement_number: 'STM-2026-0011', store_id: 's1', courier_code: 'BASHA', courier_name: 'باشا', currency: 'JOD', amount_due: '37.000', receipt: 'pending',
      });
      expect(customerKeysIn(approved[0].payload)).toEqual([]);
    });
  }

  it('SHADOW with NO receipt is as strict as ON: a fact that cannot be told refuses the approval (never «skipped» — the money would be in neither book)', async () => {
    S.settings.delete('erp.link:c1');
    const linkOff = await stage('SHADOW', { receipts: [] });
    expect(linkOff).toEqual({ ok: false, code: 'ERP_LINK_OFF' });
    expect(of('statement.approved')).toHaveLength(0);
    // …while SHADOW WITH a receipt still skips, as it always did
    expect(await stage('SHADOW')).toMatchObject({ ok: true, told: 'SKIPPED', reason: 'LINK_OFF' });
  });

  it('a retry of the same approval emits nothing more (the key is the statement’s): still ONE approved fact', async () => {
    await stage('ON', { receipts: [] });
    // the unique key refuses a second telling, as it always did — it throws (the `duplicate key`), and never stages a second event (at the door the claim refuses the second press before this is reached: `ALREADY_APPROVED`)
    await expect(stage('ON', { receipts: [] })).rejects.toThrow(/duplicate key/);
    expect(of('statement.approved')).toHaveLength(1);
  });

  it('a statement already told as matched is told ONLY as approved', async () => {
    await go();
    S.outbox = S.outbox.filter((e) => e.type === 'statement.matched');
    const r = await stage('ON');
    expect(r).toEqual({ ok: true, told: 'APPROVED' });
    expect(S.outbox.map((e) => e.type)).toEqual(['statement.matched', 'statement.approved']);
  });

  it('the gap and the word «explained» travel as figures and a code — never the explanation text', async () => {
    await stage('ON', { gap: -2.5, explained: true });
    const ev = of('statement.approved')[0];
    expect(errorsOf('event.statement.approved', ev.payload)).toEqual([]);
    expect(ev.payload.gap).toBe('-2.500');
    expect(ev.payload.gap_explanation_code).toBe('EXPLAINED');
    expect(customerKeysIn(ev.payload)).toEqual([]);
  });

  it('ON: a line still a question refuses (nothing staged) — the ERP must hold the receivable before the wallet gets its money', async () => {
    S.matches = [row('o1', 27, 3), row('o2', 10, 1.5, { result: 'MISMATCHED', resolution: null })];
    expect(await stage('ON')).toEqual({ ok: false, code: 'ERP_STATEMENT_NOT_MATCHED' });
    expect(S.outbox).toEqual([]);
  });

  it('SHADOW with NO receipt and a line still a question: refused (the reviewer’s case — the fact cannot be told, so the approval does not happen)', async () => {
    S.matches = [row('o1', 27, 3), row('o2', 10, 1.5, { result: 'MISMATCHED', resolution: null })];
    expect(await stage('SHADOW', { receipts: [] })).toEqual({ ok: false, code: 'ERP_STATEMENT_NOT_MATCHED' });
    expect(S.outbox).toEqual([]);
  });

  it('SHADOW: the same statement is simply not told (a reason, no refusal, nothing staged)', async () => {
    S.matches = [row('o1', 27, 3), row('o2', 10, 1.5, { result: 'MISMATCHED', resolution: null })];
    expect(await stage('SHADOW')).toEqual({ ok: true, told: 'SKIPPED', reason: 'NOT_MATCHED' });
    expect(S.outbox).toEqual([]);
  });

  it('an order the ERP cannot key holds the fact back as well (ON refuses)', async () => {
    S.items = [item('i1', 'o1', null, 2), item('i3', 'o2', 'itemC', 1)];
    expect(await stage('ON')).toEqual({ ok: false, code: 'ERP_STATEMENT_NOT_MATCHED' });
    expect(S.outbox).toEqual([]);
  });

  it('an order with money and no delivered piece holds the fact back too (ON refuses)', async () => {
    S.items = [item('i1', 'o1', 'itemA', 2, { deliveredQty: 0 }), item('i3', 'o2', 'itemC', 1)];
    S.addOns = [];
    expect(await stage('ON')).toEqual({ ok: false, code: 'ERP_STATEMENT_NOT_MATCHED' });
    expect(S.outbox).toEqual([]);
  });

  it('a receipt with no ERP wallet: ON refuses, SHADOW does not tell (and nothing is staged either way)', async () => {
    expect(await stage('ON', { receipts: [rec(), rec({ id: 'r2', erpWalletId: null })] })).toEqual({ ok: false, code: 'ERP_RECEIPT_WITHOUT_WALLET' });
    expect(await stage('SHADOW', { receipts: [rec(), rec({ id: 'r2', erpWalletId: null })] })).toEqual({ ok: true, told: 'SKIPPED', reason: 'RECEIPT_WITHOUT_ERP_WALLET' });
    expect(S.outbox).toEqual([]);
  });

  it('the link off: ON refuses (money must leave a trace), SHADOW says nothing', async () => {
    S.settings.set('erp.link:c1', '{"on":false}');
    expect(await stage('ON')).toEqual({ ok: false, code: 'ERP_LINK_OFF' });
    expect(await stage('SHADOW')).toEqual({ ok: true, told: 'SKIPPED', reason: 'LINK_OFF' });
    expect(S.outbox).toEqual([]);
  });

  it('a receipt in another currency keeps its own digits; two receipts are listed in a fixed order', async () => {
    await stage('ON', { receipts: [rec({ id: 'r9', amount: '10', currencyCode: 'usd' }), rec({ id: 'r2', amount: '5.5' })] });
    const ev = of('statement.approved')[0];
    expect(errorsOf('event.statement.approved', ev.payload)).toEqual([]);
    expect((ev.payload.receipts as Row[]).map((r) => [r.receipt_id, r.amount, r.currency])).toEqual([['r2', '5.500', 'JOD'], ['r9', '10.00', 'USD']]);
  });

  it('a second staging of the same approval is refused by the key (nothing is ever said twice)', async () => {
    await stage('ON');
    await expect(stage('ON')).rejects.toThrow(/duplicate key/);
    expect(of('statement.approved')).toHaveLength(1);
  });
});


describe('S30b review — the sweep, the one-read correction and the usable wallet', () => {
  const rec = (over: Row = {}) => ({ id: 'r1', erpWalletId: 'erpw-1', amount: '37.000', currencyCode: 'JOD', receivedAt: new Date('2026-12-14T10:00:00Z'), ...over });
  const stage = (mode: 'SHADOW' | 'ON', over: Row = {}) =>
    h.db.$transaction((tx) => stageApproval(tx as never, { mode, companyId: 'c1', statementId: 'st1', timezone: 'Asia/Amman', minorUnit: 3, gap: 0, explained: false, receipts: [rec()], ...over } as never));

  it('a door that names no order (undefined OR an empty list) sweeps ALL the statement\'s orders, so a correction a crash lost is told by the next sweep', async () => {
    await go(); // matched
    S.items = [item('i1', 'o1', 'itemA', 2, { deliveredQty: 1 }), item('i2', 'o1', 'itemB', 1), item('i3', 'o2', 'itemC', 1)]; // two orders changed after, with nobody to say so
    S.matches.find((m) => m.id === 'm-o2')!.statementAmount = 8; // (16/12: a figure, not «no piece at all», which is held back)
    await go({ orderIds: [] });
    expect(of('statement.order_corrected').map((e) => e.payload.order_id).sort()).toEqual(['o1', 'o2']);
    await go({ orderIds: undefined });
    expect(of('statement.order_corrected')).toHaveLength(2); // and a second sweep says nothing
  });

  it('the corrections of one door read what was told before in ONE query, however many orders', async () => {
    S.matches = [row('o1', 27, 3), row('o2', 10, 1.5), row('o3', 5, 0.5), row('o4', 8, 1)];
    S.items = [item('i1', 'o1', 'itemA', 2), item('i3', 'o2', 'itemC', 2), item('i4', 'o3', 'itemC', 2), item('i5', 'o4', 'itemC', 2)];
    await go();
    // (16/12: one piece of two delivered — money with NO delivered piece is held back, see «carries money while NO piece»)
    S.items = S.items.map((i) => ({ ...i, deliveredQty: 1 }));
    S.likes = 0;
    await go();
    expect(of('statement.order_corrected')).toHaveLength(4);
    expect(S.likes).toBe(1);
  });

  it('stageApproval opens no second connection: it never touches the root client', () => {
    const src = readFileSync(join(process.cwd(), 'src', 'lib', 'statement-erp.ts'), 'utf8');
    const body = src.slice(src.indexOf('export async function stageApproval'));
    expect(body).not.toMatch(/\bdb\./);
  });

  it('a matched fact a concurrent announcer already staged is theirs: the duplicate is tolerated (null), the approval is not failed', async () => {
    const first = await h.db.$transaction((tx) => recordErpEvent(tx as never, { companyId: 'c1', type: 'statement.matched', data: { statement_id: 'st1' }, key: 'c1:statement.matched:st1' }));
    expect(first).not.toBeNull();
    const again = await h.db.$transaction((tx) => recordErpEvent(tx as never, { companyId: 'c1', type: 'statement.matched', data: { statement_id: 'st1' }, key: 'c1:statement.matched:st1', tolerateDuplicate: true }));
    expect(again).toBeNull();
    await expect(h.db.$transaction((tx) => recordErpEvent(tx as never, { companyId: 'c1', type: 'statement.matched', data: { statement_id: 'st1' }, key: 'c1:statement.matched:st1' }))).rejects.toThrow(/duplicate key/);
    expect(of('statement.matched')).toHaveLength(1);
  });

  it('each ERP wallet is re-checked at the approval: stopped, unlinked or in another currency — ON refuses with a code, SHADOW skips with the reason; nothing staged', async () => {
    const cases: [string, () => void][] = [
      ['stopped', () => { S.erpWallets = [{ id: 'erpw-1', name: 'x', currency: 'JOD', isActive: false }]; }],
      ['unlinked', () => { S.erpLinks = []; }],
      ['other currency', () => { S.erpWallets = [{ id: 'erpw-1', name: 'x', currency: 'USD', isActive: true }]; }],
    ];
    for (const [, change] of cases) {
      change();
      expect(await stage('ON')).toEqual({ ok: false, code: 'ERP_RECEIPT_WALLET_NOT_USABLE' });
      expect(await stage('SHADOW')).toEqual({ ok: true, told: 'SKIPPED', reason: 'ERP_WALLET_NOT_USABLE' });
      expect(S.outbox).toEqual([]);
      S.erpWallets = [{ id: 'erpw-1', name: 'محفظة', currency: 'JOD', isActive: true }];
      S.erpLinks = [{ walletRef: 'erpw-1', storeId: 's1' }];
    }
  });
});
