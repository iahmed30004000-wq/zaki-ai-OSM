# a-document-save-must-not-move-the-winback-or-editor-switches.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-032** — «احفظ» in the editor silently puts back a switch that was flipped after the page was read
- **A-033** — `confirmation.rules_edit` alone moves the win-back and editor switches through the document door

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * AUDIT PROOF (rules-01 / rules-02) — the engine's document door (`PUT /api/settings/confirmation-center/rules-engine`) through the real route, the real storage and the real guard.
 * Harness copied from `the-engine-door-judges-before-it-keeps.test.ts` (one company row in memory, the session and the audit sink are stand-ins).
 *
 * The rule the system states (route.ts header, storage.ts header, the switch door's own test «the switch needs confirmation.mode_switch: edit alone does not move it»):
 *   a SAVE of the rules never moves a switch — only `…/rules-engine/switch` does, with `confirmation.mode_switch`, its gate checks and its own audit row.
 * `writeEngine` keeps only `enabled` from the stored document; `winback.*` and `editor` come from whatever document the client sent.
 */

const { row, granted, logAudit, ctx } = vi.hoisted(() => ({
  row: { settings: null as string | null, writes: 0 },
  granted: new Set<string>(),
  logAudit: vi.fn(),
  ctx: { storeId: 's1' },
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
    user: { id: 'supervisor' }, companyId: 'c1', storeId: ctx.storeId, countryId: 'k1',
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

import { GET, PUT } from '@/app/api/settings/confirmation-center/rules-engine/route';
import { PUT as switchPUT } from '@/app/api/settings/confirmation-center/rules-engine/switch/route';
import { validateRule, type EngineDocument, type Rule } from '@/lib/confirmation-center/rules-engine/model';

const NOW = new Date('2026-12-01T09:00:00Z');
const req = (method: string, body: unknown) => new Request('http://localhost/x', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const rule = (id: string): Rule => {
  const r: Rule = { id, nameAr: `قاعدة ${id}`, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '10:00', to: '12:00' } } }, filters: null, then: [{ action: 'PULL', buckets: ['NEW'] }], limits: { perDay: 5 }, end: null, oneOff: false };
  const ok = validateRule(r);
  if (!ok.ok) throw new Error(ok.errorAr);
  return r;
};
type StoredDoc = { current: EngineDocument; previous: { rule: EngineDocument }[] };
const stored = (): StoredDoc => (JSON.parse(row.settings ?? '{}') as { rulesEngine: { stores: { s1: StoredDoc } } }).rulesEngine.stores.s1;
const json = async (res: Response): Promise<ReturnType<typeof JSON.parse>> => res.json();
const plant = (doc: EngineDocument) => {
  const v = { v: 1, current: doc, effectiveAt: '2026-11-30T00:00:00.000Z', savedAt: '2026-11-30T00:00:00.000Z', byUserId: null, previous: [] };
  row.settings = JSON.stringify({ rulesEngine: { v: 1, stores: { s1: v } } });
};
const base = (over: Partial<EngineDocument> = {}): EngineDocument => ({ version: 1, enabled: false, rules: [rule('r1')], plans: [], assignments: [{ id: 'as-r1', ruleId: 'r1', userIds: ['a1'], roleIds: [] }], ...over });
const editorOnly = () => {
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit']) granted.add(k);
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  row.writes = 0;
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit', 'confirmation.mode_switch', 'users.view']) granted.add(k);
});
afterEach(() => vi.useRealTimers());

describe('rules-01 — a holder of rules_edit alone moves the win-back switches through the document door', () => {
  it('the premise: without confirmation.mode_switch the switch door itself refuses her (403)', async () => {
    plant(base());
    editorOnly();
    expect((await switchPUT(req('PUT', { winbackPull: true }))).status).toBe(403);
    expect((await switchPUT(req('PUT', { winbackRules: true }))).status).toBe(403);
    expect((await switchPUT(req('PUT', { editor: true }))).status).toBe(403);
    expect(stored().current.winback).toBeUndefined();
  });

  it('PUT { change: RESTORE } with winback switches in the document must leave every switch as it was stored', async () => {
    plant(base());
    editorOnly();
    const doc = base({ winback: { pull: true, rulesOn: true, sharedPool: true, release: { enabled: true, time: '09:00', max: 500 } }, editor: { enabled: true } });
    const res = await PUT(req('PUT', { change: { kind: 'RESTORE', document: doc }, when: 'NOW' }));
    expect(res.status).toBe(200);
    const after = stored().current;
    // CORRECT behaviour: the save keeps the stored switches (none was on). Today each of them is written as the client sent it.
    expect({ pull: after.winback?.pull ?? false, rulesOn: after.winback?.rulesOn ?? false, sharedPool: after.winback?.sharedPool ?? false, release: after.winback?.release?.enabled ?? false, editor: after.editor?.enabled ?? false }).toEqual({
      pull: false,
      rulesOn: false,
      sharedPool: false,
      release: false,
      editor: false,
    });
  });
});

describe('rules-02 — a stale draft (the editor saves the WHOLE document) silently reverts a switch somebody flipped meanwhile', () => {
  it('owner turns «نزول الاسترجاع» ON while a supervisor has the editor open; her «احفظ» must not turn it OFF again', async () => {
    plant(base());
    // 1) The supervisor opens the editor: this is the document her draft starts from (winback absent = OFF).
    const draft: EngineDocument = (await json(await GET())).rulesEngine.document;
    expect(draft.winback).toBeUndefined();
    // 2) The owner flips the win-back pull ON at the switch door (mode_switch).
    expect((await switchPUT(req('PUT', { winbackPull: true }))).status).toBe(200);
    expect(stored().current.winback?.pull).toBe(true);
    const savedAtAfterSwitch = (await json(await GET())).rulesEngine.savedAt;
    // The switch does not move `savedAt`, so the editor's «حدا حفظ قبلك» notice cannot even fire for it.
    expect(savedAtAfterSwitch).toBe('2026-11-30T00:00:00.000Z');
    // 3) The supervisor renames a rule in her draft and presses «احفظ» — the editor sends the whole draft as RESTORE.
    const edited: EngineDocument = { ...draft, rules: draft.rules.map((r) => ({ ...r, nameAr: 'اسم جديد' })) };
    const res = await PUT(req('PUT', { change: { kind: 'RESTORE', document: edited }, when: 'NOW' }));
    expect(res.status).toBe(200);
    // CORRECT behaviour: the owner's switch is still ON.
    expect(stored().current.winback?.pull).toBe(true);
  });

  it('the audit row of that save says nothing about the switch it moved', async () => {
    plant(base({ winback: { pull: true, rulesOn: true } }));
    const stale = base(); // a draft read before the switches were turned on
    const res = await PUT(req('PUT', { change: { kind: 'RESTORE', document: { ...stale, rules: stale.rules.map((r) => ({ ...r, nameAr: 'اسم جديد' })) } }, when: 'NOW' }));
    expect(res.status).toBe(200);
    const line = logAudit.mock.calls[0][0] as { newData: { changes: string[] } };
    // CORRECT behaviour: either the switches did not move, or the audit line names the move. Today: they moved and the line only says the rename.
    const moved = stored().current.winback?.pull !== true || stored().current.winback?.rulesOn !== true;
    const told = line.newData.changes.some((s) => /استرجاع/.test(s));
    expect(moved && !told).toBe(false);
  });
});
```
