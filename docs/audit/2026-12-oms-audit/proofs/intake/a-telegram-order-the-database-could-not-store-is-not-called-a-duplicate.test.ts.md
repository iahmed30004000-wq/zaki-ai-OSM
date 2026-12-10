# a-telegram-order-the-database-could-not-store-is-not-called-a-duplicate.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-088** — an inbound order message the database could not store is called a «duplicate», answered 200, and is gone

```ts
/**
 * AUDIT PROOF (intake) — the Telegram webhook and a message the database could not store.
 *
 * The webhook's own rule: «Telegram retries on 5xx (idempotency protects us)». A repeated delivery is absorbed by the
 * unique index (companyId, chatId, messageId). But `processTelegramUpdate` wraps `telegramMessage.create` in a bare
 * `catch {}` and answers DUPLICATE for ANY failure — a pool timeout, a dropped connection during a restart — so the route
 * answers 200, Telegram never sends the message again, and no row, no «للمراجعة» line and no log is left: the order is lost.
 *
 * The route and `processTelegramUpdate` are REAL; the database is a double whose insert fails with a pool timeout
 * (P2024), which is not a unique violation. Fake values only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';

const h = vi.hoisted(() => ({ create: vi.fn(), processed: vi.fn() }));

vi.mock('@/lib/telegram/signature', () => ({ verifyTelegramSecret: async () => true }));
vi.mock('@/lib/telegram/owner-commands', () => ({ handleOwnerCommand: async () => ({ handled: false }) }));
vi.mock('@/lib/db', () => {
  const db = {
    telegramSource: { findFirst: async () => ({ id: 'src1', companyId: 'c1', chatId: '-1001', topicId: null, topicName: null, isActive: true }) },
    telegramMessage: {
      create: (...a: unknown[]) => h.create(...a),
      // whatever the reader asks next, it finds nothing: only the first write is under test
      findUnique: async () => null,
      findFirst: async () => null,
      findMany: async () => [],
      update: async () => ({}),
      updateMany: async () => ({ count: 0 }),
    },
  };
  return { db, default: db };
});

import { POST } from '@/app/api/webhooks/telegram/route';

const TEXT = ['رقم الطلب: 1', 'تاريخ الطلب: 2026-12-10', 'إسم العميل: زبون تجريبي', 'رقم الهاتف: 0790000001', 'عنوان العميل: عمّان', 'إسم المنتج: منتج تجريبي', 'إسم العرض: عبوة', 'السعر: 10', 'الكمية: 1'].join('\n');
const update = () => ({
  update_id: 1,
  message: { message_id: 77, date: Math.floor(Date.now() / 1000), chat: { id: -1001, type: 'supergroup', title: 'مجموعة تجريبية' }, from: { id: 5, first_name: 'مرسل' }, text: TEXT },
});
const deliver = () =>
  POST(new Request('http://localhost/api/webhooks/telegram', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': 's' }, body: JSON.stringify(update()) }));

beforeEach(() => vi.clearAllMocks());

describe('an order message arrives and the insert fails', () => {
  it('CONTROL: a unique violation IS a repeated delivery — 200, nothing more to do', async () => {
    h.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' }));
    const res = await deliver();
    expect(h.create).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(200);
  });

  it('a pool timeout is NOT a repeated delivery — Telegram is told to send it again (5xx), not «received»', async () => {
    h.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('Timed out fetching a new connection from the connection pool', { code: 'P2024', clientVersion: 'test' }));
    const res = await deliver();
    expect(h.create).toHaveBeenCalledTimes(1);
    expect(res.status).toBeGreaterThanOrEqual(500);
  });
});
```
