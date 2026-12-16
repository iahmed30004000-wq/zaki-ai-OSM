import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «تعديل السطور بيربط الطلب بالعرض الجديد» — the switch's door and where it lives (`Company.settings.offerFollowsLines`, F-10 · A-007).
 * The twin of «تسوية السطور النظيفة»'s door (`../per-line-settlement/the-owner-turns-the-per-line-settlement-on.test.ts`).
 *
 *  · OFF until it is turned on; OFF on any failure to read it; only a real `true` with a real date is on.
 *  · Read by anybody signed in (the order card asks it); turned only by «تعديل قواعد العروض» (`offers.rules`), the key of its
 *    neighbour on «إعدادات النظام». The moment it went on is the server's clock; every other key of the settings is left alone.
 *  · One audit row per real change; every door in this process hears the change at once.
 */

const { store, requirePermission, logAudit, db } = vi.hoisted(() => {
  const store = { doc: {} as Record<string, unknown>, failRead: false };
  const db = {
    company: {
      findUnique: vi.fn(async () => {
        if (store.failRead) throw new Error('db down');
        return { settings: JSON.stringify(store.doc) };
      }),
    },
  };
  return { store, requirePermission: vi.fn(async (_key: string) => undefined), logAudit: vi.fn(), db };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: async () => ({ user: { id: 'owner' }, companyId: 'c1', storeId: 's1' }) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (k: string) => requirePermission(k) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/company-settings', () => ({
  updateCompanySettings: async (_c: string, key: string, change: (cur: unknown) => unknown) => {
    const next = change(store.doc[key]);
    store.doc[key] = next;
    return next;
  },
}));

import { GET, PUT } from './route';
import { forgetOfferFollowsLines, offerFollowsLinesOn, parseOfferFollowsLines } from '@/lib/offer-follows-lines-switch';

const put = (body: unknown) =>
  PUT(new Request('http://localhost/x', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  store.doc = { perLineSettlement: { enabled: true, enabledAt: '2026-11-09T06:00:00.000Z' }, winback: { coolingDays: 14 } };
  store.failRead = false;
  forgetOfferFollowsLines();
});

describe('the switch', () => {
  it('is OFF until it is turned on, and reading it asks no settings key', async () => {
    expect(await (await GET()).json()).toEqual({ offerFollowsLines: { enabled: false, enabledAt: null } });
    expect(requirePermission).not.toHaveBeenCalled();
  });

  it('turning it on is «تعديل قواعد العروض», stamps the server clock, and touches no other key', async () => {
    const data = await (await put({ enabled: true })).json();
    expect(requirePermission).toHaveBeenCalledWith('offers.rules');
    expect(data.offerFollowsLines.enabled).toBe(true);
    expect(Date.now() - new Date(data.offerFollowsLines.enabledAt).getTime()).toBeLessThan(5_000);
    expect(store.doc.perLineSettlement).toEqual({ enabled: true, enabledAt: '2026-11-09T06:00:00.000Z' });
    expect(store.doc.winback).toEqual({ coolingDays: 14 });
    expect(logAudit).toHaveBeenCalledTimes(1);
    expect(logAudit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'OFFER_FOLLOWS_LINES_SWITCHED', entity: 'Company', entityId: 'c1',
      previousData: { enabled: false, enabledAt: null }, newData: data.offerFollowsLines,
    }));
  });

  it('a second «on» keeps the first moment and writes no second audit row', async () => {
    store.doc.offerFollowsLines = { enabled: true, enabledAt: '2026-12-01T06:00:00.000Z' };
    expect((await (await put({ enabled: true })).json()).offerFollowsLines.enabledAt).toBe('2026-12-01T06:00:00.000Z');
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('off clears it, and the edit door hears it at once in this process', async () => {
    store.doc.offerFollowsLines = { enabled: true, enabledAt: '2026-12-01T06:00:00.000Z' };
    expect(await offerFollowsLinesOn(db as never, 'c1')).toBe(true);
    await put({ enabled: false });
    expect(store.doc.offerFollowsLines).toEqual({ enabled: false, enabledAt: null });
    expect(await offerFollowsLinesOn(db as never, 'c1')).toBe(false);
  });

  it('NEGATIVE: a refused key writes nothing', async () => {
    requirePermission.mockRejectedValueOnce(Object.assign(new Error('FORBIDDEN'), { status: 403 }));
    const res = await put({ enabled: true });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(store.doc.offerFollowsLines).toBeUndefined();
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('NEGATIVE: a body that is not a plain yes or no is refused, and nothing is stored', async () => {
    for (const body of [{}, { enabled: 'yes' }, { enabled: true, enabledAt: '2020-01-01' }, null]) {
      const res = await put(body);
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe('INVALID_SWITCH');
    }
    expect(store.doc.offerFollowsLines).toBeUndefined();
  });

  it('fail-closed: a read that fails, a broken value or a missing date is OFF', async () => {
    store.failRead = true;
    expect(await offerFollowsLinesOn(db as never, 'c1')).toBe(false);
    for (const raw of [undefined, null, true, { enabled: true }, { enabled: true, enabledAt: 'not a date' }, { enabled: 'true', enabledAt: '2026-12-01' }]) {
      expect(parseOfferFollowsLines(raw).enabled).toBe(false);
    }
    expect(parseOfferFollowsLines({ enabled: true, enabledAt: '2026-12-01T06:00:00.000Z' }).enabled).toBe(true);
  });
});
