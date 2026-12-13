import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-48 / A-067 — «رموز الأصالة» and «باركود المنتجات» are read by pages and searched on the server. A company with 501 codes (or products) can reach, see and delete the 501st;
 * the header counts what exists (`count`), not what came; the name of a code's product comes with the code.
 */
const { db, requireContext, requirePermission } = vi.hoisted(() => ({
  db: {
    authenticityCode: { findMany: vi.fn(), count: vi.fn() },
    store: { findMany: vi.fn() },
    product: { findMany: vi.fn(), count: vi.fn(), findFirst: vi.fn() },
    productVerifyPage: { findMany: vi.fn() },
  },
  requireContext: vi.fn(),
  requirePermission: vi.fn(),
}));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/product-verify', () => ({ designData: vi.fn(), designSchema: { safeParse: vi.fn() }, freeSlugFor: vi.fn(), newPublicId: vi.fn(), SLUG_TAKEN: 'x', slugTaken: vi.fn() }));

import { GET as getCodes } from './authenticity-codes/route';
import { GET as getPages } from './product-verify-pages/route';

const req = (path: string, qs = '') => new Request(`http://x/api/settings/${path}${qs}`);

beforeEach(() => {
  vi.resetAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'co-1' });
  requirePermission.mockResolvedValue(undefined);
  db.authenticityCode.findMany.mockResolvedValue([]);
  db.authenticityCode.count.mockResolvedValue(0);
  db.store.findMany.mockResolvedValue([]);
  db.product.findMany.mockResolvedValue([]);
  db.product.count.mockResolvedValue(0);
  db.productVerifyPage.findMany.mockResolvedValue([]);
});

describe('«رموز الأصالة»', () => {
  it('the 501st code is found by the search: `?q=` is matched on the server against the code and the note', async () => {
    await getCodes(req('authenticity-codes', '?q=AB-501'));
    const where = db.authenticityCode.findMany.mock.calls[0][0].where;
    expect(where.companyId).toBe('co-1');
    expect(where.OR).toEqual([{ code: { contains: 'AB-501', mode: 'insensitive' } }, { note: { contains: 'AB-501', mode: 'insensitive' } }]);
    expect(db.authenticityCode.count).toHaveBeenCalledWith({ where });
  });

  it('pages: page 2 skips the first page; the header total is the COUNT, and «more» is said while rows remain', async () => {
    db.authenticityCode.findMany.mockResolvedValue(Array.from({ length: 100 }, (_, i) => ({ id: `c${i}`, code: `X${i}`, productId: null })));
    db.authenticityCode.count.mockResolvedValue(501);
    const body = await (await getCodes(req('authenticity-codes', '?page=2'))).json();
    const args = db.authenticityCode.findMany.mock.calls[0][0];
    expect(args.skip).toBe(100);
    expect(args.take).toBe(100);
    expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
    expect(body.total).toBe(501);
    expect(body.hasMore).toBe(true);
    db.authenticityCode.findMany.mockResolvedValue([{ id: 'last', code: 'L', productId: null }]);
    expect((await (await getCodes(req('authenticity-codes', '?page=6'))).json()).hasMore).toBe(false);
  });

  it('a tagged code carries its product\'s NAME (a product past the picker\'s first 500 is not «deleted»)', async () => {
    db.authenticityCode.findMany.mockResolvedValue([{ id: 'c1', code: 'A', productId: 'p-9' }, { id: 'c2', code: 'B', productId: 'gone' }, { id: 'c3', code: 'C', productId: null }]);
    db.product.findMany.mockImplementation(async ({ where }: { where: { id?: { in: string[] } } }) => (where.id ? [{ id: 'p-9', name: 'منتج 501' }] : []));
    const { codes } = await (await getCodes(req('authenticity-codes'))).json();
    expect(codes.map((c: { productName: string | null }) => c.productName)).toEqual(['منتج 501', null, null]);
    expect(db.product.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { companyId: 'co-1', id: { in: ['p-9', 'gone'] } } }));
  });
});

describe('«باركود المنتجات»', () => {
  it('the last product alphabetically is found: `?q=` matches the name, the English name and the SKU on the server', async () => {
    await getPages(req('product-verify-pages', '?q=zeta'));
    const where = db.product.findMany.mock.calls[0][0].where;
    expect(where).toEqual({
      companyId: 'co-1',
      OR: [{ name: { contains: 'zeta', mode: 'insensitive' } }, { nameEn: { contains: 'zeta', mode: 'insensitive' } }, { sku: { contains: 'zeta', mode: 'insensitive' } }],
    });
  });

  it('pages with a stable order, counts what matches, and says when more remain', async () => {
    db.product.findMany.mockResolvedValue(Array.from({ length: 100 }, (_, i) => ({ id: `p${i}`, name: `n${i}` })));
    db.product.count.mockResolvedValue(501);
    const body = await (await getPages(req('product-verify-pages', '?page=3'))).json();
    const args = db.product.findMany.mock.calls[0][0];
    expect(args.skip).toBe(200);
    expect(args.orderBy).toEqual([{ name: 'asc' }, { id: 'asc' }]);
    expect(body.total).toBe(501);
    expect(body.hasMore).toBe(true);
  });

  it('without a search the first page asks exactly the company\'s products (the old where)', async () => {
    await getPages(req('product-verify-pages'));
    expect(db.product.findMany.mock.calls[0][0].where).toEqual({ companyId: 'co-1' });
  });
});

describe('what the review of the diff found', () => {
  it('`?productId=` lists the codes tagged to ONE product (the product\'s editor must not depend on which page they fall in)', async () => {
    await getCodes(req('authenticity-codes', '?productId=p-7&limit=300'));
    const args = db.authenticityCode.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ companyId: 'co-1', productId: 'p-7' });
    expect(args.take).toBe(300);
  });

  it('the first page carries the stores and the picker; the next pages do not re-read them', async () => {
    await getCodes(req('authenticity-codes', '?page=2'));
    expect(db.store.findMany).not.toHaveBeenCalled();
    expect(db.product.findMany).not.toHaveBeenCalled();
    await getCodes(req('authenticity-codes'));
    expect(db.store.findMany).toHaveBeenCalledTimes(1);
  });

  it('the designs (`pages`) are read on the first page only', async () => {
    await getPages(req('product-verify-pages', '?page=2'));
    expect(db.productVerifyPage.findMany).not.toHaveBeenCalled();
    await getPages(req('product-verify-pages'));
    expect(db.productVerifyPage.findMany).toHaveBeenCalledTimes(1);
  });

  it('a deep offset is clamped (a hundred thousand rows at most)', async () => {
    await getCodes(req('authenticity-codes', '?page=900000&limit=300'));
    expect(db.authenticityCode.findMany.mock.calls[0][0].skip).toBe(100_000);
  });

  it('the editor asks for its product\'s codes through the filter', () => {
    const src = readFileSync('src/components/settings/ProductVerifyEditor.tsx', 'utf8');
    expect(src).toContain('authenticity-codes?productId=${encodeURIComponent(product.id)}&limit=300');
  });
});
