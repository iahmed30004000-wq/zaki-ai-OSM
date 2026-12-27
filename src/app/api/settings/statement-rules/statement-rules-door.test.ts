import { beforeEach, describe, expect, it, vi } from 'vitest';
/**
 * THE DOOR OF «الكشف يحل السطور الواضحة لحاله» (item ج): `settings.manage`, this store's courier only, a linked courier only, every
 * change in the audit log with what it was before, and every figure empty is today.
 */
const { db, requireContext, requirePermission, logAudit, stored } = vi.hoisted(() => ({
  db: { deliveryProvider: { findFirst: vi.fn() }, company: { findUnique: vi.fn() } },
  requireContext: vi.fn(),
  requirePermission: vi.fn(),
  logAudit: vi.fn(),
  stored: { value: undefined as unknown },
}));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/company-settings', () => ({
  updateCompanySettings: async (_c: string, _k: string, change: (cur: unknown) => unknown) => {
    stored.value = change(stored.value);
    return stored.value;
  },
}));

import { GET, PUT } from './route';
import { forgetStatementRules } from '@/lib/statement-rules';

const P1 = '11111111-1111-4111-8111-111111111111';
const put = (body: unknown) => PUT(new Request('http://x', { method: 'PUT', body: JSON.stringify(body) }));
const EMPTY = { allowUpTo: null, ackUpTo: null, returnFeeUpTo: null, oldNumber: null };

beforeEach(() => {
  vi.clearAllMocks();
  forgetStatementRules();
  stored.value = undefined;
  requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1' });
  requirePermission.mockResolvedValue({});
  db.deliveryProvider.findFirst.mockResolvedValue({ id: P1, adapterCode: 'LOGESTECHS' });
  db.company.findUnique.mockImplementation(async () => ({ settings: JSON.stringify({ statementRules: stored.value }) }));
});

describe('the rule of one courier in this store', () => {
  it('ships empty', async () => {
    const r = await (await GET(new Request(`http://x?providerId=${P1}`))).json();
    expect(r).toEqual({ rule: EMPTY, linked: true });
  });

  it('saves 2 and 5, the fee 4 and the shape — with settings.manage, audited with what it was', async () => {
    const res = await put({ providerId: P1, allowUpTo: 2, ackUpTo: 5, returnFeeUpTo: 4, oldNumber: '#####' });
    expect(res.status).toBe(200);
    expect((await res.json()).rule).toEqual({ allowUpTo: 2, ackUpTo: 5, returnFeeUpTo: 4, oldNumber: '#####' });
    expect(requirePermission).toHaveBeenCalledWith('settings.manage');
    expect(stored.value).toMatchObject({ v: 1, rules: { [`${P1}:s1`]: { allowUpTo: 2, ackUpTo: 5 } } });
    expect(logAudit.mock.calls[0][0]).toMatchObject({
      action: 'STATEMENT_RULES_CHANGED', previousData: { storeId: 's1', ...EMPTY }, newData: { storeId: 's1', allowUpTo: 2 },
    });
    // Emptied again: the entry is gone — today.
    await put({ providerId: P1, ...EMPTY });
    expect(stored.value).toMatchObject({ rules: {} });
  });

  it('refuses «أقرّ» not above the allowance, a shape that is not one, a negative figure', async () => {
    expect((await put({ providerId: P1, ...EMPTY, allowUpTo: 5, ackUpTo: 5 })).status).toBe(400);
    expect((await put({ providerId: P1, ...EMPTY, oldNumber: '(.*)+' })).status).toBe(400);
    expect((await put({ providerId: P1, ...EMPTY, allowUpTo: -1 })).status).toBe(400);
    expect(stored.value).toBeUndefined();
  });

  it('another store’s courier is not found; a courier with no link has no rule («أبو طلال» stays as today)', async () => {
    db.deliveryProvider.findFirst.mockResolvedValue(null);
    expect((await put({ providerId: P1, ...EMPTY, allowUpTo: 2 })).status).toBe(404);
    db.deliveryProvider.findFirst.mockResolvedValue({ id: P1, adapterCode: 'MANUAL' });
    expect((await put({ providerId: P1, ...EMPTY, allowUpTo: 2 })).status).toBe(409);
    expect(await (await GET(new Request(`http://x?providerId=${P1}`))).json()).toEqual({ rule: EMPTY, linked: false });
    expect(stored.value).toBeUndefined();
  });
});
