import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — THE OWNER'S SETTING «لازم قبل التأكيد» AND «قايمة المناطق» PER STORE (card v2, Part 5).
 *
 *   · GET lists the company's stores with their fields and area text, for whoever may view settings;
 *   · PUT needs `settings.manage`; it saves exactly what is sent for a store of the company, audited, and a store of another company is a 404;
 *   · an unknown field name is refused (400) and nothing is saved; a bad area line is refused with its line number and nothing is saved;
 *   · an empty area text removes the list; sending only one of the two settings leaves the other alone.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext, requirePermission, logAudit, saved } = vi.hoisted(() => ({
  db: { store: { findMany: vi.fn(), findFirst: vi.fn() } },
  requireContext: vi.fn(),
  requirePermission: vi.fn(),
  logAudit: vi.fn(),
  saved: { required: ['CALL', 'GOVERNORATE', 'PIECES'] as string[], areas: [] as { governorate: string; area: string }[], saveRequired: vi.fn(), saveAreas: vi.fn() },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ can: () => true, requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/store-confirm-settings', () => ({
  requiredForStore: async () => saved.required,
  areaListForStore: async () => saved.areas,
  saveRequiredForStore: async (...a: unknown[]) => {
    saved.saveRequired(...a);
    return a[2] as string[];
  },
  saveAreaListForStore: async (...a: unknown[]) => {
    saved.saveAreas(...a);
    return a[2] as unknown[];
  },
}));

import { GET, PUT } from './route';

const put = (body: unknown) => PUT(new Request('http://t/api/settings/store-confirm', { method: 'PUT', body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  saved.areas = [{ governorate: 'عمّان', area: 'خلدا' }];
  requireContext.mockResolvedValue({ user: { id: 'u-1' }, companyId: 'co-1' });
  requirePermission.mockResolvedValue(undefined);
  db.store.findFirst.mockResolvedValue({ id: 's-1' });
  db.store.findMany.mockResolvedValue([{ id: 's-1', name: 'متجر', country: { code: 'JO', name: 'الأردن' } }]);
});

describe('GET', () => {
  it('lists the stores with their fields and the area list as text', async () => {
    const body = await (await GET()).json();
    expect(requirePermission).toHaveBeenCalledWith('settings.view');
    expect(body.fields.map((f: { key: string }) => f.key)).toEqual(['CALL', 'GOVERNORATE', 'AREA', 'ADDRESS', 'PIECES']);
    expect(body.stores).toEqual([{ id: 's-1', name: 'متجر', countryCode: 'JO', required: ['CALL', 'GOVERNORATE', 'PIECES'], areaText: 'عمّان | خلدا' }]);
  });
});

describe('PUT', () => {
  it('saves the fields for a store of the company, audited', async () => {
    const res = await put({ storeId: 's-1', required: ['CALL', 'AREA', 'ADDRESS'] });
    expect(res.status).toBe(200);
    expect(requirePermission).toHaveBeenCalledWith('settings.manage');
    expect(saved.saveRequired).toHaveBeenCalledWith('co-1', 's-1', ['CALL', 'AREA', 'ADDRESS']);
    expect(saved.saveAreas).not.toHaveBeenCalled();
    expect(logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: 'REQUIRED_BEFORE_CONFIRM_SAVED', entityId: 's-1' }));
  });

  it('saves the area list and audits only its size', async () => {
    const res = await put({ storeId: 's-1', areaText: 'عمّان | خلدا\nعمّان | الجبيهة' });
    expect(await res.json()).toEqual({ areaCount: 2 });
    expect(saved.saveRequired).not.toHaveBeenCalled();
    const audit = logAudit.mock.calls[0][0];
    expect(audit.action).toBe('AREA_LIST_SAVED');
    expect(audit.newData).toEqual({ count: 2 });
  });

  it('an empty area text removes the list', async () => {
    await put({ storeId: 's-1', areaText: '' });
    expect(saved.saveAreas).toHaveBeenCalledWith('co-1', 's-1', []);
  });

  it('an unknown field is refused and nothing is saved', async () => {
    const res = await put({ storeId: 's-1', required: ['CALL', 'PRICE'] });
    expect(res.status).toBe(400);
    expect(saved.saveRequired).not.toHaveBeenCalled();
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('a bad area line is refused with its number and nothing is saved', async () => {
    const res = await put({ storeId: 's-1', areaText: 'عمّان | خلدا\nسطر بلا فاصل' });
    expect(res.status).toBe(400);
    expect((await res.json()).line).toBe(2);
    expect(saved.saveAreas).not.toHaveBeenCalled();
  });

  it('a store of another company is a 404', async () => {
    db.store.findFirst.mockResolvedValue(null);
    const res = await put({ storeId: 's-9', required: ['CALL'] });
    expect(res.status).toBe(404);
    expect(db.store.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 's-9', companyId: 'co-1' } }));
    expect(saved.saveRequired).not.toHaveBeenCalled();
  });
});
