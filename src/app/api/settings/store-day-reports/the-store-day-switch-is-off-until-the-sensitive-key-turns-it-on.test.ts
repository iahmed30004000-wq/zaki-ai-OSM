import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «يوم التقارير بتوقيت المتجر» — the switch's door and where it lives (`Company.settings.storeDayReports`, F-33 · A-114 · D-27).
 * The twin of «تعديل السطور بيربط الطلب بالعرض الجديد»'s door (`../offer-follows-lines/…`).
 *
 *  · OFF until it is turned on; OFF on any failure to read it; only a real `true` with a real date is on — and while it is off
 *    every report door is handed NO zone (`reportDayZone` → null), which is the server's midnight, today's cut.
 *  · Read by anybody signed in (one yes or no); turned only by «إعدادات النظام الحسّاسة» (`settings.manage`) —
 *    it moves every daily figure at once. The moment it went on is the server's clock; every other key of the settings is left alone.
 *  · WHAT IT WAS is read under the company row's lock and a real change is audited in the SAME transaction: an on→off after
 *    someone else's change is recorded against what was really there, and an audit that fails takes the save back.
 */

const { store, requirePermission, db, audits } = vi.hoisted(() => {
  const store = { doc: {} as Record<string, unknown>, failRead: false, failAudit: false };
  const audits: Array<Record<string, unknown>> = [];
  const db = {
    company: {
      findUnique: vi.fn(async () => {
        if (store.failRead) throw new Error('db down');
        return { settings: JSON.stringify(store.doc) };
      }),
    },
  };
  return { store, requirePermission: vi.fn(async (key: string) => void key), db, audits };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'owner' }, companyId: 'c1', storeId: 's1', country: { timezone: 'Asia/Amman' } }),
}));
vi.mock('@/lib/authorization', () => ({ requirePermission: (k: string) => requirePermission(k) }));
// The lock and the transaction of `updateCompanySettings`, as it runs them: the change under the lock, then the same-transaction
// work; a throw there leaves the document as it was.
vi.mock('@/lib/company-settings', () => ({
  updateCompanySettings: async (
    _c: string,
    key: string,
    change: (cur: unknown) => unknown,
    inSameTransaction?: (tx: unknown, saved: unknown) => Promise<void>
  ) => {
    const was = structuredClone(store.doc);
    const next = change(store.doc[key]);
    store.doc[key] = next;
    const written: Array<Record<string, unknown>> = [];
    const tx = {
      auditLog: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          if (store.failAudit) throw new Error('audit down');
          written.push(data);
          return data;
        },
      },
    };
    try {
      if (inSameTransaction) await inSameTransaction(tx, next);
    } catch (e) {
      store.doc = was;
      throw e;
    }
    audits.push(...written);
    return next;
  },
}));

import { GET, PUT } from './route';
import {
  forgetStoreDayReports,
  parseStoreDayReports,
  reportDayZone,
  storeDayReportsSwitch,
  usableZone,
} from '@/lib/store-day-switch';

const put = (body: unknown) =>
  PUT(new Request('http://localhost/x', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  store.doc = { perLineSettlement: { enabled: true, enabledAt: '2026-11-09T06:00:00.000Z' }, winback: { coolingDays: 14 } };
  store.failRead = false;
  store.failAudit = false;
  audits.length = 0;
  forgetStoreDayReports();
});

