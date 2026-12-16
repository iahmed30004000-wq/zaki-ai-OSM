import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * AUDIT PROOF (rules-12) — «ابدأ تجربة» / «الغي التجربة» and then «احفظ», on the same page.
 *
 * The card «تجربة» sits in the editor's page but beside its draft: `RulesEditorLoader.tsx` mounts `<AnalysisCards />` with no editor, `ExperimentCard › Creator.submit` posts to
 * `…/rules-engine/experiments` and then reloads only its own list (`onDone = read.reload`). The start writes a NEW VERSION of the engine's document: the experiment's record and one dated copy
 * of rule A or B per day (`guard.ts › START_EXPERIMENT`). The editor's draft was read before that and is never read again, and «احفظ» sends the whole draft as a RESTORE
 * (`simple/state/door.ts › saveEngine`). `writeEngine` keeps only `enabled` from what is stored (`storage.ts`), so the save writes a document with no experiment and none of its rules:
 * the experiment she just started is gone from the document in force — and the one she just cancelled comes back RUNNING with its rules on. (That was the finding, A-034.)
 *
 * Fixed: «احفظ» keeps what it does not own (`storage.ts › ownedKept`: the experiments and their generated rules come from what is stored), which is what this file pins. Since D-11 (option ب) a save
 * that carries the `savedAt` it read is also refused (409 `SAVED_SINCE`) when somebody ELSE saved since, and the card sends the editor's read and hands the new `savedAt` back, so her OWN experiment
 * never refuses her next «احفظ» (`her-own-experiment-never-refuses-her-next-save.test.ts`). The saves here send no `savedAt`, the path every older caller still takes.
 *
 * The real engine door (route, storage, guard) over one company row in memory; the «after the card» documents are planted as the experiments door writes them.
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

import { GET, PUT } from '@/app/api/settings/confirmation-center/rules-engine/route';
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
const renamed = (doc: EngineDocument): EngineDocument => ({ ...doc, rules: doc.rules.map((r) => (r.id === 'r1' ? { ...r, nameAr: 'الجديد أول' } : r)) });
const picture = (doc: EngineDocument) => ({ experiments: (doc.experiments ?? []).map((e) => `${e.id}:${e.status}`), dayRules: doc.rules.filter((r) => r.id.startsWith('exp-')).map((r) => `${r.id}:${r.enabled ? 'on' : 'off'}`) });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit', 'users.view']) granted.add(k);
});
afterEach(() => vi.useRealTimers());

describe('rules-12 — the experiment card writes the document beside the editor\'s draft', () => {
  it('«ابدأ تجربة», then a rename and «احفظ»: the running experiment and its day rules are still in the document', async () => {
    plant(BEFORE);
    const draft = await read(); // the editor reads the door once, when the page opens
    plant(RUNNING, '2026-12-10T11:00:00.000Z'); // «ابدأ تجربة» on the same page: a new version, written by the experiments door
    await put(renamed(draft)); // «احفظ»: the whole draft, as it was read
    expect(picture(stored())).toEqual({ experiments: ['t1:RUNNING'], dayRules: ['exp-t1-d1-a:on', 'exp-t1-d2-b:on'] });
  });

  it('«الغي التجربة», then a rename and «احفظ»: the cancelled experiment is not running again', async () => {
    plant(RUNNING);
    const draft = await read();
    plant(CANCELLED, '2026-12-10T11:00:00.000Z'); // «الغي التجربة»: the record is CANCELLED and its day rules are switched off
    await put(renamed(draft));
    expect(picture(stored())).toEqual({ experiments: ['t1:CANCELLED'], dayRules: ['exp-t1-d1-a:off', 'exp-t1-d2-b:off'] });
  });
});
