import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RE2a1 — THE RULES ENGINE'S DOOR, through the real routes, the real storage and the real guard; only the database (one company row in memory), the session and
 * the audit sink are stand-ins. Pinned here:
 *  · who may do what — owner · supervisor who only reads · an agent — on every verb of both routes;
 *  · a conflicting save writes NOTHING and says why in Arabic; an unreadable store is never written over;
 *  · check writes nothing; «رجّع» and a save never move the engine switch; only the switch route does, and it refuses ON while the stored rules conflict;
 *  · one audit row per change, in Arabic sentences, with no customer field and no staff name;
 *  · every other top-level key of `Company.settings` comes out byte for byte as it went in.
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

import { GET, POST, PUT } from './route';
import { GET as switchGET, PUT as switchPUT } from './switch/route';
import { rulesEngineOn } from '@/lib/confirmation-center/rules-engine/engine-switch';
import { validateRule, type Rule } from '@/lib/confirmation-center/rules-engine/model';
import { describeAction } from '@/lib/audit-view';

const NOW = new Date('2026-12-01T09:00:00Z');
const NEXT_START = '2026-12-02T06:00:00.000Z';
const SETTINGS = { ai: { provider: 'local' }, confirmationRule: { v: 1, current: { hand: 3 } }, callProof: false, messageTemplates: { welcome: 'أهلاً {name} — "q" \\ 100%' } };

const req = (method: string, body: unknown) => new Request('http://localhost/x', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const rule = (id: string, window = { from: '10:00', to: '12:00' }, over: Partial<Rule> = {}): Rule => {
  const r: Rule = { id, nameAr: `قاعدة ${id}`, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window } }, filters: null, then: [{ action: 'PULL', buckets: ['NEW'] }], limits: { perDay: 5 }, end: null, oneOff: false, ...over };
  const ok = validateRule(r);
  if (!ok.ok) throw new Error(ok.errorAr);
  return r;
};
const OUTSIDE_SHIFT = { from: '20:00', to: '22:00' };
const saveRule = (r: Rule, when: 'NOW' | 'NEXT_WORK_START' = 'NOW', who = ['a1']) => PUT(req('PUT', { change: { kind: 'SAVE_RULE', rule: r, assignment: { userIds: who, roleIds: [] } }, when }));
const flip = (enabled: unknown) => switchPUT(req('PUT', { enabled }));
const stored = () => (JSON.parse(row.settings ?? '{}') as { rulesEngine?: { stores: { s1: { current: { enabled: boolean; rules: Rule[]; plans: { id: string }[] }; previous: { rule: { enabled: boolean } }[]; effectiveAt: string } } } }).rulesEngine?.stores.s1;
const json = async (res: Response): Promise<ReturnType<typeof JSON.parse>> => res.json();
const plant = (rules: Rule[], assigned: string[], enabled = false) => {
  const doc = { version: 1, enabled, rules, plans: [], assignments: rules.map((r) => ({ id: `as-${r.id}`, ruleId: r.id, userIds: assigned, roleIds: [] })) };
  const v = { v: 1, current: doc, effectiveAt: '2026-11-30T00:00:00.000Z', savedAt: '2026-11-30T00:00:00.000Z', byUserId: null, previous: [] };
  row.settings = JSON.stringify({ ...SETTINGS, rulesEngine: { v: 1, stores: { s1: v } } });
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  ctx.storeId = 's1';
  limit.allowed = true;
  row.settings = JSON.stringify(SETTINGS);
  row.writes = 0;
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit', 'confirmation.mode_switch', 'users.view']) granted.add(k);
});
afterEach(() => vi.useRealTimers());