describe('the switch', () => {
  it('is OFF until it is turned on, and reading it asks no settings key', async () => {
    expect(await (await GET()).json()).toEqual({ storeDayReports: { enabled: false, enabledAt: null } });
    expect(requirePermission).not.toHaveBeenCalled();
    // and a report door is handed no zone: the server's midnight, as before
    expect(await reportDayZone(db as never, 'c1', 'Asia/Amman')).toBeNull();
  });

  it('turning it on is «إعدادات النظام الحسّاسة», stamps the server clock, and touches no other key', async () => {
    const data = await (await put({ enabled: true })).json();
    expect(requirePermission).toHaveBeenCalledWith('settings.manage');
    expect(data.storeDayReports.enabled).toBe(true);
    expect(Date.now() - new Date(data.storeDayReports.enabledAt).getTime()).toBeLessThan(5_000);
    expect(store.doc.perLineSettlement).toEqual({ enabled: true, enabledAt: '2026-11-09T06:00:00.000Z' });
    expect(store.doc.winback).toEqual({ coolingDays: 14 });
    expect(audits).toEqual([
      expect.objectContaining({
        companyId: 'c1', userId: 'owner', action: 'STORE_DAY_REPORTS_SWITCHED', entity: 'Company', entityId: 'c1',
        previousData: JSON.stringify({ enabled: false, enabledAt: null }), newData: JSON.stringify(data.storeDayReports),
      }),
    ]);
    // the reports hear it at once in this process: the store's zone
    expect(await reportDayZone(db as never, 'c1', 'Asia/Amman')).toBe('Asia/Amman');
  });

  it('a second «on» keeps the first moment and writes no second audit row', async () => {
    store.doc.storeDayReports = { enabled: true, enabledAt: '2026-12-01T06:00:00.000Z' };
    expect((await (await put({ enabled: true })).json()).storeDayReports.enabledAt).toBe('2026-12-01T06:00:00.000Z');
    expect(audits).toEqual([]);
  });

  it('what it WAS is read under the lock: an «off» after someone else turned it on is audited, even from a stale cache', async () => {
    expect((await storeDayReportsSwitch(db as never, 'c1')).enabled).toBe(false);
    store.doc.storeDayReports = { enabled: true, enabledAt: '2026-12-01T06:00:00.000Z' };
    await put({ enabled: false });
    expect(store.doc.storeDayReports).toEqual({ enabled: false, enabledAt: null });
    expect(audits).toHaveLength(1);
    expect(audits[0].previousData).toBe(JSON.stringify({ enabled: true, enabledAt: '2026-12-01T06:00:00.000Z' }));
    expect(await reportDayZone(db as never, 'c1', 'Asia/Amman')).toBeNull();
  });

  it('NEGATIVE: an audit row that cannot be written takes the save back', async () => {
    store.failAudit = true;
    const res = await put({ enabled: true });
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(store.doc.storeDayReports).toBeUndefined();
    expect(await reportDayZone(db as never, 'c1', 'Asia/Amman')).toBeNull();
  });

  it('NEGATIVE: a refused key writes nothing', async () => {
    requirePermission.mockRejectedValueOnce(Object.assign(new Error('FORBIDDEN'), { status: 403 }));
    const res = await put({ enabled: true });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(store.doc.storeDayReports).toBeUndefined();
    expect(audits).toEqual([]);
  });

  it('NEGATIVE: a body that is not a plain yes or no is refused, and nothing is stored', async () => {
    for (const body of [{}, { enabled: 'yes' }, { enabled: true, enabledAt: '2020-01-01' }, null]) {
      const res = await put(body);
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe('INVALID_SWITCH');
    }
    expect(store.doc.storeDayReports).toBeUndefined();
  });

  it('fail-closed: a read that fails, a broken value or a missing date is OFF — and OFF hands no zone', async () => {
    store.doc.storeDayReports = { enabled: true, enabledAt: '2026-12-01T06:00:00.000Z' };
    store.failRead = true;
    expect((await storeDayReportsSwitch(db as never, 'c1')).enabled).toBe(false);
    expect(await reportDayZone(db as never, 'c1', 'Asia/Amman')).toBeNull();
    for (const raw of [undefined, null, true, { enabled: true }, { enabled: true, enabledAt: 'not a date' }, { enabled: 'true', enabledAt: '2026-12-01' }]) {
      expect(parseStoreDayReports(raw).enabled).toBe(false);
    }
    expect(parseStoreDayReports({ enabled: true, enabledAt: '2026-12-01T06:00:00.000Z' }).enabled).toBe(true);
  });

  it('one read for a burst: the reports asking at once share the read in flight, and the copy is the process’s (on `globalThis`)', async () => {
    store.doc.storeDayReports = { enabled: true, enabledAt: '2026-12-01T06:00:00.000Z' };
    const zones = await Promise.all([1, 2, 3, 4, 5].map(() => reportDayZone(db as never, 'c1', 'Asia/Amman')));
    expect(zones).toEqual(Array(5).fill('Asia/Amman'));
    expect(db.company.findUnique).toHaveBeenCalledTimes(1);
    const shared = (globalThis as unknown as { __osmStoreDayReports?: Map<string, unknown> }).__osmStoreDayReports;
    expect(shared?.has('c1')).toBe(true);
    // and the save's forget reaches that same copy: the next read asks the row again
    await put({ enabled: false });
    expect(shared?.has('c1')).toBe(true);
    expect(await reportDayZone(db as never, 'c1', 'Asia/Amman')).toBeNull();
  });

  it('ON with a zone `Intl` cannot read is no zone — the old cut, never a throw in a report', async () => {
    store.doc.storeDayReports = { enabled: true, enabledAt: '2026-12-01T06:00:00.000Z' };
    expect(await reportDayZone(db as never, 'c1', 'Not/AZone')).toBeNull();
    expect(await reportDayZone(db as never, 'c1', '')).toBeNull();
    expect(usableZone('Asia/Damascus')).toBe('Asia/Damascus');
  });
});
