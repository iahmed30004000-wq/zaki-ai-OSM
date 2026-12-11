import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RE2e — THE BACKLOG-RELEASE SETTING ON THE ENGINE'S SWITCH DOOR (`{ winbackRelease }`), through the real route, storage, gate and conflict judge; the database (one company row
 * in memory), the session, the offers read and the audit sink are stand-ins. Pinned: same permissions as the sibling verbs · ON refused (409, in Arabic, nothing written)
 * while `winbackRules` is OFF, while the girls' flow is OFF, with no saved rules or a conflicting one · a bad time or amount is 400 in Arabic · OFF is one press with no check and keeps the
 * time and amount · one audit row `WINBACK_RELEASE_CHANGED` with before/after and the sentence of the change · GET reports it · the sibling keys are untouched.
 */
const { row, granted, logAudit } = vi.hoisted(() => ({ row: { settings: null as string | null }, granted: new Set<string>(), logAudit: vi.fn() }));

vi.mock('@/lib/db', () => {
  const tx = {
    $queryRaw: async () => [{ settings: row.settings }],
    company: {
      findUnique: async () => ({ settings: row.settings }),
      update: async ({ data }: { data: { settings: string } }) => {
        row.settings = data.settings;
      },
    },
  };
  return { db: { ...tx, $transaction: async <T,>(fn: (t: typeof tx) => Promise<T>) => fn(tx) } };
});
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'owner' }, companyId: 'c1', storeId: 's1', countryId: 'k1', country: { timezone: 'Asia/Amman', workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5, 6] } }),
}));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => {
    if (!granted.has(k)) throw new Error(`Forbidden: missing required permission ${k}`);
    return { id: 'owner' };
  },
  can: (_u: unknown, k: string) => granted.has(k),
}));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: true, retryAfterSec: 1 }) }));
vi.mock('@/lib/confirmation-center/desk-context', () => ({ readOfferPrices: async () => [] }));

import { GET, PUT } from './switch/route';
import { CENTER_SETTINGS_TODAY } from '@/lib/confirmation-center/settings-model';

const SAVED = '2026-11-29T00:00:00.000Z';
const goodRules = { afterDays: 3, reasons: [{ code: 'PRICE_TOO_HIGH', pricing: 'DISCOUNT' }], discounts: [] };
const plantRules = (winback: unknown, agentFlow: 'NEW' | 'OLD' = 'NEW') => {
  const doc = { v: 1, current: { ...CENTER_SETTINGS_TODAY, agentFlow, winback }, effectiveAt: SAVED, savedAt: SAVED, byUserId: 'u', previous: [] };
  row.settings = JSON.stringify({ confirmationCenter: { v: 1, stores: { s1: doc } } });
};
const req = (body: unknown) => new Request('http://localhost/x', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const winbackOf = () => (JSON.parse(row.settings ?? '{}') as { rulesEngine?: { stores: { s1: { current: { winback?: unknown } } } } }).rulesEngine?.stores.s1.current.winback;
const json = async (res: Response): Promise<ReturnType<typeof JSON.parse>> => res.json();

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T09:00:00Z'));
  row.settings = '{}';
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.mode_switch']) granted.add(k);
});
afterEach(() => vi.useRealTimers());

const ON = { enabled: true, time: '09:30', max: 120 };
const plain = (name: string) => name;

