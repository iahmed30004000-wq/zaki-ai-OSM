import { describe, expect, it } from 'vitest';
import { bucketsForProducts } from './stock-buckets';
import { CO, STORE, memoryDb, world } from './stock-buckets.memory-db.test';

/**
 * A PARCEL COUNTED EMPTY AT THE RETURNS DESK READS «مشحون، راجع لسا ما وصل», NOT «متاح» (PR-5 of the stock buckets, 13/12).
 *
 * The desk's zero count writes a receipt that says nothing came back and — since PR-5 — leaves the order's hold in place
 * (`return-receipt.ts`). The reader never looks at the receipt for a held parcel: «مشحون، راجع» is `reservedQty` of a parcel the
 * courier has (`shippedForProducts`), so the SAME rows read it right with no new rule here. This pins that, row by row:
 * the free count does not rise at the empty count, rises when the parcel is received, and the parcel written off as a loss
 * leaves «مشحون» and «الكل» together (it was consumed, so its hold is gone and its receipt keeps it out of «راجع من طرد مستهلَك»).
 */
const P = 'prod-hoodie';
const buckets = async (w: ReturnType<typeof world>) =>
  (await bucketsForProducts(memoryDb(w.t) as unknown as Parameters<typeof bucketsForProducts>[0], { companyId: CO, storeId: STORE, productIds: [P] })).get(P)!;

describe('the parcel that arrives empty stays «مشحون، راجع»', () => {
  it('held, RETURNED, with a nothing-receipt: it is «راجع», the free count has not moved', async () => {
    const w = world();
    w.shelf(P, 20);
    const id = w.order({ status: 'RETURNED', stamped: true, lines: [{ product: P, qty: 3 }] });
    const before = await buckets(w);
    expect(before).toMatchObject({ free: 17, shipped: { total: 3, returning: 3, withCourier: 0, owedBack: 0 } });

    // the desk counts it EMPTY: a receipt of nothing, the hold stays
    w.t.returnReceipt.push({ id: 'r', orderId: id, receivedQty: 0, damagedQty: 0, missingQty: 3 });
    expect(await buckets(w)).toEqual(before);
  });

  it('it turns up and is received: the hold goes, the sound pieces are free again', async () => {
    const w = world();
    w.shelf(P, 20);
    const id = w.order({ status: 'RETURNED', stamped: true, lines: [{ product: P, qty: 3 }] });
    w.t.returnReceipt.push({ id: 'r', orderId: id, receivedQty: 0, damagedQty: 0, missingQty: 3 });
    w.t.returnReceipt[0].receivedQty = 3;
    w.t.returnReceipt[0].missingQty = 0;
    w.clearHold(id);
    expect(await buckets(w)).toMatchObject({ free: 20, shipped: { total: 0 }, inWarehouse: 20, owned: 20 });
  });

  it('it is written off: consumed and its hold cleared — it leaves «مشحون» and the books together, and is not counted again as owed back', async () => {
    const w = world();
    w.shelf(P, 20);
    const id = w.order({ status: 'RETURNED', stamped: true, lines: [{ product: P, qty: 3 }] });
    w.t.returnReceipt.push({ id: 'r', orderId: id, receivedQty: 0, damagedQty: 0, missingQty: 3 });
    // the write-off consumes the units (the batches go down by 3, a SALE line per product) and clears the hold
    w.t.productionBatch[0].quantityRemaining = 17;
    w.t.inventoryMovement.push({ id: 'sale', companyId: CO, productId: P, type: 'SALE', referenceId: id, quantity: -3 });
    w.clearHold(id);
    expect(await buckets(w)).toMatchObject({ free: 17, shipped: { total: 0, returning: 0, owedBack: 0 }, owned: 17 });
  });
});
