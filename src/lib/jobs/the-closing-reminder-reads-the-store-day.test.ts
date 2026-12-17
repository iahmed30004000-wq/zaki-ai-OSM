import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-37 (A-076) — the closing reminder asks about the wallet's STORE day, the same day the closing screen opens on.
 *
 * It took the UTC date of `now`: run between 00:00 and 03:00 in Amman it asked about yesterday's closing. The key it
 * asks for stays a calendar date at UTC midnight, as the column stores it; only WHICH date moves.
 */

const { db, createNotification } = vi.hoisted(() => ({
  db: {
    wallet: { findMany: vi.fn() },
    dailyClosing: { findUnique: vi.fn() },
    notification: { findFirst: vi.fn() },
  },
  createNotification: vi.fn(),
}));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/notification', () => ({ createNotification: (...a: unknown[]) => createNotification(...a) }));
vi.mock('@/lib/wallets', () => ({ blockingClosing: vi.fn(async () => null) }));

import { closingReminder } from './definitions';

beforeEach(() => {
  vi.clearAllMocks();
  db.dailyClosing.findUnique.mockResolvedValue(null);
  db.notification.findFirst.mockResolvedValue(null);
});

describe('closing-reminder reads the store’s day', () => {
  it('at 01:30 in Amman (22:30 UTC the day before) it asks about the closing of the 6th', async () => {
    db.wallet.findMany.mockResolvedValue([
      { id: 'w1', name: 'نقد', companyId: 'c1', storeId: 'A', country: { timezone: 'Asia/Amman' } },
    ]);
    await closingReminder.run({ now: new Date('2026-12-05T22:30:00.000Z') } as never);
    expect(db.wallet.findMany.mock.calls[0][0].select).toMatchObject({ country: { select: { timezone: true } } });
    expect(db.dailyClosing.findUnique.mock.calls[0][0].where).toEqual({
      walletId_date: { walletId: 'w1', date: new Date('2026-12-06T00:00:00.000Z') },
    });
  });

  it('each wallet by its own store’s zone', async () => {
    db.wallet.findMany.mockResolvedValue([
      { id: 'w1', name: 'نقد', companyId: 'c1', storeId: 'A', country: { timezone: 'Asia/Amman' } },
      { id: 'w2', name: 'كاش', companyId: 'c1', storeId: 'B', country: { timezone: 'UTC' } },
    ]);
    await closingReminder.run({ now: new Date('2026-12-05T22:30:00.000Z') } as never);
    expect(db.dailyClosing.findUnique.mock.calls.map((c) => c[0].where.walletId_date.date.toISOString())).toEqual([
      '2026-12-06T00:00:00.000Z',
      '2026-12-05T00:00:00.000Z',
    ]);
  });

  it('a wallet whose country has no timezone: the one default (Asia/Damascus, UTC+3)', async () => {
    db.wallet.findMany.mockResolvedValue([{ id: 'w1', name: 'نقد', companyId: 'c1', storeId: 'A', country: { timezone: null } }]);
    await closingReminder.run({ now: new Date('2026-12-05T22:30:00.000Z') } as never);
    expect(db.dailyClosing.findUnique.mock.calls[0][0].where.walletId_date.date.toISOString()).toBe('2026-12-06T00:00:00.000Z');
  });

  it('one wallet with a zone nobody can read is skipped and counted; the others are still reminded', async () => {
    db.wallet.findMany.mockResolvedValue([
      { id: 'w1', name: 'نقد', companyId: 'c1', storeId: 'A', country: { timezone: 'Not/A_Zone' } },
      { id: 'w2', name: 'كاش', companyId: 'c1', storeId: 'B', country: { timezone: 'Asia/Amman' } },
    ]);
    const result = await closingReminder.run({ now: new Date('2026-12-05T22:30:00.000Z') } as never);
    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(createNotification.mock.calls[0][0].link).toBe('/finance/closing?wallet=w2');
    expect(result).toMatchObject({ processed: 1 });
    expect(result.detail).toContain('تعذّر فحص 1 محفظة');
  });

  it('NEGATIVE: when not one wallet can be read, the job fails (the runner must see it)', async () => {
    db.wallet.findMany.mockResolvedValue([{ id: 'w1', name: 'نقد', companyId: 'c1', storeId: 'A', country: { timezone: 'Asia/Amman' } }]);
    db.dailyClosing.findUnique.mockRejectedValue(new Error('database down'));
    await expect(closingReminder.run({ now: new Date('2026-12-05T22:30:00.000Z') } as never)).rejects.toThrow('database down');
  });
});
