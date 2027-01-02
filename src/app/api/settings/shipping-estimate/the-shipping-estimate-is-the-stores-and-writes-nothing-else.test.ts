import { beforeEach, describe, expect, it, vi } from 'vitest';

/** «كلفة شحن مقدّرة» (26/12): the board's key reads it; the fee table's key writes it; one entry per store; nothing but the settings document and an audit row. */
const { db, update, audits, state } = vi.hoisted(() => ({
  db: { company: { findUnique: vi.fn() } },
  update: vi.fn(),
  audits: [] as Record<string, any>[],
  state: { doc: undefined as unknown, storeId: 's1' as string | null },
}));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: async () => ({ user: { id: 'u1' }, companyId: 'c1', storeId: state.storeId }) }));
const asked: string[] = [];
const holds = { keys: ['finance.view'] as string[] };
vi.mock('@/lib/authorization', () => ({
  can: (_u: unknown, k: string) => holds.keys.includes(k),
  requirePermission: async (k: string) => {
    asked.push(k);
    if (!holds.keys.includes(k)) throw new Error(`Forbidden: missing required permission ${k}`);
  },
}));
vi.mock('@/lib/audit', () => ({ logAudit: async (a: Record<string, any>) => void audits.push(a) }));
vi.mock('@/lib/company-settings', () => ({
  updateCompanySettings: async (_c: string, key: string, change: (cur: unknown) => unknown) => {
    update(key);
    state.doc = change(state.doc);
    return state.doc;
  },
}));

import { GET, PUT } from './route';

const put = (body: unknown) => PUT(new Request('http://x', { method: 'PUT', body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  audits.length = 0;
  asked.length = 0;
  holds.keys = ['finance.view', 'settings.delivery_fees'];
  state.doc = undefined;
  state.storeId = 's1';
  db.company.findUnique.mockImplementation(async () => ({ settings: JSON.stringify({ shippingEstimate: state.doc }) }));
});

describe('reading', () => {
  it('is the finance key’s (a courier-cost figure), and says «nothing saved» as null — never a default number', async () => {
    const body = await (await GET()).json();
    expect(asked).toEqual([]); // finance.view held: nothing else is asked
    expect(body).toEqual({ estimate: null, max: 10000 });
  });
  it('the editor of the fee table reads what it edits; somebody with neither key reads nothing — reports.view alone is not enough', async () => {
    holds.keys = ['settings.delivery_fees'];
    expect((await GET()).status).toBe(200);
    expect(asked).toEqual(['settings.delivery_fees']);
    holds.keys = ['reports.view'];
    state.doc = { s1: { perDelivered: 3.81, perReturned: 0.13, updatedAt: 'x', updatedById: 'u1' } };
    const res = await GET();
    expect(res.status).toBe(403);
    expect(JSON.stringify(await res.json())).not.toContain('3.81');
  });
  it('returns this store’s numbers only', async () => {
    state.doc = { s1: { perDelivered: 3.81, perReturned: 0.13, updatedAt: 'x', updatedById: 'u1' }, s2: { perDelivered: 9, perReturned: 9, updatedAt: 'x', updatedById: 'u9' } };
    expect((await (await GET()).json()).estimate).toMatchObject({ perDelivered: 3.81, perReturned: 0.13 });
  });
  it('NEGATIVE: no store selected, or an unreadable settings document, is «nothing saved»', async () => {
    state.storeId = null;
    expect((await (await GET()).json()).estimate).toBeNull();
    state.storeId = 's1';
    db.company.findUnique.mockResolvedValue({ settings: '{not json' });
    expect((await (await GET()).json()).estimate).toBeNull();
  });
});

describe('writing', () => {
  it('asks the fee table’s key, saves the numbers under THIS store beside the others, and audits them', async () => {
    state.doc = { s2: { perDelivered: 9, perReturned: 9, updatedAt: 'x', updatedById: 'u9' } };
    const res = await put({ perDelivered: 3.81, perReturned: 0.13 });
    expect(res.status).toBe(200);
    expect(asked).toEqual(['settings.delivery_fees']);
    expect(update).toHaveBeenCalledWith('shippingEstimate');
    expect(Object.keys(state.doc as object).sort()).toEqual(['s1', 's2']);
    expect((state.doc as Record<string, any>).s2.perDelivered).toBe(9);
    expect(audits[0]).toMatchObject({ action: 'SHIPPING_ESTIMATE_SET', entityId: 's1', newData: { perDelivered: 3.81, perReturned: 0.13 } });
  });
  it('{ clear: true } removes only this store’s numbers (and the key itself when it was the last)', async () => {
    state.doc = { s1: { perDelivered: 1, perReturned: 1, updatedAt: 'x', updatedById: 'u1' } };
    await put({ clear: true });
    expect(state.doc).toBeUndefined();
    expect(audits[0].action).toBe('SHIPPING_ESTIMATE_CLEARED');
  });
  it('NEGATIVE: a bad number, a missing one or no store writes nothing', async () => {
    for (const bad of [{ perDelivered: -1, perReturned: 1 }, { perDelivered: 1 }, { perDelivered: 'x', perReturned: 1 }, null]) {
      expect((await put(bad)).status).toBe(400);
    }
    state.storeId = null;
    expect((await put({ perDelivered: 1, perReturned: 1 })).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
    expect(audits).toEqual([]);
  });
});
