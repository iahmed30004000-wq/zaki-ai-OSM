import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The mode door. A negative test per guard: no switch key / no rules_view / no explicit confirm / a bad mode / AI while the validator refuses it /
 * a pending rules change — each answers its refusal and writes nothing, and nothing is audited. And the positive: the rules are kept, one audit row.
 */
const m = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  can: vi.fn(),
  hasFullAccess: vi.fn(),
  requireContext: vi.fn(),
  logAudit: vi.fn(),
  readDeskAgents: vi.fn(),
  readOfferPrices: vi.fn(),
  stored: { doc: null as unknown },
}));
vi.mock('@/lib/authorization', () => ({ requirePermission: m.requirePermission, can: m.can, hasFullAccess: m.hasFullAccess }));
vi.mock('@/lib/geo-context', () => ({ requireContext: m.requireContext }));
vi.mock('@/lib/audit', () => ({ logAudit: m.logAudit }));
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/lib/confirmation-center/desk-context', () => ({ readDeskAgents: m.readDeskAgents, readOfferPrices: m.readOfferPrices }));
vi.mock('@/lib/confirmation-center/store-settings', async (orig) => ({
  ...(await orig<typeof import('@/lib/confirmation-center/store-settings')>()),
  readStoreCenter: async () => ({ doc: m.stored.doc, unreadable: false }),
  changeStoreCenter: async (_c: string, _s: string, next: (d: unknown) => unknown) => {
    const out = next(m.stored.doc);
    if (out) m.stored.doc = out;
    return { written: !!out, doc: m.stored.doc };
  },
}));

import { GET, PUT } from './route';
import { CENTER_SETTINGS_TODAY } from '@/lib/confirmation-center/settings-model';

const agent = { id: 'a1', name: 'A', workFrom: '09:00', workTo: '17:00' };
const put = (body: unknown) => PUT(new Request('http://x', { method: 'PUT', body: JSON.stringify(body) }));
const docOf = (rule: object, effectiveAt = '2026-01-01T00:00:00.000Z') => ({ v: 1, current: rule, effectiveAt, savedAt: effectiveAt, byUserId: 'u0', previous: [] });

let n = 0;
beforeEach(() => {
  vi.resetAllMocks();
  m.stored.doc = null;
  m.requireContext.mockResolvedValue({ user: { id: `u-${++n}` }, companyId: 'c1', storeId: 's1', country: 'JO' });
  m.requirePermission.mockResolvedValue({});
  m.can.mockReturnValue(true);
  m.hasFullAccess.mockReturnValue(true);
  m.readDeskAgents.mockResolvedValue([agent]);
  m.readOfferPrices.mockResolvedValue([]);
});

const deny = (...keys: string[]) =>
  m.requirePermission.mockImplementation(async (k: string) => {
    if (keys.includes(k)) throw new Error(`Forbidden: missing required permission ${k}`);
    return {};
  });
const untouched = () => {
  expect(m.logAudit).not.toHaveBeenCalled();
};

describe('PUT guards', () => {
  it('without confirmation.mode_switch: 403, nothing stored or audited', async () => {
    deny('confirmation.mode_switch');
    expect((await put({ mode: 'MANUAL', confirm: true })).status).toBe(403);
    expect(m.stored.doc).toBeNull();
    untouched();
  });
  it('mode_switch without rules_view: 403 (the view key is asked first)', async () => {
    deny('confirmation.rules_view');
    expect((await put({ mode: 'MANUAL', confirm: true })).status).toBe(403);
    expect(m.requirePermission.mock.calls[0][0]).toBe('confirmation.rules_view');
    expect(m.stored.doc).toBeNull();
  });
  it('without the explicit confirm step: 400', async () => {
    for (const confirm of [undefined, false, 'true', 1]) expect((await put({ mode: 'MANUAL', confirm })).status).toBe(400);
    expect(m.stored.doc).toBeNull();
    untouched();
  });
  it('a bad mode or sub-mode: 400', async () => {
    expect((await put({ mode: 'NOPE', confirm: true })).status).toBe(400);
    expect((await put({ mode: 'MANUAL', manualSubMode: 'X', confirm: true })).status).toBe(400);
    untouched();
  });
  it('into AI without full access: 403, nothing stored, no audit row — while MANUAL and RULES stay 200 for the same person', async () => {
    m.hasFullAccess.mockReturnValue(false);
    const res = await put({ mode: 'AI', confirm: true });
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('AI_MODE_NEEDS_FULL_ACCESS');
    expect(m.stored.doc).toBeNull();
    untouched();
    expect((await put({ mode: 'MANUAL', confirm: true })).status).toBe(200);
    expect((await put({ mode: 'RULES', confirm: true })).status).toBe(200);
    expect(m.logAudit).toHaveBeenCalledTimes(2);
  });
  it('into AI with full access: saved, rules kept, one audit row; away from AI needs no full access', async () => {
    const res = await put({ mode: 'AI', confirm: true });
    expect(res.status).toBe(200);
    expect((await res.json()).mode.mode).toBe('AI');
    expect(m.logAudit).toHaveBeenCalledTimes(1);
    m.hasFullAccess.mockReturnValue(false);
    expect((await put({ mode: 'RULES', confirm: true })).status).toBe(200);
  });
  it('a rules change waiting for its moment: 409, the pending change is not replaced', async () => {
    const future = new Date(Date.now() + 3_600_000).toISOString();
    m.stored.doc = { ...docOf({ ...CENTER_SETTINGS_TODAY, mode: 'MANUAL' }, future), previous: [{ rule: CENTER_SETTINGS_TODAY, replacedAt: future, byUserId: null }] };
    const before = JSON.stringify(m.stored.doc);
    const res = await put({ mode: 'MANUAL', confirm: true });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('RULES_CHANGE_PENDING');
    expect(JSON.stringify(m.stored.doc)).toBe(before);
    untouched();
  });
  it('no store chosen: 400', async () => {
    m.requireContext.mockResolvedValue({ user: { id: 'ux' }, companyId: 'c1', storeId: null, country: 'JO' });
    expect((await put({ mode: 'MANUAL', confirm: true })).status).toBe(400);
  });
});

