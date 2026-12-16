import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * D-11 (option ب) — HER OWN EXPERIMENT IS NEVER «SOMEBODY SAVED SINCE».
 *
 * The editor sends the `savedAt` it read with «احفظ», and the door refuses a save made on a stale read (`the-rules-door-refuses-a-save-made-on-a-stale-read.test.ts`). The experiment card on the
 * same page writes a new version too («ابدأ تجربة» · «الغي»). So the card sends the same read to the experiments door — refused when somebody else saved since — and the door answers the new
 * `savedAt`, which the editor takes as its own (`useEngineRead` → `adoptSavedAt`): her next «احفظ» goes through, and it keeps the experiment (`ownedKept`).
 * The real rules door, experiments door, storage and guard over one company row in memory (harness of `an-experiment-started-beside-the-draft-outlives-the-next-save.test.ts`).
 */
const { row, granted } = vi.hoisted(() => ({ row: { settings: null as string | null, writes: 0 }, granted: new Set<string>() }));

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
  requireContext: async () => ({ user: { id: 'owner' }, companyId: 'c1', storeId: 's1', countryId: 'k1', country: { timezone: 'UTC', workHoursStart: '09:00', workHoursEnd: '21:00', weekendDays: [] } }),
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
vi.mock('@/lib/confirmation-center/desk-context', () => ({
  readDeskAgents: async () => ['ألف', 'باء'].map((name, i) => ({ id: `a${i + 1}`, name, workFrom: 540, workTo: 1260, takesWinback: true, noAnswerHour: null, winbackHour: null })),
}));

import { GET, PUT } from './route';
import { POST as experimentsPOST } from './experiments/route';
import { EMPTY_ENGINE_DOCUMENT, type EngineDocument, type Rule } from '@/lib/confirmation-center/rules-engine/model';

const SAVED = '2026-12-01T00:00:00.000Z';
const rule = (id: string, over: Partial<Rule> = {}): Rule => ({ id, nameAr: `قاعدة ${id}`, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null, then: [{ action: 'PULL', buckets: ['NEW'] }], limits: {}, end: null, oneOff: false, ...over });
const BEFORE: EngineDocument = { ...EMPTY_ENGINE_DOCUMENT, enabled: true, rules: [rule('r1'), rule('r2')], assignments: ['r1', 'r2'].map((ruleId) => ({ id: `as-${ruleId}`, ruleId, userIds: ['a1'], roleIds: [] })) };

const plant = (current: EngineDocument, savedAt = SAVED) => {
  row.settings = JSON.stringify({ rulesEngine: { v: 1, stores: { s1: { v: 1, current, effectiveAt: savedAt, savedAt, byUserId: 'owner', previous: [] } } } });
};
const stored = (): EngineDocument => (JSON.parse(row.settings ?? '{}') as { rulesEngine: { stores: { s1: { current: EngineDocument } } } }).rulesEngine.stores.s1.current;
const send = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const read = async (): Promise<{ document: EngineDocument; savedAt: string | null }> => ((await (await GET()).json()) as { rulesEngine: { document: EngineDocument; savedAt: string | null } }).rulesEngine;
const experiment = (body: unknown) => experimentsPOST(new Request('http://x/api/settings/confirmation-center/rules-engine/experiments', send(body)));
const start = (savedAt?: string | null) => experiment({ action: 'start', nameAr: 'تجربة الصبح', ruleAId: 'r1', ruleBId: 'r2', startDate: '2026-12-10', days: 2, id: 't1', ...(savedAt === undefined ? {} : { savedAt }) });
const save = (document: EngineDocument, savedAt?: string | null) =>
  PUT(new Request('http://x/api/settings/confirmation-center/rules-engine', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ change: { kind: 'RESTORE', document }, when: 'NOW', ...(savedAt === undefined ? {} : { savedAt }) }) }));
