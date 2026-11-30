import { beforeEach, describe, expect, it, vi } from 'vitest';

/** What the conflict check reads: the desk (by the pull key, the owner apart, each with her own hours) and the offers' prices, this company's only. */

const { db, resolveAudience, readWinbackProductOffers } = vi.hoisted(() => ({
  db: { user: { findMany: vi.fn() }, offer: { findMany: vi.fn() }, confirmationRule: { findMany: vi.fn(async (): Promise<{ payload: unknown }[]> => []) } },
  resolveAudience: vi.fn(),
  readWinbackProductOffers: vi.fn(),
}));
vi.mock('../db', () => ({ db }));
vi.mock('../winback-offers', () => ({ readWinbackProductOffers }));
vi.mock('../notification-audience', () => ({ resolveAudience }));
vi.mock('../authorization', () => ({ hasFullAccess: (u: { owner?: boolean }) => u.owner === true }));

import { readDeskAgents, readOfferPrices } from './desk-context';

const country = { timezone: 'Asia/Damascus', workHoursStart: '10:00', workHoursEnd: '18:00', weekendDays: [5] };

beforeEach(() => vi.clearAllMocks());

describe('the desk of a store', () => {
  it('is whoever holds the pull key there — not the owner — each with her own hours, else the country’s', async () => {
    resolveAudience.mockResolvedValue([{ id: 'b', name: 'باء' }, { id: 'o', name: 'المالك', owner: true }, { id: 'a', name: 'ألف' }]);
    db.user.findMany.mockResolvedValue([{ id: 'a', shiftStart: '12:00', shiftEnd: null, restDays: null }, { id: 'b', shiftStart: null, shiftEnd: null, restDays: null }]);
    const desk = await readDeskAgents('c1', 's1', country);
    expect(resolveAudience).toHaveBeenCalledWith({ companyId: 'c1', storeId: 's1', audience: { permission: 'confirmation.pull' } });
    expect(desk).toEqual([
      { id: 'a', name: 'ألف', workFrom: 720, workTo: 1080, takesWinback: true, noAnswerHour: null, winbackHour: null },
      { id: 'b', name: 'باء', workFrom: 600, workTo: 1080, takesWinback: true, noAnswerHour: null, winbackHour: null },
    ]);
    expect(db.user.findMany.mock.calls[0][0].where).toEqual({ id: { in: ['b', 'a'] }, companyId: 'c1' });
  });

  it('sits as the store’s seats say: their order and their own rules on top of who the engine named', async () => {
    resolveAudience.mockResolvedValue([{ id: 'a', name: 'ألف' }, { id: 'b', name: 'باء' }]);
    db.user.findMany.mockResolvedValue([]);
    db.confirmationRule.findMany.mockResolvedValueOnce([{ payload: { turn: 1, userId: 'b', takesWinback: false, noAnswerHour: '18:00', winbackHour: null } }]);
    expect((await readDeskAgents('c1', 's1', country)).map((a) => [a.id, a.takesWinback, a.noAnswerHour])).toEqual([['b', false, 1080], ['a', true, null]]);
  });

  it('with nobody at it reads nothing more', async () => {
    resolveAudience.mockResolvedValue([]);
    expect(await readDeskAgents('c1', 's1', country)).toEqual([]);
    expect(db.user.findMany).not.toHaveBeenCalled();
  });
});

describe('offer prices', () => {
  const view = (id: string, name: string, quantity: number, freeQuantity: number, price: number) => ({ id, name, quantity, freeQuantity, price });
  const named = (...rows: { productId: string; name: string; storeId: string | null }[]) =>
    db.offer.findMany.mockResolvedValue(rows.map((r) => ({ productId: r.productId, product: { id: r.productId, name: r.name, storeId: r.storeId } })));

  it('are what each LIVE offer charges, siblings of the named offer included, with paid and free pieces counted', async () => {
    named({ productId: 'p1', name: 'كريم', storeId: 's1' });
    readWinbackProductOffers.mockResolvedValue({ active: new Set(['p1']), offers: new Map([['p1', [view('o1', '3 + 1', 3, 1, 30), view('o2', 'واحدة', 1, 0, 12)]]]) });
    expect(await readOfferPrices('c1', ['o1', 'o1'])).toEqual([
      { offerId: 'o1', productId: 'p1', productName: 'كريم', offerName: '3 + 1', units: 4, price: 30 },
      { offerId: 'o2', productId: 'p1', productName: 'كريم', offerName: 'واحدة', units: 1, price: 12 },
    ]);
    expect(db.offer.findMany.mock.calls[0][0].where).toEqual({ companyId: 'c1', id: { in: ['o1'] } });
    expect(readWinbackProductOffers.mock.calls[0][1]).toMatchObject({ companyId: 'c1', storeId: 's1', productIds: ['p1'] });
  });

  it('a stopped product, or an offer no longer live, never appears — the live reader gives it nothing', async () => {
    named({ productId: 'p1', name: 'كريم', storeId: 's1' });
    readWinbackProductOffers.mockResolvedValue({ active: new Set(), offers: new Map() });
    expect(await readOfferPrices('c1', ['o1'])).toEqual([]);
    readWinbackProductOffers.mockResolvedValue({ active: new Set(['p1']), offers: new Map([['p1', [view('o2', 'واحدة', 1, 0, 12)]]]) });
    expect((await readOfferPrices('c1', ['o1'])).map((o) => o.offerId)).toEqual(['o2']);
  });

  it('products of different stores are read each for its own store', async () => {
    named({ productId: 'p1', name: 'كريم', storeId: 's1' }, { productId: 'p2', name: 'عطر', storeId: null });
    readWinbackProductOffers.mockResolvedValue({ active: new Set(), offers: new Map() });
    await readOfferPrices('c1', ['o1', 'o9']);
    expect(readWinbackProductOffers.mock.calls.map((c) => c[1].storeId).sort()).toEqual(['', 's1']);
  });

  it('no id reads nothing', async () => {
    expect(await readOfferPrices('c1', [])).toEqual([]);
    expect(db.offer.findMany).not.toHaveBeenCalled();
  });
});
