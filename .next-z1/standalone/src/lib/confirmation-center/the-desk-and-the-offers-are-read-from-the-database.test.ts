import { beforeEach, describe, expect, it, vi } from 'vitest';

/** What the conflict check reads: the desk (by the pull key, the owner apart, each with her own hours) and the offers' prices, this company's only. */

const { db, resolveAudience } = vi.hoisted(() => ({
  db: { user: { findMany: vi.fn() }, offer: { findMany: vi.fn() }, confirmationRule: { findMany: vi.fn(async (): Promise<{ payload: unknown }[]> => []) } },
  resolveAudience: vi.fn(),
}));
vi.mock('../db', () => ({ db }));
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
  it('are read by id inside the company, with paid and free pieces counted', async () => {
    db.offer.findMany.mockResolvedValue([{ id: 'o1', productId: 'p1', name: '3 + 1', quantity: 3, freeQuantity: 1, sellingPrice: 30, product: { name: 'كريم' } }]);
    expect(await readOfferPrices('c1', ['o1', 'o1'])).toEqual([{ offerId: 'o1', productId: 'p1', productName: 'كريم', offerName: '3 + 1', units: 4, price: 30 }]);
    expect(db.offer.findMany.mock.calls[0][0].where).toEqual({ companyId: 'c1', id: { in: ['o1'] } });
  });

  it('no id reads nothing', async () => {
    expect(await readOfferPrices('c1', [])).toEqual([]);
    expect(db.offer.findMany).not.toHaveBeenCalled();
  });
});
