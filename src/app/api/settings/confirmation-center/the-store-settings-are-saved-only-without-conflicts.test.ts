import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * THE CENTRE'S SETTINGS DOOR (stage 1; inert).
 *  · `confirmation.rules_view` reads, `confirmation.rules_edit` saves and reverts, and a change of the mode needs `confirmation.mode_switch` too (30/11); without them 403, nothing stored, no audit row;
 *  · per store: saving one store leaves every other store and every other settings key as it was, the company's numbers included;
 *  · a value with a contradiction is not stored — a pending one is judged before it can start, and a version is judged again before it comes back;
 *  · a stored value this build cannot read is never written over.
 */

const { store, granted, logAudit, db, ctx, desk, offers, grants } = vi.hoisted(() => {
  const grants = { people: [] as { id: string; name: string; perms: string[] }[] };
  const store = { all: {} as Record<string, unknown> };
  const db = { company: { findUnique: vi.fn(async () => ({ settings: JSON.stringify(store.all) })) }, confirmationRule: { findMany: async () => [] }, user: { findMany: async () => [] } };
  const ctx = { storeId: 's1' };
  const desk = { people: [] as { id: string; name: string }[] };
  const offers = { list: [] as Record<string, unknown>[] };
  return { store, granted: new Set<string>(), logAudit: vi.fn(), db, ctx, desk, offers, grants };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({
    user: { id: 'owner' },
    companyId: 'c1',
    storeId: ctx.storeId,
    countryId: 'k1',
    country: { timezone: 'Asia/Amman', workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5, 6] },
  }),
}));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => {
    if (!granted.has(k)) throw new Error(`Forbidden: missing required permission ${k}`);
    return { id: 'owner', full: granted.has('__full_access') };
  },
  hasFullAccess: (u: { full?: boolean } | null) => u?.full === true,
  can: (u: { perms?: string[] } | null, k: string) => (u?.perms ? u.perms.includes(k) : granted.has(k)),
}));
vi.mock('@/lib/notification-audience', () => ({ resolveAudience: async () => grants.people }));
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
  readOfferPrices: async (_c: string, ids: string[]) => offers.list.filter((o) => ids.includes(o.offerId as string)),
}));

vi.mock('@/lib/confirmation-center/rules-view', async (original) => ({
  ...(await original<typeof import('@/lib/confirmation-center/rules-view')>()),
  readRoutingWindows: async () => [],
  readDeskDay: async () => ({ checkedIn: new Set<string>(), shifts: new Map(), roles: new Map() }),
  readModeSince: async () => null,
}));
import { GET, POST, PUT } from './route';
import { CENTER_SETTINGS_TODAY } from '@/lib/confirmation-center/settings-model';

const NOW = new Date('2026-11-19T12:00:00+03:00');
const NEXT_START = new Date('2026-11-22T09:00:00+03:00').toISOString();

const req = (method: string, body: unknown) =>
  new Request('http://localhost/x', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const put = (body: unknown) => PUT(req('PUT', body));
const post = (body: unknown) => POST(req('POST', body));
const read = async () => (await (await GET()).json()).confirmationCenter;
const value = (over: Record<string, unknown> = {}) => ({ ...structuredClone(CENTER_SETTINGS_TODAY), ...over });
const hour = (start: string, agentsAtOnce = 1) => ({ start, slotMinutes: 60, agentsAtOnce, newInterrupts: false });
const COMPANY_RULE = { v: 1, untouched: true };

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  ctx.storeId = 's1';
  store.all = { confirmationRule: COMPANY_RULE, queueModes: { nightFrom: 10 } };
  desk.people = [{ id: 'a', name: 'ألف' }, { id: 'b', name: 'باء' }];
  offers.list = [{ offerId: 'o1', productId: 'p1', productName: 'كريم', offerName: 'قطعة', units: 1, price: 15 }];
  granted.clear();
  grants.people = [];
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit', 'confirmation.mode_switch', 'users.view']) granted.add(k);
});
afterEach(() => vi.useRealTimers());

describe('switching INTO the smart mode needs full access', () => {
  it('a supervisor with mode_switch + rules_edit but no full access: 403 into AI (nothing stored, no audit row), 200 for MANUAL and RULES', async () => {
    const refused = await put({ settings: value({ mode: 'AI' }), when: 'NOW' });
    expect(refused.status).toBe(403);
    expect((await refused.json()).code).toBe('AI_MODE_NEEDS_FULL_ACCESS');
    expect(store.all.confirmationCenter).toBeUndefined();
    expect(logAudit).not.toHaveBeenCalled();
    expect((await put({ settings: value({ mode: 'MANUAL' }), when: 'NOW' })).status).toBe(200);
    expect((await put({ settings: value({ mode: 'RULES' }), when: 'NOW' })).status).toBe(200);
  });

  it('full access may save AI (no «not built» refusal any more); and moving AWAY from AI keeps today’s keys', async () => {
    granted.add('__full_access');
    expect((await put({ settings: value({ mode: 'AI' }), when: 'NOW' })).status).toBe(200);
    granted.delete('__full_access');
    expect((await put({ settings: value({ mode: 'MANUAL' }), when: 'NOW' })).status).toBe(200);
  });

  it('bringing back an old version that is AI is the same move: refused without full access', async () => {
    granted.add('__full_access');
    await put({ settings: value({ mode: 'AI' }), when: 'NOW' });
    await put({ settings: value({ mode: 'MANUAL' }), when: 'NOW' });
    granted.delete('__full_access');
    const res = await post({ action: 'revert', version: 0, when: 'NOW' });
    expect(res.status).toBe(403);
    expect(await read()).toMatchObject({ settings: { mode: 'MANUAL' } });
  });
});

