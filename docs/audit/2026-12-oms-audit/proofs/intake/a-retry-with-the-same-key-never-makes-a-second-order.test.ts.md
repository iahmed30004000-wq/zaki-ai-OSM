# a-retry-with-the-same-key-never-makes-a-second-order.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-091** — `Idempotency-Key` at `/api/v1`: a retry after the answer could not be stored makes a second order; a claim left by a stopped process blocks its key for ever

```ts
/**
 * AUDIT PROOF (intake) — `POST /api/v1/orders` and its Idempotency-Key.
 *
 * The route claims the key, creates the order, then stores the answer (`rememberIdempotency`). Its catch block gives the
 * key back («A FAILED ATTEMPT GIVES THE KEY BACK … this never deletes a key that has a real answer behind it»). But the
 * order is committed BEFORE the answer is stored: if that one write fails, the key is released with an order behind it,
 * and the caller's retry — the very case the key exists for — creates the order a second time.
 *
 * The idempotency module is REAL; the db under it is an in-memory double whose `update` fails once. Fake values only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';

const h = vi.hoisted(() => ({
  rows: [] as Array<{ companyId: string; key: string; requestHash: string; status: number; response: string }>,
  failNextUpdate: false,
  made: 0,
}));

vi.mock('@/lib/db', () => {
  const dup = () => new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' });
  const find = (w: { companyId: string; key: string }) => h.rows.find((r) => r.companyId === w.companyId && r.key === w.key);
  const db = {
    idempotencyRecord: {
      create: async ({ data }: { data: (typeof h.rows)[number] }) => {
        if (find(data)) throw dup();
        h.rows.push({ ...data });
        return data;
      },
      findUnique: async ({ where }: { where: { companyId_key: { companyId: string; key: string } } }) => find(where.companyId_key) ?? null,
      update: async ({ where, data }: { where: { companyId_key: { companyId: string; key: string } }; data: { status: number; response: string } }) => {
        if (h.failNextUpdate) {
          h.failNextUpdate = false;
          throw new Error('the database did not answer');
        }
        Object.assign(find(where.companyId_key)!, data);
        return {};
      },
      deleteMany: async ({ where }: { where: { companyId: string; key: string; status: number } }) => {
        const before = h.rows.length;
        h.rows = h.rows.filter((r) => !(r.companyId === where.companyId && r.key === where.key && r.status === where.status));
        return { count: before - h.rows.length };
      },
    },
  };
  return { db, default: db };
});
vi.mock('@/lib/v1/system-token', () => ({ requireSystemToken: async () => ({ companyId: 'c1', system: 'replies', tokenId: 't1', scopes: ['orders.create'] }) }));
vi.mock('@/lib/v1/landing-country', () => ({ REPLIES_DOOR: { countryAware: true }, idempotencySlot: (_c: unknown, key: string) => key }));
vi.mock('@/lib/v1/order-intake', async () => {
  const { z } = await import('zod');
  return {
    v1OrderSchema: z.object({}).passthrough(),
    // Each call is one more order in the queue.
    createSystemOrder: async () => {
      h.made += 1;
      return {
        orderId: `o${h.made}`, orderNumber: `ORD-2026-000${h.made}`, status: 'NEW', priceAdjusted: false,
        totals: { subtotal: 10, discount: 0, deliveryFee: 0, total: 10 }, minorUnit: 3, currency: 'JOD',
      };
    },
  };
});

import { POST } from '@/app/api/v1/orders/route';

const BODY = JSON.stringify({ customer: { name: 'زبون تجريبي', phone: '0790000001' }, items: [{ product_id: 'p1', quantity: 1 }] });
const send = () =>
  POST(new Request('http://localhost/api/v1/orders', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'k-1' }, body: BODY }));

beforeEach(() => {
  h.rows = [];
  h.failNextUpdate = false;
  h.made = 0;
});

describe('the same Idempotency-Key, sent again', () => {
  it('CONTROL: after a clean first answer the retry replays it and makes no second order', async () => {
    expect((await send()).status).toBe(201);
    expect((await send()).status).toBe(200);
    expect(h.made).toBe(1);
  });

  it('after the order was made but its answer could not be stored, the retry still makes no second order', async () => {
    h.failNextUpdate = true; // the one write AFTER the order's own commit
    const first = await send();
    expect(first.status).toBeGreaterThanOrEqual(500);
    expect(h.made).toBe(1); // the order exists

    await send(); // the caller does what the contract tells it to: the same request, the same key
    expect(h.made).toBe(1);
  });
});
```