const renamed = (doc: EngineDocument): EngineDocument => ({ ...doc, rules: doc.rules.map((r) => (r.id === 'r1' ? { ...r, nameAr: 'الجديد أول' } : r)) });
const picture = (doc: EngineDocument) => ({ experiments: (doc.experiments ?? []).map((e) => `${e.id}:${e.status}`), dayRules: doc.rules.filter((r) => r.id.startsWith('exp-')).map((r) => `${r.id}:${r.enabled ? 'on' : 'off'}`), r1: doc.rules.find((r) => r.id === 'r1')?.nameAr });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
  row.writes = 0;
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit', 'users.view']) granted.add(k);
  plant(BEFORE);
});
afterEach(() => vi.useRealTimers());

describe('her own experiment, then «احفظ», on the same page', () => {
  it('«ابدأ تجربة» from the page, then a rename and «احفظ»: the save is accepted and the experiment and its day rules are still there', async () => {
    const page = await read(); // the editor reads once, when the page opens
    const started = await start(page.savedAt); // the card sends the editor's read
    expect(started.status).toBe(200);
    const next = ((await started.json()) as { savedAt?: string }).savedAt;
    expect(next).toBe('2026-12-10T12:00:00.000Z'); // the new savedAt, for the editor to take as its own
    vi.setSystemTime(new Date('2026-12-10T12:05:00Z'));
    const res = await save(renamed(page.document), next); // «احفظ» with her draft as it was read, and the adopted savedAt
    expect(res.status).toBe(200);
    expect(picture(stored())).toEqual({ experiments: ['t1:RUNNING'], dayRules: ['exp-t1-d1-a:on', 'exp-t1-d2-b:on'], r1: 'الجديد أول' });
  });

  it('«الغي التجربة» from the page, then «احفظ»: accepted, and the experiment stays cancelled', async () => {
    const page0 = await read();
    const first = await start(page0.savedAt);
    const page = await read(); // a later page, with the experiment running
    expect(page.savedAt).toBe(((await first.json()) as { savedAt: string }).savedAt);
    vi.setSystemTime(new Date('2026-12-10T12:05:00Z'));
    const cancelled = await experiment({ action: 'cancel', id: 't1', savedAt: page.savedAt });
    expect(cancelled.status).toBe(200);
    const next = ((await cancelled.json()) as { savedAt: string }).savedAt;
    vi.setSystemTime(new Date('2026-12-10T12:10:00Z'));
    expect((await save(renamed(page.document), next)).status).toBe(200);
    expect(picture(stored())).toEqual({ experiments: ['t1:CANCELLED'], dayRules: ['exp-t1-d1-a:off', 'exp-t1-d2-b:off'], r1: 'الجديد أول' });
  });

  it('NEGATIVE: somebody else saved after the page read — the card\'s experiment is refused (409 SAVED_SINCE in Arabic) and nothing is written', async () => {
    const page = await read();
    plant(renamed(BEFORE), '2026-12-10T11:00:00.000Z'); // another person's «احفظ»
    row.writes = 0;
    const res = await start(page.savedAt);
    expect(res.status).toBe(409);
    const body = (await res.json()) as { code: string; errorAr: string };
    expect(body.code).toBe('SAVED_SINCE');
    expect(body.errorAr).toMatch(/حدا حفظ القواعد بعد ما فتحت الصفحة/);
    expect(row.writes).toBe(0);
    expect(stored().experiments).toBeUndefined();
  });

  it('a junk savedAt is a bad body (400), nothing written', async () => {
    for (const savedAt of ['zzz', 5]) {
      expect((await experiment({ action: 'start', nameAr: 'x', ruleAId: 'r1', ruleBId: 'r2', startDate: '2026-12-10', days: 2, savedAt })).status).toBe(400);
      expect((await experiment({ action: 'cancel', id: 't1', savedAt })).status).toBe(400);
    }
    expect(row.writes).toBe(0);
  });

  it('a card call without savedAt (outside the editor) is judged as before', async () => {
    plant(BEFORE, '2026-12-10T11:00:00.000Z');
    expect((await start()).status).toBe(200);
    expect(picture(stored()).experiments).toEqual(['t1:RUNNING']);
  });
});
