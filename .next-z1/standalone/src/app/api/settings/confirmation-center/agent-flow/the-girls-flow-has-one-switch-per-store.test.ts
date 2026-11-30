import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * THE SWITCH OF THE GIRLS' NEW FLOW (30/11), through the real doors and the real store document:
 *  · `agentFlowOn` is false for everything but a store somebody turned on — and for any failure (fails closed);
 *  · only `confirmation.rules_view` + `confirmation.mode_switch` move it; one audit row with from and to;
 *  · «إطفاء» acts at once, whatever else is waiting or wrong, and nothing else of the rules moves;
 *  · a rules save, a pending change reaching its moment and «رجّع» never turn it on or off.
 */

const { store, granted, logAudit, db, ctx, desk } = vi.hoisted(() => {
  const store = { all: {} as Record<string, unknown>, broken: false, throws: false };
  const db = {
    confirmationRule: { findMany: async () => [] },
    user: { findMany: async () => [] },
    company: {
      findUnique: vi.fn(async () => {
        if (store.throws) throw new TypeError('secret detail');
        return { settings: store.broken ? '{not json' : JSON.stringify(store.all) };
      }),
    },
  };
  return { store, granted: new Set<string>(), logAudit: vi.fn(), db, ctx: { storeId: 's1' }, desk: { people: [] as { id: string; name: string }[] } };
});

vi.mock('@/lib/db', () => ({ db }));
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
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: true, retryAfterSec: 0 }) }));
vi.mock('@/lib/company-settings', () => ({
  updateCompanySettings: async (_c: string, key: string, change: (cur: unknown) => unknown) => {
    const next = change(structuredClone(store.all[key]));
    if (next === undefined) delete store.all[key];
    else store.all[key] = next;
    return next;
  },
}));
vi.mock('@/lib/confirmation-center/desk-context', () => ({
  readDeskAgents: async () => desk.people.map((p) => ({ ...p, workFrom: 540, workTo: 1020, takesWinback: true, noAnswerHour: null, winbackHour: null })),
  readOfferPrices: async () => [],
}));

vi.mock('@/lib/confirmation-center/rules-view', async (original) => ({
  ...(await original<typeof import('@/lib/confirmation-center/rules-view')>()),
  readRoutingWindows: async () => [],
  readDeskDay: async () => ({ checkedIn: new Set<string>(), shifts: new Map(), roles: new Map() }),
  readModeSince: async () => null,
}));
import { GET, PUT } from './route';
import * as rules from '../route';
import { agentFlowOn } from '@/lib/confirmation-center/agent-flow';
import { CENTER_SETTINGS_TODAY, validateCenterSettings } from '@/lib/confirmation-center/settings-model';
import { describeAction } from '@/lib/audit-view';

const NOW = new Date('2026-11-19T12:00:00+03:00');
const NEXT_START = new Date('2026-11-22T09:00:00+03:00');

const req = (method: string, body: unknown) => new Request('http://localhost/x', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const flip = (flow: unknown) => PUT(req('PUT', { flow }));
const value = (over: Record<string, unknown> = {}) => ({ ...structuredClone(CENTER_SETTINGS_TODAY), ...over });
const saveRules = (settings: unknown, when = 'NOW') => rules.PUT(req('PUT', { settings, when }));
const revert = () => rules.POST(req('POST', { action: 'revert' }));
const on = () => agentFlowOn('c1', 's1');
const stored = () => (store.all.confirmationCenter as { stores: Record<string, { current: Record<string, unknown>; previous: { rule: Record<string, unknown> }[] }> } | undefined)?.stores.s1;
const hour = { start: '12:00', slotMinutes: 60, agentsAtOnce: 1, newInterrupts: false };

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  ctx.storeId = 's1';
  store.all = { confirmationRule: { v: 1, untouched: true } };
  store.broken = false;
  store.throws = false;
  desk.people = [{ id: 'a', name: 'ألف' }, { id: 'b', name: 'باء' }];
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit', 'confirmation.mode_switch', 'users.view']) granted.add(k);
});
afterEach(() => vi.useRealTimers());

