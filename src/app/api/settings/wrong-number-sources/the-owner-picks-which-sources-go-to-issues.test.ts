import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * DEFINITION OF DONE — the owner's list of sources for «رقم خاطئ»: read with `settings.view`, written only with `settings.manage` (a refusal writes nothing),
 * validated whole (400 + Arabic sentence), saved under the company row lock, audited, and read back as the default when nothing is stored.
 */
const { requireContext, requirePermission, logAudit, saved, stored } = vi.hoisted(() => ({
  requireContext: vi.fn(),
  requirePermission: vi.fn(),
  logAudit: vi.fn(),
  saved: [] as unknown[],
  stored: { settings: null as string | null },
}));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a), can: (_u: unknown, key: string) => key === 'settings.manage' }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/db', () => ({ db: { company: { findUnique: async () => ({ settings: stored.settings }) } } }));
vi.mock('@/lib/company-settings', () => ({
  updateCompanySettings: async (_c: string, key: string, change: (x: unknown) => unknown) => {
    const next = change(undefined);
    saved.push({ key, next });
    stored.settings = JSON.stringify({ [key]: next });
    return next;
  },
}));

import { GET, PUT } from './route';

const put = (body: unknown) => PUT(new Request('http://x', { method: 'PUT', body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  saved.length = 0;
  stored.settings = null;
  requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1' });
  requirePermission.mockResolvedValue(undefined);
});

describe('wrong-number sources door', () => {
  it('reads the default when nothing is stored, with the Arabic sentence', async () => {
    const body = await (await GET()).json();
    expect(body.sources).toEqual(['MODERATOR', 'AIresponse']);
    expect(body.sentence).toMatch(/رقم خاطئ/);
    expect(body.canManage).toBe(true);
    expect(requirePermission).toHaveBeenCalledWith('settings.view');
  });

  it('saves the list under settings.manage and audits it; the next read shows it', async () => {
    const res = await put({ sources: ['Landing Page', 'MODERATOR'] });
    expect(res.status).toBe(200);
    expect(requirePermission).toHaveBeenCalledWith('settings.manage');
    expect(saved).toEqual([{ key: 'wrongNumberSources', next: ['Landing Page', 'MODERATOR'] }]);
    expect(logAudit.mock.calls[0][0]).toMatchObject({ action: 'WRONG_NUMBER_SOURCES_SAVED', previousData: { sources: ['MODERATOR', 'AIresponse'] } });
    expect((await (await GET()).json()).sources).toEqual(['Landing Page', 'MODERATOR']);
  });

  it('a non-owner is refused before anything is read or written', async () => {
    requirePermission.mockRejectedValue(new Error('FORBIDDEN'));
    const res = await put({ sources: ['x'] });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(saved).toEqual([]);
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('an invalid list is 400 with an Arabic sentence and writes nothing', async () => {
    const res = await put({ sources: [''] });
    expect(res.status).toBe(400);
    expect((await res.json()).errorAr).toMatch(/[؀-ۿ]/);
    expect(saved).toEqual([]);
  });
});
