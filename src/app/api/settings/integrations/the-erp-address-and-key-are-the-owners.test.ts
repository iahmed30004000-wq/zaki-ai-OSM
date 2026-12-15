import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * S29 — THE ERP'S ADDRESS AND READ KEY ARE THE OWNER'S ALONE.
 *
 *   · `settings.manage` is delegable; these two keys also need `hasFullAccess`, for the list, the save and the clear (403 `OWNER_ONLY`, nothing written)
 *   · changing the address deletes the saved read key (it is typed again for the new address); the same address again keeps it; clearing the address clears the key too
 *   · an address the server must not dial (an IP literal, a private or internal name, a path) is refused by the shape, nothing written
 *   · the bots' keys are asked exactly as before
 */
const h = vi.hoisted(() => ({
  full: { current: false },
  perms: new Set<string>(),
  logAudit: vi.fn(),
  saveSetting: vi.fn(),
  clearSetting: vi.fn(),
  getSiteSetting: vi.fn(),
  settingsStatus: vi.fn(),
}));

vi.mock('@/lib/geo-context', () => ({ requireContext: async () => ({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1' }) }));
vi.mock('@/lib/authorization', () => ({
  can: (_u: unknown, p: string) => h.perms.has(p),
  hasFullAccess: () => h.full.current,
  requirePermission: async (p: string) => {
    if (!h.perms.has(p)) throw Object.assign(new Error('FORBIDDEN'), { status: 403 });
  },
}));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/integration-settings', async () => {
  const real = await vi.importActual<typeof import('@/lib/integration-settings')>('@/lib/integration-settings');
  return {
    ...real,
    saveSetting: (...a: unknown[]) => h.saveSetting(...a),
    clearSetting: (...a: unknown[]) => h.clearSetting(...a),
    getSiteSetting: (...a: unknown[]) => h.getSiteSetting(...a),
    settingsStatus: (...a: unknown[]) => h.settingsStatus(...a),
  };
});

import { DELETE, GET, PUT } from './route';
import { INTEGRATION_KEYS, integrationKeyInfo } from '@/lib/integration-settings';
import { erpBaseOf } from '@/lib/erp/erp-base';

const body = (method: string, payload: unknown) => new Request('http://localhost/api/settings/integrations', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
const as = (...p: string[]) => { h.perms = new Set(p); };

beforeEach(() => {
  vi.clearAllMocks();
  h.full.current = false;
  as('settings.manage', 'whatsapp.manage');
  h.saveSetting.mockResolvedValue({ ok: true, hint: 'm/ ' });
  h.clearSetting.mockResolvedValue(true);
  h.getSiteSetting.mockResolvedValue('https://old.example.test');
});

describe('the two ERP keys are marked owner-only', () => {
  it('and only they are', () => {
    expect(INTEGRATION_KEYS.filter((k) => k.ownerOnly).map((k) => k.key).sort()).toEqual(['ERP_BASE_URL', 'ERP_READ_KEY']);
  });
});

describe('a delegated settings.manage holder', () => {
  it.each(['ERP_BASE_URL', 'ERP_READ_KEY'])('cannot save %s', async (key) => {
    const res = await PUT(body('PUT', { key, value: key === 'ERP_BASE_URL' ? 'https://erp.example.test' : 'a-long-read-key-1' }));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('OWNER_ONLY');
    expect(h.saveSetting).not.toHaveBeenCalled();
    expect(h.clearSetting).not.toHaveBeenCalled();
  });

  it.each(['ERP_BASE_URL', 'ERP_READ_KEY'])('cannot clear %s', async (key) => {
    const res = await DELETE(body('DELETE', { key }));
    expect(res.status).toBe(403);
    expect(h.clearSetting).not.toHaveBeenCalled();
  });

  it('does not even see them in the list; the owner does', async () => {
    const item = (key: string, permission: string, ownerOnly: boolean) => ({ key, group: 'x', permission, ownerOnly });
    h.settingsStatus.mockResolvedValue([item('WHATSAPP_ACCESS_TOKEN', 'whatsapp.manage', false), item('ERP_BASE_URL', 'settings.manage', true), item('ERP_READ_KEY', 'settings.manage', true)]);
    expect(((await (await GET()).json()).items as { key: string }[]).map((i) => i.key)).toEqual(['WHATSAPP_ACCESS_TOKEN']);
    h.full.current = true;
    expect(((await (await GET()).json()).items as { key: string }[]).map((i) => i.key)).toEqual(['WHATSAPP_ACCESS_TOKEN', 'ERP_BASE_URL', 'ERP_READ_KEY']);
  });
});

describe('the owner', () => {
  beforeEach(() => {
    h.full.current = true;
  });

  it('a NEW address deletes the saved read key and says so in the audit row', async () => {
    const res = await PUT(body('PUT', { key: 'ERP_BASE_URL', value: 'https://new.example.test' }));
    expect(res.status).toBe(200);
    expect((await res.json()).readKeyCleared).toBe(true);
    expect(h.clearSetting).toHaveBeenCalledWith('ERP_READ_KEY');
    expect(h.logAudit.mock.calls[0][0].newData).toEqual({ key: 'ERP_BASE_URL', hint: 'm/ ', readKeyCleared: true });
    expect(JSON.stringify(h.logAudit.mock.calls)).not.toContain('new.example.test');
  });

  it('the same address again keeps the key (a trailing slash is the same address)', async () => {
    const res = await PUT(body('PUT', { key: 'ERP_BASE_URL', value: 'https://old.example.test/' }));
    expect(res.status).toBe(200);
    expect(h.clearSetting).not.toHaveBeenCalled();
  });

  it('the first address ever saved keeps a key typed earlier', async () => {
    h.getSiteSetting.mockResolvedValue(null);
    const res = await PUT(body('PUT', { key: 'ERP_BASE_URL', value: 'https://erp.example.test' }));
    expect((await res.json()).readKeyCleared).toBeUndefined();
    expect(h.clearSetting).not.toHaveBeenCalled();
  });

  it('saving the key itself clears nothing', async () => {
    const res = await PUT(body('PUT', { key: 'ERP_READ_KEY', value: 'a-long-read-key-1' }));
    expect(res.status).toBe(200);
    expect(h.clearSetting).not.toHaveBeenCalled();
  });

  it('clearing the address clears the key with it, each audited', async () => {
    const res = await DELETE(body('DELETE', { key: 'ERP_BASE_URL' }));
    expect(res.status).toBe(200);
    expect(h.clearSetting.mock.calls.map((c) => c[0])).toEqual(['ERP_BASE_URL', 'ERP_READ_KEY']);
    expect(h.logAudit).toHaveBeenCalledTimes(2);
  });
});

describe('the address the server may dial', () => {
  it('the setting refuses what erpBaseOf refuses (the same function)', () => {
    const info = integrationKeyInfo('ERP_BASE_URL')!;
    const accepts = (v: string) => info.shape.test(v) && (info.check?.(v) ?? true);
    for (const good of ['https://erp.example.test', 'https://erp.example.test:8443', 'https://erp.example.test/']) expect(accepts(good), good).toBe(true);
    for (const bad of ['https://127.0.0.1', 'https://10.1.2.3', 'https://169.254.169.254', 'https://[::1]', 'https://8.8.8.8', 'https://intranet', 'https://erp.internal', 'https://erp.example.test/api', 'http://erp.example.test']) {
      expect(accepts(bad), bad).toBe(false);
    }
    expect(erpBaseOf('https://erp.example.test')).toBe('https://erp.example.test');
  });
});
