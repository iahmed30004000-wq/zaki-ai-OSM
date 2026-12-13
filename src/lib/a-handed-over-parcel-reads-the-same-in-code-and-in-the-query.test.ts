import { describe, expect, it } from 'vitest';
import { RETURNED_SHIPPING, SHIPPING_GONE } from './order-state';
import { BATCH_STATUSES } from './batch-steps';
import { SEALED_BATCH_STATUSES, handedToCourier, handedToCourierWhere } from './order-seal';

/**
 * A PARCEL THE COURIER HAS TAKEN — the predicate and the query are ONE rule.
 *
 * «مشحون» (the owner's model of 13/12) begins at the press «إغلاق الشحنة — سُلّمت للشركة», never at delivery and never at the
 * printer. That moment already has a name in the code, `handedToCourier` (about fifteen doors read it), and a predicate
 * cannot FIND rows: the stock buckets need the same question as a `where`. So `handedToCourierWhere` is that rule written
 * once more as a query, and this file proves the two agree on EVERY combination instead of on the three somebody thought of.
 *
 * It also pins what is NOT the handover, because the first reading of «left the shelf» got it wrong in the other direction:
 * a printed waybill, or a parcel on the pickup tray, is still on our floor (`leftWarehouseWhere` / `offTheShelfWhere` keep
 * answering for the shelf; this one answers for the courier).
 */

type Row = {
  shippedAt: Date | null;
  shippingStatus: string;
  labelPrintedAt: Date | null;
  /** The status of the trolley the order is on; null = the order is on none. */
  batchStatus: string | null;
};

/**
 * EVALUATE THE `where` THE WAY POSTGRES WOULD, for the conditions this one uses — and refuse any other. A key this
 * interpreter does not model must never be read as «matches»: an interpreter more permissive than the thing it models
 * only ever agrees with itself. Every key of a clause counts (AND), as in Prisma.
 */
function whereMatches(row: Row): boolean {
  const w = handedToCourierWhere();
  return w.OR.some((clause) => {
    const keys = Object.keys(clause);
    if (keys.length === 0) return false;
    return keys.every((key) => {
      const c = clause as Record<string, unknown>;
      if (key === 'shippedAt') {
        expect(c.shippedAt).toEqual({ not: null });
        return row.shippedAt !== null;
      }
      if (key === 'shippingStatus') {
        return (c.shippingStatus as { in: string[] }).in.includes(row.shippingStatus);
      }
      if (key === 'shippingBatch') {
        // `is` on an order with no trolley matches nothing, as in SQL.
        const inner = (c.shippingBatch as { is: { status: { in: string[] } } }).is;
        return row.batchStatus !== null && inner.status.in.includes(row.batchStatus);
      }
      throw new Error(`شرطٌ لا يَفهمُه المُفسِّر: ${key}`);
    });
  });
}

const ALL_STATUSES = [
  'NOT_READY',
  'READY_FOR_PICKUP',
  ...SHIPPING_GONE,
  // A value nothing writes — neither rendering may say yes by default.
  'SOMETHING_NOBODY_WRITES',
];

describe('Ⅰ · «سُلّمت للشركة» — the predicate and the query agree on every combination', () => {
  it('agree on shippedAt × every shipping status × a trolley that is absent, ready, shipped or closed', () => {
    const disagreements: string[] = [];
    let checked = 0;
    for (const shippingStatus of ALL_STATUSES) {
      for (const shippedAt of [null, new Date('2026-12-01')]) {
        for (const batchStatus of [null, ...BATCH_STATUSES, 'SOMETHING_NOBODY_WRITES']) {
          // The printer is NOT a dimension of the answer; the next test holds a printed waybill alone to «not handed over».
          const row: Row = { shippedAt, shippingStatus, labelPrintedAt: null, batchStatus };
          checked++;
          const predicate = handedToCourier({ shippingStatus, shippedAt, batchStatus });
          const query = whereMatches(row);
          if (predicate !== query) {
            disagreements.push(
              `${shippingStatus} shippedAt=${!!shippedAt} batch=${batchStatus ?? '—'}: دالّة ${predicate} / استعلام ${query}`
            );
          }
        }
      }
    }
    expect(checked, 'التوليفاتُ أقلُّ من أن تُثبِتَ شيئاً').toBeGreaterThanOrEqual(10 * 2 * 5);
    expect(disagreements, `الدالّةُ والاستعلامُ يَختلفانِ — نسختانِ لحُكمٍ واحد:\n${disagreements.join('\n')}`).toEqual([]);
  });

  it('a printed waybill alone is NOT a handover, and neither is a parcel waiting on the pickup tray', () => {
    const printed: Row = { shippedAt: null, shippingStatus: 'NOT_READY', labelPrintedAt: new Date(), batchStatus: null };
    const tray: Row = { shippedAt: null, shippingStatus: 'READY_FOR_PICKUP', labelPrintedAt: null, batchStatus: 'READY' };
    for (const row of [printed, tray]) {
      expect(handedToCourier({ shippingStatus: row.shippingStatus, shippedAt: row.shippedAt, batchStatus: row.batchStatus })).toBe(false);
      expect(whereMatches(row)).toBe(false);
    }
    // …and the query does not even mention the printer: a clause that did could not be told apart from the shelf's.
    expect(JSON.stringify(handedToCourierWhere())).not.toContain('labelPrintedAt');
  });

  it('the press itself is a handover: the trolley is shipped, or the order is stamped, or the courier says it is gone', () => {
    const base = { shippedAt: null, shippingStatus: 'READY_FOR_PICKUP', labelPrintedAt: null, batchStatus: 'READY' } satisfies Row;
    expect(whereMatches({ ...base, batchStatus: 'SHIPPED' })).toBe(true);
    expect(whereMatches({ ...base, batchStatus: 'CLOSED' })).toBe(true);
    expect(whereMatches({ ...base, shippedAt: new Date() })).toBe(true);
    for (const s of SHIPPING_GONE) expect(whereMatches({ ...base, shippingStatus: s })).toBe(true);
  });

  it('is built from the one list of sealed trolleys and the one list of states that are gone', () => {
    const clauses = JSON.stringify(handedToCourierWhere());
    for (const s of SEALED_BATCH_STATUSES) expect(clauses).toContain(`"${s}"`);
    for (const s of SHIPPING_GONE) expect(clauses).toContain(`"${s}"`);
    // `RETURNED_SHIPPING` ⊆ `SHIPPING_GONE`: the readers count «راجع» as a part of «مشحون» and rely on it.
    for (const s of RETURNED_SHIPPING) expect((SHIPPING_GONE as readonly string[]).includes(s)).toBe(true);
  });

  it('returns a fresh object each call, so one caller cannot edit the rule for the others', () => {
    const a = handedToCourierWhere();
    const b = handedToCourierWhere();
    expect(a).not.toBe(b);
    expect(a.OR).not.toBe(b.OR);
    a.OR.length = 0;
    expect(handedToCourierWhere().OR.length).toBeGreaterThan(0);
  });
});