describe('agentFlowOn fails closed', () => {
  it('nothing saved, a store saved without it, another store: off', async () => {
    expect(await on()).toBe(false);
    await saveRules(value({ mode: 'MANUAL' }));
    expect(await on()).toBe(false);
    await flip('NEW');
    expect(await agentFlowOn('c1', 's2')).toBe(false);
    expect(await agentFlowOn('c1', '')).toBe(false);
    expect(await agentFlowOn('', 's1')).toBe(false);
  });

  it('an unreadable stored value, broken JSON, or a database that throws: off — and only the kind of failure is logged', async () => {
    await flip('NEW');
    expect(await on()).toBe(true);
    const good = structuredClone(store.all.confirmationCenter);
    store.all.confirmationCenter = { v: 2, stores: { s1: { newer: true } } };
    expect(await on()).toBe(false);
    store.all.confirmationCenter = good;
    store.broken = true;
    expect(await on()).toBe(false);
    store.broken = false;
    store.throws = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await on()).toBe(false);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret detail');
    warn.mockRestore();
  });

  it('a value the shape does not know is refused, and a missing one is the old flow', () => {
    expect(validateCenterSettings({ ...value(), agentFlow: 'MAYBE' })).toMatchObject({ ok: false, field: 'agentFlow' });
    expect(validateCenterSettings(value())).toEqual({ ok: true, settings: CENTER_SETTINGS_TODAY });
    expect(validateCenterSettings({ ...value(), agentFlow: 'OLD' })).toEqual({ ok: true, settings: CENTER_SETTINGS_TODAY });
    expect(validateCenterSettings({ ...value(), agentFlow: 'NEW' })).toMatchObject({ ok: true, settings: { agentFlow: 'NEW' } });
  });
});

