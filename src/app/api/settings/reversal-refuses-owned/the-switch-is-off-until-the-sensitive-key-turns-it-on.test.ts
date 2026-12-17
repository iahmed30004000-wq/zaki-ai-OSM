import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «قيد عكسي ما بيقبل حركة إلها صاحب» — the switch's door and where it lives (`Company.settings.reversalRefusesOwned`, F-27 · A-074 · D-20 «أ»).
 * The twin of «تسوية السطور النظيفة»'s door on the same page («قواعد المال»).
 *
 *  · OFF until it is turned on; OFF on any failure to read it; only a real `true` with a real date is on.
 *  · Seen with «عرض الإعدادات» (`settings.view`), turned only by «إعدادات النظام الحسّاسة» (`settings.manage`) — its neighbour's keys.
 *    The moment it went on is the server's clock; every other key of the settings is left alone.
 *  · WHAT IT WAS is read under the company row's lock and a real change is audited in the SAME transaction: an audit that fails
 *    takes the save back.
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
vi.mock('@/lib/geo-context', () => ({ requireContext: async () => ({ user: { id: 'owner' }, companyId: 'c1', storeId: 's1' }) }));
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
import { parseReversalOwnerSwitch, readReversalOwnerSwitch } from '@/lib/reversal-owner-switch';

const put = (body: unknown) =>
  PUT(new Request('http://localhost/x', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  store.doc = { perLineSettlement: { enabled: true, enabledAt: '2026-11-09T06:00:00.000Z' }, winback: { coolingDays: 14 } };
  store.failRead = false;
  store.failAudit = false;
  audits.length = 0;
});

describe('the switch', () => {
  it('is OFF until it is turned on, and is read with «عرض الإعدادات» like its neighbour', async () => {
    expect(await (await GET()).json()).toEqual({ reversalRefusesOwned: { enabled: false, enabledAt: null } });
    expect(requirePermission).toHaveBeenCalledWith('settings.view');
  });

  it('NEGATIVE: whoever lacks «عرض الإعدادات» is not told', async () => {
    requirePermission.mockRejectedValueOnce(Object.assign(new Error('FORBIDDEN'), { status: 403 }));
    expect((await GET()).status).toBeGreaterThanOrEqual(400);
  });

  it('turning it on is «إعدادات النظام الحسّاسة», stamps the server clock, and touches no other key', async () => {
    const data = await (await put({ enabled: true })).json();
    expect(requirePermission).toHaveBeenCalledWith('settings.manage');
    expect(data.reversalRefusesOwned.enabled).toBe(true);
    expect(Date.now() - new Date(data.reversalRefusesOwned.enabledAt).getTime()).toBeLessThan(5_000);
    expect(store.doc.perLineSettlement).toEqual({ enabled: true, enabledAt: '2026-11-09T06:00:00.000Z' });
    expect(store.doc.winback).toEqual({ coolingDays: 14 });
    expect(audits).toEqual([
      expect.objectContaining({
        companyId: 'c1', userId: 'owner', action: 'REVERSAL_OWNER_SWITCHED', entity: 'Company', entityId: 'c1',
        previousData: JSON.stringify({ enabled: false, enabledAt: null }), newData: JSON.stringify(data.reversalRefusesOwned),
      }),
    ]);
    // and the reversal reads it ON
    expect((await readReversalOwnerSwitch(db as never, 'c1')).enabled).toBe(true);
  });

  it('a second «on» keeps the first moment and writes no second audit row', async () => {
    store.doc.reversalRefusesOwned = { enabled: true, enabledAt: '2026-12-01T06:00:00.000Z' };
    expect((await (await put({ enabled: true })).json()).reversalRefusesOwned.enabledAt).toBe('2026-12-01T06:00:00.000Z');
    expect(audits).toEqual([]);
  });

  it('what it WAS is read under the lock: an «off» is audited against the «on» that was really there', async () => {
    store.doc.reversalRefusesOwned = { enabled: true, enabledAt: '2026-12-01T06:00:00.000Z' };
    await put({ enabled: false });
    expect(store.doc.reversalRefusesOwned).toEqual({ enabled: false, enabledAt: null });
    expect(audits).toHaveLength(1);
    expect(audits[0].previousData).toBe(JSON.stringify({ enabled: true, enabledAt: '2026-12-01T06:00:00.000Z' }));
  });

  it('NEGATIVE: an audit row that cannot be written takes the save back', async () => {
    store.failAudit = true;
    const res = await put({ enabled: true });
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(store.doc.reversalRefusesOwned).toBeUndefined();
  });

  it('NEGATIVE: a refused key writes nothing', async () => {
    requirePermission.mockRejectedValueOnce(Object.assign(new Error('FORBIDDEN'), { status: 403 }));
    const res = await put({ enabled: true });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(store.doc.reversalRefusesOwned).toBeUndefined();
    expect(audits).toEqual([]);
  });

  it('NEGATIVE: a body that is not a plain yes or no is refused, and nothing is stored', async () => {
    for (const body of [{}, { enabled: 'yes' }, { enabled: true, enabledAt: '2020-01-01' }, null]) {
      const res = await put(body);
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe('INVALID_SWITCH');
    }
    expect(store.doc.reversalRefusesOwned).toBeUndefined();
  });

  it('fail-closed: a read that fails, a broken document, a broken value or a missing date is OFF', async () => {
    store.failRead = true;
    expect((await readReversalOwnerSwitch(db as never, 'c1')).enabled).toBe(false);
    store.failRead = false;
    db.company.findUnique.mockResolvedValueOnce({ settings: '{not json' } as never);
    expect((await readReversalOwnerSwitch(db as never, 'c1')).enabled).toBe(false);
    for (const raw of [undefined, null, true, { enabled: true }, { enabled: true, enabledAt: 'not a date' }, { enabled: 'true', enabledAt: '2026-12-01' }]) {
      expect(parseReversalOwnerSwitch(raw).enabled).toBe(false);
    }
    expect(parseReversalOwnerSwitch({ enabled: true, enabledAt: '2026-12-01T06:00:00.000Z' }).enabled).toBe(true);
  });
});
