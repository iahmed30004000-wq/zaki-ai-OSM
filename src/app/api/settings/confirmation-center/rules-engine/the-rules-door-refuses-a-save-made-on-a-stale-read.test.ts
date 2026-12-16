import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * D-11 (option ب) · F-15 · A-034 — TWO PEOPLE SAVE THE RULES OF ONE STORE: THE SECOND ONE IS REFUSED, NEVER WINS.
 *
 * The editor sends, with «احفظ» and «رجّع», the `savedAt` of the document it READ (`null` = nothing was stored). When somebody saved the rules since, the door answers 409
 * `SAVED_SINCE` and writes nothing — judged again under the row lock of the write itself, so a save landing between the door's read and the write is caught too. A switch (which
 * does not move `savedAt`) never refuses it, and a call that sends no `savedAt` (an older client, a script) is judged as before: last save wins.
 * Harness copied from `the-rules-door-refuses-a-draft-from-another-store.test.ts` (one company row in memory); `race` is what another save wrote between the read and the lock.
 */

const { row, race, granted, logAudit } = vi.hoisted(() => ({
  row: { settings: null as string | null, writes: 0 },
  race: { settings: null as string | null },
  granted: new Set<string>(),
  logAudit: vi.fn(),
}));

vi.mock('@/lib/db', () => {
  const tx = {
    // The row lock reads what is stored at that moment: another save may have landed after the door's own read.
    $queryRaw: async () => {
      if (race.settings !== null) row.settings = race.settings;
      return [{ settings: row.settings }];
    },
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
    user: { id: 'supervisor' }, companyId: 'c1', storeId: 's1', countryId: 'k1',
    country: { timezone: 'Asia/Amman', workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5, 6] },
  }),
}));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => {
    if (!granted.has(k)) throw new Error(`Forbidden: missing required permission ${k}`);
    return { id: 'supervisor' };
  },
  can: (_u: unknown, k: string) => granted.has(k),
}));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: true, retryAfterSec: 0 }) }));
vi.mock('@/lib/confirmation-center/desk-context', () => ({
  readDeskAgents: async () => ['ألف', 'باء'].map((name, i) => ({ id: `a${i + 1}`, name, workFrom: 540, workTo: 1020, takesWinback: true, noAnswerHour: null, winbackHour: null })),
}));

import { GET, POST, PUT } from './route';
import { PUT as switchPUT } from './switch/route';
import { validateRule, type EngineDocument, type Rule } from '@/lib/confirmation-center/rules-engine/model';

const NOW = new Date('2026-12-01T09:00:00Z');
const READ_AT = '2026-11-30T00:00:00.000Z';
const req = (method: string, body: unknown) => new Request('http://localhost/x', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const rule = (id: string, nameAr = `قاعدة ${id}`): Rule => {
  const r: Rule = { id, nameAr, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '10:00', to: '12:00' } } }, filters: null, then: [{ action: 'PULL', buckets: ['NEW'] }], limits: { perDay: 5 }, end: null, oneOff: false };
  const ok = validateRule(r);
  if (!ok.ok) throw new Error(ok.errorAr);
  return r;
};
const doc = (...rules: Rule[]): EngineDocument => ({ version: 1, enabled: false, rules, plans: [], assignments: rules.map((r) => ({ id: `as-${r.id}`, ruleId: r.id, userIds: ['a1'], roleIds: [] })) });
const settingsOf = (current: EngineDocument, savedAt: string, previous: EngineDocument[] = [doc()]) =>
  JSON.stringify({ rulesEngine: { v: 1, stores: { s1: { v: 1, current, effectiveAt: savedAt, savedAt, byUserId: null, previous: previous.map((rule) => ({ rule, replacedAt: savedAt, byUserId: null })) } } } });
const storedNow = () => (JSON.parse(row.settings ?? '{}') as { rulesEngine?: { stores: { s1: { current: EngineDocument; savedAt: string } } } }).rulesEngine?.stores.s1;
const restore = (document: EngineDocument) => ({ kind: 'RESTORE', document });
/** Hers: she renamed r1 in the draft she read. */
const hers = doc(rule('r1', 'اسمها هي'));
/** Theirs: what the other person saved after she opened the page. */
const THEIRS = settingsOf(doc(rule('r1'), rule('r2', 'قاعدتهم')), '2026-12-01T08:30:00.000Z', [doc(rule('r1')), doc()]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  row.settings = settingsOf(doc(rule('r1')), READ_AT);
  row.writes = 0;
  race.settings = null;
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit', 'confirmation.mode_switch', 'users.view']) granted.add(k);
});
afterEach(() => vi.useRealTimers());

