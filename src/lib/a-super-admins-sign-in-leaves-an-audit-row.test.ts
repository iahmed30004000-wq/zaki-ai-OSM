import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { stripComments } from './guard-source';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * A SIGN-IN IS ALWAYS IN THE TRAIL (A-127, F-47 — D-40 «أ», no migration).
 *
 * The platform's super admin has no company, and the doors wrote his rows under the literal 'platform' — a company
 * that does not exist. `audit_logs.companyId` is a foreign key, so every one of his sign-ins, sign-outs, two-factor
 * and passkey rows failed and was dropped, silently. `logAudit` now files a row with no company under the company he
 * stands in — the `tenantOf` rule: the first company — and the doors pass his `companyId` as it is.
 *
 * The sign-in, the audit writer and the token are the REAL ones; only the database, the request and the attendance
 * mark are stood in for. The database refuses a company id it does not hold, as the foreign key does.
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => {
  const companies = [{ id: 'c-first' }, { id: 'c-second' }];
  const rows: Array<Record<string, unknown>> = [];
  const db = {
    company: { findFirst: vi.fn(async () => (companies.length ? { id: companies[0].id } : null)) },
    auditLog: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        // audit_logs_companyId_fkey
        if (!companies.some((c) => c.id === data.companyId)) {
          throw new Error('Foreign key constraint violated: audit_logs_companyId_fkey');
        }
        rows.push(data);
        return data;
      }),
    },
    user: {
      findUnique: vi.fn(async () => null),
      update: vi.fn(async () => ({ tokenVersion: 1 })),
    },
    userSession: {
      create: vi.fn(async () => ({ id: 's1' })),
      findMany: vi.fn(async () => []),
      updateMany: vi.fn(async () => ({ count: 0 })),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  return { db, rows, companies };
});

vi.mock('./db', () => ({ db: h.db }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => ({ get: () => null }),
}));
vi.mock('./attendance', () => ({ markLogin: vi.fn() }));

import { issueSession } from './sign-in';
import { logAudit } from './audit';

const ROOT = process.cwd();
const superAdmin = {
  id: 'root',
  email: 'owner@example.test',
  name: 'المالك',
  role: 'SUPER_ADMIN',
  status: 'ACTIVE',
  companyId: null,
  commissionRate: null,
};

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.clearAllMocks();
  h.rows.length = 0;
  h.companies.splice(0, h.companies.length, { id: 'c-first' }, { id: 'c-second' });
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  errors.mockRestore();
});

describe('the super admin is in the trail', () => {
  it("a super admin's sign-in leaves an audit row, under a company that exists", async () => {
    await issueSession({ user: superAdmin, remember: false, ip: '127.0.0.1', factor: 'password' });
    const signIn = h.rows.find((r) => r.action === 'USER_LOGGED_IN');
    expect(signIn, `لا سطر دخول للمدير العام — ${JSON.stringify(errors.mock.calls)}`).toBeTruthy();
    expect(signIn!.companyId).toBe('c-first');
    expect(signIn!.userId).toBe('root');
    expect(h.db.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ companyId: 'c-first' }) }));
    expect(errors).not.toHaveBeenCalled();
  });

  it('an account of a company is filed under its own company — the company table is not even asked', async () => {
    await logAudit({ companyId: 'c-second', userId: 'u1', action: 'USER_LOGGED_OUT', entity: 'User', entityId: 'u1' });
    expect(h.rows.map((r) => r.companyId)).toEqual(['c-second']);
    expect(h.db.company.findFirst).not.toHaveBeenCalled();
  });

  it('with no company on the platform at all, nothing is written and the server log says why — never silent', async () => {
    h.companies.length = 0;
    await logAudit({ companyId: null, userId: 'root', action: 'USER_LOGGED_IN', entity: 'User', entityId: 'root' });
    expect(h.db.auditLog.create).not.toHaveBeenCalled();
    expect(String(errors.mock.calls[0]?.[0])).toMatch(/Failed to write audit log: no company/);
  });
});

describe('no audit write names the literal company «platform»', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) return files(p);
      return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
    });

  it('across every route and library of src/', () => {
    const offenders: string[] = [];
    for (const file of files(join(ROOT, 'src'))) {
      const src = stripComments(readFileSync(file, 'utf8'));
      src.split('\n').forEach((line, i) => {
        if (/companyId\b[^\n]*['"]platform['"]/.test(line)) offenders.push(`${relative(ROOT, file).split(sep).join('/')}:${i + 1}`);
      });
    }
    expect(offenders, 'شركة باسم «platform» ما إلها صف — السطر بيفشل بصمت').toEqual([]);
  });
});