describe('who', () => {
  it('reading needs confirmation.rules_view', async () => {
    granted.delete('confirmation.rules_view');
    expect((await GET()).status).toBe(403);
  });

  it('saving and reverting need confirmation.rules_edit — switching the mode too: 403, nothing stored, no audit row', async () => {
    granted.delete('confirmation.rules_edit');
    for (const res of [await put({ settings: value({ mode: 'MANUAL' }), when: 'NOW' }), await post({ action: 'revert' })]) expect(res.status).toBe(403);
    expect(store.all.confirmationCenter).toBeUndefined();
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('without users.view nobody is named — in the desk and in the sentences of the conflicts', async () => {
    granted.delete('users.view');
    const answer = await read();
    expect(JSON.stringify(answer)).not.toContain('ألف');
    const res = await put({ settings: value({ forced: { noAnswer: hour('12:00', 2), winback: null } }), when: 'NOW' });
    expect(JSON.stringify(await res.json())).not.toContain('ألف');
  });
});

describe('reading', () => {
  it('nothing stored → today in force, no conflict, nothing pending; it says the pull does not read it yet', async () => {
    const answer = await read();
    expect(answer).toMatchObject({ storeId: 's1', settings: CENTER_SETTINGS_TODAY, conflicts: [], pending: null, previous: [], savedAt: null, unreadable: false, actingYet: false, nextWorkStart: NEXT_START });
    expect(answer.agents.map((a: { name: string }) => a.name)).toEqual(['ألف', 'باء']);
  });

  it('a desk that changed since the save shows what contradicts the rules now', async () => {
    await put({ settings: value({ forced: { noAnswer: hour('12:00'), winback: null } }), when: 'NOW' });
    desk.people = [];
    expect((await read()).conflicts.map((c: { code: string }) => c.code)).toEqual(['NO_AGENT_ON_DUTY']);
  });
});

describe('permissions: «تعديل» or «تبديل الوضع» without «العرض» is a conflict of the save', () => {
  it('NEGATIVE: somebody holding edit without view refuses the save (409, nothing stored) and the check; the same value passes once she is fixed', async () => {
    grants.people = [{ id: 'x', name: 'جيم', perms: ['confirmation.rules_edit'] }];
    const res = await put({ settings: value({ mode: 'MANUAL' }), when: 'NOW' });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'RULE_CONFLICTS', conflicts: [{ code: 'RULES_EDIT_WITHOUT_VIEW', section: 'permissions', scopeAr: 'خاصة: جيم' }] });
    expect(store.all.confirmationCenter).toBeUndefined();
    const check = await post({ action: 'check', settings: value({ mode: 'MANUAL' }), when: 'NOW' });
    expect((await check.json()).conflicts.map((c: { code: string }) => c.code)).toEqual(['RULES_EDIT_WITHOUT_VIEW']);
    grants.people = [{ id: 'x', name: 'جيم', perms: ['confirmation.rules_edit', 'confirmation.rules_view'] }];
    expect((await put({ settings: value({ mode: 'MANUAL' }), when: 'NOW' })).status).toBe(200);
  });

  it('NEGATIVE: mode switch without view refuses it too, and without users.view she is not named', async () => {
    granted.delete('users.view');
    grants.people = [{ id: 'x', name: 'جيم', perms: ['confirmation.mode_switch'] }];
    const res = await put({ settings: value(), when: 'NOW' });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.conflicts.map((c: { code: string }) => c.code)).toEqual(['MODE_SWITCH_WITHOUT_VIEW']);
    expect(JSON.stringify(body)).not.toContain('جيم');
  });
});