describe('PUT switching', () => {
  it('moves only the mode, keeps every saved rule and the girls’ flow, and audits who/from/to/store', async () => {
    const rules = { ...CENTER_SETTINGS_TODAY, agentFlow: 'NEW', pullOrder: ['NEW', 'WINBACK'], numbers: null };
    m.stored.doc = docOf(rules);
    const res = await put({ mode: 'MANUAL', manualSubMode: 'AGENTS_PICK', confirm: true });
    expect(res.status).toBe(200);
    const doc = m.stored.doc as { current: Record<string, unknown>; previous: { rule: unknown }[] };
    expect(doc.current).toEqual({ ...rules, mode: 'MANUAL', manualSubMode: 'AGENTS_PICK' });
    expect(doc.previous[0].rule).toEqual(rules);
    expect(m.logAudit).toHaveBeenCalledTimes(1);
    const row = m.logAudit.mock.calls[0][0];
    expect(row).toMatchObject({ companyId: 'c1', entityId: 's1', action: 'CONFIRMATION_MODE_SWITCHED' });
    expect(row.userId).toMatch(/^u-/);
    expect(row.newData).toMatchObject({ storeId: 's1', modeFrom: 'RULES', modeTo: 'MANUAL', manualSubModeFrom: 'SUPERVISOR_ASSIGNS', manualSubModeTo: 'AGENTS_PICK' });
  });
  it('the same mode again: nothing written, nothing audited', async () => {
    const res = await put({ mode: 'RULES', confirm: true });
    expect(res.status).toBe(200);
    expect((await res.json()).changed).toBe(false);
    expect(m.stored.doc).toBeNull();
    untouched();
  });
  it('a sub-mode change inside MANUAL keeps the mode', async () => {
    m.stored.doc = docOf({ ...CENTER_SETTINGS_TODAY, mode: 'MANUAL' });
    expect((await put({ mode: 'MANUAL', manualSubMode: 'AGENTS_PICK', confirm: true })).status).toBe(200);
    expect((m.stored.doc as { current: { manualSubMode: string } }).current.manualSubMode).toBe('AGENTS_PICK');
  });
});

describe('GET', () => {
  it('the owner’s answer: the mode, since, canSwitch, and AI is refused to a viewer without full access only', async () => {
    m.stored.doc = docOf({ ...CENTER_SETTINGS_TODAY, mode: 'MANUAL' }, '2026-02-02T08:00:00.000Z');
    const body = await (await GET()).json();
    expect(body.mode).toMatchObject({ storeId: 's1', mode: 'MANUAL', manualSubMode: 'SUPERVISOR_ASSIGNS', canSwitch: true, pendingRules: false });
    expect(body.mode.aiRefusedAr).toBeNull();
    m.hasFullAccess.mockReturnValue(false);
    expect(typeof (await (await GET()).json()).mode.aiRefusedAr).toBe('string');
  });
  it('a supervisor with supervise + monitor reads it; canSwitch follows her keys', async () => {
    m.requirePermission.mockImplementation(async (k: string) => {
      if (k === 'confirmation.rules_view') throw new Error('Forbidden');
      return {};
    });
    m.can.mockReturnValue(false);
    const res = await GET();
    expect(res.status).toBe(200);
    expect((await res.json()).mode.canSwitch).toBe(false);
  });
  it('an agent (none of the keys): 403', async () => {
    m.requirePermission.mockImplementation(async (k: string) => {
      if (k === 'confirmation.rules_view' || k === 'team.monitor') throw new Error(`Forbidden: ${k}`);
      return {};
    });
    expect((await GET()).status).toBe(403);
  });
});
