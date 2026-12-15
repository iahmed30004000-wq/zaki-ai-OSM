/**
 * ═══════════════════════════════════════════════════════════════════════
 * S24 — THE COUNTERS' DOOR, THE COUNTRY SWITCH AND THE WRITER'S EVENTS (no database; the writer on a real PostgreSQL is `scripts/erp/stock-counter.test.ts`)
 *
 *   1. `GET /api/v1/erp/counters`: pages in (warehouse, item, variant) order, a cursor that round-trips, `next_after_key` null on the last page, bound to the
 *      key's company, a warehouse filter, a bad cursor is 400, the limit is capped — and every answer validates against the contract's own schema.
 *   2. `erp.counter.mode:<country>`: OFF unless it says SHADOW or ON; garbage, no row and an unreadable table are OFF; the setter refuses a made-up mode.
 *   3. What `applyCounterOp` tells the outbox: the five order-system ops write the five `stock.*` events, each validating against its contract schema, carrying the
 *      counter event's `seq`; the ERP's own ops write none; with the link off nothing is written; no customer anywhere.
 * ═══════════════════════════════════════════════════════════════════════
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  db: {
    systemToken: { findUnique: vi.fn(), update: vi.fn() },
    stockCounter: { findMany: vi.fn() },
  },
  rateLimit: vi.fn(),
}));
vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: (...a: unknown[]) => h.rateLimit(...a) }));

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import Ajv from 'ajv';
import { GET as getCounters } from '@/app/api/v1/erp/counters/route';
import { COUNTERS_PAGE_MAX, decodeCursor, encodeCursor } from './counters-page';
import { COUNTER_MODES, counterModeKey, counterModeOf, parseMode, setCounterMode } from './counter-mode';
import { ERP_EVENT_TYPES, ERP_EVENT_TYPES_S24, ERP_EVENT_TYPES_S29, ERP_EVENT_TYPES_S30, isErpEventType } from './outbox';
import { customerKeysIn } from './pii-guard';
import { applyCounterOp } from '../stock-counter';
import { ERP_SCOPES } from '../v1/system-token';

const CONTRACT = join(process.cwd(), 'contracts', 'oms-erp.v1');
const json = (rel: string) => JSON.parse(readFileSync(join(CONTRACT, rel), 'utf8'));
const ajv = new Ajv({ allErrors: true, format: false, schemaId: 'auto' });
for (const n of readdirSync(join(CONTRACT, 'schemas')).filter((f) => f.endsWith('.json'))) ajv.addSchema(json(`schemas/${n}`));
function check(schemaId: string, value: unknown): string[] {
  const v = ajv.getSchema(`${schemaId}.json`);
  if (!v) throw new Error(`no schema ${schemaId}`);
  v(value);
  return (v.errors ?? []).map((e) => `${e.dataPath} ${e.message}`);
}

const call = (path: string) => new Request(`https://oms.test${path}`, { headers: { authorization: 'Bearer zk1_test', 'x-request-id': 'erp_c' } });
const token = (scopes: readonly string[]) => ({
  id: 'tok', companyId: 'c1', system: 'erp', scopes: JSON.stringify(scopes), rateLimitPerMin: 120, expiresAt: new Date(Date.now() + 86_400_000), revokedAt: null, lastUsedAt: new Date(), countryId: null, storeId: null,
});

const ROWS = [
  { warehouseId: 'w1', itemKey: 'i1', variantKey: '', available: 5, reserved: 1, shipped: 0, lastSeq: BigInt(7) },
  { warehouseId: 'w1', itemKey: 'i1', variantKey: 'a', available: 2, reserved: 0, shipped: 3, lastSeq: BigInt(9) },
  { warehouseId: 'w1', itemKey: 'i2', variantKey: '', available: -1, reserved: 4, shipped: 0, lastSeq: BigInt(11) },
  { warehouseId: 'w2', itemKey: 'i1', variantKey: '', available: 0, reserved: 0, shipped: 0, lastSeq: BigInt(0) },
];
/** A stand-in for the table that understands the door's own where/orderBy/take (the shapes `readCountersPage` writes). */
function table() {
  h.db.stockCounter.findMany.mockImplementation(async (a: { where: { companyId: string; warehouseId?: string; OR?: { warehouseId?: unknown; itemKey?: unknown; variantKey?: unknown }[] }; take: number }) => {
    const key = (r: (typeof ROWS)[number]) => `${r.warehouseId}\u0000${r.itemKey}\u0000${r.variantKey}`;
    let rows = [...ROWS].sort((x, y) => (key(x) < key(y) ? -1 : 1));
    if (a.where.warehouseId) rows = rows.filter((r) => r.warehouseId === a.where.warehouseId);
    if (a.where.OR) {
      const c = a.where.OR;
      const w = (c[1] as { warehouseId: string }).warehouseId;
      const i = (c[2] as { itemKey: string }).itemKey;
      const v = (c[2] as { variantKey: { gt: string } }).variantKey.gt;
      rows = rows.filter((r) => key(r) > `${w}\u0000${i}\u0000${v}`);
    }
    return rows.slice(0, a.take);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  h.rateLimit.mockReturnValue({ allowed: true, remaining: 119, retryAfterSec: 0 });
  h.db.systemToken.update.mockResolvedValue({});
  h.db.systemToken.findUnique.mockResolvedValue(token(ERP_SCOPES));
  table();
});

describe('S24 · GET /api/v1/erp/counters', () => {
  it('lists the rows in order, validates against the contract, and is bound to the key’s company', async () => {
    const body = await (await getCounters(call('/api/v1/erp/counters'))).json();
    expect(check('counters.response', body)).toEqual([]);
    expect(body.items.map((r: { item_key: string; variant_key: string }) => `${r.item_key}/${r.variant_key}`)).toEqual(['i1/', 'i1/a', 'i2/', 'i1/']);
    expect(body.items[1]).toEqual({ warehouse_id: 'w1', item_key: 'i1', variant_key: 'a', available: 2, reserved: 0, shipped: 3, last_seq: 9 });
    expect(body.next_after_key).toBeNull();
    expect(h.db.stockCounter.findMany.mock.calls[0][0].where.companyId).toBe('c1');
  });

  it('pages with a cursor that round-trips: every row once, none twice', async () => {
    const seen: string[] = [];
    let after: string | null = null;
    for (let guard = 0; guard < 10; guard++) {
      const q: string = `/api/v1/erp/counters?limit=2${after ? `&after_key=${after}` : ''}`;
      const body: { items: { warehouse_id: string; item_key: string; variant_key: string }[]; next_after_key: string | null } = await (await getCounters(call(q))).json();
      expect(check('counters.response', body)).toEqual([]);
      seen.push(...body.items.map((r) => `${r.warehouse_id}/${r.item_key}/${r.variant_key}`));
      after = body.next_after_key;
      if (!after) break;
    }
    expect(seen).toEqual(['w1/i1/', 'w1/i1/a', 'w1/i2/', 'w2/i1/']);
  });

  it('the warehouse filter is passed to the query; a limit beyond the cap is cut to it', async () => {
    await getCounters(call('/api/v1/erp/counters?warehouse_id=w2&limit=999999'));
    const a = h.db.stockCounter.findMany.mock.calls[0][0];
    expect(a.where.warehouseId).toBe('w2');
    expect(a.take).toBe(COUNTERS_PAGE_MAX + 1);
  });

  it('a cursor this door did not give is 400, never a 500', async () => {
    for (const bad of ['not base64!', Buffer.from('{"a":1}').toString('base64url'), Buffer.from('["a","b"]').toString('base64url'), 'x'.repeat(700)]) {
      const r = await getCounters(call(`/api/v1/erp/counters?after_key=${bad}`));
      expect(r.status).toBe(400);
      expect((await r.json()).error.code).toBe('VALIDATION_FAILED');
    }
    expect(decodeCursor(encodeCursor(['w', 'i', '']))).toEqual(['w', 'i', '']);
    expect(decodeCursor(null)).toBeNull();
  });

  it('a warehouse filter that is not an id is 400 — it is never silently widened to every warehouse', async () => {
    for (const bad of ['x'.repeat(81), 'a%00b']) {
      const r = await getCounters(call(`/api/v1/erp/counters?warehouse_id=${bad}`));
      expect(r.status).toBe(400);
    }
    expect(h.db.stockCounter.findMany).not.toHaveBeenCalled();
    const nul = Buffer.from(JSON.stringify(['w\u0000', 'i', ''])).toString('base64url');
    expect((await getCounters(call(`/api/v1/erp/counters?after_key=${nul}`))).status).toBe(400);
  });

  it('needs the erp.read scope', async () => {
    h.db.systemToken.findUnique.mockResolvedValue(token(['erp.write']));
    expect((await getCounters(call('/api/v1/erp/counters'))).status).toBe(403);
    expect(h.db.stockCounter.findMany).not.toHaveBeenCalled();
  });

  it('the contract example is one the schema accepts', () => {
    expect(check('counters.response', json('examples/counters.response.json'))).toEqual([]);
  });
});

describe('S24 · erp.counter.mode:<country>', () => {
  const client = (value: string | null | Error) => ({
    systemSetting: { findUnique: vi.fn(async () => { if (value instanceof Error) throw value; return value === null ? null : { value }; }) },
  });
  it('is OFF unless it clearly says SHADOW or ON', async () => {
    expect(await counterModeOf(client(null) as never, 'c')).toBe('OFF');
    expect(await counterModeOf(client('{"mode":"SHADOW"}') as never, 'c')).toBe('SHADOW');
    expect(await counterModeOf(client('{"mode":"ON"}') as never, 'c')).toBe('ON');
    for (const junk of ['', 'ON', '{"mode":"on"}', '{"mode":true}', '{"mode":"MAYBE"}', '[]', 'null', '{"on":true}']) expect(parseMode(junk)).toBe('OFF');
  });
  it('an unreadable table is OFF, and so is no country', async () => {
    expect(await counterModeOf(client(new Error('relation does not exist')) as never, 'c')).toBe('OFF');
    expect(await counterModeOf(client('{"mode":"ON"}') as never, '')).toBe('OFF');
  });
  it('is keyed by country, and the three modes are exactly OFF, SHADOW, ON', () => {
    expect(counterModeKey('ctry-1')).toBe('erp.counter.mode:ctry-1');
    expect([...COUNTER_MODES]).toEqual(['OFF', 'SHADOW', 'ON']);
  });
  it('the setter refuses a made-up mode before it writes anything', async () => {
    await expect(setCounterMode('c', 'MAYBE' as never)).rejects.toThrow(/not a counter mode/);
  });
});

// ───────────────────────── what the writer tells the outbox ─────────────────────────

/** An in-memory stand-in for the transaction: understands exactly the statements `applyCounterOp` and `recordErpEvent` send. */
function fakeTx(over: { linkOn?: boolean } = {}) {
  const counters = new Map<string, { id: string; available: number; reserved: number; shipped: number; last_seq: number }>();
  const events: { key: string; seq: number; op: string; [k: string]: unknown }[] = [];
  const outbox: { type: string; key: string; payload: Record<string, unknown> }[] = [];
  let seq = 0;
  let outSeq = 0;
  const sql = (s: TemplateStringsArray) => s.join('?');
  const tx = {
    systemSetting: { findUnique: vi.fn(async () => (over.linkOn === false ? null : { value: '{"on":true}' })) },
    $queryRaw: vi.fn(async (s: TemplateStringsArray, ...v: unknown[]) => {
      const q = sql(s);
      if (q.includes('INSERT INTO "stock_counters"')) {
        const k = [v[1], v[2], v[3], v[4]].join('|');
        if (counters.has(k)) return [];
        counters.set(k, { id: String(v[0]), available: 0, reserved: 0, shipped: 0, last_seq: 0 });
        return [{ id: v[0] }];
      }
      if (q.includes('FROM "stock_counters"')) return [counters.get([v[0], v[1], v[2], v[3]].join('|'))];
      if (q.includes('SELECT 1 AS n FROM "stock_counter_events"')) return events.some((e) => e.key === String(v[1])) ? [{ n: 1 }] : [];
      if (q.includes('"key" = ANY(')) return events.filter((e) => (v[1] as string[]).includes(e.key));
      if (q.includes('INSERT INTO "stock_counter_events"')) {
        const e = { seq: ++seq, key: String(v[16]), op: String(v[4]), warehouse_id: v[1], item_key: v[2], variant_key: v[3], qty: v[5], order_id: v[12], order_item_id: v[13], available_after: v[9], reserved_after: v[10], shipped_after: v[11], review: v[15] };
        events.push(e);
        return [{ seq: BigInt(e.seq) }];
      }
      if (q.includes('INSERT INTO "erp_outbox_pending"')) {
        // S26a: the writer only STAGES the event (no counter row, no number); the sequencer numbers it later
        outbox.push({ type: String(v[1]), key: String(v[2]), payload: JSON.parse(String(v[3])) });
        return [{ id: BigInt(++outSeq) }];
      }
      throw new Error(`unexpected query: ${q}`);
    }),
    $executeRaw: vi.fn(async (s: TemplateStringsArray, ...v: unknown[]) => {
      const q = sql(s);
      if (q.includes('UPDATE "stock_counters"')) {
        const row = [...counters.values()].find((r) => r.id === v[4])!;
        Object.assign(row, { available: v[0], reserved: v[1], shipped: v[2], last_seq: Number(v[3]) });
        return 1;
      }
      if (q.includes('DELETE FROM "stock_counters"')) return 1;
      throw new Error(`unexpected statement: ${q}`);
    }),
  };
  return { tx, counters, events, outbox };
}
const order = { orderId: 'ord-1', orderItemId: 'oi-1', orderNumber: 'T-1001', storeId: 'store-a1' };
const run = (f: ReturnType<typeof fakeTx>, key: string, source: 'OMS' | 'ERP', steps: Parameters<typeof applyCounterOp>[1]['steps']) =>
  applyCounterOp(f.tx as never, { companyId: 'c1', key, source, steps });

describe('S24 · what applyCounterOp tells the outbox', () => {
  it('the five order-system ops write the five stock events, each valid against its contract schema, each carrying the counter event’s seq', async () => {
    const f = fakeTx();
    await run(f, 'erp:r', 'ERP', [{ op: 'RECEIPT', warehouseId: 'wh-a1', itemKey: 'item-1', variantKey: 'var-1a', qty: 10 }]);
    expect(f.outbox).toHaveLength(0); // the ERP's own op: nothing to tell it
    const one = (op: 'RESERVE' | 'RELEASE' | 'SHIP' | 'UNSHIP' | 'DELIVER', qty: number) => ({ op, warehouseId: 'wh-a1', itemKey: 'item-1', variantKey: 'var-1a', qty, ...order });
    for (const [i, s] of [one('RESERVE', 5), one('RELEASE', 1), one('SHIP', 2), one('UNSHIP', 1), one('DELIVER', 1)].entries()) {
      const r = await run(f, `o:${i}`, 'OMS', [s]);
      expect(r).toMatchObject({ ok: true, outboxWritten: 1 });
    }
    expect(f.outbox.map((o) => o.type)).toEqual(['stock.reserved', 'stock.released', 'stock.shipped', 'stock.unshipped', 'stock.delivered']);
    for (const o of f.outbox) {
      expect(check(`event.${o.type}`, o.payload)).toEqual([]);
      expect(customerKeysIn(o.payload)).toEqual([]);
      expect(o.key).toMatch(/^stock:o:\d:0$/);
    }
    // counter_seq is the counter event's own seq (the RECEIPT was 1)
    expect(f.outbox.map((o) => o.payload.counter_seq)).toEqual([2, 3, 4, 5, 6]);
    expect(f.outbox[0].payload).toEqual({ order_id: 'ord-1', order_number: 'T-1001', store_id: 'store-a1', order_item_id: 'oi-1', warehouse_id: 'wh-a1', item_key: 'item-1', variant_key: 'var-1a', qty: 5, counter_seq: 2 });
  });

  it('the figures after each op are the reducer’s, and the row ends where the contract example says a row looks', async () => {
    const f = fakeTx();
    await run(f, 'a', 'ERP', [{ op: 'RECEIPT', warehouseId: 'w', itemKey: 'i', qty: 10 }]);
    const r = await run(f, 'b', 'OMS', [{ op: 'RESERVE', warehouseId: 'w', itemKey: 'i', qty: 2, ...order }]);
    expect(r).toMatchObject({ ok: true, applied: [{ available: 8, reserved: 2, shipped: 0, seq: 2 }] });
  });

  it('with the link off the counter is written and the outbox is not', async () => {
    const f = fakeTx({ linkOn: false });
    await run(f, 'a', 'ERP', [{ op: 'RECEIPT', warehouseId: 'w', itemKey: 'i', qty: 3 }]);
    const r = await run(f, 'b', 'OMS', [{ op: 'RESERVE', warehouseId: 'w', itemKey: 'i', qty: 1, ...order }]);
    expect(r).toMatchObject({ ok: true, outboxWritten: 0 });
    expect(f.outbox).toHaveLength(0);
    expect(f.events).toHaveLength(2);
  });

  it('a refusal writes no counter event, no outbox row, and tidies the zero row it made', async () => {
    const f = fakeTx();
    const r = await run(f, 'c', 'OMS', [{ op: 'RESERVE', warehouseId: 'w', itemKey: 'ghost', qty: 1, ...order }]);
    expect(r).toMatchObject({ ok: false, code: 'NOT_ENOUGH_AVAILABLE', step: 0, rows: [{ itemKey: 'ghost', available: 0 }] });
    expect(f.events).toHaveLength(0);
    expect(f.outbox).toHaveLength(0);
    expect(f.tx.$executeRaw.mock.calls.some((c) => (c[0] as TemplateStringsArray).join('?').includes('DELETE FROM "stock_counters"'))).toBe(true);
  });

  it('a replay answers the first answer and writes nothing', async () => {
    const f = fakeTx();
    const first = await run(f, 'same', 'ERP', [{ op: 'RECEIPT', warehouseId: 'w', itemKey: 'i', qty: 3 }]);
    const again = await run(f, 'same', 'ERP', [{ op: 'RECEIPT', warehouseId: 'w', itemKey: 'i', qty: 3 }]);
    expect(again).toMatchObject({ ok: true, replay: true, applied: (first as { applied: unknown[] }).applied });
    expect(f.events).toHaveLength(1);
  });

  it('the same key with other steps is refused as KEY_REUSED, and a key that is only the start of another key is not a replay', async () => {
    const f = fakeTx();
    await run(f, 'doc-7:line-2', 'ERP', [{ op: 'RECEIPT', warehouseId: 'w', itemKey: 'i', qty: 3 }]);
    const fresh = await run(f, 'doc-7', 'ERP', [{ op: 'RECEIPT', warehouseId: 'w', itemKey: 'i', qty: 4 }]);
    expect(fresh).toMatchObject({ ok: true, replay: false }); // `doc-7` is not the call `doc-7:line-2`
    expect(await run(f, 'doc-7', 'ERP', [{ op: 'RECEIPT', warehouseId: 'w', itemKey: 'i', qty: 9 }])).toMatchObject({ ok: false, code: 'KEY_REUSED' });
    expect(await run(f, 'doc-7', 'ERP', [{ op: 'RECEIPT', warehouseId: 'w', itemKey: 'i', qty: 4 }, { op: 'RECEIPT', warehouseId: 'w', itemKey: 'i', qty: 1 }])).toMatchObject({ ok: false, code: 'KEY_REUSED' });
    expect(f.events).toHaveLength(2);
  });

  it('the event list is the five of S24 on top of the three of S23 and the three of S29, and nothing the contract names but no writer emits', () => {
    expect([...ERP_EVENT_TYPES_S24]).toEqual(['stock.reserved', 'stock.released', 'stock.shipped', 'stock.unshipped', 'stock.delivered']);
    expect([...ERP_EVENT_TYPES_S29]).toEqual(['expense.recorded', 'expense.voided', 'ads.manual_spend']); // S29: the store expense, its cancel and a hand-written bench spend
    expect([...ERP_EVENT_TYPES_S30]).toEqual(['statement.matched', 'statement.order_corrected', 'collection.recorded']); // S30: the statement told matched, one order corrected, a hand collection
    expect(ERP_EVENT_TYPES).toHaveLength(14);
    // `statement.approved` waits for the receipt's ERP wallet column (the S30 report); `payout.requested` is S31's
    for (const t of ['stock.return_received', 'order.facts', 'statement.approved', 'payout.requested']) expect(isErpEventType(t)).toBe(false);
  });
});
