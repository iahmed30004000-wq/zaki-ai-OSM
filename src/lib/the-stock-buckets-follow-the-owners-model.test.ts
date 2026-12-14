import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('./db', () => ({ db: {} }));

import { RETURNED_SHIPPING, SHIPPING_GONE } from './order-state';
import { handedToCourier } from './order-seal';
import { availableStock, holdingWhere, reservedForProducts } from './reservation';
import { freeOfVariants, heldOfVariants } from './product-variants';
import { addOnUnitsBack, lineUnitsBack } from './returning-units';
import { SALE_LINE, bucketsForProducts, bucketsForVariants, bucketsOf, owedBackForProducts, unsettledPartialByProduct } from './stock-buckets';
import { CO, STORE, memoryDb, world, type LineSpec, type Spy } from './stock-buckets.memory-db.test';
import { stripComments } from './guard-source';

/**
 * THE STOCK BUCKETS FOLLOW THE OWNER'S MODEL — متاح → محجوز → مشحون → مسلَّم (13/12).
 *
 * The case that started it: a hoodie page that says «بالمستودع 284 · محجوز 125 · متاح 159» while the shelf holds 208. The
 * books let a piece go only at DELIVERY, so the 65 pieces of the last trolley (with the courier) and 27 on returned parcels
 * nobody had counted still read as «بالمستودع». The owner's rule: a piece is «مشحون» from the press «سُلّمت للشركة», and a
 * return becomes «متاح» only when it is RECEIVED.
 *
 * ── WHAT THIS PINS ──
 *
 *  Ⅰ the arithmetic (`bucketsOf`): his own worked example, the hoodie, and the identities that must hold for any numbers;
 *  Ⅱ the readers over rows: «مشحون» is read from the order's own facts — and ONLY from the press, never the printer;
 *  Ⅲ a parcel the books already consumed that is still coming back (partial delivery, delivery undone);
 *  Ⅳ per warehouse, per combination, per store; the same number of statements however many products;
 *  Ⅴ any world: the readers agree with an oracle that reads the rows with the predicates, not the queries.
 *
 * No money anywhere: nothing here writes, and the batches (so FIFO and the cost) are never touched.
 */

const tx = (db: ReturnType<typeof memoryDb>) => db as unknown as Parameters<typeof bucketsForProducts>[0];
const P = 'prod-hoodie';

async function buckets(w: ReturnType<typeof world>, productId = P, extra: { warehouse?: string | null; onHand?: number } = {}) {
  const db = tx(memoryDb(w.t));
  const asked =
    extra.warehouse === undefined
      ? { companyId: CO, storeId: STORE, productIds: [productId] }
      : { companyId: CO, storeId: STORE, productIds: [productId], sourceWarehouseId: extra.warehouse, onHandOf: new Map([[productId, extra.onHand ?? 0]]) };
  return (await bucketsForProducts(db, asked)).get(productId)!;
}

/* ───────────────────────────── Ⅰ · the arithmetic ───────────────────────────── */

describe('Ⅰ · the arithmetic of the buckets', () => {
  it("the owner's worked example: 100 free → 50 confirmed → a trolley of 25 handed over → 22 delivered, 3 returned and received", () => {
    // 100 free
    expect(bucketsOf({ onHand: 100, held: 0 })).toMatchObject({ free: 100, booked: 0, inWarehouse: 100, owned: 100 });
    // 50 confirmed: held, in the building
    expect(bucketsOf({ onHand: 100, held: 50 })).toMatchObject({ free: 50, booked: 50, inWarehouse: 100, owned: 100 });
    // the press on a trolley of 25: they are the courier's now, not the building's
    const pressed = bucketsOf({ onHand: 100, held: 50, shipped: { withCourier: 25, returning: 0 } });
    expect(pressed).toMatchObject({ free: 50, booked: 25, inWarehouse: 75, owned: 100 });
    expect(pressed.shipped).toEqual({ total: 25, withCourier: 25, returning: 0, owedBack: 0 });
    // 22 delivered (the only moment the batches go down), 3 returned and RECEIVED (their hold is cleared, the shelf never lost them)
    const done = bucketsOf({ onHand: 100 - 22, held: 25 });
    expect(done).toMatchObject({ free: 53, booked: 25, inWarehouse: 78, owned: 78 });
    expect(done.shipped.total).toBe(0);
  });

  it('the hoodie of 13/12: 284 · held 125 (65 with the courier, 27 coming back) → 159 free · 33 booked · 92 shipped · 192 in the warehouse', () => {
    const today = bucketsOf({ onHand: 284, held: 125, shipped: { withCourier: 65, returning: 27 } });
    expect(today).toMatchObject({ free: 159, booked: 33, inWarehouse: 192, owned: 284 });
    expect(today.shipped).toMatchObject({ total: 92, withCourier: 65, returning: 27 });
    // «متاح» is the number the page has always shown — the courier's pieces never moved it
    expect(today.free).toBe(284 - 125);
    // the desk receives the 27 that are physically back: their holds clear and they become «متاح»; the 65 stay shipped
    const received = bucketsOf({ onHand: 284, held: 98, shipped: { withCourier: 65, returning: 0 } });
    expect(received).toMatchObject({ free: 186, booked: 33, inWarehouse: 219, owned: 284 });
    expect(received.shipped.total).toBe(65);
  });

  it('a parcel the books already consumed adds to «مشحون» and to «الكل» only — never to the shelf', () => {
    const b = bucketsOf({ onHand: 10, held: 0, owedBack: 2 });
    expect(b).toMatchObject({ free: 10, booked: 0, inWarehouse: 10, owned: 12 });
    expect(b.shipped).toEqual({ total: 2, withCourier: 0, returning: 0, owedBack: 2 });
  });

  it('an oversold shelf shows it, as it always did: «متاح» goes negative and the building does not invent pieces', () => {
    expect(bucketsOf({ onHand: 5, held: 8 })).toMatchObject({ free: -3, booked: 8, inWarehouse: 5, owned: 5 });
  });

  it('holds for ANY numbers: owned = free + booked + shipped · in the warehouse = free + booked · free = onHand − held', () => {
    let seed = 20261213;
    const next = (max: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % (max + 1);
    };
    for (let i = 0; i < 500; i++) {
      const onHand = next(400);
      const withCourier = next(120);
      const returning = next(60);
      const held = withCourier + returning + next(150);
      const owedBack = next(30);
      const b = bucketsOf({ onHand, held, shipped: { withCourier, returning }, owedBack });
      expect(b.owned).toBe(b.free + b.booked + b.shipped.total);
      expect(b.inWarehouse).toBe(b.free + b.booked);
      expect(b.inWarehouse).toBe(onHand - withCourier - returning);
      expect(b.free).toBe(onHand - held);
      expect(b.owned).toBe(onHand + owedBack);
      expect(b.booked).toBeGreaterThanOrEqual(0);
      expect(b.shipped.total).toBe(withCourier + returning + owedBack);
    }
  });
});

