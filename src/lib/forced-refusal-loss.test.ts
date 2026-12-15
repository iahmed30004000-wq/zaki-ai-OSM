import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * THE LOSS OF A REFUSED PARCEL, IN PROFIT (15/12). A refusal forced from the matching card has no delivered state, so profit never saw its
 * return fee. The fee on the press is added to the profit's shipping — once per order (the newest press), only while the order is still
 * RETURNED, only for this store and this window — and a store with no such press is exactly what it was.
 */
const S = vi.hoisted(() => ({ rows: [] as { orderId: string; metadata: string | null }[], asked: [] as Record<string, any>[] }));
vi.mock('./db', () => ({
  db: { orderActivity: { findMany: async (q: Record<string, any>) => { S.asked.push(q); return S.rows; } } },
}));

import { forcedRefusalLoss } from './forced-refusal-loss';

const row = (orderId: string, fee: unknown, kind = 'REFUSE') => ({ orderId, metadata: JSON.stringify({ kind, fee }) });
beforeEach(() => {
  S.rows = [];
  S.asked = [];
});

describe('forcedRefusalLoss', () => {
  it('no press: zero', async () => {
    expect(await forcedRefusalLoss({ companyId: 'c1', storeId: 's1' }, null)).toBe(0);
  });

  it('adds the fee of each refused order once — the newest press (read first) wins — and ignores a row that does not read', async () => {
    S.rows = [row('o1', 3), row('o1', 9), row('o2', 2.5), { orderId: 'o3', metadata: '{not json' }, row('o4', 0), row('o5', 'x'), { orderId: 'o6', metadata: null }];
    expect(await forcedRefusalLoss({ companyId: 'c1', storeId: 's1' }, null)).toBe(5.5);
  });

  it('asks for this company, this store, orders still RETURNED, the refusal kind and the window', async () => {
    const span = { gte: new Date('2026-12-01'), lt: new Date('2026-12-15') };
    await forcedRefusalLoss({ companyId: 'c1', storeId: 's1' }, span);
    expect(S.asked[0].where).toMatchObject({
      companyId: 'c1',
      action: 'MATCHING_FORCED_OUTCOME',
      order: { storeId: 's1', shippingStatus: 'RETURNED' },
      createdAt: span,
      metadata: { contains: '"kind":"REFUSE"', mode: 'insensitive' },
    });
    expect(S.asked[0].orderBy).toEqual({ createdAt: 'desc' });
  });

  it('profit adds it to the shipping figure — and only there', () => {
    const src = readFileSync(join(__dirname, 'profit-to-date.ts'), 'utf8');
    expect(src).toContain('rows.reduce((s, o) => s + o.shippingCost, 0) + (await forcedRefusalLoss({ companyId, storeId }, span))');
    // The revenue and the cost of goods are read from the delivered set alone, as before.
    expect(src).toContain('const totalRevenue = rows.reduce((s, o) => s + revenueOf(o), 0);');
  });
});
