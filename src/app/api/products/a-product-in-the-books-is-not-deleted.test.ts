import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «حذف المنتج» — A PRODUCT THAT ENTERED THE BOOKS IS NOT DELETED (F-22, A-055; D-17 option «أ»).
 *
 * The door counts every trace (`src/lib/product-traces.ts`) inside ONE transaction and deletes the row in that same
 * transaction only when there is none. A trace → 409 with a sentence naming it and «غير نشط» offered; the database's own
 * refusal (P2003, RV1910) → 409 with an Arabic sentence, never a generic error. The image files leave only after the row
 * is gone, through `deleteStoredFile`; a storage failure then is logged, not fatal.
 *
 * Before F-22: a product with no trace kept passing (it still does), but the images were removed BEFORE the delete, a
 * product with batches / add-ons / document lines was deleted with them, and P2003 answered a generic 500.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- an in-memory row; every field is read by name
type Row = Record<string, any>;

const S = vi.hoisted(() => ({
  events: [] as string[],
  inTx: false,
  deletedOutsideTx: false,
  counts: {} as Record<string, number>,
  transferLines: [] as { productId: string; toProductId: string | null }[],
  refuseDelete: false,
  storageFails: false,
  audits: [] as Row[],
}));

vi.mock('@/lib/db', () => {
  const counter = (model: string) => ({ count: async () => S.counts[model] ?? 0 });
  const db: Row = {
    product: {
      findFirst: async () => ({
        id: 'p-1',
        companyId: 'c-1',
        storeId: 's-1',
        name: 'كريم تجريبي',
        sku: 'TEST-1',
        // What the door before F-22 included (`orders: { take: 1 }`), so the cases fail before by their own assertions.
        orders: (S.counts.order ?? 0) > 0 ? [{ id: 'o-1' }] : [],
        images: [
          { id: 'img-1', storageKey: 'companies/c-1/products/p-1/a-main.webp' },
          { id: 'img-2', storageKey: 'companies/c-1/products/p-1/b.webp' },
        ],
      }),
      delete: async ({ where }: Row) => {
        if (!S.inTx) S.deletedOutsideTx = true;
        if (S.refuseDelete) {
          throw Object.assign(new Error('Foreign key constraint violated: `telegram_upsell_products_productId_fkey (index)`'), { code: 'P2003' });
        }
        S.events.push(`delete:${where.id}`);
        return { id: where.id };
      },
    },
    order: counter('order'),
    orderItem: counter('orderItem'),
    orderAddOn: counter('orderAddOn'),
    productionBatch: counter('productionBatch'),
    inventoryMovement: counter('inventoryMovement'),
    variantStockMovement: counter('variantStockMovement'),
    stockTransferLine: {
      // Reads the door's own `where`: a line counts when it names the product as its source OR as its target.
      count: async ({ where }: Row) =>
        S.transferLines.filter((l) => (where.OR as Row[]).some((c) => Object.entries(c).every(([k, v]) => (l as Row)[k] === v))).length,
    },
    stockExitLine: counter('stockExitLine'),
    stockCountLine: counter('stockCountLine'),
    telegramUpsellProduct: counter('telegramUpsellProduct'),
  };
  db.$transaction = async (fn: (t: Row) => unknown) => {
    S.inTx = true;
    try {
      return await fn(db);
    } finally {
      S.inTx = false;
    }
  };
  return { db };
});
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'u-1', name: 'مدير تجريبي', companyId: 'c-1' }, companyId: 'c-1', storeId: 's-1' }),
}));
vi.mock('@/lib/authorization', () => ({ authorize: () => ({ allowed: true }), can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: async (a: Row) => void S.audits.push(a) }));
vi.mock('@/lib/storage', () => ({
  deleteStoredFile: async (key: string) => {
    if (S.storageFails) throw new Error('storage down');
    S.events.push(`file:${key}`);
  },
}));
vi.mock('@/lib/landing-cache', () => ({ refreshLandingPages: async () => undefined }));

const call = async () => {
  const route = await import('@/app/api/products/[id]/route');
  return route.DELETE(new Request('http://x/api/products/p-1', { method: 'DELETE' }), { params: Promise.resolve({ id: 'p-1' }) });
};

beforeEach(() => {
  S.events = [];
  S.inTx = false;
  S.deletedOutsideTx = false;
  S.counts = {};
  S.transferLines = [];
  S.refuseDelete = false;
  S.storageFails = false;
  S.audits = [];
});