/* ───────────────────────────── Ⅱ · the readers over rows ───────────────────────────── */

describe('Ⅱ · «مشحون» is read from the order itself — and begins at the press, not at the printer', () => {
  it("the owner's example, over rows and the real readers", async () => {
    // 100 free
    const w = world();
    w.shelf(P, 100);
    expect(await buckets(w)).toMatchObject({ free: 100, booked: 0, inWarehouse: 100, owned: 100 });

    // 50 confirmed — the 25 of the trolley (22 + 3) and 25 more — still in the building
    const d = w.order({ lines: [{ product: P, qty: 22 }] });
    const r = w.order({ lines: [{ product: P, qty: 3 }] });
    w.order({ lines: [{ product: P, qty: 25 }] });
    expect(await buckets(w)).toMatchObject({ free: 50, booked: 50, inWarehouse: 100, owned: 100 });

    // the two join a trolley and a label is printed: still ours — the box is on our floor
    const trolley = w.trolley('READY');
    for (const id of [d, r]) w.edit(id, { shippingStatus: 'READY_FOR_PICKUP', shippingBatchId: trolley, labelPrintedAt: new Date() });
    expect(await buckets(w)).toMatchObject({ free: 50, booked: 50, shipped: { total: 0 } });

    // THE PRESS «إغلاق الشحنة — سُلّمت للشركة»: the trolley is SHIPPED, its orders are stamped and SHIPPED
    w.t.shippingBatch.find((b) => b.id === trolley)!.status = 'SHIPPED';
    for (const id of [d, r]) w.edit(id, { shippingStatus: 'SHIPPED', shippedAt: new Date() });
    const pressed = await buckets(w);
    expect(pressed).toMatchObject({ free: 50, booked: 25, inWarehouse: 75, owned: 100 });
    expect(pressed.shipped).toEqual({ total: 25, withCourier: 25, returning: 0, owedBack: 0 });

    // 22 are delivered: the only moment the batches go down (the SALE), and the order holds nothing any more
    w.t.productionBatch[0].quantityRemaining = 100 - 22;
    w.edit(d, { shippingStatus: 'DELIVERED' });
    w.clearHold(d);
    // 3 come back: «راجع» (still the courier's) until the returns desk RECEIVES them — then a receipt, the hold cleared
    w.edit(r, { shippingStatus: 'RETURNED' });
    expect(await buckets(w)).toMatchObject({ free: 50 + 22 - 22, booked: 25, shipped: { total: 3, returning: 3, withCourier: 0 } });
    w.clearHold(r);
    w.t.returnReceipt.push({ id: 'receipt-r', orderId: r });
    const done = await buckets(w);
    expect(done).toMatchObject({ free: 53, booked: 25, inWarehouse: 78, owned: 78 });
    expect(done.shipped.total).toBe(0);
  });

  it('«مشحون» is every state the courier has, decided by the same list the 15 doors read — for a held order, and no other', async () => {
    for (const status of ['NOT_READY', 'READY_FOR_PICKUP', 'CANCELLED', ...SHIPPING_GONE]) {
      const w = world();
      w.shelf(P, 10);
      w.order({ status, lines: [{ product: P, qty: 4 }] });
      const b = await buckets(w);
      const held = status !== 'DELIVERED' && status !== 'CANCELLED';
      const gone = (SHIPPING_GONE as readonly string[]).includes(status) && held;
      expect(b.shipped.total, status).toBe(gone ? 4 : 0);
      expect(b.shipped.returning, status).toBe(gone && (RETURNED_SHIPPING as readonly string[]).includes(status) ? 4 : 0);
      expect(b.booked, status).toBe(held && !gone ? 4 : 0);
      expect(b.free, status).toBe(held ? 6 : 10);
    }
  });

  it('a printed waybill, or the pickup tray, is NOT a handover: the box is still on our floor', async () => {
    const w = world();
    w.shelf(P, 10);
    w.order({ status: 'READY_FOR_PICKUP', labelled: true, trolley: w.trolley('READY'), lines: [{ product: P, qty: 3 }] });
    w.order({ status: 'NOT_READY', labelled: true, lines: [{ product: P, qty: 2 }] });
    expect(await buckets(w)).toMatchObject({ free: 5, booked: 5, shipped: { total: 0 } });
  });

  it('a trolley that was pressed hands over every order on it, even one the press did not stamp (the anomaly the report will list)', async () => {
    const w = world();
    w.shelf(P, 10);
    w.order({ status: 'READY_FOR_PICKUP', trolley: w.trolley('SHIPPED'), lines: [{ product: P, qty: 3 }] });
    w.order({ status: 'READY_FOR_PICKUP', trolley: w.trolley('CLOSED'), lines: [{ product: P, qty: 2 }] });
    expect(await buckets(w)).toMatchObject({ booked: 0, shipped: { withCourier: 5 } });
  });

  it('a DIRECT transfer takes the order back off the courier: the stamp is cleared and it is «محجوز» again, with nothing written', async () => {
    const w = world();
    w.shelf(P, 10);
    const id = w.order({ status: 'SHIPPED', stamped: true, trolley: w.trolley('SHIPPED'), lines: [{ product: P, qty: 4 }] });
    expect(await buckets(w)).toMatchObject({ free: 6, booked: 0, shipped: { withCourier: 4 } });
    w.edit(id, { shippedAt: null, shippingStatus: 'READY_FOR_PICKUP', shippingBatchId: w.trolley('READY') });
    expect(await buckets(w)).toMatchObject({ free: 6, booked: 4, shipped: { total: 0 }, inWarehouse: 10 });
  });

  it('a return the courier says is coming back is still «مشحون» — «راجع» — until the desk has counted it', async () => {
    const w = world();
    w.shelf(P, 20);
    w.order({ status: 'RETURN_REQUESTED', stamped: true, lines: [{ product: P, qty: 3 }] });
    w.order({ status: 'RETURNED', stamped: true, lines: [{ product: P, qty: 2 }] });
    w.order({ status: 'OUT_FOR_DELIVERY', stamped: true, lines: [{ product: P, qty: 5 }] });
    const b = await buckets(w);
    expect(b.shipped).toMatchObject({ total: 10, withCourier: 5, returning: 5 });
    expect(b).toMatchObject({ free: 10, booked: 0, inWarehouse: 10, owned: 20 });
    // the desk counts one of them: its hold clears and it is «متاح» (and a receipt is written)
    const counted = w.t.order.find((o) => o.shippingStatus === 'RETURNED')!.id as string;
    w.clearHold(counted);
    expect(await buckets(w)).toMatchObject({ free: 12, shipped: { returning: 3, withCourier: 5 } });
  });

  it('add-ons (the offer after the order) are pieces on the shelf like lines, and shipped like lines', async () => {
    const w = world();
    w.shelf(P, 10);
    w.order({ status: 'SHIPPED', stamped: true, lines: [{ product: 'other', qty: 1 }], addOns: [{ product: P, qty: 2 }] });
    w.order({ lines: [{ product: 'other', qty: 1 }], addOns: [{ product: P, qty: 1 }] });
    expect(await buckets(w)).toMatchObject({ free: 7, booked: 1, shipped: { withCourier: 2 } });
  });

  it('a rejected or cancelled order holds nothing, handed over or not; a delivered one is not held (it is «مسلَّم»)', async () => {
    const w = world();
    w.shelf(P, 10);
    w.order({ status: 'SHIPPED', stamped: true, confirmation: 'REJECTED', lines: [{ product: P, qty: 3 }] });
    w.order({ status: 'CANCELLED', confirmation: 'CANCELLED', lines: [{ product: P, qty: 3 }] });
    w.order({ status: 'DELIVERED', stamped: true, lines: [{ product: P, qty: 3 }] });
    expect(await buckets(w)).toMatchObject({ free: 10, booked: 0, shipped: { total: 0 }, owned: 10 });
  });

  it("another store's orders, and another product's, are not this product's", async () => {
    const w = world();
    w.shelf(P, 10);
    w.order({ status: 'SHIPPED', stamped: true, store: 'store-other', lines: [{ product: P, qty: 4 }] });
    w.order({ status: 'SHIPPED', stamped: true, lines: [{ product: 'another-product', qty: 4 }] });
    expect(await buckets(w)).toMatchObject({ free: 10, booked: 0, shipped: { total: 0 } });
  });

  it("another COMPANY's rows for the same product id are nobody's here: the shelf, the holds, the courier's parcels, the ledger and the pieces", async () => {
    const w = world();
    w.shelf(P, 10);
    const FOREIGN = 'co-2';
    // The same product id and the very same store id on purpose: only the company filter can tell them apart.
    w.shelf(P, 500, { company: FOREIGN });
    w.order({ company: FOREIGN, status: 'SHIPPED', stamped: true, lines: [{ product: P, qty: 4, variants: [{ variant: 'V', qty: 4 }] }] });
    w.order({ company: FOREIGN, status: 'RETURN_REQUESTED', stamped: true, lines: [{ product: P, qty: 3, variants: [{ variant: 'V', qty: 3 }] }] });
    w.order({ company: FOREIGN, status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 5, delivered: 3, variants: [{ variant: 'V', qty: 5 }] }] });
    expect(await buckets(w)).toEqual(bucketsOf({ onHand: 10, held: 0 }));
    const db = tx(memoryDb(w.t));
    expect((await owedBackForProducts(db, { companyId: CO, storeId: STORE, productIds: [P] })).size).toBe(0);
    expect(await buckets(w, P, { warehouse: null, onHand: 0 })).toEqual(bucketsOf({ onHand: 0, held: 0 }));
    const combos = await bucketsForVariants(db, { companyId: CO, productId: P, storeId: STORE, variants: [{ id: 'V', onHand: 7 }] });
    expect(combos.get('V')).toEqual(bucketsOf({ onHand: 7, held: 0 }));
    // …and the other company sees its own rows, not ours: the filter is a filter, not a blind spot.
    const theirs = (await bucketsForProducts(db, { companyId: FOREIGN, storeId: STORE, productIds: [P] })).get(P)!;
    expect(theirs.shipped.withCourier + theirs.shipped.returning).toBe(7);
    expect(theirs.shipped.owedBack).toBe(2);
  });

  it("a partial parcel's UNSETTLED lines (STK-14) are read inside the question's company, store and warehouse — another's lines never take «مسلَّم» off ours", async () => {
    const w = world();
    w.shelf(P, 10);
    const FOREIGN = 'co-2';
    // ours: 4 kept on a delivered parcel, and a partial parcel whose line the door never settled (3 units, no `deliveredQty`)
    w.order({ status: 'DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 4, delivered: 4 }] });
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 3 }] });
    // the same product id, an unsettled partial line each, that are NOT ours: another company's, another store's, another warehouse's
    // (the reader filters the company twice — on the line and on its order — which back each other up on consistent rows)
    w.order({ company: FOREIGN, status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 6 }] });
    w.order({ store: 'store-other', status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 5 }] });
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, warehouse: 'W1', lines: [{ product: P, qty: 2 }] });
    const db = tx(memoryDb(w.t));
    const ours = { companyId: CO, storeId: STORE, productIds: [P] };
    // the store's whole shelf: the two orders of this store (3 + 2), nothing of the other store or the other company
    expect(await unsettledPartialByProduct(db, ours)).toEqual(new Map([[P, 5]]));
    // one warehouse, or the orders naming none: each its own
    expect(await unsettledPartialByProduct(db, { ...ours, sourceWarehouseId: 'W1' })).toEqual(new Map([[P, 2]]));
    expect(await unsettledPartialByProduct(db, { ...ours, sourceWarehouseId: null })).toEqual(new Map([[P, 3]]));
    // the filters are filters, not blind spots: the company's whole shelf sees the other store, and the other company sees its own
    expect(await unsettledPartialByProduct(db, { companyId: CO, storeId: null, productIds: [P] })).toEqual(new Map([[P, 10]]));
    expect(await unsettledPartialByProduct(db, { companyId: FOREIGN, storeId: STORE, productIds: [P] })).toEqual(new Map([[P, 6]]));
    // «مسلَّم» is the sold count less ONLY this scope's unsettled lines: 4 kept + 3 + 2 unsettled counted sold, 3 + 2 taken off
    const delivered = (await bucketsForProducts(db, { ...ours, withDelivered: true })).get(P)!.delivered;
    expect(delivered).toBe(4);
  });

  it('a store that holds nothing (a bench store, or one without stock tracking) has no shipped, whatever its parcels say', async () => {
    const w = world();
    w.shelf(P, 10);
    // these orders reserved nothing: `reservedQty` is 0 on every line, and no SALE was ever written
    w.order({ status: 'SHIPPED', stamped: true, lines: [{ product: P, qty: 4, held: 0 }] });
    w.order({ status: 'OUT_FOR_DELIVERY', stamped: true, lines: [{ product: P, qty: 2, held: 0 }] });
    const b = await buckets(w);
    expect(b).toMatchObject({ free: 10, booked: 0, inWarehouse: 10, owned: 10 });
    expect(b.shipped).toEqual({ total: 0, withCourier: 0, returning: 0, owedBack: 0 });
  });

  it('«متاح» is `availableStock` — literally the number the product has always shown, over the same rows', async () => {
    const w = world();
    w.shelf(P, 40);
    w.order({ status: 'SHIPPED', stamped: true, trolley: w.trolley('SHIPPED'), lines: [{ product: P, qty: 7 }] });
    w.order({ status: 'RETURNED', stamped: true, lines: [{ product: P, qty: 3 }] });
    w.order({ lines: [{ product: P, qty: 5, free: 1 }], addOns: [{ product: P, qty: 2 }] });
    w.order({ status: 'DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 9 }] });
    const today = await availableStock(tx(memoryDb(w.t)) as never, CO, P, undefined, STORE);
    expect((await buckets(w)).free).toBe(today);
  });
});