describe('who moves it', () => {
  it.each([
    ['without confirmation.mode_switch', ['confirmation.rules_view', 'confirmation.rules_edit', 'settings.manage', 'settings.view']],
    ['the switch without «view» — a contradiction', ['confirmation.mode_switch']],
    ['an agent', ['confirmation.pull', 'confirmation.work']],
  ])('NEGATIVE %s: 403, nothing stored, no audit row', async (_what, keys) => {
    granted.clear();
    for (const k of keys) granted.add(k);
    expect((await flip('NEW')).status).toBe(403);
    expect(store.all.confirmationCenter).toBeUndefined();
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('reading needs confirmation.rules_view; a viewer without the switch reads it and is told she may not move it', async () => {
    granted.delete('confirmation.mode_switch');
    expect(await (await GET()).json()).toMatchObject({ agentFlow: { storeId: 's1', flow: 'OLD', canSwitch: false, unreadable: false } });
    granted.delete('confirmation.rules_view');
    expect((await GET()).status).toBe(403);
  });

  it('a word that is not one of the two is 400', async () => {
    const res = await flip('ON');
    expect(res.status).toBe(400);
    expect(store.all.confirmationCenter).toBeUndefined();
  });
});

describe('the switch', () => {
  it('turns on at once with one audit row (who, store, from, to), and off again — leaving the document as a build before it reads it', async () => {
    expect((await flip('NEW')).status).toBe(200);
    expect(await on()).toBe(true);
    expect(logAudit).toHaveBeenCalledTimes(1);
    expect(logAudit).toHaveBeenLastCalledWith(expect.objectContaining({
      action: 'CONFIRMATION_AGENT_FLOW_SWITCHED', companyId: 'c1', userId: 'owner', entity: 'Store', entityId: 's1',
      previousData: { agentFlow: 'OLD' }, newData: { agentFlow: 'NEW' },
    }));
    expect(describeAction('CONFIRMATION_AGENT_FLOW_SWITCHED', 'Store')).toBe('تشغيل أو إطفاء شاشة البنات الجديدة لمتجر');

    expect((await flip('OLD')).status).toBe(200);
    expect(await on()).toBe(false);
    expect(logAudit).toHaveBeenLastCalledWith(expect.objectContaining({ previousData: { agentFlow: 'NEW' }, newData: { agentFlow: 'OLD' } }));
    expect(JSON.stringify(store.all.confirmationCenter)).not.toContain('agentFlow');
    expect(store.all.confirmationRule).toEqual({ v: 1, untouched: true });
  });

  it('saying what it already is writes nothing and logs nothing', async () => {
    expect((await flip('OLD')).status).toBe(200);
    expect(store.all.confirmationCenter).toBeUndefined();
    await flip('NEW');
    const before = JSON.stringify(store.all);
    await flip('NEW');
    expect(JSON.stringify(store.all)).toBe(before);
    expect(logAudit).toHaveBeenCalledTimes(1);
  });

  it('«إطفاء» is not stopped by a desk that now contradicts the saved rules', async () => {
    await saveRules(value({ forced: { noAnswer: hour, winback: null } }));
    await flip('NEW');
    desk.people = [];
    expect((await flip('OLD')).status).toBe(200);
    expect(await on()).toBe(false);
  });

  it('a rules save keeps the flow whatever the body says — it cannot turn it on, nor off', async () => {
    expect((await saveRules({ ...value(), agentFlow: 'NEW' })).status).toBe(200);
    expect(await on()).toBe(false);
    await flip('NEW');
    await saveRules(value({ mode: 'MANUAL' }));
    expect(await on()).toBe(true);
    await saveRules({ ...value(), agentFlow: 'OLD' });
    expect(await on()).toBe(true);
  });

  it('a change that was waiting when «إطفاء» was pressed does not bring the flow back at its moment', async () => {
    await flip('NEW');
    await saveRules(value({ forced: { noAnswer: hour, winback: null } }), 'NEXT_WORK_START');
    await flip('OLD');
    expect(await on()).toBe(false);
    vi.setSystemTime(NEXT_START);
    expect(await on()).toBe(false);
    // …and the waiting rules themselves did arrive.
    expect(stored()!.current.forced).toEqual({ noAnswer: hour, winback: null });
  });

  it('«رجّع» to a version kept while it was on leaves it off; turned on, «رجّع» to an old version leaves it on', async () => {
    await flip('NEW');
    await saveRules(value({ forced: { noAnswer: hour, winback: null } }));
    await saveRules(value());
    await flip('OLD');
    expect((await revert()).status).toBe(200);
    expect(await on()).toBe(false);
    await flip('NEW');
    expect((await revert()).status).toBe(200);
    expect(await on()).toBe(true);
  });

  it('every kept version carries the same flow, and the switch adds no version of its own', async () => {
    await saveRules(value({ mode: 'MANUAL' }));
    const versions = stored()!.previous.length;
    await flip('NEW');
    expect(stored()!.previous).toHaveLength(versions);
    expect([stored()!.current, ...stored()!.previous.map((p) => p.rule)].map((r) => r.agentFlow)).toEqual(Array(versions + 1).fill('NEW'));
  });

  it('a stored value this build cannot read is never written over', async () => {
    store.all.confirmationCenter = { v: 2, stores: { s1: { newer: true } } };
    const res = await flip('NEW');
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('CENTER_UNREADABLE');
    expect(store.all.confirmationCenter).toEqual({ v: 2, stores: { s1: { newer: true } } });
    expect(logAudit).not.toHaveBeenCalled();
  });
});

describe('the rules door beside it: who saves, and who moves the mode', () => {
  it('NEGATIVE «edit» without «view»: 403, nothing stored — the contradiction is refused whatever the grants say', async () => {
    granted.delete('confirmation.rules_view');
    expect((await saveRules(value())).status).toBe(403);
    expect(store.all.confirmationCenter).toBeUndefined();
  });

  it('NEGATIVE: without confirmation.mode_switch a save that moves the mode or the manual sub-mode is 403 and stores nothing', async () => {
    granted.delete('confirmation.mode_switch');
    for (const over of [{ mode: 'MANUAL' }, { manualSubMode: 'AGENTS_PICK' }]) {
      const res = await saveRules(value(over));
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe('MODE_SWITCH_FORBIDDEN');
    }
    expect(store.all.confirmationCenter).toBeUndefined();
    expect(logAudit).not.toHaveBeenCalled();
    // The rules themselves she may still save.
    expect((await saveRules(value({ forced: { noAnswer: hour, winback: null } }))).status).toBe(200);
  });

  it('NEGATIVE: nor may she undo or bring forward a mode somebody else set — by a save, a cancel or «رجّع»', async () => {
    await saveRules(value({ mode: 'MANUAL' }), 'NEXT_WORK_START');
    granted.delete('confirmation.mode_switch');
    expect((await saveRules(value())).status).toBe(403);
    expect((await saveRules(value({ mode: 'MANUAL' }))).status).toBe(403);
    expect((await revert()).status).toBe(403);
    vi.setSystemTime(NEXT_START);
    expect((await revert()).status).toBe(403);
    expect(stored()!.current.mode).toBe('MANUAL');
  });
});
