import type { CounterStepInput } from '../stock-counter';

/**
 * THE ARITHMETIC OF A RETURN, PURE (step S26c-3b) — what `shadowReturn` moves, from facts only, so that it is tested without a database.
 *
 * Input: the lines the parcel owes back (in the LEGACY order — lines, then add-ons: `restoreOrderStock`'s), the counter rows each line's own events name, and what the desk counted sound.
 * Output: the counter steps, and how many units a line owed that no counter row could take.
 *
 *   · THE SOUND UNITS ARE SHARED AS THE LEGACY SHARES THEM: line by line in order, each line taking `min(left, units it owes)` — also a line the counter never held (no rows: an unlinked product, a hold marked
 *     `NOT_ON_COUNTER`) takes its share and moves nothing, so the next line does not inherit units the legacy gave to this one. The rest of each line is lost.
 *   · IDEMPOTENT BY SUBTRACTION: a line's share is what the legacy would give it from nothing; what an earlier RETURN op of this order already moved (`sound_from`, `lost`) is taken off, so a repeat moves nothing.
 *   · A write-off (sound 0) loses it all. A receipt that COMPLETES a write-off puts its sound units on the receiving shelf only (`TO`), up to what the loss took and nothing found yet.
 *   · A unit the counter holds only as `reserved` is SHIPped first (in the same call); a row cannot give more than `shipped + reserved`.
 */
export interface OwedLine {
  id: string;
  /** Units owed back (`returning-units`). */
  back: number;
}
export interface CounterRow {
  order_item_id: string;
  warehouse_id: string;
  item_key: string;
  variant_key: string;
  reserved: number;
  shipped: number;
  /** RETURN_SOUND, FROM side: units already taken from `shipped` as sound. */
  sound_from: number;
  /** RETURN_SOUND, TO side: units already put on a shelf (the sound ones, and found stock). */
  sound_to: number;
  /** RETURN_LOST: units already lost. */
  lost: number;
}
export interface ReturnFacts {
  sound: number;
  receiverWarehouseId?: string | null;
  completing?: boolean;
}
export interface Identity {
  orderId: string;
  orderNumber: string;
  storeId: string;
}

export function planReturn(owed: readonly OwedLine[], rows: readonly CounterRow[], facts: ReturnFacts, who: Identity): { steps: CounterStepInput[]; unmovable: number } {
  const byLine = new Map<string, CounterRow[]>();
  for (const r of rows) byLine.set(r.order_item_id, [...(byLine.get(r.order_item_id) ?? []), r]);
  const sum = (rs: CounterRow[], k: 'sound_from' | 'sound_to' | 'lost') => rs.reduce((s, r) => s + Math.max(0, r[k]), 0);

  const steps: CounterStepInput[] = [];
  let unmovable = 0;
  let soundLeft = Math.max(0, Math.trunc(facts.sound));
  for (const line of owed) {
    // the legacy share of this line, from nothing — taken whether or not the counter holds the line
    const share = Math.min(soundLeft, line.back);
    soundLeft -= share;
    const lineRows = byLine.get(line.id) ?? [];
    if (lineRows.length === 0) continue;
    const key = (r: CounterRow) => ({ itemKey: r.item_key, variantKey: r.variant_key, orderItemId: line.id, ...who });

    if (facts.completing) {
      const lost = sum(lineRows, 'lost');
      const found = Math.max(0, sum(lineRows, 'sound_to') - sum(lineRows, 'sound_from'));
      const open = Math.max(0, lost - found);
      if (share > 0 && lost === 0) unmovable += share; // the loss it completes was never on the counter (written while the country was OFF)
      const put = Math.min(share, open);
      if (put <= 0) continue;
      const at = lineRows.find((r) => r.lost > 0) ?? lineRows[0];
      steps.push({ op: 'RETURN_SOUND', side: 'TO', qty: put, warehouseId: facts.receiverWarehouseId || at.warehouse_id, ...key(at) });
      continue;
    }

    let soundTodo = Math.max(0, share - sum(lineRows, 'sound_from'));
    let lostTodo = Math.max(0, line.back - share - sum(lineRows, 'lost'));
    for (const r of lineRows) {
      const shipped = Math.max(0, r.shipped);
      const reserved = Math.max(0, r.reserved);
      const cap = shipped + reserved; // a row that only received (shipped 0, reserved 0) has nothing to give
      const s = Math.min(soundTodo, cap);
      const l = Math.min(lostTodo, cap - s);
      if (s + l <= 0) continue;
      soundTodo -= s;
      lostTodo -= l;
      const ship = Math.max(0, s + l - shipped); // units that never reached `shipped`: they left all the same
      if (ship > 0) steps.push({ op: 'SHIP', qty: Math.min(ship, reserved), warehouseId: r.warehouse_id, ...key(r) });
      if (s > 0) {
        steps.push({ op: 'RETURN_SOUND', side: 'FROM', qty: s, warehouseId: r.warehouse_id, ...key(r) });
        steps.push({ op: 'RETURN_SOUND', side: 'TO', qty: s, warehouseId: facts.receiverWarehouseId || r.warehouse_id, ...key(r) });
      }
      if (l > 0) steps.push({ op: 'RETURN_LOST', qty: l, warehouseId: r.warehouse_id, ...key(r) });
    }
    unmovable += soundTodo + lostTodo; // owed, and no counter row could give it (already delivered on the counter, or never shipped there)
  }
  return { steps, unmovable };
}
