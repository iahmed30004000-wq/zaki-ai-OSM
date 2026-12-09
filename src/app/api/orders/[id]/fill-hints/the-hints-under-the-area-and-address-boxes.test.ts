import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — THE HINTS UNDER «المنطقة» AND «العنوان» (card v2, Part 5). Reads only.
 *
 *   · Jordan, no store list: the areas this store's earlier orders used in the same governorate, after 2 characters, at most 8 rows;
 *   · Jordan with a store list: only its areas for the governorate; a text it does not hold → «ما في منطقة بهالاسم عند شركة الشحن»;
 *   · no governorate → no rows and «اختاري المحافظة أول»; less than 2 characters → nothing;
 *   · the address hint is the latest DELIVERED order of the same phone in the same store, this order excluded; none → null;
 *   · an order she may not read is refused; an unknown kind is a 400.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext, readable, area } = vi.hoisted(() => ({
  db: {
    order: { findFirst: vi.fn(), groupBy: vi.fn() },
    country: { findUnique: vi.fn() },
  },
  requireContext: vi.fn(),
  readable: { value: { allowed: true } as { allowed: boolean; reason?: string } },
  area: { list: [] as { governorate: string; area: string }[] },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/rbac', () => ({
  assertOrderReadable: async () => readable.value,
  ORDER_ACCESS_STATUS: { NOT_FOUND: 404, FORBIDDEN: 403 },
}));
vi.mock('@/lib/order-work-door', () => ({ ORDER_WORK_DOOR: {} }));
vi.mock('@/lib/store-confirm-settings', () => ({ areaListForStore: async () => area.list }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: async () => undefined }));

import { GET } from './route';

const ID = '11111111-2222-4333-8444-555555555555';
const get = (query: string) => GET(new Request(`http://t/api/orders/${ID}/fill-hints?${query}`), { params: Promise.resolve({ id: ID }) });

function order(over: Record<string, unknown> = {}) {
  return { id: ID, storeId: 's-1', countryId: 'c-1', regionId: 'r-1', region: { name: 'عمّان' }, customer: { phone: '+962790000000' }, ...over };
}

beforeEach(() => {
  vi.clearAllMocks();
  readable.value = { allowed: true };
  area.list = [];
  requireContext.mockResolvedValue({ user: { id: 'u-1' }, companyId: 'co-1', storeId: 's-1' });
  db.country.findUnique.mockResolvedValue({ code: 'JO' });
  db.order.groupBy.mockResolvedValue([]);
});

describe('kind=area', () => {
  it('Jordan with no list: earlier areas of the store in the governorate, folded contains, most used first', async () => {
    db.order.findFirst.mockResolvedValue(order());
    db.order.groupBy.mockResolvedValue([{ deliveryArea: 'خلدا' }, { deliveryArea: 'الجبيهة' }, { deliveryArea: 'خلف المسجد' }]);
    const body = await (await get('kind=area&q=خل')).json();
    expect(body.rows.map((r: { name: string }) => r.name)).toEqual(['خلدا', 'خلف المسجد']);
    expect(body.rows.every((r: { ref: unknown }) => r.ref === null)).toBe(true);
    expect(body.notice).toBeNull();
    expect(db.order.groupBy.mock.calls[0][0].where).toMatchObject({ companyId: 'co-1', storeId: 's-1', regionId: 'r-1' });
  });

  it('never more than 8 rows', async () => {
    db.order.findFirst.mockResolvedValue(order());
    db.order.groupBy.mockResolvedValue(Array.from({ length: 20 }, (_, i) => ({ deliveryArea: `منطقة ${i}` })));
    const body = await (await get('kind=area&q=من')).json();
    expect(body.rows).toHaveLength(8);
  });

  it('Jordan with a store list: its areas only, and a miss says so', async () => {
    area.list = [{ governorate: 'عمّان', area: 'خلدا' }, { governorate: 'إربد', area: 'خلدة' }];
    db.order.findFirst.mockResolvedValue(order());
    const hit = await (await get('kind=area&q=خل')).json();
    expect(hit.rows.map((r: { name: string }) => r.name)).toEqual(['خلدا']);
    const miss = await (await get('kind=area&q=زرقا')).json();
    expect(miss.rows).toEqual([]);
    expect(miss.noticeAr).toBe('ما في منطقة بهالاسم عند شركة الشحن');
  });

  it('no governorate: nothing and «اختاري المحافظة أول»; under 2 characters: nothing', async () => {
    db.order.findFirst.mockResolvedValue(order({ regionId: null, region: null }));
    const none = await (await get('kind=area&q=خلدا')).json();
    expect(none.rows).toEqual([]);
    expect(none.noticeAr).toBe('اختاري المحافظة أول');
    db.order.findFirst.mockResolvedValue(order());
    const short = await (await get('kind=area&q=خ')).json();
    expect(short.rows).toEqual([]);
    expect(short.noticeAr).toBeNull();
  });
});

describe('kind=address', () => {
  it('the latest delivered order of the same phone in the same store, this one excluded', async () => {
    db.order.findFirst
      .mockResolvedValueOnce(order())
      .mockResolvedValueOnce({ orderNumber: 'ORD-26-0007', deliveryAddress: ' شارع الاختبار، عمارة 4 ' });
    const body = await (await get('kind=address')).json();
    expect(body.suggestion).toEqual({ orderNumber: 'ORD-26-0007', address: 'شارع الاختبار، عمارة 4' });
    const where = db.order.findFirst.mock.calls[1][0].where;
    expect(where).toMatchObject({ companyId: 'co-1', storeId: 's-1', id: { not: ID }, shippingStatus: 'DELIVERED', customer: { phone: '+962790000000' } });
    expect(db.order.findFirst.mock.calls[1][0].orderBy).toEqual({ createdAt: 'desc' });
  });

  it('none → null', async () => {
    db.order.findFirst.mockResolvedValueOnce(order()).mockResolvedValueOnce(null);
    expect((await (await get('kind=address')).json()).suggestion).toBeNull();
  });
});

describe('the door', () => {
  it('an order she may not read is refused, and an unknown kind is a 400', async () => {
    readable.value = { allowed: false, reason: 'NOT_FOUND' };
    expect((await get('kind=address')).status).toBe(404);
    readable.value = { allowed: true };
    db.order.findFirst.mockResolvedValue(order());
    expect((await get('kind=nothing')).status).toBe(400);
  });
});
