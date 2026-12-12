import { describe, expect, it, vi } from 'vitest';

/**
 * The door asks the REAL `hasFullAccess` (not a stand-in): a signed-in user whose grants are not «full access» (a manager, an inactive owner) gets 403 and nothing is read or written (S26c-5).
 */
const h = vi.hoisted(() => ({ user: {} as Record<string, unknown>, touched: 0 }));
vi.mock('@/lib/auth', () => ({ requireCompanyTenant: async () => ({ user: h.user, companyId: 'c1' }) }));
vi.mock('@/lib/audit', () => ({ logAudit: () => { h.touched++; } }));
vi.mock('@/lib/db', () => ({ db: new Proxy({}, { get: () => { h.touched++; throw new Error('the database must not be touched'); } }) }));
vi.mock('@/lib/system-settings', () => ({ updateSystemSetting: async () => { h.touched++; } }));

import { GET, PUT } from './route';

const put = () => new Request('https://x.test/api/settings/erp-link', { method: 'PUT', body: JSON.stringify({ kind: 'link', on: true }) });

describe('the real owner check', () => {
  it.each([
    ['grants without full access', { id: 'u', status: 'ACTIVE', effectiveGrants: { fullAccess: false } }],
    ['an owner who is not active', { id: 'u', status: 'SUSPENDED', effectiveGrants: { fullAccess: true } }],
  ])('%s → 403 on both verbs, nothing touched', async (_n, user) => {
    h.user = user;
    expect((await GET()).status).toBe(403);
    expect((await PUT(put())).status).toBe(403);
    expect(h.touched).toBe(0);
  });
});
