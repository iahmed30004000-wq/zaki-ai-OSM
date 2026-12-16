import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «تسليم ومرتجع المكاتب: مين بيسمع؟» (F-20, D-16) — the option's door and where it lives (`Company.settings.deskAnnouncements`).
 *
 *  · OFF until it is chosen; OFF on a broken document, an unknown word or a failed read.
 *  · Reading it is `apps.view` (the card sits on «التطبيقات المثبتة»); choosing is `apps.manage`, and the answer that also tells the ad
 *    platform asks the tracking key (`settings.tracking`) besides.
 *  · Only `{ mode }` with one of the three words; every other key of the settings document is left alone; one audit row per change.
 */

const { store, held, requirePermission, logAudit, db } = vi.hoisted(() => {
  const store = { doc: {} as Record<string, unknown>, raw: null as string | null, failRead: false };
  const held = new Set<string>();
  const db = {
    company: {
      findUnique: vi.fn(async () => {
        if (store.failRead) throw new Error('db down');
        return { settings: store.raw ?? JSON.stringify(store.doc) };
      }),
    },
  };
  return {
    store,
    held,
    requirePermission: vi.fn(async (key: string) => {
      if (!held.has(key)) throw Object.assign(new Error(`Forbidden: missing required permission ${key}`), { status: 403 });
    }),
    logAudit: vi.fn(),
    db,
  };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: async () => ({ user: { id: 'owner' }, companyId: 'c1', storeId: 's1' }) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (k: string) => requirePermission(k), can: (_u: unknown, k: string) => held.has(k) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/company-settings', () => ({
  updateCompanySettings: async (_c: string, key: string, change: (cur: unknown) => unknown) => {
    const next = change(store.doc[key]);
    store.doc[key] = next;
    return next;
  },
}));

import { GET, PUT } from './route';

const put = (body: unknown) =>
  PUT(new Request('http://localhost/x', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  store.doc = { perLineSettlement: { enabled: true, enabledAt: '2026-11-09T06:00:00.000Z' } };
  store.raw = null;
  store.failRead = false;
  held.clear();
  for (const k of ['apps.view', 'apps.manage', 'settings.tracking']) held.add(k);
});

describe('reading it', () => {
  it('is OFF until it is chosen, and is the installed apps page’s key', async () => {
    expect(await (await GET()).json()).toEqual({ mode: 'OFF' });
    expect(requirePermission).toHaveBeenCalledWith('apps.view');
  });

  it('is OFF on a broken document, an unknown word, and a failed read', async () => {
    store.raw = '{not json';
    expect(await (await GET()).json()).toEqual({ mode: 'OFF' });
    store.raw = JSON.stringify({ deskAnnouncements: { mode: 'EVERYBODY' } });
    expect(await (await GET()).json()).toEqual({ mode: 'OFF' });
    store.raw = null;
    store.failRead = true;
    expect(await (await GET()).json()).toEqual({ mode: 'OFF' });
  });
});

describe('choosing it', () => {
  it('saves each of the three answers, leaves the rest of the document alone, and writes one audit row per change', async () => {
    for (const mode of ['APPS', 'APPS_AND_CONVERSIONS', 'OFF'] as const) {
      const res = await put({ mode });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ mode });
      expect(await (await GET()).json()).toEqual({ mode });
    }
    expect(store.doc.perLineSettlement).toEqual({ enabled: true, enabledAt: '2026-11-09T06:00:00.000Z' });
    expect(logAudit).toHaveBeenCalledTimes(3);
    expect(logAudit.mock.calls[0][0]).toMatchObject({ action: 'DESK_ANNOUNCEMENTS_SWITCHED', previousData: { mode: 'OFF' }, newData: { mode: 'APPS' } });
  });

  it('the same answer again writes no audit row', async () => {
    await put({ mode: 'APPS' });
    await put({ mode: 'APPS' });
    expect(logAudit).toHaveBeenCalledTimes(1);
  });

  it('NEGATIVE — anything but `{ mode }` with one of the three words is a 400, and nothing is saved', async () => {
    for (const body of [{}, { mode: 'ON' }, { mode: true }, { mode: 'APPS', extra: 1 }, null]) {
      const res = await put(body);
      expect(res.status).toBe(400);
    }
    expect(store.doc.deskAnnouncements).toBeUndefined();
  });

  it('NEGATIVE — without `apps.manage` nothing is saved', async () => {
    held.delete('apps.manage');
    const res = await put({ mode: 'APPS' });
    expect(res.status).not.toBe(200);
    expect(store.doc.deskAnnouncements).toBeUndefined();
  });

  it('NEGATIVE — telling the ad platform needs the tracking key too; «التطبيقات بس» does not', async () => {
    held.delete('settings.tracking');
    const refused = await put({ mode: 'APPS_AND_CONVERSIONS' });
    expect(refused.status).toBe(403);
    expect(store.doc.deskAnnouncements).toBeUndefined();
    expect((await put({ mode: 'APPS' })).status).toBe(200);
  });

  it('NEGATIVE — without the tracking key, a STORED «التطبيقات ومنصة الإعلانات» cannot be lowered to «التطبيقات بس» or «ما حدا» either', async () => {
    store.doc.deskAnnouncements = { mode: 'APPS_AND_CONVERSIONS' };
    held.delete('settings.tracking');
    for (const mode of ['APPS', 'OFF']) {
      const res = await put({ mode });
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe('FORBIDDEN');
      expect(store.doc.deskAnnouncements).toEqual({ mode: 'APPS_AND_CONVERSIONS' });
    }
    expect(logAudit).not.toHaveBeenCalled();
    // With the key it moves.
    held.add('settings.tracking');
    expect((await put({ mode: 'APPS' })).status).toBe(200);
  });
});
