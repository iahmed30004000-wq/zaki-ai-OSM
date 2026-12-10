import { beforeEach, describe, expect, it, vi } from 'vitest';
import { courierAreasIn } from '@/lib/couriers/places';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — «المنطقة» AT THE EDIT DOOR, AND «لازم قبل التأكيد» AT ITS OVERRIDE (card v2, Part 5).
 *
 *   · JO free text is saved, with no reference (`deliveryAreaRef` null); a store list, when it has one, is the only thing accepted;
 *   · SY accepts only Basha's names under the order's governorate, and keeps the list reference;
 *   · an area with no governorate is refused («اختاري المحافظة أول»); a request that moves the governorate clears the old area unless it names one;
 *   · empty/null clears the area and its reference;
 *   · the override confirming an order of a store with a list is refused with the same sentence as the confirmation door, naming everything missing; the area and address the
 *     SAME request sets count; a store with no list is untouched.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext, createNotification, can, store, areaList, country } = vi.hoisted(() => ({
  db: {
    order: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    user: { findFirst: vi.fn(), findUnique: vi.fn() },
    region: { findFirst: vi.fn(), findUnique: vi.fn() },
    country: { findUnique: vi.fn() },
    orderChannel: { findFirst: vi.fn() },
    shippingBatch: { findFirst: vi.fn() },
    orderIssue: { findMany: vi.fn(async () => []) },
    customer: { update: vi.fn(), findUnique: vi.fn(async () => null) },
    orderStatusLog: { create: vi.fn() },
    orderActivity: { create: vi.fn() },
    orderChangeRequest: { findFirst: vi.fn(), updateMany: vi.fn() },
    orderContactAttempt: { count: vi.fn(async () => 1) },
    // 2026-12-07: variant guard reads (flat; nothing for products without variants) — an order of no lines owes nothing.
    orderItem: { findMany: vi.fn(async () => []) },
    product: { findMany: vi.fn(async () => []) },
    $transaction: vi.fn(),
  },
  requireContext: vi.fn(),
  createNotification: vi.fn(),
  can: vi.fn(),
  store: { required: ['AREA', 'ADDRESS'] as string[], explicit: true },
  areaList: { entries: [] as { governorate: string; area: string }[] },
  country: { code: 'JO' },
}));

const ORDER_ID = '11111111-2222-4333-8444-555555555555';
const REGION_ID = '99999999-2222-4333-8444-555555555555';
const OTHER_REGION_ID = '88888888-2222-4333-8444-555555555555';
let ORDER: Record<string, unknown>;

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/notification', () => ({ createNotification: (...a: unknown[]) => createNotification(...a) }));
vi.mock('@/lib/authorization', () => ({
  authorize: () => ({ allowed: true }),
  can: (...a: unknown[]) => can(...a),
  getPermissionScope: () => ({ scope: 'ALL_COMPANY' }),
}));
vi.mock('@/lib/rbac', () => ({
  assertOrderAccess: async () => ({ allowed: true, order: ORDER }),
  orderVisibilityWhere: () => ({}),
}));

import { PATCH } from './route';

vi.mock('@/lib/store-confirm-settings', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readStoreConfirm: async () => ({ required: store.required, explicit: store.explicit }),
  areaListForStore: async () => areaList.entries,
}));



