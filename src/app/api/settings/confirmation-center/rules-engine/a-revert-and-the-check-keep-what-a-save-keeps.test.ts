import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-15a — «رجّع» and «افحص» keep what «احفظ» keeps: the win-back switches, the editor's switch, the experiments and their day rules come from the stored version,
 * not from the version restored or the draft checked. The real engine door over one company row in memory (harness of the audit's proof).
 */
const { row, granted, ctx } = vi.hoisted(() => ({ row: { settings: null as string | null }, granted: new Set<string>(), ctx: { storeId: 's1' } }));

vi.mock('@/lib/db', () => {
  const tx = {
    $queryRaw: async () => [{ settings: row.settings }],
    company: { findUnique: async () => ({ settings: row.settings }), update: async ({ data }: { data: { settings: string } }) => void (row.settings = data.settings) },
    user: { findMany: async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.map((id) => ({ id, status: 'ACTIVE', shiftStart: null, shiftEnd: null, restDays: null })) },
    confirmationJobRoleMember: { findMany: async () => [] },
    confirmationShift: { findMany: async () => [] },
    attendanceMark: { findMany: async () => [] },
  };
  return { db: { ...tx, $transaction: async <T,>(fn: (t: typeof tx) => Promise<T>) => fn(tx) } };
});
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'owner' }, companyId: 'c1', storeId: ctx.storeId, countryId: 'k1', country: { timezone: 'UTC', workHoursStart: '09:00', workHoursEnd: '21:00', weekendDays: [] } }),
}));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => {
    if (!granted.has(k)) throw new Error(`Forbidden: missing required permission ${k}`);
    return { id: 'owner' };
  },
  can: (_u: unknown, k: string) => granted.has(k),
}));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: true, retryAfterSec: 0 }) }));
vi.mock('@/lib/confirmation-center/desk-context', () => ({ readDeskAgents: async () => [] }));

import { GET, POST, PUT } from '@/app/api/settings/confirmation-center/rules-engine/route';
import { EMPTY_ENGINE_DOCUMENT, type EngineDocument, type Rule } from '@/lib/confirmation-center/rules-engine/model';

const SAVED = '2026-12-01T00:00:00.000Z';
const rule = (id: string, over: Partial<Rule> = {}): Rule => ({ id, nameAr: `قاعدة ${id}`, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null, then: [{ action: 'PULL', buckets: ['NEW'] }], limits: {}, end: null, oneOff: false, ...over });
const dated = (id: string, date: string, enabled = true): Rule => rule(id, { enabled, when: { kind: 'SCHEDULE', schedule: { kind: 'RANGE', from: date, to: date } } });
const EXP = { id: 't1', nameAr: 'تجربة', ruleAId: 'r1', ruleBId: 'r2', armRuleIds: { a: ['exp-t1-d1-a'], b: ['exp-t1-d2-b'] }, startDate: '2026-12-10', days: 2, status: 'RUNNING' as const };
const BEFORE: EngineDocument = { ...EMPTY_ENGINE_DOCUMENT, enabled: true, rules: [rule('r1'), rule('r2')] };
const RUNNING: EngineDocument = { ...BEFORE, rules: [...BEFORE.rules, dated('exp-t1-d1-a', '2026-12-10'), dated('exp-t1-d2-b', '2026-12-11')], experiments: [EXP] };
const CANCELLED: EngineDocument = { ...BEFORE, rules: [...BEFORE.rules, dated('exp-t1-d1-a', '2026-12-10', false), dated('exp-t1-d2-b', '2026-12-11', false)], experiments: [{ ...EXP, status: 'CANCELLED', endedAt: '2026-12-10T10:00:00.000Z' }] };

const plant = (current: EngineDocument, savedAt = SAVED) => {
  row.settings = JSON.stringify({ rulesEngine: { v: 1, stores: { s1: { v: 1, current, effectiveAt: savedAt, savedAt, byUserId: 'owner', previous: [] } } } });
};
const stored = (): EngineDocument => (JSON.parse(row.settings ?? '{}') as { rulesEngine: { stores: { s1: { current: EngineDocument } } } }).rulesEngine.stores.s1.current;
const put = (document: EngineDocument) => PUT(new Request('http://x/api/settings/confirmation-center/rules-engine', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ change: { kind: 'RESTORE', document }, when: 'NOW' }) }));
const read = async (): Promise<EngineDocument> => ((await (await GET()).json()) as { rulesEngine: { document: EngineDocument } }).rulesEngine.document;
const post = (body: unknown) => POST(new Request('http://x/api/settings/confirmation-center/rules-engine', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
const renamed = (doc: EngineDocument): EngineDocument => ({ ...doc, rules: doc.rules.map((r) => (r.id === 'r1' ? { ...r, nameAr: 'الجديد أول' } : r)) });
const picture = (doc: EngineDocument) => ({ experiments: (doc.experiments ?? []).map((e) => `${e.id}:${e.status}`), dayRules: doc.rules.filter((r) => r.id.startsWith('exp-')).map((r) => `${r.id}:${r.enabled ? 'on' : 'off'}`) });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit', 'users.view']) granted.add(k);
});
afterEach(() => vi.useRealTimers());

const plantWithPrevious = (current: EngineDocument, previous: EngineDocument) => {
  row.settings = JSON.stringify({ rulesEngine: { v: 1, stores: { s1: { v: 1, current, effectiveAt: SAVED, savedAt: SAVED, byUserId: 'owner', previous: [{ rule: previous, replacedAt: '2026-12-01T00:00:00.000Z', byUserId: 'owner' }] } } } });
};

describe('F-15a — «رجّع» and «افحص» judge what «احفظ» writes', () => {
  it('«رجّع» to a version written before a switch was flipped and an experiment started keeps both', async () => {
    const live: EngineDocument = { ...RUNNING, winback: { pull: true, rulesOn: true }, editor: { enabled: true } };
    plantWithPrevious(live, BEFORE);
    const res = await post({ action: 'revert', version: 0 });
    expect(res.status, JSON.stringify(await res.clone().json()).slice(0, 600)).toBe(200);
    const after = stored();
    expect({ pull: after.winback?.pull, rulesOn: after.winback?.rulesOn, editor: after.editor?.enabled, ...picture(after) }).toEqual({
      pull: true,
      rulesOn: true,
      editor: true,
      experiments: ['t1:RUNNING'],
      dayRules: ['exp-t1-d1-a:on', 'exp-t1-d2-b:on'],
    });
  });

  it('«افحص» on a stale draft says what «احفظ» of it says', async () => {
    plant(BEFORE);
    const draft = await read();
    plant(RUNNING, '2026-12-10T11:00:00.000Z');
    const body = { change: { kind: 'RESTORE', document: renamed(draft) }, when: 'NOW' };
    const checked = (await (await post({ action: 'check', ...body })).json()) as { conflicts: unknown[] };
    const saved = await put(renamed(draft));
    expect({ checkedClean: checked.conflicts.length === 0, saved: saved.status }).toEqual({ checkedClean: true, saved: 200 });
  });

  it('a draft that claims an experiment the store never had does not take an ordinary rule out of the document', async () => {
    plant(BEFORE);
    const draft = await read();
    const forged: EngineDocument = { ...renamed(draft), experiments: [{ ...EXP, ruleAId: 'r1', ruleBId: 'r2', armRuleIds: { a: ['r2'], b: ['r2'] } }] };
    await put(forged);
    expect(stored().rules.map((r) => r.id)).toEqual(['r1', 'r2']);
  });
});
