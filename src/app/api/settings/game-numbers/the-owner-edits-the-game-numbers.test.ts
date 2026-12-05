import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «أرقام اللعبة» — the door: seen with `confirmation.rules_view`, saved with `confirmation.rules_edit`; validated whole with an Arabic sentence and the field;
 * a number equal to its default is not stored (that is «رجّع للافتراضي»); every other key of the settings document is left alone; one audit row.
 */
const { store, requirePermission, logAudit, db } = vi.hoisted(() => {
  const store = { doc: {} as Record<string, unknown> };
  const db = { company: { findUnique: vi.fn(async () => ({ settings: JSON.stringify(store.doc) })) } };
  return { store, requirePermission: vi.fn(async (_key: string) => undefined), logAudit: vi.fn(), db };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: async () => ({ user: { id: 'owner' }, companyId: 'gn1', storeId: 's1' }) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (k: string) => requirePermission(k) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/company-settings', () => ({
  updateCompanySettings: async (_c: string, key: string, change: (cur: unknown) => unknown) => {
    const next = change(store.doc[key]);
    if (next === undefined) delete store.doc[key];
    else store.doc[key] = next;
    return next;
  },
}));

import { GET, PUT } from './route';

const put = (body: unknown) => PUT(new Request('http://localhost/x', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  store.doc = { winback: { coolingDays: 14 } };
});

describe('the door', () => {
  it('shows the defaults with their labels and ranges when nothing is stored', async () => {
    const { gameNumbers } = await (await GET()).json();
    expect(requirePermission).toHaveBeenCalledWith('confirmation.rules_view');
    expect(gameNumbers.numbers).toEqual(gameNumbers.defaults);
    expect(gameNumbers.fields.find((f: { key: string }) => f.key === 'claimTotal')).toMatchObject({ default: 500, min: 10, max: 2000, unit: 'طلب' });
  });

  it('saves only what differs from the default, under the edit key, and touches no other key', async () => {
    const out = await (await put({ numbers: { claimTotal: 300, claimWithoutAttempt: 40 } })).json();
    expect(requirePermission).toHaveBeenCalledWith('confirmation.rules_edit');
    expect(store.doc.gameNumbers).toEqual({ claimTotal: 300 });
    expect(store.doc.winback).toEqual({ coolingDays: 14 });
    expect(out.gameNumbers.numbers.claimTotal).toBe(300);
    expect(logAudit).toHaveBeenCalledTimes(1);
    expect(logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: 'GAME_NUMBERS_CHANGED', entityId: 'gn1' }));
  });

  it('sending the defaults removes the key: back to the old behaviour', async () => {
    await put({ numbers: { claimTotal: 300 } });
    await put({ numbers: { claimTotal: 500 } });
    expect(store.doc.gameNumbers).toBeUndefined();
  });

  it('refuses an out-of-range number in Arabic with its field, and stores nothing', async () => {
    const res = await put({ numbers: { pullPerHour: 200 } });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: 'INVALID_GAME_NUMBERS', field: 'pullPerHour', errorAr: expect.stringMatching(/وتيرة السحب.*10.*80/) });
    expect(store.doc.gameNumbers).toBeUndefined();
    expect(logAudit).not.toHaveBeenCalled();
  });
});
