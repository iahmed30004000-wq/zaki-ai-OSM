import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RE3a — THE EDITOR SWITCHES ON THE ENGINE'S SWITCH DOOR (`{ editorSimple }` / `{ editorPro }`), through the real route and storage; the database (one company row in
 * memory), the session and the audit sink are stand-ins. Pinned: same two permissions as the sibling verbs (no permission → 403, nothing written, no audit) · turning ON
 * needs no conflict check (it adds no rule) and is written in the document, one audit row `RULES_EDITOR_SWITCHED` (who, store, from, to) · OFF is one press · saying the
 * value it already has writes nothing · GET answers both keys, and an unreadable store answers OFF · the sibling keys are untouched.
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

const SAVED = '2026-12-01T00:00:00.000Z';
const req = (body: unknown) => new Request('http://localhost/x', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const docOf = () => (JSON.parse(row.settings ?? '{}') as { rulesEngine?: { stores: { s1: { current: { enabled: boolean; editor?: unknown; winback?: unknown } } } } }).rulesEngine?.stores.s1.current;
const json = async (res: Response): Promise<ReturnType<typeof JSON.parse>> => res.json();
const plant = (current: Record<string, unknown>) => {
  row.settings = JSON.stringify({ rulesEngine: { v: 1, stores: { s1: { v: 1, current: { version: 1, enabled: false, rules: [], plans: [], assignments: [], ...current }, effectiveAt: SAVED, savedAt: SAVED, byUserId: null, previous: [] } } } });
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-02T09:00:00Z'));
  row.settings = '{}';
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.mode_switch']) granted.add(k);
});
afterEach(() => vi.useRealTimers());

describe.each([
  ['editorSimple', 'simple'],
  ['editorPro', 'pro'],
] as const)('%s', (verb, key) => {
  it('NEGATIVE: «view» alone → 403; «switch» without «view» → 403; nothing written, no audit', async () => {
    granted.delete('confirmation.mode_switch');
    expect((await PUT(req({ [verb]: true }))).status).toBe(403);
    granted.add('confirmation.mode_switch');
    granted.delete('confirmation.rules_view');
    expect((await PUT(req({ [verb]: true }))).status).toBe(403);
    expect(row.settings).toBe('{}');
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('NEGATIVE: a malformed body is 400 and writes nothing (not a boolean, two verbs at once)', async () => {
    for (const bad of [{ [verb]: 'yes' }, { [verb]: 1 }, { [verb]: true, enabled: true }, { editorSimple: true, editorPro: true }]) expect((await PUT(req(bad))).status).toBe(400);
    expect(row.settings).toBe('{}');
  });

  it('ON: in the document, 200, one audit row with who/store/from/to, the engine switch and the other editor key untouched — with no conflict check (no desk is even read)', async () => {
    const res = await PUT(req({ [verb]: true }));
    expect(res.status).toBe(200);
    expect(docOf()?.editor).toEqual({ [key]: true });
    expect(docOf()?.enabled).toBe(false);
    expect(await json(res)).toMatchObject({ rulesEngineSwitch: { enabled: false, canSwitch: true, editorSimple: key === 'simple', editorPro: key === 'pro' } });
    expect(logAudit).toHaveBeenCalledTimes(1);
    expect(logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: 'RULES_EDITOR_SWITCHED', companyId: 'c1', userId: 'owner', entity: 'Store', entityId: 's1', previousData: { [verb]: false }, newData: { [verb]: true } }));
  });

  it('OFF is one press: written, audited, the sibling key kept; saying the value it already has writes nothing and logs nothing', async () => {
    plant({ editor: { simple: true, pro: true } });
    logAudit.mockClear();
    const res = await PUT(req({ [verb]: false }));
    expect(res.status).toBe(200);
    expect(docOf()?.editor).toEqual({ simple: key === 'pro', pro: key === 'simple' });
    expect(logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: 'RULES_EDITOR_SWITCHED', previousData: { [verb]: true }, newData: { [verb]: false } }));
    logAudit.mockClear();
    const before = row.settings;
    expect((await PUT(req({ [verb]: false }))).status).toBe(200);
    expect(row.settings).toBe(before);
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('OFF on a store with nothing stored writes nothing', async () => {
    expect((await PUT(req({ [verb]: false }))).status).toBe(200);
    expect(row.settings).toBe('{}');
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('NEGATIVE: an unreadable stored value is never written over (409 in Arabic), nothing logged', async () => {
    row.settings = JSON.stringify({ rulesEngine: { v: 9 } });
    const before = row.settings;
    const res = await PUT(req({ [verb]: true }));
    expect(res.status).toBe(409);
    expect((await json(res)).errorAr).toMatch(/[؀-ۿ]/);
    expect(row.settings).toBe(before);
    expect(logAudit).not.toHaveBeenCalled();
  });
});

describe('the other verbs do not move the editor switches', () => {
  it('the win-back pull and the engine OFF press leave `editor` as it is; an editor press leaves the win-back pull alone', async () => {
    plant({ enabled: true, editor: { simple: true } });
    await PUT(req({ winbackPull: true }));
    expect(docOf()?.editor).toEqual({ simple: true });
    await PUT(req({ enabled: false }));
    expect(docOf()?.editor).toEqual({ simple: true });
    expect(docOf()?.winback).toEqual({ pull: true });
    await PUT(req({ editorPro: true }));
    expect(docOf()?.winback).toEqual({ pull: true });
    expect(docOf()?.enabled).toBe(false);
  });
});

describe('GET', () => {
  it('answers both keys, OFF by default', async () => {
    expect(await json(await GET())).toMatchObject({ rulesEngineSwitch: { editorSimple: false, editorPro: false } });
    plant({ editor: { simple: true, pro: true } });
    expect(await json(await GET())).toMatchObject({ rulesEngineSwitch: { editorSimple: true, editorPro: true } });
    plant({ editor: { pro: true } });
    expect(await json(await GET())).toMatchObject({ rulesEngineSwitch: { editorSimple: false, editorPro: true } });
  });

  it('NEGATIVE: an unreadable store answers OFF for both (fails closed), and says it is unreadable', async () => {
    row.settings = JSON.stringify({ rulesEngine: { v: 9 } });
    expect(await json(await GET())).toMatchObject({ rulesEngineSwitch: { editorSimple: false, editorPro: false, unreadable: true } });
  });

  it('NEGATIVE: without `rules_view` → 403', async () => {
    granted.delete('confirmation.rules_view');
    expect((await GET()).status).toBe(403);
  });
});
