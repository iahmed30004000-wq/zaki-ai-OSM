import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «إشعار رسائل واتساب للمتابِعة» — the settings door (`whatsapp/following.ts`, the owner 17/12).
 *
 * ON with no choice saved (the owner asked for the notice). Read by the WhatsApp or the system settings, switched with
 * `whatsapp.manage`; OFF is stored as `{ on: false }`, ON removes the key; every save is audited with before and after.
 */

const { store, perms, logAudit, db } = vi.hoisted(() => {
  const store = { doc: {} as Record<string, unknown> };
  const perms = new Set<string>();
  const db = { company: { findUnique: vi.fn(async () => ({ settings: JSON.stringify(store.doc) })) } };
  return { store, perms, logAudit: vi.fn(), db };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/auth', () => ({ requireCompanyTenant: async () => ({ user: { id: 'owner' }, companyId: 'c1' }) }));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => {
    if (!perms.has(k)) throw new Error(`Forbidden: missing required permission ${k}`);
  },
  can: (_u: unknown, k: string) => perms.has(k),
}));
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

const put = (body: unknown) => PUT(new Request('http://x', { method: 'PUT', body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  store.doc = { winback: { coolingDays: 14 } };
  perms.clear();
  perms.add('whatsapp.manage');
});

describe('the follower notice switch', () => {
  it('is ON when nothing was saved', async () => {
    expect(await (await GET()).json()).toEqual({ on: true });
  });

  it('is read by the system settings too, and refused to anybody else', async () => {
    perms.clear();
    perms.add('settings.view');
    expect((await GET()).status).toBe(200);
    perms.clear();
    expect((await GET()).status).toBe(403);
  });

  it('OFF is stored as { on: false } beside the other keys, audited, and read back OFF; ON removes the key', async () => {
    expect(await (await put({ on: false })).json()).toEqual({ on: false });
    expect(store.doc).toEqual({ winback: { coolingDays: 14 }, whatsappFollowerNotice: { on: false } });
    expect(logAudit.mock.calls[0][0]).toMatchObject({ action: 'WHATSAPP_FOLLOWER_NOTICE_SWITCHED', previousData: { on: true }, newData: { on: false } });
    expect(await (await GET()).json()).toEqual({ on: false });
    expect(await (await put({ on: true })).json()).toEqual({ on: true });
    expect(store.doc).toEqual({ winback: { coolingDays: 14 } });
  });

  it('only whatsapp.manage switches it, and only { on: boolean } is understood', async () => {
    expect((await put({ on: 'no' })).status).toBe(400);
    expect((await put({ on: false, extra: 1 })).status).toBe(400);
    perms.clear();
    perms.add('settings.view');
    expect((await put({ on: false })).status).toBe(403);
    expect(store.doc).toEqual({ winback: { coolingDays: 14 } });
    expect(logAudit).not.toHaveBeenCalled();
  });
});
