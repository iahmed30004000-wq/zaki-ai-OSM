import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «موظف جديد» FROM THE PLATFORM ACCOUNT WHEN THE PLATFORM HOLDS TWO COMPANIES (A-127, F-47).
 *
 * The super admin has no company, so the door resolves «the one company» — and with two, `resolveSingleCompanyId`
 * throws, which the door used to hand on as a 500 «حدث خطأ داخلي». It is now a sentence that says why and what to do.
 * The REAL `resolveSingleCompanyId` runs over a stood-in company table.
 */

const h = vi.hoisted(() => ({
  db: {
    user: { findUnique: vi.fn(), create: vi.fn() },
    role: { findUnique: vi.fn() },
    company: { findMany: vi.fn() },
    $transaction: vi.fn(),
  },
  actor: { id: 'root', name: 'المالك', role: 'SUPER_ADMIN', companyId: null as string | null, status: 'ACTIVE' },
}));

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async () => h.actor,
  can: () => true,
}));
vi.mock('@/lib/auth', async (orig) => ({
  ...(await orig<typeof import('@/lib/auth')>()),
  hashPassword: async () => 'hashed',
}));
vi.mock('@/lib/user-permissions', () => ({ canConferRole: async () => ({ ok: true }), roleRefOf: async (u: { role: string }) => ({ id: null, name: u.role }) }));
vi.mock('@/lib/geo-access', () => ({ geoAccessError: async () => null, replaceGeoAccess: vi.fn() }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));

import { POST } from './route';

const post = () =>
  POST(
    new Request('http://localhost/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'موظف جديد', email: 'staff@example.com', password: 'Passw0rdOk', role: 'MODERATOR' }),
    })
  );

beforeEach(() => {
  vi.clearAllMocks();
  h.actor.companyId = null;
  h.db.user.findUnique.mockResolvedValue(null);
  h.db.user.create.mockResolvedValue({ id: 'u-new', name: 'موظف جديد', email: 'staff@example.com', role: 'MODERATOR', status: 'ACTIVE' });
  h.db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(h.db));
});

describe('the platform account and the company it would create in', () => {
  it('two companies: a 409 with a sentence that says why — not a 500, and nothing is created', async () => {
    h.db.company.findMany.mockResolvedValue([{ id: 'c1' }, { id: 'c2' }]);
    const res = await post();
    const body = await res.json();
    expect(res.status, JSON.stringify(body)).toBe(409);
    expect(body.code).toBe('COMPANY_AMBIGUOUS');
    expect(body.error).toMatch(/أكثر من شركة/);
    expect(body.errorAr).toBe(body.error);
    expect(h.db.user.create).not.toHaveBeenCalled();
  });

  it('no company at all: a 409 that says so', async () => {
    h.db.company.findMany.mockResolvedValue([]);
    const res = await post();
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('NO_COMPANY');
  });

  it('one company: created there, as before', async () => {
    h.db.company.findMany.mockResolvedValue([{ id: 'c1' }]);
    const res = await post();
    expect(res.status).toBe(200);
    expect(h.db.user.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ companyId: 'c1' }) }));
  });
});
