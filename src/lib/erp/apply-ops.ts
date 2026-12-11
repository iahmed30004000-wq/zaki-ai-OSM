import { z } from 'zod';
import { db } from '@/lib/db';
import { V1_CODE, V1Fault } from '@/lib/v1/door';
import { applyCounterOp, type CounterStepInput } from '@/lib/stock-counter';
import { MAX_FIGURE } from '@/lib/stock-counter-core';
import { idsOf, type WriteAnswer } from './write-door';

/**
 * `POST /api/v1/erp/stock/apply` — the ERP's three ops on the counters (RECEIPT, ISSUE, CORRECT), all or none (step S25, 02 §3.3 and §10.2).
 *
 * The work is the one writer of S24, `applyCounterOp`, with `source: 'ERP'` — never read from the body: the door IS the ERP's, and `erp.write` is its scope.
 * A call is one database transaction; the idempotency key of the call (`erp:<Idempotency-Key>`) is also the key of its counter events, so even a replay that
 * lost the stored answer finds the events it already wrote and answers them.
 *
 *   200 → `{ applied: [{ warehouse_id, item_key, variant_key, available, reserved, shipped, seq }] }`, one per op, in the order sent.
 *   409 → `{ code: 'NOT_ENOUGH_AVAILABLE', rows: [...] }` — nothing was changed; NOT stored, so the same document may be sent again when the goods have come.
 *
 * `doc` says which ERP document the op belongs to; it is checked and bounded and travels in the request fingerprint (the same key with another document is a
 * conflict) but is not stored beside the counter event — the ERP's own idempotency key already names the document on its side. (Backlog ERP-S25-2.)
 */

const id = z.string().min(1).max(100);

export const stockApplyBody = z.object({
  ops: z
    .array(
      z.object({
        op: z.enum(['RECEIPT', 'ISSUE', 'CORRECT']),
        warehouse_id: id,
        item_key: id,
        variant_key: z.string().max(100),
        qty: z.number().int().min(-MAX_FIGURE).max(MAX_FIGURE),
        doc: z.object({ type: z.string().min(1).max(40), id, number: z.string().min(1).max(60) }),
      })
    )
    .min(1)
    .max(200),
});
export type StockApplyBody = z.infer<typeof stockApplyBody>;

/** RECEIPT and ISSUE move a positive number of pieces; only CORRECT is signed (and never zero). */
function checkQuantities(ops: StockApplyBody['ops']) {
  const bad = ops.flatMap((o, i) => ((o.op === 'CORRECT' ? o.qty === 0 : o.qty < 1) ? [i] : []));
  if (bad.length > 0) throw new V1Fault(422, V1_CODE.VALIDATION_FAILED, 'A quantity is not allowed for its operation', { ops: bad.slice(0, 20) });
}

export async function applyErpOps(companyId: string, key: string, body: StockApplyBody): Promise<WriteAnswer> {
  checkQuantities(body.ops);

  const warehouseIds = [...new Set(body.ops.map((o) => o.warehouse_id))];
  const known = await db.warehouse.findMany({ where: { companyId, id: { in: warehouseIds } }, select: { id: true } });
  const missing = warehouseIds.filter((w) => !known.some((k) => k.id === w));
  if (missing.length > 0) throw new V1Fault(422, V1_CODE.VALIDATION_FAILED, 'A warehouse is not known to the order system', { warehouse_ids: idsOf(missing) });

  const steps: CounterStepInput[] = body.ops.map((o) => ({ op: o.op, warehouseId: o.warehouse_id, itemKey: o.item_key, variantKey: o.variant_key, qty: o.qty }));
  const result = await db.$transaction((tx) => applyCounterOp(tx, { companyId, key: `erp:${key}`, source: 'ERP', steps }), { timeout: 20_000, maxWait: 10_000 });

  if (result.ok) {
    return {
      status: 200,
      body: {
        applied: result.applied.map((a) => ({
          warehouse_id: a.warehouseId,
          item_key: a.itemKey,
          variant_key: a.variantKey,
          available: a.available,
          reserved: a.reserved,
          shipped: a.shipped,
          seq: a.seq,
        })),
      },
    };
  }
  if (result.code === 'NOT_ENOUGH_AVAILABLE') {
    return {
      status: 409,
      remember: false,
      body: {
        code: 'NOT_ENOUGH_AVAILABLE',
        rows: result.rows.map((r) => ({ warehouse_id: r.warehouseId, item_key: r.itemKey, variant_key: r.variantKey, available: r.available, reserved: r.reserved, shipped: r.shipped })),
      },
    };
  }
  if (result.code === 'KEY_REUSED') throw new V1Fault(409, V1_CODE.IDEMPOTENCY_CONFLICT, 'This Idempotency-Key was used for other operations');
  // BAD_INPUT, BAD_QTY: the ops do not make sense (a figure out of range after the step). Nothing was changed.
  throw new V1Fault(422, V1_CODE.VALIDATION_FAILED, 'The operations are not allowed', { step: result.step, reason: result.code });
}
