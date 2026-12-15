import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * «وضع الفلوس لكل بلد» — THE THIRD CONTROL OF THE ERP SWITCHES CARD (S29)
 *
 *  · Every country starts OFF, whatever the stock counter says; the view carries the money mode beside the counter's, and the counter's own answer is unchanged.
 *  · Owner only, like the other two switches: anybody else gets 403 and nothing is read or written.
 *  · ON is refused (409, LINK_OFF, a plain Arabic sentence) while the company's link switch is off — the door refuses on its own, and so does the writer. OFF and SHADOW are free.
 *  · Every change is audited `ERP_MONEY_MODE` with what it was and what it became; the same again audits nothing; another company's country is not found; a made-up mode is refused.
 * ═════════════════════════════════════════════════════════════════
 */
const h = vi.hoisted(() => ({
  user: { id: 'u1', role: 'ADMIN', status: 'ACTIVE' },
  owner: true,
  settings: new Map<string, string>(),
  countries: [{ id: 'k1', name: 'بلد أ', companyId: 'c1' }, { id: 'k2', name: 'بلد ب', companyId: 'c1' }, { id: 'kx', name: 'بلد غريب', companyId: 'c2' }],
  logAudit: vi.fn(),
  writes: [] as string[],
}));

vi.mock('@/lib/auth', () => ({ requireCompanyTenant: async () => ({ user: h.user, companyId: 'c1' }) }));
vi.mock('@/lib/authorization', () => ({ hasFullAccess: () => h.owner }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/db', () => ({
  db: {
    country: {
      findMany: async ({ where }: { where: { companyId: string } }) => h.countries.filter((c) => c.companyId === where.companyId).map(({ id, name }) => ({ id, name })),
      findFirst: async ({ where }: { where: { id: string; companyId: string } }) => h.countries.find((c) => c.id === where.id && c.companyId === where.companyId) ?? null,
    },
    systemSetting: {
      findUnique: async ({ where }: { where: { key: string } }) => (h.settings.has(where.key) ? { value: h.settings.get(where.key) } : null),
      findMany: async ({ where }: { where: { key: { in: string[] } } }) => where.key.in.filter((k) => h.settings.has(k)).map((key) => ({ key, value: h.settings.get(key) })),
    },
  },
}));
vi.mock('@/lib/system-settings', () => ({
  updateSystemSetting: async (key: string, change: (c: unknown) => unknown) => {
    h.writes.push(key);
    const current = h.settings.has(key) ? JSON.parse(h.settings.get(key)!) : undefined;
    const next = change(current);
    if (next === undefined) h.settings.delete(key);
    else h.settings.set(key, JSON.stringify(next));
  },
}));

import { GET, PUT } from './route';

const put = (body: unknown) => new Request('https://x.test/api/settings/erp-link', { method: 'PUT', body: JSON.stringify(body) });
const json = async (r: Response) => (await r.json()) as Record<string, any>;

beforeEach(() => {
  h.owner = true;
  h.settings.clear();
  h.writes.length = 0;
  h.logAudit.mockClear();
});

describe('who may, and what the view says', () => {
  it('anybody but the owner: 403, nothing read or written', async () => {
    h.owner = false;
    expect((await GET()).status).toBe(403);
    expect((await PUT(put({ kind: 'money', countryId: 'k1', mode: 'SHADOW' }))).status).toBe(403);
    expect(h.writes).toEqual([]);
    expect(h.logAudit).not.toHaveBeenCalled();
  });

  it('every country starts OFF — beside the counter’s mode, which does not turn the money on — and «شغّال» is shut with the reason while the link is off', async () => {
    h.settings.set('erp.counter.mode:k1', '{"mode":"SHADOW"}');
    const v = await json(await GET());
    expect(v.countries.map((c: any) => [c.id, c.mode, c.moneyMode])).toEqual([['k1', 'SHADOW', 'OFF'], ['k2', 'OFF', 'OFF']]);
    expect(v.countries[0].moneyOnAllowed).toBe(false);
    expect(v.countries[0].moneyOnReason).toContain('الربط');
    h.settings.set('erp.link:c1', '{"on":true}');
    const w = await json(await GET());
    expect(w.countries[0]).toMatchObject({ moneyOnAllowed: true, moneyOnReason: null });
  });

  it('garbage in the money row reads OFF', async () => {
    h.settings.set('erp.money.mode:k1', '{"mode":"on"}');
    h.settings.set('erp.money.mode:k2', 'not json');
    expect((await json(await GET())).countries.map((c: any) => c.moneyMode)).toEqual(['OFF', 'OFF']);
  });
});

describe('turning it', () => {
  it('OFF ↔ SHADOW, audited ERP_MONEY_MODE with from → to; the same again writes and audits nothing; the counter’s row is not touched', async () => {
    const r = await PUT(put({ kind: 'money', countryId: 'k1', mode: 'SHADOW' }));
    expect(r.status).toBe(200);
    expect((await json(r)).countries[0].moneyMode).toBe('SHADOW');
    expect(h.settings.get('erp.money.mode:k1')).toBe('{"mode":"SHADOW"}');
    expect(h.settings.has('erp.counter.mode:k1')).toBe(false);
    expect(h.logAudit).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'ERP_MONEY_MODE', entity: 'Country', entityId: 'k1', userId: 'u1', previousData: { mode: 'OFF' }, newData: { mode: 'SHADOW' } }));
    await PUT(put({ kind: 'money', countryId: 'k1', mode: 'SHADOW' }));
    expect(h.logAudit).toHaveBeenCalledTimes(1);
    await PUT(put({ kind: 'money', countryId: 'k1', mode: 'OFF' }));
    expect(h.logAudit).toHaveBeenCalledTimes(2);
    expect(h.logAudit).toHaveBeenLastCalledWith(expect.objectContaining({ previousData: { mode: 'SHADOW' }, newData: { mode: 'OFF' } }));
  });

  it('NEGATIVE: «شغّال» is refused (409 LINK_OFF, in Arabic) while the link is off — and nothing is written or audited', async () => {
    const r = await PUT(put({ kind: 'money', countryId: 'k1', mode: 'ON' }));
    expect(r.status).toBe(409);
    const body = await json(r);
    expect(body.code).toBe('LINK_OFF');
    expect(body.error).toMatch(/الربط/);
    expect(h.writes).toEqual([]);
    expect(h.logAudit).not.toHaveBeenCalled();
  });

  it('with the link on, «شغّال» is set and audited', async () => {
    h.settings.set('erp.link:c1', '{"on":true}');
    const r = await PUT(put({ kind: 'money', countryId: 'k1', mode: 'ON' }));
    expect(r.status).toBe(200);
    expect(h.settings.get('erp.money.mode:k1')).toBe('{"mode":"ON"}');
    expect(h.logAudit).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'ERP_MONEY_MODE', previousData: { mode: 'OFF' }, newData: { mode: 'ON' } }));
  });

  it('another company’s country is not found; a made-up mode and a broken body are refused', async () => {
    expect((await PUT(put({ kind: 'money', countryId: 'kx', mode: 'SHADOW' }))).status).toBe(404);
    expect((await PUT(put({ kind: 'money', countryId: 'k1', mode: 'FAST' }))).status).toBe(400);
    expect((await PUT(put({ kind: 'money', mode: 'OFF' }))).status).toBe(400);
    expect(h.writes).toEqual([]);
  });
});
