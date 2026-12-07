import { describe, expect, it } from 'vitest';
import { foldGiftOffers } from '../../scripts/offers-fold/fold';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE DATA STEP: every offer with a gift becomes an offer of all its pieces (the owner, 7/12) — `scripts/offers-fold-gifts.ts`.
 *
 * DEFINITION OF DONE for this file:
 *   · a DRY RUN lists (product, offer, old q+f, new q, price, hidden) and writes nothing;
 *   · `--apply` turns quantity + freeQuantity into quantity and freeQuantity into 0 — and keeps id, name, price, hidden and
 *     every other field: only those two columns are in the write;
 *   · it is IDEMPOTENT: a second run finds nothing, and a write whose row moved since it was read is skipped, not added twice;
 *   · every conversion is audited (`OFFER_GIFT_FOLDED`, before and after);
 *   · the NAME is never touched: a name that still says «مجاناً» is a warning in the list, nothing more;
 *   · no order, no stock movement and no order item is read or written.
 * The fixtures are made up here (no shop data).
 * ═══════════════════════════════════════════════════════════════════════
 */

type Row = Record<string, unknown>;

function fakeDb(offers: Row[]) {
  const audits: Row[] = [];
  const writes: Row[] = [];
  const touched: string[] = [];
  const store = offers.map((o) => ({ ...o }));
  const db = {
    offer: {
      findMany: async (args: { where: { freeQuantity: { gt: number } } }) => {
        touched.push('offer.findMany');
        return store.filter((o) => (o.freeQuantity as number) > args.where.freeQuantity.gt).map((o) => ({ ...o, product: { name: o.productName } }));
      },
      updateMany: async (args: { where: Row; data: Row }) => {
        touched.push('offer.updateMany');
        const hit = store.find((o) => o.id === args.where.id && o.quantity === args.where.quantity && o.freeQuantity === args.where.freeQuantity);
        if (!hit) return { count: 0 };
        writes.push(args.data);
        Object.assign(hit, args.data);
        return { count: 1 };
      },
    },
    auditLog: { create: async (args: { data: Row }) => (touched.push('auditLog.create'), audits.push(args.data), args.data) },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(db),
  };
  return { db: db as never, audits, writes, touched, store };
}

const offer = (over: Row): Row => ({
  id: 'of-1', companyId: 'c1', name: 'قطعتين + قطعة هدية', quantity: 2, freeQuantity: 1, sellingPrice: 30,
  hidden: true, status: 'ACTIVE', productName: 'منتج أ', isDefault: false, compareAtPrice: 40, discount: 2, deliveryIncluded: true, sortOrder: 4, ...over,
});

describe('a dry run', () => {
  it('lists every offer with a gift — product, offer, old q+f, new q, price, hidden — and writes nothing', async () => {
    const { db, writes, audits, store, touched } = fakeDb([
      offer({ id: 'of-1' }),
      offer({ id: 'of-2', name: 'ثلاث قطع', quantity: 3, freeQuantity: 0 }),
      offer({ id: 'of-3', name: '3 + 2 مجاناً', quantity: 3, freeQuantity: 2, hidden: false, productName: 'منتج ب', sellingPrice: 55 }),
    ]);
    const lines: string[] = [];

    const report = await foldGiftOffers({ db, log: (l) => lines.push(l) }, { apply: false });

    expect(report.applied).toBe(false);
    expect(report.rows.map((r) => [r.product, r.offer, `${r.was.quantity}+${r.was.free}`, r.quantity, r.price, r.hidden])).toEqual([
      ['منتج أ', 'قطعتين + قطعة هدية', '2+1', 3, 30, true],
      ['منتج ب', '3 + 2 مجاناً', '3+2', 5, 55, false],
    ]);
    expect(writes).toEqual([]);
    expect(audits).toEqual([]);
    expect(store.map((o) => [o.quantity, o.freeQuantity])).toEqual([[2, 1], [3, 0], [3, 2]]);
    expect(touched).toEqual(['offer.findMany']);
    // The printed list carries the six columns.
    expect(lines).toContain('منتج أ | قطعتين + قطعة هدية | 2+1 | 3 | 30 | نعم | ACTIVE | ⚠ الاسم ما زال يذكر هدية — تُرك كما كتبه المالك');
  });
});

describe('--apply', () => {
  it('2 + 1 becomes 3 + 0 and ONLY those two columns are written; id, name, price, hidden and the rest are untouched', async () => {
    const { db, writes, store } = fakeDb([offer({})]);

    await foldGiftOffers({ db, log: () => undefined }, { apply: true });

    expect(writes).toEqual([{ quantity: 3, freeQuantity: 0 }]);
    expect(store[0]).toMatchObject({
      id: 'of-1', name: 'قطعتين + قطعة هدية', quantity: 3, freeQuantity: 0, sellingPrice: 30, hidden: true,
      status: 'ACTIVE', compareAtPrice: 40, discount: 2, deliveryIncluded: true, sortOrder: 4, isDefault: false,
    });
  });

  it('is audited, with the numbers before and after', async () => {
    const { db, audits } = fakeDb([offer({})]);

    await foldGiftOffers({ db, log: () => undefined }, { apply: true });

    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ companyId: 'c1', userId: null, action: 'OFFER_GIFT_FOLDED', entity: 'Offer', entityId: 'of-1' });
    expect(JSON.parse(audits[0].previousData as string)).toEqual({ quantity: 2, freeQuantity: 1 });
    expect(JSON.parse(audits[0].newData as string)).toMatchObject({ quantity: 3, freeQuantity: 0 });
  });

  it('is idempotent: the second run finds nothing and writes nothing', async () => {
    const { db, writes, audits } = fakeDb([offer({}), offer({ id: 'of-2', quantity: 3, freeQuantity: 2 })]);
    await foldGiftOffers({ db, log: () => undefined }, { apply: true });
    expect(writes).toHaveLength(2);

    const second = await foldGiftOffers({ db, log: () => undefined }, { apply: true });

    expect(second.rows).toEqual([]);
    expect(writes).toHaveLength(2);
    expect(audits).toHaveLength(2);
  });

  it('a row that moved between the read and the write is skipped, never added to twice', async () => {
    const { db, store, audits } = fakeDb([offer({})]);
    // Another edit lands after the list was read: the write's condition no longer matches.
    const realFind = (db as never as { offer: { findMany: (a: never) => Promise<Row[]> } }).offer.findMany;
    (db as never as { offer: { findMany: (a: never) => Promise<Row[]> } }).offer.findMany = async (a) => {
      const rows = await realFind(a);
      store[0].quantity = 5;
      return rows;
    };

    const report = await foldGiftOffers({ db, log: () => undefined }, { apply: true });

    expect(report.skipped).toEqual(['of-1']);
    expect(store[0]).toMatchObject({ quantity: 5, freeQuantity: 1 });
    expect(audits).toEqual([]);
  });

  it('touches no order, no order item and no stock movement', async () => {
    const { db, touched } = fakeDb([offer({})]);
    await foldGiftOffers({ db, log: () => undefined }, { apply: true });
    expect(touched.every((t) => t.startsWith('offer.') || t === 'auditLog.create')).toBe(true);
  });

  it('never rewrites the name — the owner’s own text', async () => {
    const { db, store } = fakeDb([offer({ name: '2 + 1 مجاناً' })]);
    await foldGiftOffers({ db, log: () => undefined }, { apply: true });
    expect(store[0].name).toBe('2 + 1 مجاناً');
  });
});