const patch = (body: Record<string, unknown>) =>
  PATCH(
    new Request(`http://localhost/api/orders/${ORDER_ID}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'قرار المالك بعد مراجعة الطلب', ...body }),
    }),
    { params: Promise.resolve({ id: ORDER_ID }) }
  );
const said = async (res: Response) => (await res.json()) as Record<string, unknown>;

const nothingWritten = () => {
  expect(db.order.updateMany).not.toHaveBeenCalled();
  expect(db.order.update).not.toHaveBeenCalled();
  expect(db.orderStatusLog.create).not.toHaveBeenCalled();
};


beforeEach(() => {
  vi.clearAllMocks();
  ORDER = {
    id: ORDER_ID, companyId: 'c1', storeId: 's1', customerId: 'cu1', countryId: 'co1', version: 3, orderNumber: 'JO-1',
    status: 'CONTACTING', confirmationStatus: 'IN_PROGRESS', shippingStatus: 'NOT_READY',
    moderatorId: 'mod-A', lockedById: null, lockExpiresAt: null, shippingCost: 0,
    regionId: REGION_ID, deliveryArea: null, deliveryAreaRef: null, deliveryAddress: 'شارع الجامعة، عمارة 4', claimedById: 'agent-1',
  };
  store.required = ['AREA', 'ADDRESS'];
  store.explicit = true;
  areaList.entries = [];
  country.code = 'JO';
  can.mockImplementation(() => true);
  requireContext.mockResolvedValue({
    user: { id: 'agent-1', name: 'سارة', role: 'CONFIRMATION_AGENT' },
    companyId: 'c1', storeId: 's1',
    country: { minorUnit: 2, currencyCode: 'JOD' },
  });
  db.order.findUnique.mockImplementation(async () => ORDER);
  db.region.findFirst.mockImplementation(async ({ where }: any) => ({ id: where.id, name: where.id === REGION_ID ? 'عمّان' : 'إربد' }));
  db.region.findUnique.mockImplementation(async ({ where }: any) => ({ name: where.id === REGION_ID ? 'عمّان' : 'إربد' }));
  db.country.findUnique.mockImplementation(async () => ({ code: country.code }));
  db.$transaction.mockImplementation(async (fn: never) => (typeof fn === 'function' ? (fn as (tx: unknown) => unknown)(db) : fn));
  db.order.updateMany.mockImplementation(async ({ data }: any) => {
    ORDER = { ...ORDER, ...data };
    return { count: 1 };
  });
  db.order.update.mockImplementation(async ({ data }: any) => {
    ORDER = { ...ORDER, ...data };
    return ORDER;
  });
  createNotification.mockResolvedValue(1);
});

describe('Jordan', () => {
  it('free text is saved with no reference', async () => {
    const res = await patch({ expectedVersion: 3, deliveryArea: '  تلاع العلي ' });
    expect(res.status, JSON.stringify(await said(res.clone()))).toBe(200);
    expect(ORDER.deliveryArea).toBe('تلاع العلي');
    expect(ORDER.deliveryAreaRef).toBeNull();
  });
  it('with the store’s list only a listed area of the order’s governorate is accepted, and it carries its reference', async () => {
    areaList.entries = [{ governorate: 'عمّان', area: 'الجبيهة' }, { governorate: 'إربد', area: 'الحصن' }];
    const refused = await patch({ expectedVersion: 3, deliveryArea: 'الحصن' });
    expect(refused.status).toBe(400);
    expect((await said(refused)).code).toBe('AREA_NOT_IN_LIST');
    nothingWritten();
    const ok = await patch({ expectedVersion: 3, deliveryArea: 'الجبيهة' });
    expect(ok.status, JSON.stringify(await said(ok.clone()))).toBe(200);
    expect(ORDER.deliveryArea).toBe('الجبيهة');
    expect(String(ORDER.deliveryAreaRef)).toMatch(/^store:/);
  });
  it('an area with no governorate is refused', async () => {
    ORDER = { ...ORDER, regionId: null };
    const res = await patch({ expectedVersion: 3, deliveryArea: 'الجبيهة' });
    expect(res.status).toBe(400);
    expect((await said(res)).code).toBe('AREA_NEEDS_GOVERNORATE');
    nothingWritten();
  });
  it('moving the governorate clears the old area; naming a new one in the same request keeps it', async () => {
    ORDER = { ...ORDER, deliveryArea: 'الجبيهة', deliveryAreaRef: 'store:x' };
    expect((await patch({ expectedVersion: 3, regionId: OTHER_REGION_ID })).status).toBe(200);
    expect(ORDER.deliveryArea).toBeNull();
    expect(ORDER.deliveryAreaRef).toBeNull();
    ORDER = { ...ORDER, regionId: REGION_ID, deliveryArea: 'الجبيهة', version: 4 };
    expect((await patch({ expectedVersion: 4, regionId: OTHER_REGION_ID, deliveryArea: 'الحصن' })).status).toBe(200);
    expect(ORDER.deliveryArea).toBe('الحصن');
  });
  it('null or empty clears the area and its reference', async () => {
    ORDER = { ...ORDER, deliveryArea: 'الجبيهة', deliveryAreaRef: 'store:x' };
    expect((await patch({ expectedVersion: 3, deliveryArea: null })).status).toBe(200);
    expect(ORDER.deliveryArea).toBeNull();
    expect(ORDER.deliveryAreaRef).toBeNull();
  });
});

describe('Syria — only Basha’s names', () => {
  beforeEach(() => {
    country.code = 'SY';
    db.region.findFirst.mockImplementation(async ({ where }: any) => ({ id: where.id, name: 'الحسكة' }));
    db.region.findUnique.mockImplementation(async () => ({ name: 'الحسكة' }));
  });
  it('a name the list does not hold ⇒ 400, nothing written', async () => {
    const res = await patch({ expectedVersion: 3, deliveryArea: 'اسم مختلق ما بيوجد عند شركة الشحن' });
    expect(res.status).toBe(400);
    expect((await said(res)).errorAr).toBe('ما في منطقة بهالاسم عند شركة الشحن');
    nothingWritten();
  });
  it('a listed name is saved with its list reference', async () => {
    const one = courierAreasIn('BASHA', 'الحسكة')[0];
    const res = await patch({ expectedVersion: 3, deliveryArea: one.name });
    expect(res.status, JSON.stringify(await said(res.clone()))).toBe(200);
    expect(ORDER.deliveryArea).toBe(one.name);
    expect(ORDER.deliveryAreaRef).toBe(one.ref);
  });
});

describe('the override confirming an order of a store with a list', () => {
  it('missing area and address ⇒ 409 with the same sentence as the confirmation door, nothing written', async () => {
    ORDER = { ...ORDER, deliveryAddress: '' };
    const res = await patch({ expectedVersion: 3, status: 'CONFIRMED' });
    expect(res.status).toBe(409);
    expect(await said(res)).toMatchObject({ code: 'REQUIRED_MISSING', missing: ['AREA', 'ADDRESS'], errorAr: 'ما بينأكد — ناقص: المنطقة، العنوان' });
    nothingWritten();
  });
  it('the area and address the SAME request sets count', async () => {
    ORDER = { ...ORDER, deliveryAddress: '' };
    const res = await patch({ expectedVersion: 3, status: 'CONFIRMED', deliveryArea: 'تلاع العلي', customerAddress: 'شارع الجامعة، عمارة 4' });
    expect(res.status, JSON.stringify(await said(res.clone()))).toBe(200);
    expect(ORDER.confirmationStatus).toBe('CONFIRMED');
  });
  it('a store that never wrote a list is not touched', async () => {
    store.explicit = false;
    store.required = ['CALL', 'GOVERNORATE', 'PIECES'];
    const res = await patch({ expectedVersion: 3, status: 'CONFIRMED' });
    expect(res.status, JSON.stringify(await said(res.clone()))).toBe(200);
  });
});
