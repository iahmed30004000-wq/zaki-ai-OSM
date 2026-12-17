import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * THE COUNTRIES DOOR SAYS WHO ENTERS EVERY COUNTRY ANYWAY (A-132, F-47 — D-43 «أ»).
 *
 * `GET /api/users/:id/geo-access` adds `entersEveryCountry`, read from the EMPLOYEE's own effective keys (the same
 * `computeEffectiveGrants` the session uses): true for whoever holds «إدارة البلدان والمتاجر» (`geo.manage`) — by
 * role or by a personal exception — and for the platform owner; false for everybody else, a personal «منع» included.
 * The countries and stores in the answer are what they were.
 */

const h = vi.hoisted(() => ({
  db: {
    user: { findFirst: vi.fn() },
    userCountryAccess: { findMany: vi.fn() },
    userStoreAccess: { findMany: vi.fn() },
  },
  effective: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/auth', () => ({ requireCompanyTenant: async () => ({ user: { id: 'u-admin', role: 'COMPANY_ADMIN', status: 'ACTIVE', companyId: 'c1' }, companyId: 'c1' }) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined, can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/permissions-core', () => ({ computeEffectiveGrants: (...a: unknown[]) => h.effective(...a) }));

import { GET } from './route';

const ask = async () => {
  const res = await GET(new Request('http://localhost/x'), { params: Promise.resolve({ id: 'u7' }) });
  return { status: res.status, body: await res.json() };
};

beforeEach(() => {
  vi.clearAllMocks();
  h.db.user.findFirst.mockResolvedValue({ id: 'u7', role: 'MANAGER', roleId: 'r-mgr' });
  h.db.userCountryAccess.findMany.mockResolvedValue([{ countryId: 'jo' }]);
  h.db.userStoreAccess.findMany.mockResolvedValue([]);
});

describe('GET /api/users/:id/geo-access', () => {
  it('a manager whose role holds geo.manage: entersEveryCountry, read from HER keys, and her rows as they are', async () => {
    h.effective.mockResolvedValue({ fullAccess: false, grants: { 'geo.manage': { scope: 'ALL_COMPANY', scopeIds: null } } });
    const { status, body } = await ask();
    expect(status).toBe(200);
    expect(body).toEqual({ countryIds: ['jo'], storeIds: [], entersEveryCountry: true });
    expect(h.effective).toHaveBeenCalledWith({ id: 'u7', role: 'MANAGER', roleId: 'r-mgr' });
  });

  it('the platform owner (full access): entersEveryCountry', async () => {
    h.effective.mockResolvedValue({ fullAccess: true, grants: {} });
    expect((await ask()).body.entersEveryCountry).toBe(true);
  });

  it('NEGATIVE: an accountant without the key — false, and the card stays open', async () => {
    h.effective.mockResolvedValue({ fullAccess: false, grants: { 'orders.view': { scope: 'ALL_COMPANY', scopeIds: null } } });
    expect((await ask()).body.entersEveryCountry).toBe(false);
  });

  it('a person the door may not look at is still 404, and nobody\'s keys are read', async () => {
    h.db.user.findFirst.mockResolvedValue(null);
    expect((await ask()).status).toBe(404);
    expect(h.effective).not.toHaveBeenCalled();
  });
});
