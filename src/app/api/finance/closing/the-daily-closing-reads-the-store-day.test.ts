import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-37 (A-076 · A-077) — «الإغلاق اليومي» reads the STORE's day and names the state it read.
 *
 * Beside the audit's own proof (`the-daily-closing-day.test.ts`), the cases the step's edges name:
 *   - the day the screen opens on is the store's today, sent by the server (`today`), not the server's UTC date;
 *   - a count for the store's today is accepted even while the UTC date is still yesterday; the next day is refused;
 *   - a store in Amman and one in Damascus: a movement at 01:30 local belongs to that local day;
 *   - the two-hands window reaches back to the wallet's previous approved closing (a day nobody closed is still
 *     somebody's movements), and never before that day's own start;
 *   - a row created — or created AND approved — by somebody else between the read and the write: the create arm never
 *     rewrites it, and an approved one is refused (409), its figures kept;
 *   - two people count the same wallet at once: both land, the row holds one whole count, never a mix.
 *
 * The column stays a calendar date: every key asked for is `YYYY-MM-DDT00:00:00.000Z`.
 */

type Row = Record<string, unknown>;

const { db, world, ctx } = vi.hoisted(() => {
  const world = {
    closing: null as Row | null,
    previousApproved: null as Row | null,
    movements: [] as Row[],
    afterRead: null as null | (() => void),
  };
  const ctx = { userId: 'u-approver', timezone: 'Asia/Amman' as string | undefined };
  const db = {
    wallet: {
      findFirst: vi.fn(async () => ({ id: WALLET, name: 'صندوق تجريبي', companyId: 'c1', storeId: 's1', isActive: true, country: { minorUnit: 3 } })),
      findMany: vi.fn(async () => [
        { id: WALLET, name: 'صندوق تجريبي', currencyCode: 'JOD', companyId: 'c1', storeId: 's1', isActive: true, country: { minorUnit: 3 } },
      ]),
    },
    dailyClosing: {
      findFirst: vi.fn(async ({ where }: { where: Row }) => {
        // The closing being approved, or the wallet's previous APPROVED closing (asked with `status: 'APPROVED'`).
        if (where.status === 'APPROVED') return world.previousApproved;
        return world.closing ? { ...world.closing, wallet: { id: WALLET, name: 'صندوق تجريبي', country: { minorUnit: 3 } } } : null;
      }),
      findUnique: vi.fn(async () => {
        const seen = world.closing ? { ...world.closing } : null;
        world.afterRead?.();
        world.afterRead = null;
        return seen;
      }),
      // Prisma's upsert: the unique key decides; an existing row gets the update arm, a missing one the create arm.
      upsert: vi.fn(async ({ create, update }: { create: Row; update: Row }) => {
        world.closing = world.closing ? { ...world.closing, ...update } : { id: 'cl-new', status: 'OPEN', ...create };
        return { ...world.closing };
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { status?: { not?: string } }; data: Row }) => {
        if (!world.closing) return { count: 0 };
        if (where.status?.not === 'APPROVED' && world.closing.status === 'APPROVED') return { count: 0 };
        world.closing = { ...world.closing, ...data };
        return { count: 1 };
      }),
    },
    walletMovement: {
      findFirst: vi.fn(async ({ where }: { where: { walletId: string; createdById: string; createdAt: { gte: Date; lt: Date } } }) =>
        world.movements.find(
          (m) => m.walletId === where.walletId && m.createdById === where.createdById &&
            +(m.createdAt as Date) >= +where.createdAt.gte && +(m.createdAt as Date) < +where.createdAt.lt
        ) ?? null
      ),
    },
  };
  return { db, world, ctx };
});

const WALLET = '11111111-1111-4111-8111-111111111111';
const CLOSING = '22222222-2222-4222-8222-222222222222';

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({
    user: { id: ctx.userId },
    companyId: 'c1',
    storeId: 's1',
    country: { code: 'JO', currencyCode: 'JOD', minorUnit: 3, timezone: ctx.timezone },
  }),
}));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined }));
vi.mock('@/lib/audit', () => ({ logAudit: async () => undefined }));
vi.mock('@/lib/wallets', () => ({ walletBalance: async () => ({ balance: 100 }), blockingClosing: async () => null }));

import { GET, PATCH, POST } from '@/app/api/finance/closing/route';