/* ───────────────────────────── Ⅲ · what the books already consumed ───────────────────────────── */

describe('Ⅲ · a parcel the books already consumed that is still coming back — «راجع من طرد مستهلَك»', () => {
  const owed = async (w: ReturnType<typeof world>, productIds = [P]) => owedBackForProducts(tx(memoryDb(w.t)), { companyId: CO, storeId: STORE, productIds });

  it('a partial delivery owes back what the customer refused — by the very rule the returns desk counts by', async () => {
    const w = world();
    w.shelf(P, 30);
    const line = { product: P, qty: 5, free: 1, delivered: 3 };
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [line] });
    expect((await owed(w)).get(P)).toBe(lineUnitsBack({ quantity: 5, freeQuantity: 1, deliveredQty: 3 }));
    expect((await owed(w)).get(P)).toBe(3);
    // it is shipped, and owned, but not on the shelf and not held
    expect(await buckets(w)).toMatchObject({ free: 30, booked: 0, inWarehouse: 30, owned: 33, shipped: { total: 3, owedBack: 3, withCourier: 0, returning: 0 } });
  });

  it('…until the desk counts it: a receipt closes it (the `RET-` batch is the shelf\'s again, no longer the courier\'s)', async () => {
    const w = world();
    w.shelf(P, 30);
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, receipt: true, lines: [{ product: P, qty: 5, delivered: 3 }] });
    expect((await owed(w)).get(P)).toBeUndefined();
  });

  it('a delivery that was undone owes the whole parcel back: the SALE stays, the hold is gone, the courier has it again', async () => {
    const w = world();
    w.shelf(P, 30);
    w.order({ status: 'SHIPPED', stamped: true, consumed: true, lines: [{ product: P, qty: 4, free: 1 }] });
    expect((await owed(w)).get(P)).toBe(5);
    expect((await buckets(w)).owned).toBe(35);
  });

  it('an add-on comes back whole only when the customer kept nothing of the order (`addOnUnitsBack`)', async () => {
    const kept = world();
    kept.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: 'other', qty: 2, delivered: 1 }], addOns: [{ product: P, qty: 3 }] });
    expect((await owed(kept)).get(P)).toBeUndefined();
    expect(addOnUnitsBack([{ deliveredQty: 1 }], { quantity: 3 })).toBe(0);

    const nothing = world();
    nothing.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: 'other', qty: 2, delivered: 0 }], addOns: [{ product: P, qty: 3 }] });
    expect((await owed(nothing)).get(P)).toBe(3);
    expect(addOnUnitsBack([{ deliveredQty: 0 }], { quantity: 3 })).toBe(3);
  });

  it('what the books never took is owed nothing: no SALE (left before the count, or no stock tracking) means no pieces on the way back', async () => {
    const w = world();
    w.order({ status: 'SHIPPED', stamped: true, source: 'Legacy import', lines: [{ product: P, qty: 6, held: 0 }] });
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, lines: [{ product: P, qty: 6, held: 0, delivered: 2 }] });
    expect((await owed(w)).size).toBe(0);
  });

  it('a delivered order, a cancelled one and a parcel still held are never owed back (held ones are already «مشحون» by their hold)', async () => {
    const w = world();
    w.order({ status: 'DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 6, delivered: 6 }] });
    w.order({ status: 'CANCELLED', consumed: true, lines: [{ product: P, qty: 6 }] });
    // a returned parcel the books never consumed holds its units: counted once, as `returning`, never twice
    w.order({ status: 'RETURNED', stamped: true, lines: [{ product: P, qty: 6 }] });
    expect((await owed(w)).size).toBe(0);
    w.shelf(P, 20);
    const b = await buckets(w);
    expect(b.shipped).toMatchObject({ returning: 6, owedBack: 0, total: 6 });
  });

  it('it is the ledger\'s word «SALE» — the same one `stock-consumption.ts` writes and `delivery-undo.ts` and `old-stock-home.ts` read', () => {
    expect(SALE_LINE).toBe('SALE');
    const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');
    expect(read('src/lib/stock-consumption.ts')).toMatch(/const SALE = 'SALE';/);
    expect(read('src/lib/delivery-undo.ts')).toContain("'SALE'");
    expect(read('src/lib/old-stock-home.ts')).toContain("type: { in: ['SALE'] }");
  });
});

