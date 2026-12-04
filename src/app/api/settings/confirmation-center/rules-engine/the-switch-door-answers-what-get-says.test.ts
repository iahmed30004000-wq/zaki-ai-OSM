import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A06 — THE ANSWER OF EVERY VERB OF THE ENGINE'S SWITCH DOOR IS THE GET THAT FOLLOWS (through the real route and storage; the database, session and audit are stand-ins).
 * DEFINITION OF DONE: with every switch stored ON (enabled · winbackPull · winbackRules · winbackPool · winbackRelease · editor), a PUT of each verb answers exactly what the GET
 * after it answers — no flag falls back to false because a branch built its answer from literals. One builder for all the branches.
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
vi.mock('@/lib/confirmation-center/desk-context', () => ({ readOfferPrices: async () => [], readDeskAgents: async () => [] }));

import { GET, PUT } from './switch/route';
import { CENTER_SETTINGS_TODAY } from '@/lib/confirmation-center/settings-model';

const SAVED = '2026-11-29T00:00:00.000Z';
const goodRules = { afterDays: 3, reasons: [{ code: 'PRICE_TOO_HIGH', pricing: 'DISCOUNT' }], discounts: [] };
const RELEASE = { enabled: true, time: '09:30', max: 120 };
const req = (body: unknown) => new Request('http://localhost/x', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const json = async (res: Response): Promise<ReturnType<typeof JSON.parse>> => res.json();

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T09:00:00Z'));
  const engine = { version: 1, enabled: true, rules: [], plans: [], assignments: [], editor: { enabled: true }, winback: { pull: true, rulesOn: true, sharedPool: true, release: RELEASE } };
  row.settings = JSON.stringify({
    confirmationCenter: { v: 1, stores: { s1: { v: 1, current: { ...CENTER_SETTINGS_TODAY, agentFlow: 'NEW', winback: goodRules }, effectiveAt: SAVED, savedAt: SAVED, byUserId: 'u', previous: [] } } },
    rulesEngine: { v: 1, stores: { s1: { v: 1, current: engine, effectiveAt: SAVED, savedAt: SAVED, byUserId: 'u', previous: [] } } },
  });
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.mode_switch']) granted.add(k);
});
afterEach(() => vi.useRealTimers());

describe('for every verb the PUT answer equals the GET that follows', () => {
  it('the stored state really has every switch ON (the premise)', async () => {
    const s = (await json(await GET())).rulesEngineSwitch;
    expect([s.enabled, s.editor, s.winbackPull, s.winbackRules, s.winbackPool, s.winbackRelease.enabled]).toEqual([true, true, true, true, true, true]);
  });

  it.each([
    ['enabled', { enabled: true }],
    ['winbackPull', { winbackPull: true }],
    ['winbackRules', { winbackRules: true }],
    ['winbackPool', { winbackPool: true }],
    ['winbackRelease', { winbackRelease: RELEASE }],
    ['editor', { editor: true }],
  ])('%s', async (_verb, body) => {
    const put = await PUT(req(body));
    expect(put.status).toBe(200);
    const answered = await json(put);
    expect(answered).toEqual(await json(await GET()));
    expect(answered.rulesEngineSwitch.editor).toBe(true);
    expect(answered.rulesEngineSwitch.winbackPull).toBe(true);
  });
});