describe('«حذف المنتج» — a product that entered the books is not deleted', () => {
  it('a product with no trace is deleted, and its images after it', async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(S.events).toEqual([
      'delete:p-1',
      'file:companies/c-1/products/p-1/a-main.webp',
      'file:companies/c-1/products/p-1/b.webp',
    ]);
    // Counted and deleted in ONE transaction: nothing can slip in between the count and the delete's own read.
    expect(S.deletedOutsideTx).toBe(false);
    expect(S.audits.map((a) => a.action)).toEqual(['PRODUCT_DELETED']);
  });

  const TRACES: [string, string, () => void, string][] = [
    ['a head order', 'HEAD_ORDER', () => void (S.counts.order = 1), 'طلبات هو منتجها الأساسي'],
    ['a line of an order', 'ORDER_LINE', () => void (S.counts.orderItem = 2), 'سطور في طلبات'],
    ['only an add-on of old orders', 'ADD_ON', () => void (S.counts.orderAddOn = 1), 'إضافات على طلبات'],
    ['a batch on the shelf', 'BATCH', () => void (S.counts.productionBatch = 1), 'دفعات مخزون'],
    ['a line of the stock ledger', 'MOVEMENT', () => void (S.counts.inventoryMovement = 3), 'حركات في سجل المخزون'],
    ['a line of its combinations’ ledger', 'VARIANT_MOVEMENT', () => void (S.counts.variantStockMovement = 1), 'حركات في مخزون خياراته'],
    ['a transfer line it is the source of', 'TRANSFER', () => void S.transferLines.push({ productId: 'p-1', toProductId: null }), 'سطور في سندات نقل'],
    ['a transfer line it is the TARGET of', 'TRANSFER', () => void S.transferLines.push({ productId: 'p-other', toProductId: 'p-1' }), 'سطور في سندات نقل'],
    ['an exit line', 'EXIT', () => void (S.counts.stockExitLine = 1), 'سطور في سندات إخراج'],
    ['a stocktake line', 'COUNT', () => void (S.counts.stockCountLine = 1), 'سطور في سندات جرد'],
    ['a Telegram upsell name', 'TELEGRAM_UPSELL', () => void (S.counts.telegramUpsellProduct = 1), 'أسماء بيع إضافي في تيليجرام'],
  ];

  for (const [what, trace, plant, words] of TRACES) {
    it(`a product with ${what} is refused with 409 naming it, and nothing — no row, no image — is removed`, async () => {
      plant();
      const res = await call();
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.code).toBe('PRODUCT_IN_THE_BOOKS');
      expect(body.traces).toEqual([trace]);
      expect(body.inactiveInstead).toBe(true);
      expect(body.error).toContain(words);
      expect(body.error).toContain('«غير نشط»');
      expect(S.events).toEqual([]);
      expect(S.audits).toEqual([]);
    });
  }

  it('several traces are named together, in one sentence', async () => {
    S.counts.productionBatch = 1;
    S.counts.inventoryMovement = 1;
    S.counts.orderAddOn = 1;
    const body = await (await call()).json();
    expect(body.traces).toEqual(['ADD_ON', 'BATCH', 'MOVEMENT']);
    expect(body.error).toBe(
      'لا يمكن حذف هذا المنتج لأنه دخل الدفاتر: له إضافات على طلبات، دفعات مخزون، حركات في سجل المخزون. غيّر حالته إلى «غير نشط» بدلاً من الحذف.',
    );
  });

  it('the database’s own refusal (P2003) answers an Arabic sentence, and no image is touched', async () => {
    S.refuseDelete = true;
    const res = await call();
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe(
      'لا يمكن حذف هذا المنتج: ما زالت سجلات أخرى مرتبطة به، ولم يُحذف شيء ولم تُمسّ صوره. غيّر حالته إلى «غير نشط» بدلاً من الحذف.',
    );
    expect(body.inactiveInstead).toBe(true);
    expect(S.events).toEqual([]);
  });

  it('a storage failure after the row is gone is logged, not fatal', async () => {
    S.storageFails = true;
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await call();
    expect(res.status).toBe(200);
    expect(S.events).toEqual(['delete:p-1']);
    expect(err).toHaveBeenCalled();
    expect(S.audits[0].previousData.imagesRemoved).toBe(0);
    err.mockRestore();
  });
});
