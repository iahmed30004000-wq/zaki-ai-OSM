import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE CONFIRMATION CENTRE'S THREE BOXES (30/11) — NOBODY LOSES A DOOR, AND ONLY THE SUPERVISOR GAINS ONE.
 *
 * confirmation.rules_view ← settings.view · confirmation.rules_edit and confirmation.mode_switch ← settings.manage.
 * The owner's one deliberate gain: the CONFIRMATION_SUPERVISOR role receives rules_view, confirmation.reassign and team.monitor.
 *
 * ⚠️ WHAT THIS FILE IS: there is no database in CI's unit tests, so (1) the SQL is read as text — its shape is pinned — and
 * (2) its logic is replayed over in-memory rows by a copy of its statements, and the people it produces are judged by the
 * REAL engine (computeEffectiveGrants + can). The copy can drift from the SQL; the text checks hold the clauses it copies.
 * ═══════════════════════════════════════════════════════════════════════
 */

vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/lib/auth', () => ({ requireAuth: vi.fn() }));

import { attachGrants, can } from './authorization';
import { catalogItem, newOrphans } from './permission-catalog';
import { CENTER_KEYS_FROM, CENTER_PERMISSION_KEYS, CENTER_SUPERVISOR_KEYS, CENTER_SUPERVISOR_ROLE } from './confirmation-center-split-keys';
import { computeEffectiveGrants, legacyEffectiveKeys, type GrantSource } from './permissions-core';
import type { SessionUser } from '@/types/auth';

