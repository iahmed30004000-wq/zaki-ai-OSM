import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * THE DOOR OF «المرتجعات المتأخرة» SETTINGS (board task 2): `settings.manage`, this store's courier only, a courier the system can ask
 * only, a Syrian number refused with its reason, «شغّال» refused without a person and a template, and every change in the audit log
 * with what it was before — the people by name, never their numbers.
 */
const { db, requireContext, requirePermission, logAudit, stored, automated, rights } = vi.hoisted(() => ({
  db: {
    deliveryProvider: { findFirst: vi.fn() },
    company: { findUnique: vi.fn() },
    customer: { findFirst: vi.fn() },
    whatsAppConversation: { findFirst: vi.fn() },
  },
  rights: { value: new Set<string>(['settings.manage', 'whatsapp.send']) },
  requireContext: vi.fn(),
  requirePermission: vi.fn(),
  logAudit: vi.fn(),
  stored: { value: undefined as unknown },
  automated: { value: true },
}));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({
  requirePermission: (...a: unknown[]) => requirePermission(...a),
  can: (_u: unknown, p: string) => rights.value.has(p),
}));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/couriers', () => ({ isAutomated: () => automated.value }));
vi.mock('@/lib/company-settings', () => ({
  updateCompanySettings: async (_c: string, _k: string, change: (cur: unknown) => unknown) => {
    stored.value = change(stored.value);
    return stored.value;
  },
}));

import { GET, PUT } from './route';
import { DEFAULT_RULE, forgetLateReturnsRules } from '@/lib/late-returns/config';

const P1 = '11111111-1111-4111-8111-111111111111';
const put = (body: unknown) => PUT(new Request('http://x', { method: 'PUT', body: JSON.stringify(body) }));
const base = {
  providerId: P1,
  mode: 'TRIAL',
  days: 10,
  hour: 11,
  everyDays: 3,
  alertAfter: 3,
  message: DEFAULT_RULE.message,
  templateName: null,
  templateLang: 'ar',
  recipients: [] as { name: string; phone: string }[],
};

beforeEach(() => {
  vi.clearAllMocks();
  forgetLateReturnsRules();
  stored.value = undefined;
  automated.value = true;
  rights.value = new Set(['settings.manage', 'whatsapp.send']);
  db.customer.findFirst.mockResolvedValue(null);
  db.whatsAppConversation.findFirst.mockResolvedValue(null);
  requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1' });
  requirePermission.mockResolvedValue({});
  db.deliveryProvider.findFirst.mockResolvedValue({ id: P1, adapterCode: 'LOGESTECHS' });
  db.company.findUnique.mockImplementation(async () => ({ settings: JSON.stringify({ lateReturns: stored.value }) }));
});

describe('who may be sent to, and who sees the numbers', () => {
  const on = { ...base, mode: 'ON', templateName: 'late_sheet', recipients: [{ name: 'هيثم', phone: '962790000001' }] };

  it('NEGATIVE: a customer’s number is refused — the sheet goes to the courier’s people only', async () => {
    db.customer.findFirst.mockResolvedValue({ id: 'cu1' });
    const res = await put(on);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/زبون/);
    expect(stored.value).toBeUndefined();
  });

  it('NEGATIVE: sending to numbers needs «إرسال واتساب» too; OFF with names does not', async () => {
    rights.value = new Set(['settings.manage']);
    expect((await put(on)).status).toBe(403);
    expect(stored.value).toBeUndefined();
    expect((await put({ ...on, mode: 'OFF' })).status).toBe(200);
  });

  it('a viewer without settings.manage sees the names and only the last digits', async () => {
    await put(on);
    rights.value = new Set(['settings.view']);
    forgetLateReturnsRules();
    const r = await (await GET(new Request(`http://x?providerId=${P1}`))).json();
    expect(r.rule.recipients).toEqual([{ name: 'هيثم', phone: '…001' }]);
    expect(JSON.stringify(r)).not.toContain('962790000001');
  });

  it('NEGATIVE: a courier id that is no id is a 400, not a query', async () => {
    expect((await GET(new Request('http://x?providerId=abc'))).status).toBe(400);
    expect(db.deliveryProvider.findFirst).not.toHaveBeenCalled();
  });
});

describe('the setting of one courier in this store', () => {
  it('ships OFF, ten days, every three days', async () => {
    const r = await (await GET(new Request(`http://x?providerId=${P1}`))).json();
    expect(r).toMatchObject({ linked: true, rule: { mode: 'OFF', days: 10, everyDays: 3, recipients: [] } });
  });

  it('saves ON with a Jordanian number and a template — settings.manage, audited by name', async () => {
    const res = await put({ ...base, mode: 'ON', templateName: 'late_sheet', recipients: [{ name: 'هيثم', phone: '+962 79 000 0001' }] });
    expect(res.status).toBe(200);
    expect((await res.json()).rule).toMatchObject({ mode: 'ON', recipients: [{ name: 'هيثم', phone: '962790000001' }] });
    expect(requirePermission).toHaveBeenCalledWith('settings.manage');
    expect(stored.value).toMatchObject({ v: 1, rules: { [`${P1}:s1`]: { mode: 'ON' } } });
    const audit = logAudit.mock.calls[0][0];
    expect(audit).toMatchObject({ action: 'LATE_RETURNS_SETTINGS_CHANGED', previousData: { storeId: 's1', mode: 'OFF' }, newData: { storeId: 's1', mode: 'ON', recipients: ['هيثم'] } });
    expect(JSON.stringify(audit)).not.toContain('962790000001');
  });

  it('NEGATIVE: a Syrian number is refused at the save, with its reason', async () => {
    const res = await put({ ...base, recipients: [{ name: 'س', phone: '+963944000000' }] });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/سوري/);
    expect(stored.value).toBeUndefined();
  });

  it('NEGATIVE: «شغّال» without a person or without a template', async () => {
    expect((await put({ ...base, mode: 'ON', templateName: 'late_sheet' })).status).toBe(400);
    expect((await put({ ...base, mode: 'ON', recipients: [{ name: 'هيثم', phone: '962790000001' }] })).status).toBe(400);
    expect(stored.value).toBeUndefined();
  });

  it('NEGATIVE: another store’s courier is not found; a courier the system cannot ask has no setting', async () => {
    db.deliveryProvider.findFirst.mockResolvedValue(null);
    expect((await put(base)).status).toBe(404);
    db.deliveryProvider.findFirst.mockResolvedValue({ id: P1, adapterCode: 'MANUAL' });
    automated.value = false;
    expect((await put(base)).status).toBe(409);
    expect(await (await GET(new Request(`http://x?providerId=${P1}`))).json()).toEqual({ linked: false });
    expect(stored.value).toBeUndefined();
  });
});
