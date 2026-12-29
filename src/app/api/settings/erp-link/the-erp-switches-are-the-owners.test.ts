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

const PREPARED = JSON.stringify({ at: '2026-12-29T10:00:00.000Z', byId: 'u1', run: 'prep-k1', written: 3, alreadyThere: 0, caughtUp: 0, holding: 2, rows: 3 });

describe('a country’s mode', () => {
  it('OFF ↔ SHADOW (once the counters were prepared), audited; the same again writes and audits nothing', async () => {
    h.settings.set('erp.counter.prepared:k1', PREPARED);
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
    // back to OFF voids the mark (kept for the record): the counters stopped following the shelves, so SHADOW again needs a new press
    expect(JSON.parse(h.settings.get('erp.counter.prepared:k1')!)).toMatchObject({ run: 'prep-k1', voidedAt: expect.any(String) });
    const again = await PUT(put({ kind: 'country', countryId: 'k1', mode: 'SHADOW' }));
    expect(again.status).toBe(409);
    expect((await json(again)).code).toBe('COUNTER_NOT_PREPARED');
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

  it('«مراقبة» is refused until «جهّز العدّاد» — the door says no, and the writer itself too; the screen is told why', async () => {
    const r = await PUT(put({ kind: 'country', countryId: 'k1', mode: 'SHADOW' }));
    expect(r.status).toBe(409);
    expect(await json(r)).toMatchObject({ code: 'COUNTER_NOT_PREPARED', error: expect.stringContaining('«مراقبة»') });
    expect(h.writes).toEqual([]);
    const { setCounterMode } = await import('@/lib/erp/counter-mode');
    await expect(setCounterMode('k1', 'SHADOW', 'u1')).rejects.toThrow('COUNTER_NOT_PREPARED');
    expect(h.settings.has('erp.counter.mode:k1')).toBe(false); // refused inside the lock: nothing stored
    expect(h.logAudit).not.toHaveBeenCalled();
    const v = await json(await GET());
    expect(v.countries.map((c: any) => [c.id, c.shadowAllowed, c.prepared])).toEqual([['k1', false, null], ['k2', false, null]]);
    expect(v.countries[0].shadowReason).toContain('جهّز العدّاد');
  });

  it('a country already in SHADOW (or ON) is never locked out; OFF is always allowed', async () => {
    h.settings.set('erp.counter.mode:k2', '{"mode":"SHADOW"}');
    expect((await PUT(put({ kind: 'country', countryId: 'k2', mode: 'SHADOW' }))).status).toBe(200);
    expect((await json(await GET())).countries[1]).toMatchObject({ id: 'k2', shadowAllowed: true });
    expect((await PUT(put({ kind: 'country', countryId: 'k2', mode: 'OFF' }))).status).toBe(200);
    expect((await PUT(put({ kind: 'country', countryId: 'k1', mode: 'OFF' }))).status).toBe(200);
    h.settings.set('erp.counter.mode:k1', '{"mode":"ON"}');
    const { setCounterMode } = await import('@/lib/erp/counter-mode');
    expect(await setCounterMode('k1', 'SHADOW', 'u1')).toBe('ON'); // ON → SHADOW: not a first start, not refused
  });

  it('another company’s country is not found; a made-up mode and a broken body are refused', async () => {
    expect((await PUT(put({ kind: 'country', countryId: 'kx', mode: 'SHADOW' }))).status).toBe(404);
    expect((await PUT(put({ kind: 'country', countryId: 'k1', mode: 'FAST' }))).status).toBe(400);
    expect((await PUT(put({ kind: 'country', mode: 'OFF' }))).status).toBe(400);
    expect((await PUT(new Request('https://x.test', { method: 'PUT', body: 'nope' }))).status).toBe(400);
    expect(h.writes).toEqual([]);
  });
});