const DIR = path.join(process.cwd(), 'prisma', 'migrations', '20261130100000_confirmation_center_keys');
const strip = (text: string) => text.replace(/\r\n/g, '\n').split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
const sql = strip(readFileSync(path.join(DIR, 'migration.sql'), 'utf8'));
const rollback = strip(readFileSync(path.join(DIR, 'rollback.sql'), 'utf8'));
const statements = sql.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean);
const flat = (s: string) => s.replace(/\s+/g, ' ').replace(/\( /g, '(');
const statement = (start: string) => flat(statements.find((s) => s.startsWith(start))!);

describe('the three boxes on «الصلاحيات»', () => {
  it('can be ticked, with edit and the switch behind view — so the screen refuses a pair without it', () => {
    for (const key of CENTER_PERMISSION_KEYS) expect(catalogItem(key), key).toBeDefined();
    expect(catalogItem('confirmation.rules_view')!.requires ?? null).toBeNull();
    expect(catalogItem('confirmation.rules_edit')!.requires).toBe('confirmation.rules_view');
    expect(catalogItem('confirmation.mode_switch')!.requires).toBe('confirmation.rules_view');
    expect(newOrphans([], ['confirmation.rules_edit'])).toEqual([{ action: 'confirmation.rules_edit', view: 'confirmation.rules_view' }]);
    expect(newOrphans([], ['confirmation.mode_switch'])).toEqual([{ action: 'confirmation.mode_switch', view: 'confirmation.rules_view' }]);
    expect(newOrphans([], CENTER_PERMISSION_KEYS)).toEqual([]);
  });
});

describe('the SQL, read as text', () => {
  const grantTables = ['user_permissions', 'role_permissions', 'role_permission_defaults'];

  it('only ADDS rows to the three grant tables, tagged and idempotent — and drops only its own temporary tables', () => {
    const inserts = statements.filter((s) => s.startsWith('INSERT INTO'));
    expect(inserts).toHaveLength(4);
    for (const s of inserts) {
      expect(grantTables).toContain(s.match(/^INSERT INTO "(\w+)"/)![1]);
      expect(s).toMatch(/ON CONFLICT \("(roleId|userId)", "permission"\) DO NOTHING$/);
      expect(s).toContain(`'cck-' || gen_random_uuid()::text`);
    }
    for (const s of statements.filter((x) => !x.startsWith('INSERT INTO'))) {
      expect(s.startsWith('DROP TABLE IF EXISTS pg_temp.cck_') || s.startsWith('CREATE TEMP TABLE cck_'), s.slice(0, 70)).toBe(true);
      if (s.startsWith('DROP')) expect(s).not.toMatch(/\bpublic\b|"(users|roles|role_permissions|user_permissions)"/);
    }
    for (const s of statements) expect(s).not.toMatch(/\b(DELETE|UPDATE|TRUNCATE|ALTER|BEGIN|COMMIT)\b/i);
  });

  it('its gate table is EXACTLY the table of the code, and its extra table the supervisor’s three', () => {
    const rows = (s: string) => [...s.matchAll(/\('([A-Za-z_.]+)',\s*'([a-z_.]+)'\)/g)].map((m) => [m[1], m[2]]);
    expect(rows(statement('CREATE TEMP TABLE cck_gate'))).toEqual(CENTER_KEYS_FROM.map((r) => [r.key, r.from]));
    expect(rows(statement('CREATE TEMP TABLE cck_extra'))).toEqual(CENTER_SUPERVISOR_KEYS.map((k) => [CENTER_SUPERVISOR_ROLE, k]));
  });

  it('the clauses the replay copies are the ones in the file', () => {
    expect(statement('CREATE TEMP TABLE cck_user_role')).toContain('(u."roleId" IS NOT NULL AND r."id" = u."roleId") OR (u."roleId" IS NULL AND r."companyId" IS NULL AND r."name" = u."role") WHERE u."role" <> \'SUPER_ADMIN\'');
    const holds = statement('CREATE TEMP TABLE cck_holds');
    expect(holds).toContain(`up."effect" = 'ALLOW'`);
    expect(holds).toContain(`d."effect" = 'DENY'`);
    expect(holds).toContain('AND NOT EXISTS');
    const gets = statement('CREATE TEMP TABLE cck_role_gets');
    expect(gets).toContain('FROM "role_permissions" rp JOIN cck_gate g ON g.src = rp."permission"');
    expect(gets).toContain('FROM "roles" r JOIN cck_extra e ON e.role_name = r."name"');
    expect(gets).toContain('bool_or(x.named) AS named');
    const defaults = statement('CREATE TEMP TABLE cck_default_gets');
    expect(defaults).toContain('FROM "role_permission_defaults" d JOIN cck_gate g ON g.src = d."permission"');
    expect(defaults).toContain('JOIN cck_extra e ON e.role_name = r."name"');
    const deny = flat(statements.find((s) => s.startsWith('INSERT INTO') && s.includes(`'DENY'`))!);
    expect(deny).toContain('WHERE rg.named = false AND NOT EXISTS (SELECT 1 FROM cck_pass p WHERE p.uid = ur.uid AND p.new_key = rg.new_key)');
    const allow = flat(statements.find((s) => s.startsWith('INSERT INTO') && s.includes(`'ALLOW'`))!);
    expect(allow).toContain('FROM cck_pass p WHERE NOT EXISTS (SELECT 1 FROM cck_user_role ur JOIN cck_role_gets rg ON rg.rid = ur.rid AND rg.new_key = p.new_key WHERE ur.uid = p.uid)');
  });

  it('takes its snapshot before the first row is written; «منع» first, then «سماح», roles, baselines', () => {
    const at = (find: (s: string) => boolean) => statements.findIndex(find);
    const firstInsert = at((s) => s.startsWith('INSERT INTO'));
    expect(Math.max(...statements.map((s, i) => (s.startsWith('CREATE TEMP TABLE') ? i : -1)))).toBeLessThan(firstInsert);
    expect(statements.filter((s) => s.startsWith('INSERT INTO')).map((s) => [s.match(/^INSERT INTO "(\w+)"/)![1], s.includes(`'DENY'`) ? 'DENY' : s.includes(`'ALLOW'`) ? 'ALLOW' : ''])).toEqual([
      ['user_permissions', 'DENY'], ['user_permissions', 'ALLOW'], ['role_permissions', ''], ['role_permission_defaults', ''],
    ]);
  });

  it('the rollback removes only what it wrote, in all three places, and its own row in the migrations table', () => {
    const deletes = rollback.match(/DELETE FROM "\w+"\s+WHERE[^;]+;/g) ?? [];
    expect(deletes).toHaveLength(4);
    for (const d of deletes.slice(0, 3)) expect(d).toContain(`"id" LIKE 'cck-%'`);
    expect(deletes[3]).toContain(`'20261130100000_confirmation_center_keys'`);
    expect(rollback).not.toMatch(/\b(DROP|TRUNCATE|UPDATE|ALTER)\b/i);
  });
});

// ───────────────────────── the replay ─────────────────────────

type Effect = 'ALLOW' | 'DENY';
interface Rows {
  users: { id: string; role: string; roleId: string | null }[];
  roles: { id: string; companyId: string | null; name: string }[];
  rolePerms: { roleId: string; permission: string }[];
  defaults: { roleId: string; permission: string }[];
  userPerms: { userId: string; permission: string; effect: Effect }[];
}

function applyTheMigration(before: Rows): Rows {
  const db = JSON.parse(JSON.stringify(before)) as Rows;
  const userRole = before.users.filter((u) => u.role !== 'SUPER_ADMIN').flatMap((u) =>
    before.roles.filter((r) => (u.roleId !== null && r.id === u.roleId) || (u.roleId === null && r.companyId === null && r.name === u.role)).map((r) => ({ uid: u.id, rid: r.id }))
  );
  const sources = [...new Set(CENTER_KEYS_FROM.map((g) => g.from))];
  const held = (uid: string, k: string) =>
    !before.userPerms.some((d) => d.userId === uid && d.permission === k && d.effect === 'DENY') &&
    (userRole.some((x) => x.uid === uid && before.rolePerms.some((p) => p.roleId === x.rid && p.permission === k)) ||
      before.userPerms.some((a) => a.userId === uid && a.permission === k && a.effect === 'ALLOW'));
  const pass = before.users.filter((u) => u.role !== 'SUPER_ADMIN').flatMap((u) =>
    CENTER_KEYS_FROM.filter((g) => sources.includes(g.from) && held(u.id, g.from)).map((g) => ({ uid: u.id, key: g.key }))
  );
  const extraFor = (rid: string) => (before.roles.find((r) => r.id === rid)?.name === CENTER_SUPERVISOR_ROLE ? CENTER_SUPERVISOR_KEYS : []);
  const gets = (table: Rows['rolePerms']) => {
    const out = new Map<string, { rid: string; key: string; named: boolean }>();
    const add = (rid: string, key: string, named: boolean) => {
      const at = `${rid}|${key}`;
      out.set(at, { rid, key, named: named || (out.get(at)?.named ?? false) });
    };
    for (const rp of table) for (const g of CENTER_KEYS_FROM) if (rp.permission === g.from) add(rp.roleId, g.key, false);
    for (const r of before.roles) for (const key of extraFor(r.id)) add(r.id, key, true);
    return [...out.values()];
  };
  const roleGets = gets(before.rolePerms);
  const insertUser = (userId: string, permission: string, effect: Effect) => {
    if (!db.userPerms.some((p) => p.userId === userId && p.permission === permission)) db.userPerms.push({ userId, permission, effect });
  };
  for (const x of userRole) for (const rg of roleGets) if (rg.rid === x.rid && !rg.named && !pass.some((p) => p.uid === x.uid && p.key === rg.key)) insertUser(x.uid, rg.key, 'DENY');
  for (const p of pass) if (!userRole.some((x) => x.uid === p.uid && roleGets.some((rg) => rg.rid === x.rid && rg.key === p.key))) insertUser(p.uid, p.key, 'ALLOW');
  const insertRole = (table: Rows['rolePerms'], roleId: string, permission: string) => {
    if (!table.some((p) => p.roleId === roleId && p.permission === permission)) table.push({ roleId, permission });
  };
  for (const rg of roleGets) insertRole(db.rolePerms, rg.rid, rg.key);
  for (const dg of gets(before.defaults)) insertRole(db.defaults, dg.rid, dg.key);
  return db;
}

const sourceOf = (db: Rows): GrantSource => ({
  roleRows: async (u) =>
    db.rolePerms
      .filter((p) => (u.roleId ? p.roleId === u.roleId : db.roles.some((r) => r.id === p.roleId && r.companyId === null && r.name === u.role)))
      .map((p) => ({ permission: p.permission, scope: 'ALL_COMPANY', scopeIds: null })),
  overrideRows: async (id) => db.userPerms.filter((p) => p.userId === id).map((p) => ({ permission: p.permission, effect: p.effect, scope: null, scopeIds: null })),
});

async function session(db: Rows, id: string): Promise<SessionUser> {
  const row = db.users.find((u) => u.id === id)!;
  const user = { id, role: row.role, roleId: row.roleId, status: 'ACTIVE', permissions: [] } as unknown as SessionUser;
  return attachGrants(user, await computeEffectiveGrants(row, sourceOf(db)));
}

const ALL = [...CENTER_PERMISSION_KEYS, 'confirmation.reassign', 'team.monitor'];
const holdsOf = async (db: Rows, id: string) => {
  const u = await session(db, id);
  return ALL.filter((k) => can(u, k));
};

const base = (): Rows => {
  const roles = [
    { id: 'r-admin', companyId: null, name: 'COMPANY_ADMIN' },
    { id: 'r-viewer', companyId: 'c1', name: 'يقرأ الإعدادات' },
    { id: 'r-sup', companyId: null, name: 'CONFIRMATION_SUPERVISOR' },
    { id: 'r-agent', companyId: null, name: 'CONFIRMATION_AGENT' },
    { id: 'r-leader', companyId: null, name: 'TEAM_LEADER' },
  ];
  const rolePerms = [
    ...['settings.view', 'settings.manage'].map((permission) => ({ roleId: 'r-admin', permission })),
    { roleId: 'r-viewer', permission: 'settings.view' },
    ...['confirmation.pull', 'confirmation.work', 'confirmation.supervise'].map((permission) => ({ roleId: 'r-sup', permission })),
    ...['confirmation.pull', 'confirmation.work'].map((permission) => ({ roleId: 'r-agent', permission })),
    { roleId: 'r-leader', permission: 'confirmation.supervise' },
  ];
  const user = (id: string, role: string, roleId: string | null) => ({ id, role, roleId });
  return {
    users: [
      user('admin', 'COMPANY_ADMIN', 'r-admin'), user('admin-no-manage', 'COMPANY_ADMIN', 'r-admin'), user('admin-no-view', 'COMPANY_ADMIN', 'r-admin'),
      user('viewer', 'MANAGER', 'r-viewer'), user('sup', 'CONFIRMATION_SUPERVISOR', 'r-sup'), user('sup-by-name', 'CONFIRMATION_SUPERVISOR', null),
      user('sup-denied', 'CONFIRMATION_SUPERVISOR', 'r-sup'), user('agent', 'CONFIRMATION_AGENT', 'r-agent'),
      user('agent-allowed', 'CONFIRMATION_AGENT', 'r-agent'), user('leader', 'TEAM_LEADER', 'r-leader'), user('owner', 'SUPER_ADMIN', null),
    ],
    roles,
    rolePerms,
    defaults: rolePerms.map((p) => ({ ...p })),
    userPerms: [
      { userId: 'admin-no-manage', permission: 'settings.manage', effect: 'DENY' as Effect },
      { userId: 'admin-no-view', permission: 'settings.view', effect: 'DENY' as Effect },
      { userId: 'agent-allowed', permission: 'settings.view', effect: 'ALLOW' as Effect },
      { userId: 'sup-denied', permission: 'team.monitor', effect: 'DENY' as Effect },
    ],
  };
};

describe('the day after the deploy', () => {
  const before = base();
  const after = applyTheMigration(before);

  it('for everybody: whoever passed an old door passes its new one, and nobody else does — but the supervisor’s view', async () => {
    for (const u of before.users) {
      const was = await session(before, u.id);
      const now = await session(after, u.id);
      for (const { key, from } of CENTER_KEYS_FROM) {
        const gained = key === 'confirmation.rules_view' && u.role === CENTER_SUPERVISOR_ROLE;
        expect(can(now, key), `${u.id} ${key}`).toBe(gained || can(was, from));
      }
    }
  });

  it('the supervisor sees the rules, hands orders over and sees the team’s numbers — and may neither edit nor switch', async () => {
    expect(await holdsOf(after, 'sup')).toEqual(['confirmation.rules_view', 'confirmation.reassign', 'team.monitor']);
    expect(await holdsOf(after, 'sup-by-name')).toEqual(['confirmation.rules_view', 'confirmation.reassign', 'team.monitor']);
  });

  it('a person’s own «منع» stays hers', async () => {
    expect(await holdsOf(after, 'sup-denied')).toEqual(['confirmation.rules_view', 'confirmation.reassign']);
    expect(await holdsOf(after, 'admin-no-manage')).toEqual(['confirmation.rules_view']);
    expect(await holdsOf(after, 'admin-no-view')).toEqual(['confirmation.rules_edit', 'confirmation.mode_switch']);
  });

  it('NEGATIVE: an agent gains nothing, and neither does the team leader; the owner passes all as before', async () => {
    expect(await holdsOf(after, 'agent')).toEqual([]);
    expect(await holdsOf(after, 'leader')).toEqual([]);
    expect(await holdsOf(after, 'owner')).toEqual(ALL);
  });

  it('a person who read the settings by her own «سماح» keeps that door', async () => {
    expect(await holdsOf(after, 'agent-allowed')).toEqual(['confirmation.rules_view']);
  });

  it('«إرجاع للافتراضي» keeps them: the baseline of each role carries what the role received', () => {
    for (const role of ['r-admin', 'r-viewer', 'r-sup', 'r-agent', 'r-leader']) {
      const keysOf = (t: Rows['rolePerms']) => t.filter((p) => p.roleId === role && ALL.includes(p.permission)).map((p) => p.permission).sort();
      expect(keysOf(after.defaults), role).toEqual(keysOf(after.rolePerms));
    }
  });

  it('running it twice changes nothing more', () => {
    const twice = applyTheMigration(after);
    expect(twice.rolePerms).toEqual(after.rolePerms);
    expect(twice.defaults).toEqual(after.defaults);
    for (const u of before.users) {
      const added = twice.userPerms.filter((p) => p.userId === u.id).length - after.userPerms.filter((p) => p.userId === u.id).length;
      expect(added, u.id).toBe(0);
    }
  });
});

describe('a person with no stored role (the in-code fallback)', () => {
  const nothing: GrantSource = { roleRows: async () => [], overrideRows: async () => [] };

  it('holds the new boxes exactly where she held the old keys, and a «منع» still counts', async () => {
    const admin = { id: 'x', role: 'COMPANY_ADMIN', roleId: null };
    const grants = (await computeEffectiveGrants(admin, nothing)).grants;
    for (const { key, from } of CENTER_KEYS_FROM) expect(!!grants[key], key).toBe(!!grants[from]);
    expect(grants['confirmation.rules_edit']).toBeDefined();
    const denied = await computeEffectiveGrants(admin, { ...nothing, overrideRows: async () => [{ permission: 'confirmation.rules_edit', effect: 'DENY', scope: null, scopeIds: null }] });
    expect(denied.grants['confirmation.rules_edit']).toBeUndefined();
  });

  it('NEGATIVE: an agent with no stored role gets none of them; the legacy baseline agrees', async () => {
    const grants = (await computeEffectiveGrants({ id: 'y', role: 'CONFIRMATION_AGENT', roleId: null }, nothing)).grants;
    for (const key of CENTER_PERMISSION_KEYS) {
      expect(grants[key], key).toBeUndefined();
      expect(legacyEffectiveKeys('CONFIRMATION_AGENT')).not.toContain(key);
      expect(legacyEffectiveKeys('COMPANY_ADMIN')).toContain(key);
    }
  });
});