/* ───────────────────────────── Ⅳ · warehouses, combinations, statements ───────────────────────────── */

describe('Ⅳ · per warehouse, per combination, and a fixed number of statements', () => {
  it('a warehouse sees only the orders that joined a shipment out of it; the orders that name none are their own bucket', async () => {
    const w = world();
    w.order({ status: 'SHIPPED', stamped: true, warehouse: 'W1', lines: [{ product: P, qty: 4 }] });
    w.order({ status: 'SHIPPED', stamped: true, warehouse: 'W2', lines: [{ product: P, qty: 3 }] });
    w.order({ warehouse: 'W1', lines: [{ product: P, qty: 2 }] });
    w.order({ lines: [{ product: P, qty: 5 }] });
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, warehouse: 'W2', lines: [{ product: P, qty: 4, delivered: 1 }] });

    const w1 = await buckets(w, P, { warehouse: 'W1', onHand: 20 });
    expect(w1).toMatchObject({ free: 14, booked: 2, inWarehouse: 16, owned: 20 });
    expect(w1.shipped.total).toBe(4);

    const w2 = await buckets(w, P, { warehouse: 'W2', onHand: 20 });
    expect(w2).toMatchObject({ free: 17, booked: 0 });
    expect(w2.shipped).toMatchObject({ withCourier: 3, owedBack: 3, total: 6 });

    const unsourced = await buckets(w, P, { warehouse: null, onHand: 0 });
    expect(unsourced).toMatchObject({ booked: 5, shipped: { total: 0 } });
  });

  it('a product with no warehouse at all (a store that is not placed) reads exactly as the store does', async () => {
    const w = world();
    w.shelf(P, 12);
    w.order({ status: 'SHIPPED', stamped: true, lines: [{ product: P, qty: 4 }] });
    w.order({ lines: [{ product: P, qty: 3 }] });
    expect(await buckets(w)).toMatchObject({ free: 5, booked: 3, shipped: { withCourier: 4 }, inWarehouse: 8, owned: 12 });
  });

  it('every combination (size × colour) is its own bucket; the pieces add up to the product, and «متاح» is `freeOfVariants`', async () => {
    const w = world();
    const L = { variant: 'L-black' };
    const M = { variant: 'M-red' };
    w.shelf(P, 30);
    // the courier has 4 L-black and 2 M-red; 3 L-black are coming back; 1 M-red is confirmed and still here
    w.order({ status: 'SHIPPED', stamped: true, lines: [{ product: P, qty: 6, variants: [{ ...L, qty: 4 }, { ...M, qty: 2 }] }] });
    w.order({ status: 'RETURNED', stamped: true, lines: [{ product: P, qty: 3, variants: [{ ...L, qty: 3 }] }] });
    w.order({ lines: [{ product: P, qty: 1, variants: [{ ...M, qty: 1 }] }] });

    const variants = [
      { id: 'L-black', onHand: 18 },
      { id: 'M-red', onHand: 12 },
    ];
    const byCombination = await bucketsForVariants(tx(memoryDb(w.t)), { companyId: CO, productId: P, storeId: STORE, variants });
    expect(byCombination.get('L-black')).toMatchObject({ free: 11, booked: 0, inWarehouse: 11, owned: 18 });
    expect(byCombination.get('L-black')!.shipped).toEqual({ total: 7, withCourier: 4, returning: 3, owedBack: 0 });
    expect(byCombination.get('M-red')).toMatchObject({ free: 9, booked: 1, inWarehouse: 10, owned: 12 });
    expect(byCombination.get('M-red')!.shipped).toMatchObject({ withCourier: 2, returning: 0 });

    // …and they add up to the product's own figures
    const product = await buckets(w);
    const sum = (f: (b: ReturnType<typeof bucketsOf>) => number) => [...byCombination.values()].reduce((a, b) => a + f(b), 0);
    expect(sum((b) => b.shipped.total)).toBe(product.shipped.total);
    expect(sum((b) => b.booked)).toBe(product.booked);
    expect(sum((b) => b.free)).toBe(product.free);

    // «متاح» of a combination is what `freeOfVariants` answers today
    const free = await freeOfVariants(tx(memoryDb(w.t)) as never, { companyId: CO, productId: P, rows: variants as never, storeId: STORE });
    for (const v of variants) expect(byCombination.get(v.id)!.free).toBe(free.get(v.id));
  });

  it('a combination in one warehouse reads only the pieces of the orders that left from it', async () => {
    const w = world();
    w.order({ status: 'SHIPPED', stamped: true, warehouse: 'W1', lines: [{ product: P, qty: 4, variants: [{ variant: 'V', qty: 4 }] }] });
    w.order({ status: 'SHIPPED', stamped: true, warehouse: 'W2', lines: [{ product: P, qty: 2, variants: [{ variant: 'V', qty: 2 }] }] });
    const at = (warehouse: string | null) =>
      bucketsForVariants(tx(memoryDb(w.t)), { companyId: CO, productId: P, storeId: STORE, sourceWarehouseId: warehouse, variants: [{ id: 'V', onHand: 10 }] });
    expect((await at('W1')).get('V')).toMatchObject({ free: 6, booked: 0 });
    expect((await at('W1')).get('V')!.shipped.withCourier).toBe(4);
    expect((await at('W2')).get('V')!.shipped.withCourier).toBe(2);
    expect((await at(null)).get('V')!.shipped.total).toBe(0);
  });

  it('a combination nothing holds or ships is all zeros, and no combination asked is left out', async () => {
    const w = world();
    const got = await bucketsForVariants(tx(memoryDb(w.t)), { companyId: CO, productId: P, storeId: STORE, variants: [{ id: 'X', onHand: 5 }] });
    expect(got.get('X')).toEqual(bucketsOf({ onHand: 5, held: 0 }));
    expect((await bucketsForVariants(tx(memoryDb(w.t)), { companyId: CO, productId: P, storeId: STORE, variants: [] })).size).toBe(0);
  });

  it('the number of statements is the same for one product and for fifty — never one per product', async () => {
    const count = async (n: number) => {
      const w = world();
      const ids = Array.from({ length: n }, (_, i) => `p${i}`);
      for (const id of ids) {
        w.shelf(id, 10);
        w.order({ status: 'SHIPPED', stamped: true, lines: [{ product: id, qty: 1 }] });
        w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: id, qty: 2, delivered: 1 }] });
      }
      const spy: Spy = { statements: 0, wheres: [] };
      const got = await bucketsForProducts(tx(memoryDb(w.t, spy)), { companyId: CO, storeId: STORE, productIds: ids });
      expect(got.size).toBe(n);
      return spy.statements;
    };
    const one = await count(1);
    expect(await count(50)).toBe(one);
    // the shelf (1) · held (2) · shipped (4) · owed back: the orders and the ledger (2). Prisma runs the orders' nested select as
    // two more statements on the wire (lines, add-ons) — the double counts a call, the database counts what it is sent.
    expect(one).toBe(9);
  });

  it('«مسلَّم» costs three more (the sold count\'s two, and the partial parcels\' unsettled lines), and only when asked for — and the same however many products', async () => {
    const count = async (n: number, withDelivered: boolean) => {
      const w = world();
      const ids = Array.from({ length: n }, (_, i) => `p${i}`);
      for (const id of ids) {
        w.shelf(id, 10);
        w.order({ status: 'DELIVERED', stamped: true, consumed: true, lines: [{ product: id, qty: 2 }] });
      }
      const spy: Spy = { statements: 0, wheres: [] };
      await bucketsForProducts(tx(memoryDb(w.t, spy)), { companyId: CO, storeId: STORE, productIds: ids, withDelivered });
      return spy.statements;
    };
    expect((await count(1, true)) - (await count(1, false))).toBe(3);
    expect(await count(40, true)).toBe(await count(1, true));
  });

  it('no product asked, nothing asked of the database', async () => {
    const spy: Spy = { statements: 0, wheres: [] };
    const db = tx(memoryDb(world().t, spy));
    expect((await bucketsForProducts(db, { companyId: CO, storeId: STORE, productIds: [] })).size).toBe(0);
    expect((await owedBackForProducts(db, { companyId: CO, storeId: STORE, productIds: [] })).size).toBe(0);
    expect(spy.statements).toBe(0);
  });
});

