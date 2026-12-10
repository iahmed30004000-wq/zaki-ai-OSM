# the-daily-closing-day.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-076** — The daily closing reads the UTC day: the two-hands rule misses the approver's own movement between 00:00 and 03:00 local, blocks her for a movement of the next local day, and a count is accepted for any date
- **A-077** — A count that lands with the approval rewrites the figures of an APPROVED closing

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * finance-07 / finance-08 — «الإغلاق اليومي» (`/api/finance/closing`).
 *
 * CORRECT behaviour asserted here (each fails today):
 *   1. the two-hands rule reads the STORE's day: a movement the approver recorded at 01:30 Amman time on the closing's own
 *      day is «a movement of that day» (the route reads the UTC day of `createdAt`, three hours off);
 *   2. a closing is never recorded for a day that has not come (only the browser's `max` stops it);
 *   3. a count that lands at the same moment as the approval does not rewrite the figures of an APPROVED closing
 *      (the route checks `status` in a read and then writes an unconditional upsert).
 */

type Row = Record<string, unknown>;

const { db, world, ctx } = vi.hoisted(() => {
  const world = { closing: null as Row | null, movements: [] as Row[], afterRead: null as null | (() => void) };
  const ctx = { userId: 'u-approver' };
  const db = {
    wallet: {
      findFirst: vi.fn(async () => ({ id: WALLET, name: 'صندوق تجريبي', companyId: 'c1', storeId: 's1', isActive: true, country: { minorUnit: 3 } })),
    },
    dailyClosing: {
      findFirst: vi.fn(async () => (world.closing ? { ...world.closing, wallet: { id: WALLET, name: 'صندوق تجريبي', country: { minorUnit: 3 } } } : null)),
      findUnique: vi.fn(async () => {
        const seen = world.closing ? { ...world.closing } : null;
        // Whatever happens between the route's read and its write (another person's approval) happens here.
        world.afterRead?.();
        world.afterRead = null;
        return seen;
      }),
      // What Prisma's upsert does: the `where` is the unique key only — no status is asked — so the update branch runs on whatever row is there.
      upsert: vi.fn(async ({ create, update }: { create: Row; update: Row }) => {
        world.closing = world.closing ? { ...world.closing, ...update } : { id: 'cl-new', status: 'OPEN', ...create };
        return world.closing;
      }),
      updateMany: vi.fn(async ({ data }: { data: Row }) => {
        if (!world.closing || world.closing.status === 'APPROVED') return { count: 0 };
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
    // Jordan: UTC+3 the whole year.
    country: { code: 'JO', currencyCode: 'JOD', minorUnit: 3, timezone: 'Asia/Amman' },
  }),
}));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined }));
vi.mock('@/lib/audit', () => ({ logAudit: async () => undefined }));
vi.mock('@/lib/wallets', () => ({ walletBalance: async () => ({ balance: 100 }), blockingClosing: async () => null }));

import { PATCH, POST } from '@/app/api/finance/closing/route';

const json = (method: string, body: unknown) =>
  new Request('http://localhost/api/finance/closing', { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/** The closing of Sunday 6 December 2026, counted by the cashier: 100.000 JOD in the book, 100.000 in the drawer. */
const openClosing = (): Row => ({
  id: CLOSING, companyId: 'c1', walletId: WALLET, date: new Date('2026-12-06T00:00:00.000Z'), status: 'OPEN',
  bookBalance: 100, actualBalance: 100, difference: 0, explanation: null, recordedById: 'u-cashier', approvedById: null,
});

beforeEach(() => {
  world.closing = openClosing();
  world.movements = [];
  world.afterRead = null;
  ctx.userId = 'u-approver';
});

describe('the two-hands rule reads the day of the store, not the UTC day', () => {
  it('the approver recorded a movement at 01:30 Amman time on 6 December — she does not approve the closing of 6 December', async () => {
    // 2026-12-06 01:30 in Amman (UTC+3) is 2026-12-05T22:30Z.
    world.movements.push({ walletId: WALLET, createdById: 'u-approver', createdAt: new Date('2026-12-05T22:30:00.000Z') });
    const res = await PATCH(json('PATCH', { closingId: CLOSING }));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('SEGREGATION_OF_DUTIES');
  });

  it('a movement she recorded at 01:30 Amman time on 7 December is NOT a movement of 6 December — she may approve', async () => {
    // 2026-12-07 01:30 in Amman is 2026-12-06T22:30Z — inside the UTC day the route reads.
    world.movements.push({ walletId: WALLET, createdById: 'u-approver', createdAt: new Date('2026-12-06T22:30:00.000Z') });
    const res = await PATCH(json('PATCH', { closingId: CLOSING }));
    expect(res.status).toBe(200);
  });
});

describe('a closing is recorded for a day that has come', () => {
  it('a count sent for 15 January 2030 is refused', async () => {
    world.closing = null;
    ctx.userId = 'u-cashier';
    const res = await POST(json('POST', { walletId: WALLET, date: '2030-01-15', actualBalance: 100 }));
    expect(res.status).toBe(400);
    expect(world.closing).toBeNull();
  });
});

describe('an APPROVED closing is not rewritten by a count that lands with the approval', () => {
  it('approved between the read and the write: the approved figures stay 100.000 / 0, not 70.000 / −30.000', async () => {
    ctx.userId = 'u-cashier';
    world.afterRead = () => {
      world.closing = { ...world.closing!, status: 'APPROVED', approvedById: 'u-approver', approvedAt: new Date() };
    };
    const res = await POST(json('POST', { walletId: WALLET, date: '2026-12-06', actualBalance: 70, explanation: 'عدّ ثاني' }));
    expect(world.closing).toMatchObject({ status: 'APPROVED', actualBalance: 100, difference: 0 });
    expect(res.status).toBe(409);
  });
});
```
