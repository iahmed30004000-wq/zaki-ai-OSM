import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * THE PLATFORM OWNER'S IP AND ADDRESS STAY HIS IN THE TRAIL (F-47 round 1, C-4).
 *
 * His sign-in rows are now filed under the company instead of being dropped, and they carry where he signed in from
 * (`ip`) and his address (`email`, in the row's data and on its author). A reader of «سجل التدقيق» who is not the
 * platform owner keeps the row — when, what, that it was him — and loses those two fields. The owner reads them whole,
 * and anybody else's rows are as they were.
 */

const h = vi.hoisted(() => ({
  viewer: { id: 'acc', role: 'ACCOUNTANT', status: 'ACTIVE', companyId: 'c1' } as Record<string, unknown>,
  rows: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/lib/db', () => ({
  db: {
    auditLog: {
      count: vi.fn(async () => h.rows.length),
      findMany: vi.fn(async () => h.rows),
      groupBy: vi.fn(async () => []),
    },
    user: { findMany: vi.fn(async () => []) },
  },
}));
vi.mock('@/lib/auth', () => ({ requireCompanyTenant: async () => ({ user: h.viewer, companyId: 'c1' }) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => h.viewer, can: () => true }));

import { GET } from './route';

const T = new Date('2026-12-17T08:00:00Z');
const OWNER_ROW = {
  id: 'a1', companyId: 'c1', userId: 'root', action: 'USER_LOGGED_IN', entity: 'User', entityId: 'root', createdAt: T,
  previousData: null,
  newData: JSON.stringify({ email: 'owner@example.test', role: 'SUPER_ADMIN', status: 'ACTIVE', ip: '203.0.113.9', factor: 'password', replaced: 0, kind: 'WEB' }),
  user: { id: 'root', name: 'المالك', email: 'owner@example.test', role: 'SUPER_ADMIN' },
};
const STAFF_ROW = {
  id: 'a2', companyId: 'c1', userId: 'u1', action: 'USER_LOGGED_IN', entity: 'User', entityId: 'u1', createdAt: T,
  previousData: null,
  newData: JSON.stringify({ email: 'staff@example.test', ip: '198.51.100.7', factor: 'password' }),
  user: { id: 'u1', name: 'سامر', email: 'staff@example.test', role: 'MODERATOR' },
};

const read = async () => (await (await GET(new Request('http://localhost/api/audit-logs'))).json()).logs as Array<Record<string, any>>;

beforeEach(() => {
  h.rows = [OWNER_ROW, STAFF_ROW];
});

describe("the platform owner's rows in the trail", () => {
  it('NEGATIVE: a reader who is not the platform owner keeps the row and sees no IP and no email on it', async () => {
    h.viewer = { id: 'acc', role: 'ACCOUNTANT', status: 'ACTIVE', companyId: 'c1' };
    const [owner] = await read();
    expect(owner.action).toBe('USER_LOGGED_IN');
    expect(owner.user).toEqual({ id: 'root', name: 'المالك', role: 'SUPER_ADMIN' });
    const data = JSON.parse(owner.newData);
    expect(data).not.toHaveProperty('ip');
    expect(data).not.toHaveProperty('email');
    expect(data).toMatchObject({ factor: 'password', kind: 'WEB' });
    expect(JSON.stringify(owner)).not.toMatch(/203\.0\.113\.9|owner@example\.test/);
  });

  it("anybody else's row is as it was", async () => {
    h.viewer = { id: 'acc', role: 'ACCOUNTANT', status: 'ACTIVE', companyId: 'c1' };
    const [, staff] = await read();
    expect(staff.user.email).toBe('staff@example.test');
    expect(JSON.parse(staff.newData).ip).toBe('198.51.100.7');
  });

  it('the platform owner reads his own rows whole', async () => {
    h.viewer = { id: 'root', role: 'SUPER_ADMIN', status: 'ACTIVE', companyId: null };
    const [owner] = await read();
    expect(owner.user.email).toBe('owner@example.test');
    expect(JSON.parse(owner.newData)).toMatchObject({ ip: '203.0.113.9', email: 'owner@example.test' });
  });
});
