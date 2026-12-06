import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * P5a — THE DEFAULTS DOOR (`rules-engine/defaults`), through the real route and storage; the database (one company row in memory), the session, the desk and the audit sink are stand-ins.
 * Pinned: permissions (view to read, edit to install) · a store with nothing gets the set as one new version, OFF · the second press and a store that wrote anything write nothing · the
 * guard still judges · an unreadable value is never written over · one audit row, no customer field · GET says whether it can be installed and whether the version in force IS the default.
 */
const { row, granted, logAudit } = vi.hoisted(() => ({ row: { settings: null as string | null, writes: 0 }, granted: new Set<string>(), logAudit: vi.fn() }));

vi.mock('@/lib/db', () => {
  const tx = {
    $queryRaw: async () => [{ settings: row.settings }],
    company: {
      findUnique: async () => ({ settings: row.settings }),
      update: async ({ data }: { data: { settings: string } }) => {
        row.settings = data.settings;
        row.writes++;
      },
    },
  };
  return { db: { ...tx, $transaction: async <T,>(fn: (t: typeof tx) => Promise<T>) => fn(tx) } };
});
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'owner' }, companyId: 'c1', storeId: 's1', countryId: 'k1', country: { timezone: 'Asia/Amman', workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5, 6] } }),
}));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => {
    if (!granted.has(k)) throw new Error(`Forbidden: missing required permission ${k}`);
    return { id: 'owner' };
  },
  can: (_u: unknown, k: string) => granted.has(k),
}));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: true, retryAfterSec: 1 }) }));
vi.mock('@/lib/confirmation-rule-settings', () => ({ nextWorkStart: () => new Date('2026-12-02T06:00:00Z') }));
vi.mock('@/lib/confirmation-center/rules-engine/door-context', () => ({
  readDoorContext: async () => ({
    desk: { timezone: 'Asia/Amman', agents: [{ id: 'a1', nameAr: 'a1', workFrom: 540, workTo: 1020, restDays: [5], restToday: false, disabled: false, jobRoleIds: [], shiftsToday: [], attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null } }] },
    base: { buckets: ['NEW', 'NO_ANSWER_DUE'], filters: {}, caps: {}, stack: {}, pullsPerHour: 12 },
  }),
}));

import { GET, POST } from './defaults/route';
import { defaultRules } from '@/lib/confirmation-center/rules-engine/defaults';

const json = async (res: Response): Promise<ReturnType<typeof JSON.parse>> => res.json();
const docOf = () => (JSON.parse(row.settings ?? '{}') as { rulesEngine?: { stores: { s1: { current: { enabled: boolean; rules: { id: string }[] }; previous: unknown[] } } } }).rulesEngine?.stores.s1;

beforeEach(() => {
  vi.clearAllMocks();
  row.settings = '{}';
  row.writes = 0;
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit']) granted.add(k);
});

describe('permissions', () => {
  it('NEGATIVE: a viewer without «rules_edit» cannot install; one without «rules_view» cannot even read', async () => {
    granted.delete('confirmation.rules_edit');
    expect((await POST()).status).toBe(403);
    expect(docOf()).toBeUndefined();
    expect((await GET()).status).toBe(200);
    granted.clear();
    expect((await GET()).status).toBe(403);
    expect(logAudit).not.toHaveBeenCalled();
  });
});

describe('GET', () => {
  it('a store with nothing says it can install, lists the rules by name, and is not yet the default', async () => {
    const body = await json(await GET());
    expect(body).toMatchObject({ canInstall: true, isDefault: false, unreadable: false, canEdit: true });
    expect(body.defaults.rules.map((r: { id: string }) => r.id)).toEqual(defaultRules().map((r) => r.id));
    expect(body.defaults.rules.every((r: { nameAr: string }) => r.nameAr.length > 0)).toBe(true);
  });

  it('after the install it says it is the default («افتراضي») and cannot install again', async () => {
    await POST();
    expect(await json(await GET())).toMatchObject({ canInstall: false, isDefault: true });
  });
});

describe('POST', () => {
  it('a store with nothing gets the set as one new version — the engine stays OFF — with one audit row and no customer field', async () => {
    const res = await POST();
    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({ installed: true, rules: defaultRules().length, enabled: false, isDefault: true });
    expect(docOf()?.current.rules.map((r) => r.id)).toEqual(defaultRules().map((r) => r.id));
    expect(docOf()?.current.enabled).toBe(false);
    expect(docOf()?.previous).toHaveLength(1);
    expect(logAudit).toHaveBeenCalledTimes(1);
    const line = logAudit.mock.calls[0][0] as { action: string; entityId: string; newData: { did: string } };
    expect(line).toMatchObject({ action: 'RULES_ENGINE_CHANGED', entityId: 's1', newData: { did: 'DEFAULTS_INSTALLED' } });
    expect(JSON.stringify(line)).not.toMatch(/phone|address|email/i);
  });

  it('the second press writes nothing and logs nothing', async () => {
    await POST();
    const written = row.writes;
    logAudit.mockClear();
    const again = await POST();
    expect(again.status).toBe(200);
    expect(await json(again)).toMatchObject({ installed: false, reason: 'HAS_RULES' });
    expect(row.writes).toBe(written);
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('a store that already has an engine ON keeps it ON', async () => {
    const SAVED = '2026-11-29T00:00:00.000Z';
    row.settings = JSON.stringify({ rulesEngine: { v: 1, stores: { s1: { v: 1, current: { version: 1, enabled: true, rules: [], plans: [], assignments: [] }, effectiveAt: SAVED, savedAt: SAVED, byUserId: 'u', previous: [] } } } });
    expect((await json(await POST())).installed).toBe(true);
    expect(docOf()?.current.enabled).toBe(true);
  });

  it('a stored value this build cannot read is 409 and is never written over', async () => {
    row.settings = JSON.stringify({ rulesEngine: { v: 99 } });
    const before = row.settings;
    const res = await POST();
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe('CENTER_UNREADABLE');
    expect(row.settings).toBe(before);
    expect(logAudit).not.toHaveBeenCalled();
  });
});
