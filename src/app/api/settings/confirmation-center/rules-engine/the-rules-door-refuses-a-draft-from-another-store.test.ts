import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-08 · A-123 — THE RULES DOOR ACTS FOR THE STORE THE DRAFT WAS READ FROM.
 *
 * The browser's store is one cookie for every tab. The editor says, with every write and check, which store its draft was read from (`storeId`); when the cookie holds another store
 * the door answers 409 `STORE_MOVED` and writes nothing. A call that names no store is judged as it always was.
 */

const { row, granted, logAudit, ctx, limit } = vi.hoisted(() => ({
  row: { settings: null as string | null, writes: 0 },
  granted: new Set<string>(),
  logAudit: vi.fn(),
  ctx: { storeId: 's1' },
  limit: { allowed: true },
}));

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
    user: { findMany: async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.map((id) => ({ id, status: 'ACTIVE', shiftStart: null, shiftEnd: null, restDays: null })) },
    confirmationJobRoleMember: { findMany: async () => [] },
    confirmationShift: { findMany: async () => [] },
    attendanceMark: { findMany: async () => [] },
  };
  return { db: { ...tx, $transaction: async <T,>(fn: (t: typeof tx) => Promise<T>) => fn(tx) } };
});
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({
    user: { id: 'owner' }, companyId: 'c1', storeId: ctx.storeId, countryId: 'k1',
    country: { timezone: 'Asia/Amman', workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5, 6] },
  }),
}));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => {
    if (!granted.has(k)) throw new Error(`Forbidden: missing required permission ${k}`);
    return { id: 'owner' };
  },
  can: (_u: unknown, k: string) => granted.has(k),
}));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: limit.allowed, retryAfterSec: 7 }) }));
vi.mock('@/lib/confirmation-center/desk-context', () => ({
  readDeskAgents: async () => ['ألف', 'باء'].map((name, i) => ({ id: `a${i + 1}`, name, workFrom: 540, workTo: 1020, takesWinback: true, noAnswerHour: null, winbackHour: null })),
}));

import { POST, PUT } from './route';
import { validateRule, type Rule } from '@/lib/confirmation-center/rules-engine/model';

const req = (method: string, body: unknown) => new Request('http://localhost/x', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const rule = (id: string): Rule => {
  const r: Rule = { id, nameAr: `قاعدة ${id}`, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '10:00', to: '12:00' } } }, filters: null, then: [{ action: 'PULL', buckets: ['NEW'] }], limits: { perDay: 5 }, end: null, oneOff: false };
  const ok = validateRule(r);
  if (!ok.ok) throw new Error(ok.errorAr);
  return r;
};
const SETTINGS = { ai: { provider: 'local' } };
const change = { kind: 'SAVE_RULE', rule: rule('r1'), assignment: { userIds: ['a1'], roleIds: [] } };

beforeEach(() => {
  vi.clearAllMocks();
  ctx.storeId = 's1';
  limit.allowed = true;
  row.settings = JSON.stringify(SETTINGS);
  row.writes = 0;
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit', 'confirmation.mode_switch', 'users.view']) granted.add(k);
});
afterEach(() => vi.useRealTimers());

describe('the rules door and the store the draft was read from', () => {
  it('NEGATIVE: a save from a draft read in store s2, while the cookie says s1, is 409 STORE_MOVED and writes nothing', async () => {
    const res = await PUT(req('PUT', { storeId: 's2', change, when: 'NOW' }));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'STORE_MOVED' });
    expect(row.writes).toBe(0);
    expect(row.settings).toBe(JSON.stringify(SETTINGS));
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('NEGATIVE: the same for a check and for a revert — nothing is judged or moved for the other store', async () => {
    for (const body of [{ storeId: 's2', action: 'check', change, when: 'NOW' }, { storeId: 's2', action: 'revert', when: 'NOW' }]) {
      const res = await POST(req('POST', body));
      expect(res.status, JSON.stringify(body)).toBe(409);
      expect(await res.json()).toMatchObject({ code: 'STORE_MOVED' });
    }
    expect(row.writes).toBe(0);
  });

  it('a save that names the store the cookie holds goes through as always', async () => {
    const res = await PUT(req('PUT', { storeId: 's1', change, when: 'NOW' }));
    expect(res.status).toBe(200);
    expect(row.writes).toBe(1);
  });

  it('a save that names no store (the app, a script) is judged as today', async () => {
    const res = await PUT(req('PUT', { change, when: 'NOW' }));
    expect(res.status).toBe(200);
    expect(row.writes).toBe(1);
  });

  it('no store chosen is still «no store chosen», whatever the draft says', async () => {
    ctx.storeId = '';
    const res = await PUT(req('PUT', { storeId: 's2', change, when: 'NOW' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: 'STORE_REQUIRED' });
  });
});