describe('who may do what', () => {
  const asSupervisor = () => {
    granted.clear();
    granted.add('confirmation.rules_view');
  };
  const verbs: [string, () => Promise<Response>][] = [
    ['PUT', () => saveRule(rule('r1'))],
    ['POST check', () => POST(req('POST', { action: 'check' }))],
    ['POST revert', () => POST(req('POST', { action: 'revert' }))],
    ['switch PUT', () => flip(true)],
  ];

  it.each(verbs)('NEGATIVE: a supervisor who only reads — %s is 403, nothing written, no audit', async (_n, call) => {
    asSupervisor();
    expect((await call()).status).toBe(403);
    expect(row.settings).toBe(JSON.stringify(SETTINGS));
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('a supervisor reads the door and the switch, and is told she may not edit nor move it', async () => {
    asSupervisor();
    expect(await json(await GET())).toMatchObject({ canEdit: false, rulesEngine: { enabled: false } });
    expect(await json(await switchGET())).toMatchObject({ rulesEngineSwitch: { canSwitch: false } });
  });

  it('«edit» without «view» is a contradiction: 403', async () => {
    granted.delete('confirmation.rules_view');
    expect((await saveRule(rule('r1'))).status).toBe(403);
  });

  it('the switch needs confirmation.mode_switch: edit alone does not move it', async () => {
    granted.delete('confirmation.mode_switch');
    expect((await flip(true)).status).toBe(403);
    expect((await saveRule(rule('r1'))).status).toBe(200);
  });

  it.each([...verbs, ['GET', () => GET()], ['switch GET', () => switchGET()]] as [string, () => Promise<Response>][])('NEGATIVE: an agent token — %s is 403', async (_n, call) => {
    granted.clear();
    for (const k of ['confirmation.pull', 'confirmation.work']) granted.add(k);
    expect((await call()).status).toBe(403);
    expect(row.settings).toBe(JSON.stringify(SETTINGS));
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('too many presses: 429 with Retry-After, nothing written', async () => {
    limit.allowed = false;
    for (const call of [() => GET(), () => saveRule(rule('r1')), () => POST(req('POST', { action: 'check' })), () => flip(true), () => switchGET()]) {
      const res = await call();
      expect(res.status).toBe(429);
      expect(res.headers.get('Retry-After')).toBe('7');
    }
    expect(row.writes).toBe(0);
  });
});

describe('GET', () => {
  it('a store nobody saved anything for: the empty document, off, no pending, what is wired, and the next work start', async () => {
    const out = await json(await GET());
    expect(out.rulesEngine).toMatchObject({ storeId: 's1', enabled: false, document: { rules: [], plans: [], assignments: [] }, conflicts: [], pending: null, previous: [], unreadable: false, nextWorkStart: NEXT_START });
    // RE2a2: the pull deals the shared buckets by the engine — what has a proof is listed, and what has none is not.
    expect(out.rulesEngine.wired).toEqual(expect.arrayContaining(['bucket:NEW', 'bucket:DEFERRED_DUE', 'bucket:NO_ANSWER_DUE', 'action:PULL', 'action:QUOTA', 'piece:NEWEST']));
    expect(out.rulesEngine.wired).toEqual(expect.arrayContaining(['bucket:WINBACK_NEW', 'bucket:WINBACK_OLD']));
    expect(out.rulesEngine.wired).toContain('bucket:RETURNS');
    expect(out.rulesEngine.wired).not.toContain('bucket:ISSUES');
    expect(out.rulesEngine.wired).toContain('action:NOTIFY'); // RE5b
    expect(out.rulesEngine.wired).not.toContain('action:LIST');
    expect(out.canEdit).toBe(true);
  });

  it('answers the in-force document, the pending one with its moment, the versions, and the conflicts of each against the real desk', async () => {
    await saveRule(rule('r1'));
    await saveRule(rule('r2', { from: '13:00', to: '14:00' }), 'NEXT_WORK_START');
    const out = (await json(await GET())).rulesEngine;
    expect(out.document.rules.map((r: Rule) => r.id)).toEqual(['r1']);
    expect(out.pending.document.rules.map((r: Rule) => r.id)).toEqual(['r1', 'r2']);
    expect(out.pending.effectiveAt).toBe(NEXT_START);
    expect(out.previous).toHaveLength(2);
    expect(out.conflicts.filter((c: { severity: string }) => c.severity === 'ERROR')).toEqual([]);
  });

  it('names of staff in the conflicts follow users.view: without it she is «الموظفة رقم N»', async () => {
    plant([rule('bad', OUTSIDE_SHIFT)], ['a1'], false);
    const seen = JSON.stringify((await json(await GET())).rulesEngine.conflicts);
    expect(seen).toContain('ألف');
    granted.delete('users.view');
    const hidden = JSON.stringify((await json(await GET())).rulesEngine.conflicts);
    expect(hidden).not.toContain('ألف');
    expect(hidden).toContain('الموظفة رقم 1');
  });

  it('a stored value this build cannot read reads as off and says so', async () => {
    row.settings = JSON.stringify({ ...SETTINGS, rulesEngine: { v: 2, stores: {} } });
    expect((await json(await GET())).rulesEngine).toMatchObject({ enabled: false, unreadable: true });
  });
});

describe('PUT — a change goes only through saveEngine → applyChange', () => {
  it('happy: the rule is stored, read back by storage, answered, with one audit row in Arabic sentences and no customer field', async () => {
    const res = await saveRule(rule('r1'));
    expect(res.status).toBe(200);
    expect(stored()!.current.rules.map((r) => r.id)).toEqual(['r1']);
    expect((await json(res)).rulesEngine.document.rules[0].id).toBe('r1');
    expect(logAudit).toHaveBeenCalledTimes(1);
    const line: unknown = logAudit.mock.calls[0][0];
    expect(line).toMatchObject({
      action: 'RULES_ENGINE_CHANGED', companyId: 'c1', userId: 'owner', entity: 'Store', entityId: 's1',
      previousData: { enabled: false, rules: 0, plans: 0 },
      newData: { did: 'SAVED', changes: ['انضافت القاعدة «قاعدة r1»'], when: 'NOW', rules: 1, plans: 0 },
    });
    expect(JSON.stringify(line)).not.toMatch(/ألف|باء|phone|address|customer/);
    expect(describeAction('RULES_ENGINE_CHANGED', 'Store')).toContain('المحرك الجديد');
  });

  it('the default moment is the next work start: the change waits, the version in force stays', async () => {
    await saveRule(rule('r1'));
    const res = await PUT(req('PUT', { change: { kind: 'SET_PLAN', plan: { id: 'p1', nameAr: 'خطة', enabled: false, ruleIds: ['r1'] } } }));
    expect(res.status).toBe(200);
    const out = (await json(res)).rulesEngine;
    expect(out.pending.effectiveAt).toBe(NEXT_START);
    expect(out.document.plans).toEqual([]);
  });

  it('the typed edits: edit, switch a rule, assign, plan, remove, and the whole document back', async () => {
    await saveRule(rule('r1'));
    const edit = (change: unknown) => PUT(req('PUT', { change, when: 'NOW' }));
    expect((await edit({ kind: 'EDIT_RULE', ruleId: 'r1', patch: { nameAr: 'اسم جديد' } })).status).toBe(200);
    expect(stored()!.current.rules[0].nameAr).toBe('اسم جديد');
    expect((await edit({ kind: 'SWITCH_RULE', ruleId: 'r1', enabled: false })).status).toBe(200);
    expect(stored()!.current.rules[0].enabled).toBe(false);
    expect((await edit({ kind: 'ASSIGN', ruleId: 'r1', userIds: ['a1', 'a2'], roleIds: [] })).status).toBe(200);
    expect((await edit({ kind: 'SET_PLAN', plan: { id: 'p1', nameAr: 'خطة', enabled: true, ruleIds: ['r1'] } })).status).toBe(200);
    expect((await edit({ kind: 'SWITCH_PLAN', planId: 'p1' })).status).toBe(200);
    expect((await edit({ kind: 'REMOVE_RULE', ruleId: 'r1' })).status).toBe(200);
    expect(stored()!.current.rules).toEqual([]);
    const whole = { version: 1, enabled: true, rules: [rule('w1')], plans: [], assignments: [{ id: 'as-w1', ruleId: 'w1', userIds: ['a2'], roleIds: [] }] };
    expect((await edit({ kind: 'RESTORE', document: whole })).status).toBe(200);
    expect(stored()!.current.rules.map((r) => r.id)).toEqual(['w1']);
    expect(stored()!.current.enabled).toBe(false);
  });

  it('REMOVE_PLAN at the real door: refused in Arabic while it is on or lists a rule; removed (audited, undoable) otherwise', async () => {
    await saveRule(rule('r1'));
    const edit = (change: unknown) => PUT(req('PUT', { change, when: 'NOW' }));
    await edit({ kind: 'SET_PLAN', plan: { id: 'p1', nameAr: 'خطة الصباح', enabled: true, ruleIds: [] } });
    await edit({ kind: 'SET_PLAN', plan: { id: 'p2', nameAr: 'خطة المسا', enabled: false, ruleIds: ['r1'] } });
    const on = await edit({ kind: 'REMOVE_PLAN', planId: 'p1' });
    expect(on.status).toBe(409);
    expect(JSON.stringify(await json(on))).toMatch(/الشغّالة/);
    const full = await edit({ kind: 'REMOVE_PLAN', planId: 'p2' });
    expect(full.status).toBe(409);
    expect(stored()!.current.plans).toHaveLength(2);
    expect((await edit({ kind: 'REMOVE_PLAN', planId: 'ghost' })).status).toBe(400);
    await edit({ kind: 'SET_PLAN', plan: { id: 'p2', nameAr: 'خطة المسا', enabled: false, ruleIds: [] } });
    logAudit.mockClear();
    expect((await edit({ kind: 'REMOVE_PLAN', planId: 'p2' })).status).toBe(200);
    expect(stored()!.current.plans.map((p) => p.id)).toEqual(['p1']);
    expect(logAudit.mock.calls[0][0]).toMatchObject({ newData: { did: 'PLAN_REMOVED', changes: ['انحذفت الخطة «خطة المسا»'] } });
    const back = await POST(req('POST', { action: 'revert', version: 0 }));
    expect(back.status).toBe(200);
    expect(stored()!.current.plans.map((p) => p.id)).toEqual(['p1', 'p2']);
  });

  it('NEGATIVE: a conflicting save is 409 RULE_CONFLICTS with the Arabic sentences — nothing written, no audit', async () => {
    const before = row.settings;
    const res = await saveRule(rule('bad', OUTSIDE_SHIFT));
    expect(res.status).toBe(409);
    const out = await json(res);
    expect(out.code).toBe('RULE_CONFLICTS');
    expect(out.conflicts.length).toBeGreaterThan(0);
    expect(out.conflicts[0].messageAr).toMatch(/^ما انحفظ: /);
    expect(row.settings).toBe(before);
    expect(row.writes).toBe(0);
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('NEGATIVE: a pending change is judged too — a bad one scheduled for later is refused now', async () => {
    expect((await saveRule(rule('bad', OUTSIDE_SHIFT), 'NEXT_WORK_START')).status).toBe(409);
    expect(row.writes).toBe(0);
  });

  it('NEGATIVE: a stored value this build cannot read is never written over: 409 CENTER_UNREADABLE', async () => {
    row.settings = JSON.stringify({ ...SETTINGS, rulesEngine: { v: 2, stores: { s1: { newer: true } } } });
    const before = row.settings;
    const res = await saveRule(rule('r1'));
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe('CENTER_UNREADABLE');
    expect(row.settings).toBe(before);
    expect(logAudit).not.toHaveBeenCalled();
  });

  it.each([
    ['no body', undefined],
    ['no change', {}],
    ['an unknown kind', { change: { kind: 'DROP_EVERYTHING' } }],
    ['an unknown field', { change: { kind: 'REMOVE_RULE', ruleId: 'r1', force: true } }],
    ['a bad moment', { change: { kind: 'REMOVE_RULE', ruleId: 'r1' }, when: 'YESTERDAY' }],
    ['a rule the model refuses', { change: { kind: 'SAVE_RULE', rule: { id: 'x' } } }],
    ['an edit of a rule that is not there', { change: { kind: 'EDIT_RULE', ruleId: 'ghost', patch: { nameAr: 'x' } } }],
    ['an edit that moves the id', { change: { kind: 'EDIT_RULE', ruleId: 'r1', patch: { id: 'other' } } }],
    ['an edit the model refuses', { change: { kind: 'EDIT_RULE', ruleId: 'r1', patch: { limits: { perDay: -4 } } } }],
    ['a document the model refuses', { change: { kind: 'RESTORE', document: { version: 1 } } }],
  ])('400 for %s — nothing written', async (_what, body) => {
    await saveRule(rule('r1'));
    const before = row.settings;
    logAudit.mockClear();
    const res = await PUT(body === undefined ? new Request('http://localhost/x', { method: 'PUT', body: '{not json' }) : req('PUT', body));
    expect(res.status).toBe(400);
    expect((await json(res)).code).toBe('INVALID_RULES_ENGINE_CHANGE');
    expect(row.settings).toBe(before);
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('every other top-level key of Company.settings comes out byte for byte, and the engine key is the only one added', async () => {
    await saveRule(rule('r1'));
    await saveRule(rule('r2', { from: '13:00', to: '14:00' }));
    const parsed = JSON.parse(row.settings!) as Record<string, unknown>;
    for (const [k, v] of Object.entries(SETTINGS)) expect(JSON.stringify(parsed[k])).toBe(JSON.stringify(v));
    expect(Object.keys(parsed)).toEqual([...Object.keys(SETTINGS), 'rulesEngine']);
  });

  it('no store picked: 400 STORE_REQUIRED', async () => {
    ctx.storeId = '';
    expect((await json(await saveRule(rule('r1')))).code).toBe('STORE_REQUIRED');
    expect((await GET()).status).toBe(400);
  });
});

describe('POST check — writes nothing', () => {
  it('a clean change: no conflicts; a conflicting one: its sentences; the store is untouched either way', async () => {
    const before = row.settings;
    const ok = await json(await POST(req('POST', { action: 'check', change: { kind: 'SAVE_RULE', rule: rule('r1'), assignment: { userIds: ['a1'], roleIds: [] } }, when: 'NOW' })));
    expect(ok.conflicts).toEqual([]);
    const bad = await json(await POST(req('POST', { action: 'check', change: { kind: 'SAVE_RULE', rule: rule('bad', OUTSIDE_SHIFT), assignment: { userIds: ['a1'], roleIds: [] } } })));
    expect(bad.conflicts.length).toBeGreaterThan(0);
    expect(row.settings).toBe(before);
    expect(row.writes).toBe(0);
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('with no change it reports what is wrong with the stored rules now', async () => {
    plant([rule('bad', OUTSIDE_SHIFT)], ['a1']);
    const out = await json(await POST(req('POST', { action: 'check' })));
    expect(out.conflicts.some((c: { severity: string }) => c.severity === 'ERROR')).toBe(true);
  });

  it('400 for a malformed check and for an unknown action', async () => {
    expect((await POST(req('POST', { action: 'check', change: { kind: 'NOPE' } }))).status).toBe(400);
    expect((await json(await POST(req('POST', { action: 'explode' })))).code).toBe('UNKNOWN_ACTION');
    expect((await json(await POST(req('POST', {})))).code).toBe('UNKNOWN_ACTION');
  });
});

describe('POST revert — cancels or restores, judged again, never moves the switch', () => {
  it('with a change waiting and no version: it is cancelled and the version in force stays; the audit row says so', async () => {
    await saveRule(rule('r1'));
    await saveRule(rule('r2', { from: '13:00', to: '14:00' }), 'NEXT_WORK_START');
    logAudit.mockClear();
    const res = await POST(req('POST', { action: 'revert' }));
    expect(res.status).toBe(200);
    const out = (await json(res)).rulesEngine;
    expect(out.pending).toBeNull();
    expect(out.document.rules.map((r: Rule) => r.id)).toEqual(['r1']);
    expect(logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: 'RULES_ENGINE_CHANGED', newData: expect.objectContaining({ did: 'CANCELLED' }) }));
  });

  it('a version comes back as a NEW version', async () => {
    await saveRule(rule('r1'));
    await saveRule(rule('r2', { from: '13:00', to: '14:00' }));
    const res = await POST(req('POST', { action: 'revert', version: 0, when: 'NOW' }));
    expect(res.status).toBe(200);
    expect(stored()!.current.rules.map((r) => r.id)).toEqual(['r1']);
    expect(stored()!.previous.length).toBeGreaterThanOrEqual(2);
    expect(logAudit).toHaveBeenLastCalledWith(expect.objectContaining({ newData: expect.objectContaining({ did: 'REVERTED', version: 0 }) }));
  });

  it('NEGATIVE: a version that no longer holds is 409 RULE_CONFLICTS and nothing is written', async () => {
    await saveRule(rule('r1'));
    // The desk changed since: the kept version now contradicts it.
    const s = JSON.parse(row.settings!) as { rulesEngine: { stores: { s1: { previous: { rule: unknown; replacedAt: string; byUserId: null }[]; current: unknown } } } };
    const bad = { version: 1, enabled: false, rules: [rule('bad', OUTSIDE_SHIFT)], plans: [], assignments: [{ id: 'as-bad', ruleId: 'bad', userIds: ['a1'], roleIds: [] }] };
    s.rulesEngine.stores.s1.previous = [{ rule: bad, replacedAt: '2026-11-29T00:00:00.000Z', byUserId: null }];
    row.settings = JSON.stringify(s);
    const before = row.settings;
    logAudit.mockClear();
    const res = await POST(req('POST', { action: 'revert', version: 0, when: 'NOW' }));
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe('RULE_CONFLICTS');
    expect(row.settings).toBe(before);
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('NEGATIVE: a version that does not exist is 409 NO_SUCH_VERSION; a bad number is 400', async () => {
    await saveRule(rule('r1'));
    expect((await json(await POST(req('POST', { action: 'revert', version: 7, when: 'NOW' })))).code).toBe('NO_SUCH_VERSION');
    expect((await POST(req('POST', { action: 'revert', version: -1 }))).status).toBe(400);
    expect((await POST(req('POST', { action: 'revert', version: 'x' }))).status).toBe(400);
    expect((await POST(req('POST', { action: 'revert', when: 'LATER' }))).status).toBe(400);
  });

  it('a save, a cancel and a restore never move the engine switch — on stays on, off stays off, in every version', async () => {
    await saveRule(rule('r1'));
    expect((await flip(true)).status).toBe(200);
    await saveRule(rule('r2', { from: '13:00', to: '14:00' }), 'NEXT_WORK_START');
    await POST(req('POST', { action: 'revert' }));
    await saveRule(rule('r3', { from: '15:00', to: '16:00' }));
    await POST(req('POST', { action: 'revert', version: 0, when: 'NOW' }));
    expect(stored()!.current.enabled).toBe(true);
    expect(stored()!.previous.every((p) => p.rule.enabled)).toBe(true);
    await flip(false);
    await POST(req('POST', { action: 'revert', version: 0, when: 'NOW' }));
    expect(stored()!.current.enabled).toBe(false);
  });
});

describe('the engine switch', () => {
  it('turns on at once with one audit row (who, store, from, to), and off again; it adds no version and moves no rule', async () => {
    await saveRule(rule('r1'));
    const versions = stored()!.previous.length;
    logAudit.mockClear();
    const res = await flip(true);
    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({ rulesEngineSwitch: { storeId: 's1', enabled: true, canSwitch: true, unreadable: false } });
    expect(logAudit).toHaveBeenCalledTimes(1);
    expect(logAudit).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'RULES_ENGINE_SWITCHED', companyId: 'c1', userId: 'owner', entity: 'Store', entityId: 's1', previousData: { rulesEngine: false }, newData: { rulesEngine: true } }));
    expect(describeAction('RULES_ENGINE_SWITCHED', 'Store')).toBe('تشغيل أو إطفاء المحرك الجديد لمتجر');
    expect(stored()!.previous).toHaveLength(versions);
    expect(stored()!.current.rules.map((r) => r.id)).toEqual(['r1']);
    expect((await json(await switchGET())).rulesEngineSwitch.enabled).toBe(true);

    expect((await flip(false)).status).toBe(200);
    expect(logAudit).toHaveBeenLastCalledWith(expect.objectContaining({ previousData: { rulesEngine: true }, newData: { rulesEngine: false } }));
    expect(stored()!.current.enabled).toBe(false);
  });

  it('a store with nothing stored is turned on with an empty document, and «off» there writes nothing', async () => {
    expect((await flip(false)).status).toBe(200);
    expect(row.writes).toBe(0);
    expect((await flip(true)).status).toBe(200);
    expect(stored()!.current).toMatchObject({ enabled: true, rules: [] });
  });

  it('NEGATIVE: turning ON while the stored document has an ERROR conflict is 409 RULE_CONFLICTS — nothing written, no audit', async () => {
    plant([rule('bad', OUTSIDE_SHIFT)], ['a1'], false);
    const before = row.settings;
    const res = await flip(true);
    expect(res.status).toBe(409);
    const out = await json(res);
    expect(out.code).toBe('RULE_CONFLICTS');
    expect(out.conflicts.length).toBeGreaterThan(0);
    expect(row.settings).toBe(before);
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('«إطفاء» is one press with no conflict check: refused never, because some rule is wrong', async () => {
    plant([rule('bad', OUTSIDE_SHIFT)], ['a1'], true);
    expect((await flip(false)).status).toBe(200);
    expect(stored()!.current.enabled).toBe(false);
    expect(logAudit).toHaveBeenCalledTimes(1);
  });

  it('saying what it already is writes nothing and logs nothing', async () => {
    await flip(true);
    const before = row.settings;
    logAudit.mockClear();
    expect((await flip(true)).status).toBe(200);
    expect(row.settings).toBe(before);
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('what the pull will ask (`rulesEngineOn`) reads exactly what the door wrote', async () => {
    expect(await rulesEngineOn('c1', 's1')).toBe(false);
    await flip(true);
    expect(await rulesEngineOn('c1', 's1')).toBe(true);
    await saveRule(rule('r1'));
    expect(await rulesEngineOn('c1', 's1')).toBe(true);
    await flip(false);
    expect(await rulesEngineOn('c1', 's1')).toBe(false);
  });

  it.each([['a word', 'yes'], ['nothing', undefined], ['a number', 1]])('400 for %s — nothing written', async (_w, v) => {
    expect((await flip(v)).status).toBe(400);
    expect(row.writes).toBe(0);
  });

  it('a stored value this build cannot read is never written over: 409 CENTER_UNREADABLE', async () => {
    row.settings = JSON.stringify({ ...SETTINGS, rulesEngine: { v: 2, stores: { s1: { newer: true } } } });
    const before = row.settings;
    const res = await flip(true);
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe('CENTER_UNREADABLE');
    expect(row.settings).toBe(before);
    expect((await json(await switchGET())).rulesEngineSwitch).toMatchObject({ enabled: false, unreadable: true });
  });
});
