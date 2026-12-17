import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «موظف جديد» AND «تغيير الدور» OPEN WITH THEIR OWN KEYS (A-128, F-47 — D-41 «أ»).
 *
 * A custom role with «إنشاء مستخدمين» (`users.create`) or «تعديل المستخدمين» (`users.edit`) and without «عرض الأدوار
 * والصلاحيات» (`roles.view`) got a 403 from the roles door, an empty picker and a dead button. The door now answers
 * such a reader with a SHORT list: each role's id and name, and nothing else — no keys, no permission rows, no counts.
 * `roles.view` gets exactly what it got; holding none of the three is the same 403 as before.
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => ({
  db: {
    role: { findMany: vi.fn() },
    user: { groupBy: vi.fn() },
  },
  keys: [] as string[],
  actor: { id: 'u1', name: 'الموارد البشرية', role: 'CUSTOM', companyId: 'c1', status: 'ACTIVE' },
}));

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/auth', async (orig) => ({
  ...(await orig<typeof import('@/lib/auth')>()),
  requireAuth: async () => h.actor,
}));
vi.mock('@/lib/authorization', () => ({
  can: (_u: unknown, key: string) => h.keys.includes(key),
  requirePermission: async (key: string) => {
    if (!h.keys.includes(key)) throw new Error(`Forbidden: missing required permission ${key}`);
    return h.actor;
  },
  getPermissionScope: () => ({ scope: 'ALL_COMPANY' }),
}));

import { GET } from './route';

const T = new Date('2026-12-01T00:00:00Z');
const FULL_ROWS = [
  { id: 't1', companyId: null, name: 'MANAGER', isSystem: true, createdAt: T, updatedAt: T, permissions: [{ permission: 'orders.view', scope: 'ALL_COMPANY', scopeIds: null }] },
  { id: 'r1', companyId: 'c1', name: 'مسؤول المخزن', isSystem: false, createdAt: T, updatedAt: T, permissions: [] },
];

beforeEach(() => {
  vi.clearAllMocks();
  h.keys = [];
  // The stand-in answers what it is asked: a `select` gets only the selected fields.
  h.db.role.findMany.mockImplementation(async (args: { select?: Record<string, boolean> }) =>
    args.select
      ? FULL_ROWS.map((r) => Object.fromEntries(Object.keys(args.select!).map((k) => [k, (r as Record<string, unknown>)[k]])))
      : FULL_ROWS
  );
  h.db.user.groupBy.mockResolvedValue([{ roleId: 't1', _count: { _all: 2 } }]);
});

describe('the roles door', () => {
  for (const key of ['users.create', 'users.edit']) {
    it(`${key} without roles.view: the short list — id and name only, nothing else`, async () => {
      h.keys = ['users.view', key];
      const res = await GET();
      const body = await res.json();
      expect(res.status, JSON.stringify(body)).toBe(200);
      expect(body.short).toBe(true);
      expect(body.roles).toEqual([
        { id: 't1', name: 'MANAGER' },
        { id: 'r1', name: 'مسؤول المخزن' },
      ]);
      for (const r of body.roles) expect(Object.keys(r).sort()).toEqual(['id', 'name']);
      // The database is asked for the two fields alone, and the counts are never read.
      expect(h.db.role.findMany).toHaveBeenCalledWith(expect.objectContaining({ select: { id: true, name: true } }));
      expect(h.db.user.groupBy).not.toHaveBeenCalled();
    });
  }

  it('roles.view: the full rows, exactly as before', async () => {
    h.keys = ['roles.view'];
    const body = await (await GET()).json();
    expect(body.short).toBeUndefined();
    expect(body.roles[0]).toMatchObject({ id: 't1', name: 'MANAGER', isSystem: true, usersCount: 2, permissionsCount: 1 });
    expect(body.roles[0].permissions).toEqual([{ permission: 'orders.view', scope: 'ALL_COMPANY', scopeIds: null }]);
  });

  it('NEGATIVE: none of the three keys — the same 403, naming roles.view, and nothing is read', async () => {
    h.keys = ['users.view'];
    const res = await GET();
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body.errorAr).toMatch(/لا تملك صلاحية/);
    expect(h.db.role.findMany).not.toHaveBeenCalled();
  });
});
