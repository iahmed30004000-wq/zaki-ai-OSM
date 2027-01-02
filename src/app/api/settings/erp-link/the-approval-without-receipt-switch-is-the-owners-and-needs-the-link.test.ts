import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «اعتماد الكشف بلا إيصال» — the company's switch of the ERP card (the owner's order of 2/1/2027, one money screen in the ERP).
 * OFF until the owner turns it on, from the site; owner only; ON is refused (409, LINK_OFF) while the link is off; every real change is audited
 * `ERP_APPROVAL_NO_RECEIPT_SWITCH`; the same again audits nothing; and it is effective (`receiptsOptional`) only with the link on AND a SHADOW/ON country.
 */
const h = vi.hoisted(() => ({
  user: { id: 'u1', role: 'ADMIN', status: 'ACTIVE' },
  owner: true,
  settings: new Map<string, string>(),
  logAudit: vi.fn(),
  writes: [] as string[],
}));
vi.mock('@/lib/auth', () => ({ requireCompanyTenant: async () => ({ user: h.user, companyId: 'c1' }) }));
vi.mock('@/lib/authorization', () => ({ hasFullAccess: () => h.owner }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/db', () => ({
  db: {
    country: { findMany: async () => [{ id: 'k1', name: 'بلد أ' }], findFirst: async () => ({ id: 'k1' }) },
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
vi.mock('@/lib/erp/opening-count', () => ({ openingCountDone: async () => true, OPENING_COUNT_REASON: 'x' }));

import { GET, PUT } from './route';
import { receiptsOptional } from '@/lib/erp/approval-without-receipt';

const put = (body: unknown) => new Request('https://x.test/api/settings/erp-link', { method: 'PUT', body: JSON.stringify(body) });
const json = async (r: Response) => (await r.json()) as Record<string, any>;

beforeEach(() => {
  h.owner = true;
  h.settings.clear();
  h.writes.length = 0;
  h.logAudit.mockClear();
});

describe('the switch', () => {
  it('starts OFF; only the owner sees or changes it (403 and nothing written for anybody else)', async () => {
    expect((await json(await GET())).approvalWithoutReceipt).toBe(false);
    h.owner = false;
    expect((await PUT(put({ kind: 'approvalNoReceipt', on: true }))).status).toBe(403);
    expect(h.writes).toEqual([]);
  });

  it('ON is refused while the link is off (409, LINK_OFF, a sentence); nothing is written or audited', async () => {
    const res = await PUT(put({ kind: 'approvalNoReceipt', on: true }));
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe('LINK_OFF');
    expect(h.writes).toEqual([]);
    expect(h.logAudit).not.toHaveBeenCalled();
  });

  it('with the link on it turns on and off, each change audited with what it was; the same again audits nothing', async () => {
    h.settings.set('erp.link:c1', '{"on":true}');
    const on = await PUT(put({ kind: 'approvalNoReceipt', on: true }));
    expect(on.status).toBe(200);
    expect((await json(on)).approvalWithoutReceipt).toBe(true);
    expect(h.logAudit).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'ERP_APPROVAL_NO_RECEIPT_SWITCH', previousData: { on: false }, newData: { on: true } }));
    await PUT(put({ kind: 'approvalNoReceipt', on: true }));
    expect(h.logAudit).toHaveBeenCalledTimes(1);
    expect((await json(await PUT(put({ kind: 'approvalNoReceipt', on: false })))).approvalWithoutReceipt).toBe(false);
    expect(h.logAudit).toHaveBeenLastCalledWith(expect.objectContaining({ previousData: { on: true }, newData: { on: false } }));
  });

  it('touches no statement, order or wallet: the only key written is its own', async () => {
    h.settings.set('erp.link:c1', '{"on":true}');
    await PUT(put({ kind: 'approvalNoReceipt', on: true }));
    expect(h.writes).toEqual(['erp.approval.noReceipt:c1']);
  });
});

describe('effective only when the ERP is told: the switch AND the link AND a SHADOW/ON country', () => {
  const db = () => ({ systemSetting: { findUnique: async ({ where }: { where: { key: string } }) => (h.settings.has(where.key) ? { value: h.settings.get(where.key) } : null) } });
  it('each missing piece keeps today’s way (receipts asked)', async () => {
    const client = db() as never;
    h.settings.set('erp.approval.noReceipt:c1', '{"on":true}');
    expect(await receiptsOptional('c1', 'k1', client)).toBe(false); // link off
    h.settings.set('erp.link:c1', '{"on":true}');
    expect(await receiptsOptional('c1', 'k1', client)).toBe(false); // the country's money mode is OFF
    h.settings.set('erp.money.mode:k1', '{"mode":"SHADOW"}');
    expect(await receiptsOptional('c1', 'k1', client)).toBe(true);
    h.settings.set('erp.approval.noReceipt:c1', '{"on":false}');
    expect(await receiptsOptional('c1', 'k1', client)).toBe(false); // the switch off
    h.settings.set('erp.approval.noReceipt:c1', 'not json');
    expect(await receiptsOptional('c1', 'k1', client)).toBe(false); // unreadable = off
  });
});
