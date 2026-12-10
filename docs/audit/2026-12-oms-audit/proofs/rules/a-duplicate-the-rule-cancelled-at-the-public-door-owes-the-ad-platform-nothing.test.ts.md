# a-duplicate-the-rule-cancelled-at-the-public-door-owes-the-ad-platform-nothing.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-036** — the conversion of an order the duplicates rule cancelled is still queued and sent to the ad platform

```ts
import { readFileSync } from 'node:fs';
import { resolve as pathOf } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * AUDIT PROOF (rules) — «الإعلان ما باع مرتين».
 *
 * `duplicates/carry-out.ts` promises: «it does not let a PENDING conversion of the cancelled order reach the ad platform (marked SKIPPED, with the reason)».
 * At the only door that owes an `order.created` conversion (`public-order.ts`: landing page · storefront · abandoned cart) the duplicates function runs FIRST and the
 * conversion is queued AFTER it — so when the rule cancels the NEW order (the owner's default table: a tie keeps the oldest), its conversion row does not exist yet
 * when the writer looks, is written PENDING a moment later, and the sender (`deliverConversion`) never asks whether the order was cancelled as a duplicate.
 *
 * Real `carryOutDuplicatePlan`, real `queueConversions`; the database is a small in-memory world, `endOrder` is the helper's happy answer.
 */

interface Delivery { companyId: string; conversionId: string; orderId: string; eventId: string; status: string; nextAttemptAt: Date | null; lastError?: string | null }
const world = vi.hoisted(() => ({
  orders: new Map<string, Record<string, unknown>>(),
  deliveries: [] as Delivery[],
}));

vi.mock('@/lib/db', () => {
  const order = {
    findFirst: async ({ where }: { where: { id: string } }) => world.orders.get(where.id) ?? null,
    findMany: async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.map((id) => world.orders.get(id)).filter(Boolean),
  };
  const conversionDelivery = {
    updateMany: async ({ where, data }: { where: { orderId: string; status: string }; data: Partial<Delivery> }) => {
      const hit = world.deliveries.filter((d) => d.orderId === where.orderId && d.status === where.status);
      for (const d of hit) Object.assign(d, data);
      return { count: hit.length };
    },
    createMany: async ({ data }: { data: Delivery[] }) => {
      let count = 0;
      for (const row of data) {
        if (world.deliveries.some((d) => d.eventId === row.eventId)) continue;
        world.deliveries.push({ ...row });
        count++;
      }
      return { count };
    },
  };
  const customConversion = {
    findMany: async () => [{ id: 'conv-0001-purchase', pixel: { scope: 'GLOBAL', storeId: null, countryId: null } }],
  };
  const orderActivity = { create: async () => ({}) };
  return { db: { order, conversionDelivery, customConversion, orderActivity } };
});
vi.mock('@/lib/cart-order-stand-down', () => ({ bookkeepingActor: async () => ({ id: 'bookkeeper', role: 'ADMIN' }) }));
vi.mock('@/lib/notification', () => ({ createNotification: async () => 0 }));
vi.mock('@/lib/order-cancel', () => ({
  endOrder: async (input: { orderId: string }) => {
    const o = world.orders.get(input.orderId)!;
    o.confirmationStatus = 'REJECTED';
    o.rejectionReason = 'DUPLICATE_ORDER';
    return { ok: true, orderNumber: o.orderNumber, afterCommit: async () => undefined };
  },
}));

import { db } from '@/lib/db';
import { queueConversions } from '@/lib/conversions/emit';
import { carryOutDuplicatePlan } from '@/lib/confirmation-center/rules-engine/duplicates/carry-out';
import type { DuplicateDecision } from '@/lib/confirmation-center/rules-engine/duplicates/decide';

const COMPANY = 'co-1';
const STORE = 'st-1';
const order = (id: string, orderNumber: string) => ({
  id, companyId: COMPANY, storeId: STORE, countryId: 'c-1', orderNumber, version: 1, confirmationStatus: 'NEW', shippingStatus: 'NOT_READY', claimedById: null, nextFollowUpAt: null,
  source: 'LANDING_PAGE', landingPageId: 'lp-1', ccSender: null,
});

/** The owner's default row «a»: the same thing twice, a tie → the OLDEST stays and the NEW one goes. */
const decision = (keepId: string, cancelId: string): DuplicateDecision => ({
  door: 'PUBLIC_ORDER',
  facts: { stage: 'OPEN', inHand: 'NO', quantity: 'NEW_NOT_LARGER', variant: 'SAME', offer: 'SAME', lines: 'SAME', identity: 'SAME', count: 1 },
  ruleIds: ['default-dup-a'],
  verdict: 'KEEP_BEST_CANCEL_REST',
  plan: { verdict: 'KEEP_BEST_CANCEL_REST', keepId, cancelIds: [cancelId], tellUserIds: [], handToUserId: null, askUserId: null, clearVariantOf: null, notifyFollowUp: false, callbackFromIds: [] },
  executable: true,
  alerts: [],
});

beforeEach(() => {
  world.orders.clear();
  world.deliveries.length = 0;
  world.orders.set('old', order('old', '1001'));
  world.orders.set('neo', order('neo', '1002'));
});

describe('rules-05 — the conversion of an order the duplicates rule cancelled', () => {
  it('premise (the code as it is): the public door calls the duplicates function BEFORE it queues the order.created conversion', () => {
    const src = readFileSync(pathOf(process.cwd(), 'src/lib/public-order.ts'), 'utf8');
    const duplicatesAt = src.indexOf('await handleIntakeDuplicates(db');
    const conversionsAt = src.indexOf("await queueConversions(companyId, 'order.created', order.id)");
    expect(duplicatesAt).toBeGreaterThan(0);
    expect(conversionsAt).toBeGreaterThan(duplicatesAt);
  });

  it('premise: a conversion that is already waiting when the rule cancels IS stood down (what the writer does today, and correct)', async () => {
    await queueConversions(COMPANY, 'order.created', 'neo');
    await carryOutDuplicatePlan(db as never, { companyId: COMPANY, storeId: STORE, decision: decision('old', 'neo') });
    expect(world.deliveries.filter((d) => d.orderId === 'neo').map((d) => d.status)).toEqual(['SKIPPED']);
  });

  it('the door’s own order of calls: the rule cancels the new order, then the door queues its conversion — nothing may be left to send to the ad platform', async () => {
    // 1. `handleIntakeDuplicates` → `carryOutDuplicatePlan`: the new order is ended as REJECTED · DUPLICATE_ORDER.
    const out = await carryOutDuplicatePlan(db as never, { companyId: COMPANY, storeId: STORE, decision: decision('old', 'neo') });
    expect(out.cancelled).toEqual(['neo']);
    expect(world.orders.get('neo')!.confirmationStatus).toBe('REJECTED');
    // 2. `public-order.ts` then announces the order it has just created.
    await queueConversions(COMPANY, 'order.created', 'neo');
    // The ad did not sell twice: no conversion of the cancelled duplicate may be waiting to be sent.
    expect(world.deliveries.filter((d) => d.orderId === 'neo' && d.status === 'PENDING')).toEqual([]);
  });
});
```
