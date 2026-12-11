import { Prisma } from '@prisma/client';
import { recordErpEvent, type ErpEventType, type OutboxClient } from './erp/outbox';
import { ERP_ORIGIN_OPS, next, type CounterFigures, type CounterOp, type RefusalCode } from './stock-counter-core';

/**
 * THE ONE WRITER OF THE STOCK COUNTERS (step S24, 02-architecture §3.3).
 *
 * `applyCounterOp(tx, input)` is the only function that writes `stock_counters` and `stock_counter_events`. Used by nothing yet: S25 (the ERP's write door)
 * and S26 (the order system's shadow writers) are its first callers, and a country is switched to the counter only in S27.
 *
 *   1. It must run INSIDE a transaction (`assertInTransaction`): a counter figure is never changed on its own.
 *   2. It locks every row it will touch, in key order (warehouse, item, variant — the order `reservation.lockProductsStock` uses for products), so
 *      two callers over the same rows queue and can never deadlock on each other. Rows that do not exist yet are created at zero first; a call that is then refused
 *      deletes the zero rows it created, so a refusal leaves no trace.
 *   3. Replay: the call carries an idempotency `key`, unique per company; each step's event is stored as `<key>:<n>`. A second call with the same key and the same
 *      steps (even a concurrent one — it waits for the first on the row locks) changes nothing and answers what the first call did; the same key with other steps is
 *      refused as `KEY_REUSED`.
 *   4. All steps of one call apply or none: every step is computed in memory over the locked rows (two steps on one row see each other), and nothing is
 *      written unless every step is accepted.
 *   5. One `StockCounterEvent` per step, carrying the signed deltas and the figures after (the sum of a row's deltas IS the row), and — for an
 *      order-system op that the ERP must hear about (RESERVE, RELEASE, SHIP, UNSHIP, DELIVER) — one STAGED outbox row (`erp_outbox_pending`, numbered later by the sequencer) in the SAME transaction, only while
 *      the company's link switch is on (`recordErpEvent`). The return ops emit nothing here: `stock.return_received` carries the returns desk's figures
 *      (sound, damaged, missing, the fee) that only the desk has, so its writer (S27) records it beside its own two counter steps.
 *
 * A REFUSAL IS NOT ALWAYS A 409. For the ERP's own ops (ISSUE, CORRECT) it is: `NOT_ENOUGH_AVAILABLE` goes back to the ERP. For the order system's ops it is a FLAG: a RELEASE, SHIP, UNSHIP or
 * return op the counter cannot follow (`RESERVED_TOO_LOW`, `SHIPPED_TOO_LOW`) means the counter drifted from the shelves (an order reserved before the backfill, say) — S26's shadow writers
 * must record it for a person and never block or fail the order because of it. DELIVER never refuses; it falls back and says `review`. The `stock.delivered` event carries the full qty and
 * no review flag (the contract's schema has none); the review mark lives on the counter event.
 *
 * LOCK ORDER (every writer, S25/S26 included): product advisory locks (`reservation.lockProductsStock`) FIRST, then the counter rows of this function, then the outbox's
 * company row. Never the reverse, in any path — that convention is what keeps these writers deadlock-free next to the existing ones.
 *
 * The outbox's company counter row is locked last and held to the end of the caller's transaction (ERP-S23-2): every stock op of one company that writes an event queues
 * behind the previous one's commit. Counter rows are locked first, always, so the order of locks is the same everywhere. The caller pokes the ERP AFTER commit when
 * `outboxWritten > 0` (`pokeErp`).
 */

export type Tx = Prisma.TransactionClient;
/** `BACKFILL` is the order system writing today's shelves as counter rows (`erp/backfill.ts`): any op, no order named, nothing told to the ERP; stored as `BACKFILL`. */
export type CounterSource = 'OMS' | 'ERP' | 'BACKFILL';