describe('a save made on a stale read', () => {
  it('the editor reads the savedAt it will send back', async () => {
    expect((await (await GET()).json()).rulesEngine.savedAt).toBe(READ_AT);
  });

  it('NEGATIVE: somebody saved since her read → 409 SAVED_SINCE in Arabic, nothing written, no audit row; theirs stays', async () => {
    row.settings = THEIRS;
    const res = await PUT(req('PUT', { storeId: 's1', change: restore(hers), when: 'NOW', savedAt: READ_AT }));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('SAVED_SINCE');
    expect(body.errorAr).toMatch(/حدا حفظ القواعد بعد ما فتحت الصفحة، فما انحفظ إشي/);
    expect(row.writes).toBe(0);
    expect(row.settings).toBe(THEIRS);
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('NEGATIVE: the other save lands AFTER the door read but before the write — the row lock sees it and nothing is written', async () => {
    race.settings = THEIRS;
    const res = await PUT(req('PUT', { change: restore(hers), when: 'NOW', savedAt: READ_AT }));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('SAVED_SINCE');
    expect(row.writes).toBe(0);
    expect(storedNow()?.current.rules.map((r) => r.nameAr)).toEqual(['قاعدة r1', 'قاعدتهم']);
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('the savedAt she read is still the stored one → saved, and the answer carries the new savedAt for her next save', async () => {
    const res = await PUT(req('PUT', { change: restore(hers), when: 'NOW', savedAt: READ_AT }));
    expect(res.status).toBe(200);
    expect(row.writes).toBe(1);
    expect(storedNow()?.current.rules[0].nameAr).toBe('اسمها هي');
    const next = (await res.json()).rulesEngine.savedAt;
    expect(next).toBe(NOW.toISOString());
    expect((await PUT(req('PUT', { change: restore(doc(rule('r1', 'تاني'))), when: 'NOW', savedAt: next }))).status).toBe(200);
  });

  it('no savedAt in the body (an older client, a script) → judged as before: last save wins', async () => {
    row.settings = THEIRS;
    const res = await PUT(req('PUT', { change: restore(hers), when: 'NOW' }));
    expect(res.status).toBe(200);
    expect(storedNow()?.current.rules.map((r) => r.nameAr)).toEqual(['اسمها هي']);
  });

  it('a switch flipped beside her open editor does not move savedAt, so her save goes through (and the switch stays)', async () => {
    const read = (await (await GET()).json()).rulesEngine.savedAt;
    expect((await switchPUT(req('PUT', { winbackPull: true }))).status).toBe(200);
    const res = await PUT(req('PUT', { change: restore(hers), when: 'NOW', savedAt: read }));
    expect(res.status).toBe(200);
    expect(storedNow()?.current.winback?.pull).toBe(true);
  });

  it('read with nothing stored (savedAt null): a switch made the first document since — still hers to save; a rules save since — refused', async () => {
    row.settings = null;
    const read = (await (await GET()).json()).rulesEngine.savedAt;
    expect(read).toBeNull();
    expect((await switchPUT(req('PUT', { winbackPull: true }))).status).toBe(200);
    expect((await PUT(req('PUT', { change: restore(hers), when: 'NOW', savedAt: read }))).status).toBe(200);

    row.settings = null;
    row.writes = 0;
    expect((await PUT(req('PUT', { change: restore(doc(rule('r9'))), when: 'NOW' }))).status).toBe(200); // somebody else's first save
    const res = await PUT(req('PUT', { change: restore(hers), when: 'NOW', savedAt: null }));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('SAVED_SINCE');
    expect(row.writes).toBe(1);
  });

  it('NEGATIVE: «رجّع» and «الغي التعديل المعلّق» after somebody else\'s save are refused too (her version numbers are her read\'s); with her read they act', async () => {
    row.settings = THEIRS;
    for (const body of [{ action: 'revert', version: 0, when: 'NOW', savedAt: READ_AT }, { action: 'revert', when: 'NOW', savedAt: READ_AT }]) {
      const res = await POST(req('POST', body));
      expect(res.status, JSON.stringify(body)).toBe(409);
      const said = await res.json();
      expect(said.code).toBe('SAVED_SINCE');
      expect(said.errorAr).toMatch(/النسخ اللي قدامك تغيّرت/);
    }
    expect(row.writes).toBe(0);
    expect(row.settings).toBe(THEIRS);
    const ok = await POST(req('POST', { action: 'revert', version: 0, when: 'NOW', savedAt: '2026-12-01T08:30:00.000Z' }));
    expect(ok.status).toBe(200);
    expect(row.writes).toBe(1);
  });

  it('a «savedAt» that is not a moment or null is a bad body (400), nothing written', async () => {
    for (const savedAt of [5, 'zzz', '']) {
      const res = await PUT(req('PUT', { change: restore(hers), when: 'NOW', savedAt }));
      expect(res.status, JSON.stringify(savedAt)).toBe(400);
      const back = await POST(req('POST', { action: 'revert', version: 0, when: 'NOW', savedAt }));
      expect(back.status, JSON.stringify(savedAt)).toBe(400);
    }
    expect(row.writes).toBe(0);
  });
});
