import { beforeEach, describe, expect, it, vi } from 'vitest';
/**
 * THE DOOR OF «التسليم والمرتجع التلقائي» (`/api/settings/auto-delivery`) — with item ب's «يضل يسأل» switch and its days.
 *
 * `settings.manage` turns anything; a mode other than OFF needs `ops.deliver` too; «يضل يسأل» writes no status, so it needs nothing more;
 * the days are the company's, so only somebody who sees every store changes them; the courier must be this store's; every change is
 * in the audit log with what it was before.
 */
const { db, requireContext, requirePermission, logAudit, stored } = vi.hoisted(() => ({
  db: { deliveryProvider: { findFirst: vi.fn() }, company: { findUnique: vi.fn() } },
  requireContext: vi.fn(),
  requirePermission: vi.fn(),
  logAudit: vi.fn(),
  stored: { value: undefined as unknown },
}));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/company-settings', () => ({
  updateCompanySettings: async (_c: string, _k: string, change: (cur: unknown) => unknown) => {
    stored.value = change(stored.value);
    return stored.value;
  },
}));

import { GET, PUT } from './route';
import { forgetAutoDelivery } from '@/lib/auto-delivery';

const P1 = '11111111-1111-4111-8111-111111111111';
const put = (body: unknown) => PUT(new Request('http://x/api/settings/auto-delivery', { method: 'PUT', body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  forgetAutoDelivery();
  stored.value = undefined;
  requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1', seesAllStores: true });
  requirePermission.mockResolvedValue({});
  db.deliveryProvider.findFirst.mockResolvedValue({ id: P1 });
  db.company.findUnique.mockImplementation(async () => ({ settings: JSON.stringify({ autoDelivery: stored.value }) }));
});

describe('«يضل يسأل» (item ب)', () => {
  it('ships OFF with 30 days', async () => {
    const r = await (await GET(new Request(`http://x/api/settings/auto-delivery?providerId=${P1}`))).json();
    expect(r.auto).toMatchObject({ keepAsking: false, keepAskingDays: 30, mode: 'OFF' });
  });

  it('turns on for this courier in this store with settings.manage alone, and is audited with what it was', async () => {
    const res = await put({ providerId: P1, keepAsking: true });
    expect(res.status).toBe(200);
    expect((await res.json()).auto).toMatchObject({ keepAsking: true, mode: 'OFF' });
    expect(requirePermission.mock.calls.map((c) => c[0])).toEqual(['settings.manage']);
    expect(stored.value).toMatchObject({ keepAsking: { [`${P1}:s1`]: true } });
    const audit = logAudit.mock.calls[0][0] as { action: string; previousData: { keepAsking: boolean }; newData: { keepAsking: boolean } };
    expect(audit.action).toBe('AUTO_DELIVERY_CHANGED');
    expect(audit.previousData.keepAsking).toBe(false);
    expect(audit.newData.keepAsking).toBe(true);
    // And off again — nothing else changed.
    await put({ providerId: P1, keepAsking: false });
    expect(stored.value).toMatchObject({ keepAsking: {} });
  });

  it('needs the courier, and the courier must be this store\'s', async () => {
    expect((await put({ keepAsking: true })).status).toBe(400);
    db.deliveryProvider.findFirst.mockResolvedValue(null);
    expect((await put({ providerId: P1, keepAsking: true })).status).toBe(404);
    expect(stored.value).toBeUndefined();
  });

  it('the days are the company\'s: only somebody who sees every store, within 1–180', async () => {
    expect((await put({ keepAskingDays: 45 })).status).toBe(200);
    expect(stored.value).toMatchObject({ keepAskingDays: 45 });
    expect((await put({ keepAskingDays: 0 })).status).toBe(400);
    expect((await put({ keepAskingDays: 181 })).status).toBe(400);
    requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1', seesAllStores: false });
    expect((await put({ keepAskingDays: 60 })).status).toBe(403);
    expect(stored.value).toMatchObject({ keepAskingDays: 45 });
  });

  it('a mode other than OFF still needs «تسجيل نتيجة التسليم» too', async () => {
    await put({ providerId: P1, mode: 'TRIAL' });
    expect(requirePermission.mock.calls.map((c) => c[0])).toEqual(['settings.manage', 'ops.deliver']);
  });
});