const json = (method: string, body: unknown) =>
  new Request('http://localhost/api/finance/closing', { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/** 01:30 on Sunday 6 December 2026 in Amman and Damascus (UTC+3) — the UTC date is still the 5th. */
const AT_0130_ON_THE_6TH = new Date('2026-12-05T22:30:00.000Z');

const openClosing = (): Row => ({
  id: CLOSING, companyId: 'c1', walletId: WALLET, date: new Date('2026-12-06T00:00:00.000Z'), status: 'OPEN',
  bookBalance: 100, actualBalance: 100, difference: 0, explanation: null, recordedById: 'u-cashier', approvedById: null,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AT_0130_ON_THE_6TH);
  world.closing = openClosing();
  world.previousApproved = null;
  world.movements = [];
  world.afterRead = null;
  ctx.userId = 'u-approver';
  ctx.timezone = 'Asia/Amman';
  vi.clearAllMocks();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the day the screen opens on is the store’s today', () => {
  it('at 01:30 in Amman the closing opens on the 6th, and says so (`today`)', async () => {
    const res = await GET(new Request('http://localhost/api/finance/closing'));
    const body = await res.json();
    expect(body).toMatchObject({ date: '2026-12-06', today: '2026-12-06' });
    // The column stays a calendar date: the row asked for is the 6th at UTC midnight.
    expect((db.dailyClosing.findUnique.mock.calls[0] as unknown[])[0]).toEqual({
      where: { walletId_date: { walletId: WALLET, date: new Date('2026-12-06T00:00:00.000Z') } },
    });
  });
});

describe('a count is for a day that has come — in the store', () => {
  it('at 01:30 in Amman a count for the 6th is today’s count, not a future one', async () => {
    world.closing = null;
    ctx.userId = 'u-cashier';
    const res = await POST(json('POST', { walletId: WALLET, date: '2026-12-06', actualBalance: 100 }));
    expect(res.status).toBe(201);
    expect(world.closing).toMatchObject({ date: new Date('2026-12-06T00:00:00.000Z'), actualBalance: 100, status: 'OPEN' });
  });

  it('a count for the 7th is refused (400), and nothing is written', async () => {
    world.closing = null;
    ctx.userId = 'u-cashier';
    const res = await POST(json('POST', { walletId: WALLET, date: '2026-12-07', actualBalance: 100 }));
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('FUTURE_DAY');
    expect(world.closing).toBeNull();
    expect(db.dailyClosing.upsert).not.toHaveBeenCalled();
    expect(db.dailyClosing.updateMany).not.toHaveBeenCalled();
  });
});

describe('a store in Amman and one in Damascus: a movement at 01:30 local belongs to that local day', () => {
  it.each(['Asia/Amman', 'Asia/Damascus'])('%s — the approver’s 01:30 movement of the 6th blocks her approval of the 6th', async (zone) => {
    ctx.timezone = zone;
    world.movements.push({ walletId: WALLET, createdById: 'u-approver', createdAt: AT_0130_ON_THE_6TH });
    const res = await PATCH(json('PATCH', { closingId: CLOSING }));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('SEGREGATION_OF_DUTIES');
    const window = db.walletMovement.findFirst.mock.calls[0][0].where.createdAt;
    expect(window).toEqual({ gte: new Date('2026-12-05T21:00:00.000Z'), lt: new Date('2026-12-06T21:00:00.000Z') });
  });
});

describe('the two-hands window reaches back to the previous approved closing', () => {
  it('her movement on the 4th, a day nobody closed after the 3rd’s approval, blocks her approval of the 6th', async () => {
    world.previousApproved = { approvedAt: new Date('2026-12-03T15:00:00.000Z') };
    world.movements.push({ walletId: WALLET, createdById: 'u-approver', createdAt: new Date('2026-12-04T10:00:00.000Z') });
    const res = await PATCH(json('PATCH', { closingId: CLOSING }));
    expect(res.status).toBe(403);
    expect(db.walletMovement.findFirst.mock.calls[0][0].where.createdAt.gte).toEqual(new Date('2026-12-03T15:00:00.000Z'));
  });

  it('an approval later than the day’s start never narrows the day itself', async () => {
    world.previousApproved = { approvedAt: new Date('2026-12-06T07:00:00.000Z') };
    world.movements.push({ walletId: WALLET, createdById: 'u-approver', createdAt: AT_0130_ON_THE_6TH });
    const res = await PATCH(json('PATCH', { closingId: CLOSING }));
    expect(res.status).toBe(403);
    expect(db.walletMovement.findFirst.mock.calls[0][0].where.createdAt.gte).toEqual(new Date('2026-12-05T21:00:00.000Z'));
  });

  it('NEGATIVE: with nothing of hers in the window, she approves', async () => {
    world.previousApproved = { approvedAt: new Date('2026-12-05T15:00:00.000Z') };
    world.movements.push({ walletId: WALLET, createdById: 'u-approver', createdAt: new Date('2026-12-05T10:00:00.000Z') });
    const res = await PATCH(json('PATCH', { closingId: CLOSING }));
    expect(res.status).toBe(200);
  });
});

describe('the write names the state it read', () => {
  it('a row somebody else created AND approved between the read and the write is not rewritten (409)', async () => {
    world.closing = null;
    ctx.userId = 'u-cashier';
    world.afterRead = () => {
      world.closing = { ...openClosing(), status: 'APPROVED', approvedById: 'u-approver', approvedAt: new Date() };
    };
    const res = await POST(json('POST', { walletId: WALLET, date: '2026-12-06', actualBalance: 70, explanation: 'عدّ ثاني' }));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('ALREADY_APPROVED');
    expect(world.closing).toMatchObject({ status: 'APPROVED', actualBalance: 100, difference: 0, recordedById: 'u-cashier' });
  });

  it('two people count the same wallet at once: both land, and the row holds ONE whole count', async () => {
    world.closing = null;
    ctx.userId = 'u-second';
    // The first count is created between the second's read (nothing) and its write.
    world.afterRead = () => {
      world.closing = { ...openClosing(), actualBalance: 90, difference: -10, explanation: 'الأول', recordedById: 'u-first' };
    };
    const res = await POST(json('POST', { walletId: WALLET, date: '2026-12-06', actualBalance: 95, explanation: 'الثاني' }));
    expect(res.status).toBe(201);
    expect(world.closing).toMatchObject({ status: 'OPEN', actualBalance: 95, difference: -5, explanation: 'الثاني', recordedById: 'u-second' });
    expect(db.dailyClosing.updateMany.mock.calls[0][0].where).toEqual({
      walletId: WALLET, date: new Date('2026-12-06T00:00:00.000Z'), status: { not: 'APPROVED' },
    });
  });
});
