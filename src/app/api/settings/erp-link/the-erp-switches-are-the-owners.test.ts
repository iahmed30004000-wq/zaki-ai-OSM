import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * «الربط مع الإدارة العامة» AND «وضع المخزون لكل بلد» — THE OWNER SETS THEM FROM THE SITE (S26c-5)
 *
 *  · Owner only (every key): anybody else gets 403 and nothing is read or written.
 *  · The link is per company; a country mode is per country OF THIS COMPANY (another company's id is «not found»).
 *  · OFF and SHADOW are set; ON is refused (409, OPENING_COUNT_PENDING) until the opening count is done — whatever the screen shows.
 *  · Every change is audited with what it was and what it became; setting what it already is writes nothing and audits nothing.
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
  // like the real one: the change function sees what is stored, under the lock, and decides the next value
  updateSystemSetting: async (key: string, change: (c: unknown) => unknown) => {
    h.writes.push(key);
    const current = h.settings.has(key) ? JSON.parse(h.settings.get(key)!) : undefined;
    const next = change(current);
    if (next === undefined) h.settings.delete(key);
    else h.settings.set(key, JSON.stringify(next));
  },
}));

import { shadowGateGeneration } from '@/lib/erp/counter-mode';
import { GET, PUT } from './route';

const put = (body: unknown) => new Request('https://x.test/api/settings/erp-link', { method: 'PUT', body: JSON.stringify(body) });
const json = async (r: Response) => (await r.json()) as Record<string, any>;

beforeEach(() => {
  h.owner = true;
  h.settings.clear();
  h.writes.length = 0;
  h.logAudit.mockClear();
});

describe('who may', () => {
  it('anybody but the owner: 403, and nothing read or written', async () => {
    h.owner = false;
    expect((await GET()).status).toBe(403);
    expect((await PUT(put({ kind: 'link', on: true }))).status).toBe(403);
    expect(h.writes).toEqual([]);
    expect(h.logAudit).not.toHaveBeenCalled();
  });
});

describe('the state', () => {
  it('shows the link and each of this company’s countries with «شغّال» shut and why', async () => {
    h.settings.set('erp.link:c1', '{"on":true}');
    h.settings.set('erp.counter.mode:k1', '{"mode":"SHADOW"}');
    const v = await json(await GET());
    expect(v.link).toBe(true);
    expect(v.countries.map((c: any) => [c.id, c.mode, c.onAllowed])).toEqual([['k1', 'SHADOW', false], ['k2', 'OFF', false]]); // a foreign country never appears
    expect(v.countries[0].onReason).toContain('الجرد الافتتاحي');
  });
});

describe('the link', () => {
  it('turns on and off, each audited with from → to; the same again writes nothing', async () => {
    let v = await json(await PUT(put({ kind: 'link', on: true })));
    expect(v.link).toBe(true);
    expect(h.logAudit).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'ERP_LINK_SWITCH', entity: 'Company', entityId: 'c1', userId: 'u1', previousData: { on: false }, newData: { on: true } }));
    await PUT(put({ kind: 'link', on: true }));
    expect(h.logAudit).toHaveBeenCalledTimes(1);
    v = await json(await PUT(put({ kind: 'link', on: false })));
    expect(v.link).toBe(false);
    expect(h.logAudit).toHaveBeenLastCalledWith(expect.objectContaining({ previousData: { on: true }, newData: { on: false } }));
  });
});

describe('a country’s mode', () => {
  it('OFF ↔ SHADOW, audited; the same again writes and audits nothing', async () => {
    const gen = shadowGateGeneration();
    const r = await PUT(put({ kind: 'country', countryId: 'k1', mode: 'SHADOW' }));
    expect(r.status).toBe(200);
    expect(shadowGateGeneration()).toBeGreaterThan(gen); // this process forgets what it knew about «any country in SHADOW?» at once
    expect((await json(r)).countries[0].mode).toBe('SHADOW');
    expect(h.settings.get('erp.counter.mode:k1')).toBe('{"mode":"SHADOW"}');
    expect(h.logAudit).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'ERP_COUNTER_MODE', entity: 'Country', entityId: 'k1', previousData: { mode: 'OFF' }, newData: { mode: 'SHADOW' } }));
    await PUT(put({ kind: 'country', countryId: 'k1', mode: 'SHADOW' })); // already so
    expect(h.logAudit).toHaveBeenCalledTimes(1);
    await PUT(put({ kind: 'country', countryId: 'k1', mode: 'OFF' }));
    expect(h.logAudit).toHaveBeenCalledTimes(2); // SHADOW → OFF is a change too
    expect(h.logAudit).toHaveBeenLastCalledWith(expect.objectContaining({ previousData: { mode: 'SHADOW' }, newData: { mode: 'OFF' } }));
  });

  it('«شغّال» is refused until the opening count is done — the door says no on its own', async () => {
    const r = await PUT(put({ kind: 'country', countryId: 'k1', mode: 'ON' }));
    expect(r.status).toBe(409);
    expect((await json(r)).code).toBe('OPENING_COUNT_PENDING');
    expect(h.writes).toEqual([]);
    // and the writer itself refuses it too, for any other caller (a script, a later step)
    const { setCounterMode } = await import('@/lib/erp/counter-mode');
    await expect(setCounterMode('k1', 'ON', 'u1')).rejects.toThrow('OPENING_COUNT_PENDING');
    expect(h.writes).toEqual([]);
    expect(h.logAudit).not.toHaveBeenCalled();
  });

  it('another company’s country is not found; a made-up mode and a broken body are refused', async () => {
    expect((await PUT(put({ kind: 'country', countryId: 'kx', mode: 'SHADOW' }))).status).toBe(404);
    expect((await PUT(put({ kind: 'country', countryId: 'k1', mode: 'FAST' }))).status).toBe(400);
    expect((await PUT(put({ kind: 'country', mode: 'OFF' }))).status).toBe(400);
    expect((await PUT(new Request('https://x.test', { method: 'PUT', body: 'nope' }))).status).toBe(400);
    expect(h.writes).toEqual([]);
  });
});