/* ───────────────────────────── the readers that already existed are the same readers ───────────────────────────── */

describe('the readers that existed before keep asking exactly what they asked', () => {
  it('`reservedForProducts` and `heldOfVariants` send the SAME where with no warehouse named — the new parameter changes nothing for their callers', async () => {
    const spy: Spy = { statements: 0, wheres: [] };
    const db = tx(memoryDb(world().t, spy));
    await reservedForProducts(db, { companyId: CO, storeId: STORE, productIds: [P] });
    await heldOfVariants(db as never, { companyId: CO, productId: P, variantIds: ['V'], storeId: STORE });
    const held = holdingWhere({ companyId: CO, productId: { in: [P] }, storeId: STORE });
    expect(spy.wheres[0].where).toEqual(held);
    expect(spy.wheres[1].where).toEqual(held);
    expect(spy.wheres[2].where).toEqual({
      companyId: CO,
      variantId: { in: ['V'] },
      orderItem: holdingWhere({ companyId: CO, productId: P, storeId: STORE }),
    });
  });

  it('this file writes nothing: no create, no update, no raw SQL, and no money anywhere', () => {
    const source = stripComments(readFileSync(join(process.cwd(), 'src/lib/stock-buckets.ts'), 'utf8'));
    expect(source).not.toMatch(/\b(tx|client|db)\.\w+\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\(/);
    expect(source).not.toMatch(/\$(queryRaw|executeRaw|transaction)/);
    expect(source).not.toMatch(/wallet|profit|commission|unitCost|estimatedCostOfGoods|payout|expense/i);
  });
});

/* ───────────────────────────── Ⅴ · any world ───────────────────────────── */

describe('Ⅴ · for ANY world the readers agree with an oracle that reads the rows with the predicates, not the queries', () => {
  const STATUSES = ['NOT_READY', 'READY_FOR_PICKUP', 'CANCELLED', ...SHIPPING_GONE];
  const num = (r: unknown) => (r as number | null | undefined) ?? 0;

  /** What the owner's rule says, read straight off the rows: no `where` is built here. */
  function oracle(t: ReturnType<typeof world>['t'], product: string, warehouse?: string | null) {
    let held = 0;
    let withCourier = 0;
    let returning = 0;
    let owedBack = 0;
    for (const o of t.order) {
      if (o.storeId !== STORE) continue;
      if (warehouse !== undefined && (o.sourceWarehouseId ?? null) !== warehouse) continue;
      const items = t.orderItem.filter((i) => i.orderId === o.id);
      const addOns = t.orderAddOn.filter((a) => a.orderId === o.id);
      const trolley = t.shippingBatch.find((b) => b.id === o.shippingBatchId);
      const handed = handedToCourier({ shippingStatus: o.shippingStatus as string, shippedAt: o.shippedAt as Date | null, batchStatus: (trolley?.status as string) ?? null });
      const aliveHold = !['REJECTED', 'CANCELLED'].includes(o.confirmationStatus as string) && !['DELIVERED', 'CANCELLED'].includes(o.shippingStatus as string);
      for (const l of [...items, ...addOns].filter((x) => x.productId === product)) {
        const q = num(l.reservedQty);
        if (q <= 0 || !aliveHold) continue;
        held += q;
        if (!handed) continue;
        if ((RETURNED_SHIPPING as readonly string[]).includes(o.shippingStatus as string)) returning += q;
        else withCourier += q;
      }
      const comingBack = (SHIPPING_GONE as readonly string[]).includes(o.shippingStatus as string) && o.shippingStatus !== 'DELIVERED';
      const noHold = [...items, ...addOns].every((x) => num(x.reservedQty) === 0);
      const receipt = t.returnReceipt.some((r) => r.orderId === o.id);
      if (!comingBack || !noHold || receipt) continue;
      const sold = t.inventoryMovement.some((m) => m.referenceId === o.id && m.productId === product && m.type === 'SALE');
      if (!sold) continue;
      for (const l of items.filter((x) => x.productId === product)) {
        owedBack += lineUnitsBack({ quantity: num(l.quantity), freeQuantity: num(l.freeQuantity), deliveredQty: l.deliveredQty as number | null });
      }
      for (const a of addOns.filter((x) => x.productId === product)) {
        owedBack += addOnUnitsBack(items.map((i) => ({ deliveredQty: i.deliveredQty as number | null })), { quantity: num(a.quantity) });
      }
    }
    return { held, withCourier, returning, owedBack };
  }

  it('300 random worlds, store-wide and per warehouse: the buckets are the oracle\'s, and the identities hold in every one', async () => {
    let seed = 1213;
    const next = (max: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % max;
    };
    const pick = <T,>(xs: readonly T[]): T => xs[next(xs.length)];
    for (let n = 0; n < 300; n++) {
      const w = world();
      const onHand = 50 + next(100);
      w.shelf(P, onHand);
      const trolleys = [w.trolley('READY'), w.trolley('SHIPPED'), w.trolley('CLOSED'), null, null];
      for (let i = 0; i < 4 + next(10); i++) {
        const status = pick(STATUSES);
        const consumed = status === 'DELIVERED' || next(3) === 0;
        const qty = 1 + next(6);
        const line: LineSpec = { product: pick([P, P, 'other']), qty, free: next(2), delivered: consumed && next(2) === 0 ? next(qty + 1) : null };
        w.order({
          status,
          confirmation: next(8) === 0 ? 'REJECTED' : 'CONFIRMED',
          stamped: next(3) === 0,
          trolley: pick(trolleys),
          warehouse: pick(['W1', 'W2', null]),
          receipt: next(6) === 0,
          consumed,
          lines: [line],
          addOns: next(4) === 0 ? [{ product: P, qty: 1 + next(3) }] : [],
        });
      }
      const got = await buckets(w);
      const want = oracle(w.t, P);
      const expected = bucketsOf({ onHand, held: want.held, shipped: want, owedBack: want.owedBack });
      expect(got, `world ${n}`).toEqual(expected);
      expect(got.shipped.withCourier + got.shipped.returning, `world ${n}`).toBeLessThanOrEqual(want.held);
      expect(got.booked, `world ${n}`).toBeGreaterThanOrEqual(0);
      expect(got.owned, `world ${n}`).toBe(onHand + want.owedBack);
      expect(got.owned, `world ${n}`).toBe(got.free + got.booked + got.shipped.total);

      for (const warehouse of ['W1', 'W2', null] as const) {
        const here = await buckets(w, P, { warehouse, onHand: 40 });
        const o = oracle(w.t, P, warehouse);
        expect(here, `world ${n} at ${warehouse}`).toEqual(bucketsOf({ onHand: 40, held: o.held, shipped: o, owedBack: o.owedBack }));
      }
    }
  });
});
