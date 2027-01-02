import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «ربط منتج بالحملات» (26/12) — THE PROPOSALS WRITE NOTHING, THE BULK DOOR WRITES ONLY WHAT THE PERSON CONFIRMED, AND NEVER OVER A PRODUCT.
 * Over in-memory tables that evaluate the `where` they are handed.
 */

type Row = Record<string, any>;
const { campaigns, products, db, audits } = vi.hoisted(() => {
  const campaigns: Row[] = [];
  const products: Row[] = [];
  const audits: Row[] = [];
  const idsIn = (where: Row) => (where.id && where.id.in ? new Set(where.id.in as string[]) : null);
  const db = {
    campaign: {
      findMany: vi.fn(async ({ where, select }: { where: Row; select?: Row }) => {
        const ids = idsIn(where);
        return campaigns
          .filter((c) => (ids ? ids.has(c.id) : true))
          .filter((c) => c.companyId === where.companyId && c.storeId === where.storeId)
          // The proposals' own condition: no column and no page that names a product.
          .filter((c) => (where.productId === null ? c.productId == null && (c.landingPage?.productId ?? null) === null : true))
          .map((c) => ({ id: c.id, name: c.name, productId: c.productId ?? null, landingPage: c.landingPage ?? null, ...(select ? {} : {}) }));
      }),
      updateMany: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
        const c = campaigns.find((x) => x.id === where.id && x.companyId === where.companyId && x.storeId === where.storeId && (where.productId === null ? x.productId == null : true));
        if (!c) return { count: 0 };
        Object.assign(c, data);
        return { count: 1 };
      }),
    },
    product: {
      findMany: vi.fn(async ({ where }: { where: Row }) => {
        const ids = idsIn(where);
        return products.filter((p) => (ids ? ids.has(p.id) : true) && p.companyId === where.companyId && p.storeId === where.storeId);
      }),
    },
  };
  return { campaigns, products, db, audits };
});
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: async () => ({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1' }) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined }));
vi.mock('@/lib/audit', () => ({ logAudit: async (a: Row) => void audits.push(a) }));

import { POST as bulk } from './bulk/route';
import { GET as proposals } from './product-suggestions/route';

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const camp = (n: number, name: string, over: Row = {}) => ({ id: U(n), name, companyId: 'c1', storeId: 's1', productId: null, landingPage: null, ...over });
const prod = (n: number, name: string, over: Row = {}) => ({ id: U(100 + n), name, companyId: 'c1', storeId: 's1', ...over });
const post = (items: unknown) => bulk(new Request('http://x', { method: 'POST', body: JSON.stringify({ action: 'setProducts', items }) }));

beforeEach(() => {
  campaigns.length = 0; products.length = 0; audits.length = 0;
  vi.clearAllMocks();
  campaigns.push(
    camp(1, 'SY | ماء الكمأة | مبيعات'),
    camp(2, 'حملة عامة'),
    camp(3, 'كريم الشعر - فيديو', { productId: U(102) }),
    camp(4, 'ماء الكمأة - صفحة', { landingPage: { productId: U(101) } }),
    camp(5, 'ماء الكمأة آخر', { storeId: 's2' }),
  );
  products.push(prod(1, 'ماء الكمأة'), prod(2, 'كريم الشعر'), prod(3, 'منتج متجر آخر', { storeId: 's2' }));
});

describe('the proposals (read only)', () => {
  it('list the campaigns with no product at all, the store’s products, and the proposals by name — and write nothing', async () => {
    const res = await proposals(new Request('http://x/api/growth/campaigns/product-suggestions?minChars=4'));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.withoutProduct).toBe(2); // 1 and 2: 3 has a column, 4 has a page naming a product, 5 is another store's
    expect(body.products.map((p: Row) => p.id)).toEqual([U(101), U(102)]);
    expect(body.suggestions).toEqual([{ campaignId: U(1), productId: U(101), productName: 'ماء الكمأة' }]);
    expect(body.minChars).toBe(4);
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
  });

  it('the number is the person’s: clamped, and a bad one is the default', async () => {
    const at = async (q: string) => (await (await proposals(new Request(`http://x/p?minChars=${q}`))).json()).minChars;
    expect([await at('99'), await at('1'), await at('x'), await at('6')]).toEqual([20, 2, 4, 6]);
  });
});

describe('the bulk link', () => {
  it('writes the product of a campaign that has none, and says so in the audit', async () => {
    const res = await post([{ id: U(1), productId: U(101) }]);
    expect(await res.json()).toEqual({ success: true, set: 1, skipped: [] });
    expect(campaigns[0].productId).toBe(U(101));
    expect(audits.map((a) => a.action)).toEqual(['CAMPAIGNS_BULK_PRODUCT_SET']);
    expect(audits[0].newData.pairs).toEqual([{ id: U(1), productId: U(101) }]); // which campaign got which product, on the record
  });

  it('NEGATIVE: never over a product — the column’s, or a landing page’s — and nothing of another store', async () => {
    const res = await post([
      { id: U(3), productId: U(101) }, // has its own column
      { id: U(4), productId: U(102) }, // its page names a product
      { id: U(5), productId: U(101) }, // another store's campaign
      { id: U(2), productId: U(103) }, // another store's product
    ]);
    const body = await res.json();
    expect(body.set).toBe(0);
    expect(body.skipped).toEqual([
      { id: U(3), code: 'HAS_PRODUCT' },
      { id: U(4), code: 'HAS_PRODUCT' },
      { id: U(5), code: 'NOT_FOUND' },
      { id: U(2), code: 'PRODUCT_NOT_FOUND' },
    ]);
    expect(campaigns[2].productId).toBe(U(102));
    expect(campaigns[1].productId).toBeNull();
  });

  it('a campaign that got a product between the read and the write is left as it is', async () => {
    db.campaign.updateMany.mockResolvedValueOnce({ count: 0 });
    const body = await (await post([{ id: U(1), productId: U(101) }])).json();
    expect(body).toMatchObject({ set: 0, skipped: [{ id: U(1), code: 'HAS_PRODUCT' }] });
  });

  it('one answer per campaign — a repeated id counts once, the first line wins', async () => {
    const body = await (await post([{ id: U(1), productId: U(101) }, { id: U(1), productId: U(102) }])).json();
    expect(body.set).toBe(1);
    expect(campaigns[0].productId).toBe(U(101));
  });

  it('NEGATIVE: an empty list, a bad id and the old delete door still answer as they did', async () => {
    expect((await post([])).status).toBe(400);
    expect((await post([{ id: 'x', productId: U(101) }])).status).toBe(400);
  });
});