export interface CounterStepInput {
  op: CounterOp;
  warehouseId: string;
  itemKey: string;
  /** '' for an item without variants. */
  variantKey?: string;
  qty: number;
  /** RETURN_SOUND: the row the parcel left (default) or the row that receives it. */
  side?: 'FROM' | 'TO';
  /** The order the op belongs to. Required, with `orderNumber` and `storeId`, for the ops the ERP is told about. */
  orderId?: string;
  orderItemId?: string;
  orderNumber?: string;
  storeId?: string;
}

export interface ApplyCounterInput {
  companyId: string;
  /** The call's idempotency key: unique for what the call means (`order:<id>:reserve:<version>`, an ERP document id…). */
  key: string;
  /** Who is asking. ERP-origin ops (RECEIPT, ISSUE, CORRECT) must say ERP, the others OMS. */
  source: CounterSource;
  /** The country allows negative stock: RESERVE may take `available` below zero. */
  allowNegative?: boolean;
  steps: readonly CounterStepInput[];
}

export interface AppliedRow {
  op: CounterOp;
  warehouseId: string;
  itemKey: string;
  variantKey: string;
  qty: number;
  available: number;
  reserved: number;
  shipped: number;
  seq: number;
  review: boolean;
}

export interface RowFigures extends CounterFigures {
  warehouseId: string;
  itemKey: string;
  variantKey: string;
}

export type ApplyResult =
  | { ok: true; replay: boolean; applied: AppliedRow[]; outboxWritten: number }
  | { ok: false; code: RefusalCode | 'BAD_INPUT' | 'KEY_REUSED'; step: number; rows: RowFigures[] };

const EVENT_OF: Partial<Record<CounterOp, ErpEventType>> = {
  RESERVE: 'stock.reserved',
  RELEASE: 'stock.released',
  SHIP: 'stock.shipped',
  UNSHIP: 'stock.unshipped',
  DELIVER: 'stock.delivered',
};

export class NotInTransaction extends Error {
  constructor() {
    super('applyCounterOp must run inside a transaction');
    this.name = 'NotInTransaction';
  }
}

/** A counter figure is only ever changed inside a transaction. (The root client has `$transaction`; a transaction client does not.) */
function assertInTransaction(tx: unknown): asserts tx is Tx {
  if (typeof (tx as { $transaction?: unknown }).$transaction === 'function') throw new NotInTransaction();
}

/** Plain code-unit order: the same on every machine, whatever its locale. */
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const rowId = (s: { warehouseId: string; itemKey: string; variantKey: string }) => `${s.warehouseId}\u0000${s.itemKey}\u0000${s.variantKey}`;
const MAX_KEY = 200;

interface LockedRow extends CounterFigures {
  id: string;
  warehouseId: string;
  itemKey: string;
  variantKey: string;
  created: boolean;
  lastSeq: bigint;
}