describe('permissions and the body', () => {
  it('NEGATIVE: «view» alone → 403, nothing written, no audit; «switch» without «view» → 403', async () => {
    plantRules(goodRules);
    granted.delete('confirmation.mode_switch');
    expect((await PUT(req({ winbackRelease: ON }))).status).toBe(403);
    granted.add('confirmation.mode_switch');
    granted.delete('confirmation.rules_view');
    expect((await PUT(req({ winbackRelease: ON }))).status).toBe(403);
    expect(winbackOf()).toBeUndefined();
    expect(logAudit).not.toHaveBeenCalled();
  });

  it.each([
    [plain('time without a colon'), { enabled: true, time: '0930', max: 10 }],
    [plain('hour 24'), { enabled: true, time: '24:00', max: 10 }],
    [plain('minute 60'), { enabled: true, time: '09:60', max: 10 }],
    [plain('not a string'), { enabled: true, time: 930, max: 10 }],
    [plain('max 0'), { enabled: true, time: '09:00', max: 0 }],
    [plain('max above 500'), { enabled: true, time: '09:00', max: 501 }],
    [plain('max fractional'), { enabled: true, time: '09:00', max: 2.5 }],
    [plain('max text'), { enabled: true, time: '09:00', max: '10' }],
    [plain('time missing'), { enabled: true, max: 10 }],
    [plain('an extra key'), { enabled: true, time: '09:00', max: 10, extra: 1 }],
  ])('NEGATIVE: %s → 400 in Arabic, nothing written (the rules are acting)', async (_n, bad) => {
    plantRules(goodRules);
    await PUT(req({ winbackRules: true }));
    logAudit.mockClear();
    const res = await PUT(req({ winbackRelease: bad }));
    expect(res.status).toBe(400);
    const body = await json(res);
    expect(body.code).toBe('INVALID_WINBACK_RELEASE');
    expect(body.errorAr).toMatch(/[؀-ۿ]/);
    expect(winbackOf()).toEqual({ pull: false, rulesOn: true });
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('NEGATIVE: a body that is not the one verb alone is 400', async () => {
    plantRules(goodRules);
    expect((await PUT(req({ winbackRelease: ON, enabled: true }))).status).toBe(400);
  });
});

describe('turning ON', () => {
  it('with the rules acting: on, in the document with its time and amount, one audit row with before/after and the sentence, the other keys kept', async () => {
    plantRules(goodRules);
    await PUT(req({ winbackRules: true }));
    await PUT(req({ winbackPull: true }));
    logAudit.mockClear();
    const res = await PUT(req({ winbackRelease: ON }));
    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({ rulesEngineSwitch: { winbackRelease: { enabled: true, time: '09:30', max: 120 } } });
    expect(winbackOf()).toEqual({ pull: true, rulesOn: true, release: ON });
    expect(logAudit).toHaveBeenCalledTimes(1);
    expect(logAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'WINBACK_RELEASE_CHANGED', companyId: 'c1', userId: 'owner', entity: 'Store', entityId: 's1',
        previousData: { winbackRelease: { enabled: false, time: null, max: null, order: 'OLDEST' } },
        newData: { winbackRelease: { enabled: true, time: '09:30', max: 120, order: 'OLDEST' }, changes: [expect.stringMatching(/09:30.*120/)] },
      })
    );
  });

  it('changing the time or the amount while it is on is one more audit row with the old values in `previousData`', async () => {
    plantRules(goodRules);
    await PUT(req({ winbackRules: true }));
    await PUT(req({ winbackRelease: ON }));
    logAudit.mockClear();
    await PUT(req({ winbackRelease: { enabled: true, time: '11:00', max: 50 } }));
    expect(winbackOf()).toEqual({ pull: false, rulesOn: true, release: { enabled: true, time: '11:00', max: 50 } });
    expect(logAudit).toHaveBeenCalledWith(expect.objectContaining({ previousData: { winbackRelease: { enabled: true, time: '09:30', max: 120, order: 'OLDEST' } }, newData: expect.objectContaining({ winbackRelease: { enabled: true, time: '11:00', max: 50, order: 'OLDEST' } }) }));
  });

  it('NEGATIVE: winbackRules OFF (no INERT switch) → 409 WINBACK_RELEASE_NEEDS_RULES in Arabic, nothing written, no audit', async () => {
    plantRules(goodRules);
    const res = await PUT(req({ winbackRelease: ON }));
    expect(res.status).toBe(409);
    const body = await json(res);
    expect(body.code).toBe('WINBACK_RELEASE_NEEDS_RULES');
    expect(body.errorAr).toMatch(/[؀-ۿ]/);
    expect(winbackOf()).toBeUndefined();
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('NEGATIVE: the girls’ flow OFF → refused the same way', async () => {
    plantRules(goodRules);
    await PUT(req({ winbackRules: true }));
    plantRules(goodRules, 'OLD');
    row.settings = JSON.stringify({ ...JSON.parse(row.settings ?? '{}'), rulesEngine: { v: 1, stores: { s1: { v: 1, current: { version: 1, enabled: false, rules: [], plans: [], assignments: [], winback: { pull: false, rulesOn: true } }, effectiveAt: SAVED, savedAt: SAVED, byUserId: null, previous: [] } } } });
    expect((await json(await PUT(req({ winbackRelease: ON })))).code).toBe('WINBACK_RELEASE_NEEDS_RULES');
  });

  it('NEGATIVE: the saved rules conflict while the rules switch is ON → refused with the rules’ own code', async () => {
    plantRules(goodRules);
    await PUT(req({ winbackRules: true }));
    plantRules({ ...goodRules, reasons: [] });
    row.settings = JSON.stringify({ ...JSON.parse(row.settings ?? '{}'), rulesEngine: { v: 1, stores: { s1: { v: 1, current: { version: 1, enabled: false, rules: [], plans: [], assignments: [], winback: { pull: false, rulesOn: true } }, effectiveAt: SAVED, savedAt: SAVED, byUserId: null, previous: [] } } } });
    const res = await PUT(req({ winbackRelease: ON }));
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe('WINBACK_RULES_CONFLICTS');
    expect(winbackOf()).toEqual({ pull: false, rulesOn: true });
  });

  it('saying what is already stored writes nothing and logs nothing', async () => {
    plantRules(goodRules);
    await PUT(req({ winbackRules: true }));
    await PUT(req({ winbackRelease: ON }));
    logAudit.mockClear();
    const before = row.settings;
    expect((await PUT(req({ winbackRelease: ON }))).status).toBe(200);
    expect(row.settings).toBe(before);
    expect(logAudit).not.toHaveBeenCalled();
  });
});

describe('turning OFF, and the GET', () => {
  it('OFF is one press with no check — even with the rules switched off underneath — keeps the time and amount, and logs the change', async () => {
    plantRules(goodRules);
    await PUT(req({ winbackRules: true }));
    await PUT(req({ winbackRelease: ON }));
    logAudit.mockClear();
    row.settings = JSON.stringify({ ...JSON.parse(row.settings ?? '{}'), rulesEngine: { v: 1, stores: { s1: { v: 1, current: { version: 1, enabled: false, rules: [], plans: [], assignments: [], winback: { pull: false, rulesOn: false, release: ON } }, effectiveAt: SAVED, savedAt: SAVED, byUserId: null, previous: [] } } } });
    const res = await PUT(req({ winbackRelease: { enabled: false } }));
    expect(res.status).toBe(200);
    expect(winbackOf()).toEqual({ pull: false, rulesOn: false, release: { enabled: false, time: '09:30', max: 120 } });
    expect(logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: 'WINBACK_RELEASE_CHANGED', previousData: { winbackRelease: { enabled: true, time: '09:30', max: 120, order: 'OLDEST' } }, newData: expect.objectContaining({ winbackRelease: { enabled: false, time: '09:30', max: 120, order: 'OLDEST' } }) }));
  });

  it('OFF on a store with nothing stored — or with no release stored — writes nothing', async () => {
    expect((await PUT(req({ winbackRelease: { enabled: false } }))).status).toBe(200);
    expect(row.settings).toBe('{}');
    plantRules(goodRules);
    await PUT(req({ winbackRules: true }));
    logAudit.mockClear();
    const before = row.settings;
    await PUT(req({ winbackRelease: { enabled: false } }));
    expect(row.settings).toBe(before);
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('turning the win-back rules OFF takes the release off with it (its time and amount stay)', async () => {
    plantRules(goodRules);
    await PUT(req({ winbackRules: true }));
    await PUT(req({ winbackRelease: ON }));
    await PUT(req({ winbackRules: false }));
    expect(winbackOf()).toEqual({ pull: false, rulesOn: false, release: { enabled: false, time: '09:30', max: 120 } });
  });

  it('GET: OFF by default (nulls); ON reports the time and amount; the sibling switches are not moved by it', async () => {
    expect(await json(await GET())).toMatchObject({ rulesEngineSwitch: { winbackRelease: { enabled: false, time: null, max: null } } });
    plantRules(goodRules);
    await PUT(req({ winbackRules: true }));
    await PUT(req({ winbackRelease: ON }));
    expect(await json(await GET())).toMatchObject({ rulesEngineSwitch: { winbackRelease: ON, winbackRules: true, winbackPool: false, winbackPull: false, enabled: false } });
  });
});