describe('saving', () => {
  it('is per store: the other store stays today, and every other settings key — the company’s numbers too — is untouched', async () => {
    expect((await put({ settings: value({ mode: 'MANUAL' }), when: 'NOW' })).status).toBe(200);
    expect((await read()).settings.mode).toBe('MANUAL');
    ctx.storeId = 's2';
    expect((await read()).settings).toEqual(CENTER_SETTINGS_TODAY);
    await put({ settings: value({ manualSubMode: 'AGENTS_PICK' }), when: 'NOW' });
    ctx.storeId = 's1';
    expect((await read()).settings.mode).toBe('MANUAL');
    expect(store.all.confirmationRule).toEqual(COMPANY_RULE);
    expect(store.all.queueModes).toEqual({ nightFrom: 10 });
  });

  it('writes one audit row with who, the store, and the mode from and to', async () => {
    await put({ settings: value({ mode: 'MANUAL' }), when: 'NOW' });
    expect(logAudit).toHaveBeenCalledTimes(1);
    expect(logAudit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'CONFIRMATION_CENTER_CHANGED', companyId: 'c1', userId: 'owner', entity: 'Store', entityId: 's1',
      newData: expect.objectContaining({ modeFrom: 'RULES', modeTo: 'MANUAL', when: 'NOW' }),
    }));
  });

  it('by default it waits for the next start of work, and today stays in force until then', async () => {
    await put({ settings: value({ mode: 'MANUAL' }) });
    const before = await read();
    expect(before.settings.mode).toBe('RULES');
    expect(before.pending).toMatchObject({ effectiveAt: NEXT_START, settings: { mode: 'MANUAL' }, conflicts: [] });
    vi.setSystemTime(new Date(NEXT_START));
    expect((await read()).settings.mode).toBe('MANUAL');
  });

  it('a contradiction is not stored, now or pending: 409 with every conflict and its scope', async () => {
    for (const when of ['NOW', 'NEXT_WORK_START']) {
      const res = await put({ settings: value({ forced: { noAnswer: hour('12:00', 2), winback: null } }), when });
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body).toMatchObject({ code: 'RULE_CONFLICTS', conflicts: [{ code: 'ALL_AGENTS_FORCED', scopeAr: 'بين ألف وباء' }] });
    }
    expect(store.all.confirmationCenter).toBeUndefined();
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('the price of a discount comes from the offer the server read: an unknown offer is refused', async () => {
    const winback = (offerId: string) => ({ afterDays: 3, reasons: [{ code: 'PRICE_TOO_HIGH', pricing: 'DISCOUNT' }], discounts: [{ offerId, kind: 'AMOUNT', value: 1 }] });
    expect((await (await put({ settings: value({ winback: winback('ghost') }), when: 'NOW' })).json()).conflicts[0].code).toBe('WINBACK_OFFER_UNKNOWN');
    expect((await put({ settings: value({ winback: winback('o1') }), when: 'NOW' })).status).toBe(200);
  });

  it('a wrong shape is 400 with its field; a wrong «when» too', async () => {
    const shape = await put({ settings: value({ mode: 'LATER' }), when: 'NOW' });
    expect(shape.status).toBe(400);
    expect(await shape.json()).toMatchObject({ code: 'INVALID_CENTER_SETTINGS', field: 'mode' });
    expect((await put({ settings: value(), when: 'TOMORROW' })).status).toBe(400);
    expect(store.all.confirmationCenter).toBeUndefined();
  });

  it('a stored value this build cannot read is shown as unreadable and never written over', async () => {
    store.all.confirmationCenter = { v: 2, stores: { s1: { newer: true } } };
    expect(await read()).toMatchObject({ unreadable: true, settings: CENTER_SETTINGS_TODAY });
    const res = await put({ settings: value(), when: 'NOW' });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('CENTER_UNREADABLE');
    expect(store.all.confirmationCenter).toEqual({ v: 2, stores: { s1: { newer: true } } });
  });

  it('one store’s unreadable value does not stop another, and stays as it is', async () => {
    store.all.confirmationCenter = { v: 1, stores: { s2: { newer: true } } };
    expect((await put({ settings: value({ mode: 'MANUAL' }), when: 'NOW' })).status).toBe(200);
    expect((store.all.confirmationCenter as { stores: Record<string, unknown> }).stores.s2).toEqual({ newer: true });
  });
});

describe('«رجّع»', () => {
  it('cancels a pending change', async () => {
    await put({ settings: value({ mode: 'MANUAL' }) });
    expect((await post({ action: 'revert' })).status).toBe(200);
    expect(await read()).toMatchObject({ pending: null, settings: { mode: 'RULES' } });
  });

  it('brings a version back, with its own audit row', async () => {
    await put({ settings: value({ mode: 'MANUAL' }), when: 'NOW' });
    expect((await post({ action: 'revert' })).status).toBe(200);
    expect((await read()).settings.mode).toBe('RULES');
    expect(logAudit).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'CONFIRMATION_CENTER_REVERTED', newData: expect.objectContaining({ did: 'REVERTED', modeFrom: 'MANUAL', modeTo: 'RULES' }) }));
  });

  it('a version that contradicts today’s desk is not brought back', async () => {
    desk.people.push({ id: 'c', name: 'جيم' });
    await put({ settings: value({ forced: { noAnswer: hour('12:00', 2), winback: null } }), when: 'NOW' });
    await put({ settings: value(), when: 'NOW' });
    desk.people.pop();
    const res = await post({ action: 'revert' });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('RULE_CONFLICTS');
    expect((await read()).settings.forced.noAnswer).toBeNull();
  });

  it('with nothing to go back to it is refused', async () => {
    const res = await post({ action: 'revert' });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('NO_SUCH_VERSION');
    expect(logAudit).not.toHaveBeenCalled();
  });
});