export async function applyCounterOp(tx: Tx | OutboxClient, input: ApplyCounterInput): Promise<ApplyResult> {
  assertInTransaction(tx);
  const bad = (step: number): ApplyResult => ({ ok: false, code: 'BAD_INPUT', step, rows: [] });
  if (!input.companyId || !input.key || input.key.length > MAX_KEY || input.steps.length === 0 || input.steps.length > 200) return bad(-1);
  const steps = input.steps.map((s) => ({ ...s, variantKey: s.variantKey ?? '' }));
  for (const [i, s] of steps.entries()) {
    if (!s.warehouseId || !s.itemKey) return bad(i);
    if (input.source !== 'BACKFILL' && ERP_ORIGIN_OPS.includes(s.op) !== (input.source === 'ERP')) return bad(i); // an op is the ERP's or the order system's, never either
    if (input.source === 'OMS' && EVENT_OF[s.op] && !(s.orderId && s.orderItemId && s.orderNumber && s.storeId)) return bad(i);
  }

  // 1. Lock, in key order. Missing rows are created at zero first (remembered, so a refusal can take them away again).
  const keys = [...new Map(steps.map((s) => [rowId(s), s])).values()].sort(
    (a, b) => cmp(a.warehouseId, b.warehouseId) || cmp(a.itemKey, b.itemKey) || cmp(a.variantKey, b.variantKey)
  );
  const locked = new Map<string, LockedRow>();
  for (const k of keys) {
    const made = await tx.$queryRaw<{ id: string }[]>`
      INSERT INTO "stock_counters" ("id", "company_id", "warehouse_id", "item_key", "variant_key", "updated_at")
      VALUES (${crypto.randomUUID()}, ${input.companyId}, ${k.warehouseId}, ${k.itemKey}, ${k.variantKey}, CURRENT_TIMESTAMP)
      ON CONFLICT ("company_id", "warehouse_id", "item_key", "variant_key") DO NOTHING
      RETURNING "id"`;
    const [r] = await tx.$queryRaw<{ id: string; available: number; reserved: number; shipped: number; last_seq: bigint }[]>`
      SELECT "id", "available", "reserved", "shipped", "last_seq" FROM "stock_counters"
      WHERE "company_id" = ${input.companyId} AND "warehouse_id" = ${k.warehouseId} AND "item_key" = ${k.itemKey} AND "variant_key" = ${k.variantKey}
      FOR UPDATE`;
    // Another writer created and committed this row after our snapshot (a REPEATABLE READ caller): say so, never fail on `undefined`.
    if (!r) throw new Error('stock counter row vanished under the lock (another writer created it after this transaction began)');
    locked.set(rowId(k), {
      id: r.id,
      warehouseId: k.warehouseId,
      itemKey: k.itemKey,
      variantKey: k.variantKey,
      available: r.available,
      reserved: r.reserved,
      shipped: r.shipped,
      created: made.length > 0,
      lastSeq: BigInt(r.last_seq),
    });
  }
  const dropCreated = async () => {
    for (const r of locked.values()) {
      if (r.created) await tx.$executeRaw`DELETE FROM "stock_counters" WHERE "id" = ${r.id} AND "last_seq" = 0`;
    }
  };

  // 2. Replay: the same call asked again answers what it did, and writes nothing. Probed by the exact key of its first event (the unique index
  //    (company, key)), never by a prefix: `doc-7` must not find the events of `doc-7:line-2`. A key that was used for a DIFFERENT call is refused.
  const [probe] = await tx.$queryRaw<{ n: number }[]>`SELECT 1 AS n FROM "stock_counter_events" WHERE "company_id" = ${input.companyId} AND "key" = ${`${input.key}:0`}`;
  if (probe) {
    const wanted = steps.map((_, i) => `${input.key}:${i}`);
    const done = await tx.$queryRaw<
      { seq: bigint; op: string; warehouse_id: string; item_key: string; variant_key: string; qty: number; available_after: number; reserved_after: number; shipped_after: number; review: boolean; key: string; order_id: string | null; order_item_id: string | null }[]
    >`SELECT "seq", "op", "warehouse_id", "item_key", "variant_key", "qty", "available_after", "reserved_after", "shipped_after", "review", "key", "order_id", "order_item_id"
      FROM "stock_counter_events" WHERE "company_id" = ${input.companyId} AND "key" = ANY(${wanted}) ORDER BY "seq"`;
    const [next0] = await tx.$queryRaw<{ n: number }[]>`SELECT 1 AS n FROM "stock_counter_events" WHERE "company_id" = ${input.companyId} AND "key" = ${`${input.key}:${steps.length}`}`;
    const sameCall =
      !next0 &&
      done.length === steps.length &&
      steps.every((s, i) => {
        const e = done.find((d) => d.key === `${input.key}:${i}`);
        return !!e && e.op === s.op && e.warehouse_id === s.warehouseId && e.item_key === s.itemKey && e.variant_key === s.variantKey && e.qty === s.qty && e.order_id === (s.orderId ?? null) && e.order_item_id === (s.orderItemId ?? null);
      });
    await dropCreated();
    if (!sameCall) return { ok: false, code: 'KEY_REUSED', step: 0, rows: [] };
    return {
      ok: true,
      replay: true,
      outboxWritten: 0,
      applied: done.map((e) => ({
        op: e.op as CounterOp,
        warehouseId: e.warehouse_id,
        itemKey: e.item_key,
        variantKey: e.variant_key,
        qty: e.qty,
        available: e.available_after,
        reserved: e.reserved_after,
        shipped: e.shipped_after,
        seq: Number(e.seq),
        review: e.review,
      })),
    };
  }

  // 3. Compute every step in memory over the locked rows. One refusal and nothing is written.
  const working = new Map([...locked].map(([k, r]) => [k, { available: r.available, reserved: r.reserved, shipped: r.shipped }]));
  const plan: { step: (typeof steps)[number]; after: CounterFigures; delta: CounterFigures; review: boolean }[] = [];
  for (const [i, s] of steps.entries()) {
    const cur = working.get(rowId(s))!;
    const r = next(cur, { op: s.op, qty: s.qty, side: s.side, allowNegative: input.allowNegative });
    if (!r.ok) {
      await dropCreated();
      // The figures the caller shows («المتاح بالمتجر {n} فقط»): the row it asked about, as the earlier steps of this very call left it.
      return { ok: false, code: r.code, step: i, rows: [{ warehouseId: s.warehouseId, itemKey: s.itemKey, variantKey: s.variantKey, ...cur }] };
    }
    working.set(rowId(s), r.row);
    plan.push({ step: s, after: r.row, delta: r.delta, review: r.review });
  }

  // 4. Write: one event per step (its own `seq`), then each touched row once.
  const applied: AppliedRow[] = [];
  const lastSeqOf = new Map<string, bigint>();
  const outbox: { type: ErpEventType; eventKey: string; data: Record<string, unknown> }[] = [];
  for (const [i, p] of plan.entries()) {
    const s = p.step;
    const [e] = await tx.$queryRaw<{ seq: bigint }[]>`
      INSERT INTO "stock_counter_events"
        ("company_id", "warehouse_id", "item_key", "variant_key", "op", "qty", "d_available", "d_reserved", "d_shipped",
         "available_after", "reserved_after", "shipped_after", "order_id", "order_item_id", "source", "review", "key")
      VALUES (${input.companyId}, ${s.warehouseId}, ${s.itemKey}, ${s.variantKey}, ${s.op}, ${s.qty}, ${p.delta.available}, ${p.delta.reserved}, ${p.delta.shipped},
              ${p.after.available}, ${p.after.reserved}, ${p.after.shipped}, ${s.orderId ?? null}, ${s.orderItemId ?? null}, ${input.source}, ${p.review}, ${`${input.key}:${i}`})
      RETURNING "seq"`;
    const seq = BigInt(e.seq);
    lastSeqOf.set(rowId(s), seq);
    applied.push({ op: s.op, warehouseId: s.warehouseId, itemKey: s.itemKey, variantKey: s.variantKey, qty: s.qty, ...p.after, seq: Number(seq), review: p.review });
    const type = EVENT_OF[s.op];
    if (input.source === 'OMS' && type) {
      outbox.push({
        type,
        eventKey: `stock:${input.key}:${i}`,
        data: {
          order_id: s.orderId,
          order_number: s.orderNumber,
          store_id: s.storeId,
          order_item_id: s.orderItemId,
          warehouse_id: s.warehouseId,
          item_key: s.itemKey,
          variant_key: s.variantKey,
          qty: s.qty,
          counter_seq: Number(seq),
        },
      });
    }
  }
  for (const [k, row] of locked) {
    const after = working.get(k)!;
    await tx.$executeRaw`
      UPDATE "stock_counters" SET "available" = ${after.available}, "reserved" = ${after.reserved}, "shipped" = ${after.shipped},
        "last_seq" = ${lastSeqOf.get(k) ?? row.lastSeq}, "updated_at" = CURRENT_TIMESTAMP WHERE "id" = ${row.id}`;
  }

  // 5. Tell the ERP (the same transaction; a no-op while the company's link is off). Locked last, after every counter row.
  let told = 0;
  for (const o of outbox) {
    const seq = await recordErpEvent(tx, { companyId: input.companyId, type: o.type, data: o.data, key: o.eventKey });
    if (seq !== null) told++;
  }
  return { ok: true, replay: false, applied, outboxWritten: told };
}
