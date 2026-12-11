/**
 * THE COUNTER'S ARITHMETIC (step S24, 02-architecture §3.3) — pure, no database, no clock.
 *
 * A counter row holds three whole numbers: `available` (متاح), `reserved` (محجوز), `shipped` (مشحون). «الكل = متاح + محجوز + مشحون».
 * `next(row, step)` answers what ONE operation does to ONE row — or why it refuses. Nothing here writes: `stock-counter.ts` locks the rows,
 * asks this function, and writes what it answered.
 *
 * ── THE RULES, in one table ──
 *   RECEIPT       available += q                                 never refused
 *   ISSUE         available −= q                                 refused when available < q
 *   CORRECT       available += diff   (signed, ≠ 0)              refused when a negative diff is larger than available
 *   RESERVE       available −= q; reserved += q                  refused when available < q, unless the country allows negative stock
 *   RELEASE       reserved −= q; available += q                  refused when reserved < q
 *   SHIP          reserved −= q; shipped += q                    refused when reserved < q
 *   UNSHIP        shipped −= q; reserved += q                    refused when shipped < q
 *   DELIVER       shipped −= q                                   falls back to reserved, then to available, for a parcel that never got a waybill (`review`)
 *   RETURN_SOUND  FROM side: shipped −= q · TO side: available += q (two rows, two steps)
 *   RETURN_LOST   shipped −= q                                   refused when shipped < q
 *
 * DELIVER is never refused: a parcel that reached the customer is a fact. When it has to fall back it is marked `review`, and the fallback may leave
 * `available` below zero — that is the signal the counter was wrong, and a person is asked to look.
 *
 * A step that would take `reserved` or `shipped` below zero is REFUSED, never clamped: the database CHECKs say the same, and a counter that
 * quietly forgives a number is a counter nobody can reconcile. The caller decides what a refusal means (a 409 for the ERP, a flag in shadow mode).
 */

export const COUNTER_OPS = ['RECEIPT', 'ISSUE', 'CORRECT', 'RESERVE', 'RELEASE', 'SHIP', 'UNSHIP', 'DELIVER', 'RETURN_SOUND', 'RETURN_LOST'] as const;
export type CounterOp = (typeof COUNTER_OPS)[number];

/** Ops the ERP sends (origin ERP). Every other op is the order system's own. */
export const ERP_ORIGIN_OPS: readonly CounterOp[] = ['RECEIPT', 'ISSUE', 'CORRECT'];

export interface CounterFigures {
  available: number;
  reserved: number;
  shipped: number;
}

export interface CounterStep {
  op: CounterOp;
  /** > 0 for every op; CORRECT alone is signed and not zero. */
  qty: number;
  /** RETURN_SOUND touches two rows: `FROM` the row the parcel left (shipped −= q), `TO` the receiving row (available += q). Default FROM. */
  side?: 'FROM' | 'TO';
  /** RESERVE only: the country allows `available` to go below zero. Default false. */
  allowNegative?: boolean;
}

export type RefusalCode = 'BAD_QTY' | 'NOT_ENOUGH_AVAILABLE' | 'RESERVED_TOO_LOW' | 'SHIPPED_TOO_LOW';

export type Next =
  | { ok: true; row: CounterFigures; delta: CounterFigures; review: boolean }
  | { ok: false; code: RefusalCode; row: CounterFigures };

/** The largest figure a row may reach: the column is a 32-bit integer, and a number near it is a typo, not stock. */
export const MAX_FIGURE = 1_000_000_000;

const total = (r: CounterFigures) => r.available + r.reserved + r.shipped;
export { total as counterTotal };

export function next(row: CounterFigures, step: CounterStep): Next {
  const { op, qty } = step;
  const refuse = (code: RefusalCode): Next => ({ ok: false, code, row });
  if (!COUNTER_OPS.includes(op)) return refuse('BAD_QTY');
  if (!Number.isInteger(qty) || Math.abs(qty) > MAX_FIGURE) return refuse('BAD_QTY');
  if (op === 'CORRECT' ? qty === 0 : qty < 1) return refuse('BAD_QTY');

  let d: CounterFigures = { available: 0, reserved: 0, shipped: 0 };
  let review = false;
  switch (op) {
    case 'RECEIPT':
      d = { available: qty, reserved: 0, shipped: 0 };
      break;
    case 'ISSUE':
      if (row.available < qty) return refuse('NOT_ENOUGH_AVAILABLE');
      d = { available: -qty, reserved: 0, shipped: 0 };
      break;
    case 'CORRECT':
      if (qty < 0 && row.available < -qty) return refuse('NOT_ENOUGH_AVAILABLE');
      d = { available: qty, reserved: 0, shipped: 0 };
      break;
    case 'RESERVE':
      if (row.available < qty && !step.allowNegative) return refuse('NOT_ENOUGH_AVAILABLE');
      d = { available: -qty, reserved: qty, shipped: 0 };
      break;
    case 'RELEASE':
      if (row.reserved < qty) return refuse('RESERVED_TOO_LOW');
      d = { available: qty, reserved: -qty, shipped: 0 };
      break;
    case 'SHIP':
      if (row.reserved < qty) return refuse('RESERVED_TOO_LOW');
      d = { available: 0, reserved: -qty, shipped: qty };
      break;
    case 'UNSHIP':
      if (row.shipped < qty) return refuse('SHIPPED_TOO_LOW');
      d = { available: 0, reserved: qty, shipped: -qty };
      break;
    case 'DELIVER': {
      // Normal: the parcel was shipped. A parcel that never got a waybill still holds its reservation (or, at worst, nothing): take from there,
      // and say so — a person looks at every such delivery.
      const fromShipped = Math.min(qty, row.shipped);
      const fromReserved = Math.min(qty - fromShipped, row.reserved);
      const fromAvailable = qty - fromShipped - fromReserved;
      review = fromReserved > 0 || fromAvailable > 0;
      d = { available: -fromAvailable, reserved: -fromReserved, shipped: -fromShipped };
      break;
    }
    case 'RETURN_SOUND':
      if ((step.side ?? 'FROM') === 'TO') {
        d = { available: qty, reserved: 0, shipped: 0 };
      } else {
        if (row.shipped < qty) return refuse('SHIPPED_TOO_LOW');
        d = { available: 0, reserved: 0, shipped: -qty };
      }
      break;
    case 'RETURN_LOST':
      if (row.shipped < qty) return refuse('SHIPPED_TOO_LOW');
      d = { available: 0, reserved: 0, shipped: -qty };
      break;
  }
  const after: CounterFigures = { available: row.available + d.available, reserved: row.reserved + d.reserved, shipped: row.shipped + d.shipped };
  if ([after.available, after.reserved, after.shipped].some((n) => Math.abs(n) > MAX_FIGURE)) return refuse('BAD_QTY');
  return { ok: true, row: after, delta: d, review };
}

/** Replays steps over one row from `from`; stops at the first refusal. The proof tests use it: a row is the sum of what happened to it. */
export function replay(from: CounterFigures, steps: readonly CounterStep[]): Next {
  let row = from;
  let delta: CounterFigures = { available: 0, reserved: 0, shipped: 0 };
  let review = false;
  for (const s of steps) {
    const r = next(row, s);
    if (!r.ok) return r;
    row = r.row;
    delta = { available: delta.available + r.delta.available, reserved: delta.reserved + r.delta.reserved, shipped: delta.shipped + r.delta.shipped };
    review = review || r.review;
  }
  return { ok: true, row, delta, review };
}
