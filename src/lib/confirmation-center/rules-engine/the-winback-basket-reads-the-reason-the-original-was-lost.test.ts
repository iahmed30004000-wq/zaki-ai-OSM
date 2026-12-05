import { World, pullFrom, rule } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Selection } from './model';

/**
 * FIX-MISMATCH 5 PROOF — in a win-back basket `order.cancelReason` is the reason the ORIGINAL order was lost (the cancelled source the replacement links to), never the
 * replacement's own reason. The real pull over the strict in-memory database; one more relation select on the same query, no customer data.
 */
let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

const cond = (operator: string, value: string): Selection => ({ op: 'AND', items: [{ field: 'order.cancelReason', operator, value }] });

describe('a win-back order carries the cancel reason of its source', () => {
  it('a rule «سبب الإلغاء is PRICE_TOO_HIGH» deals the order whose SOURCE was lost for that reason, and skips the other', async () => {
    const w = new World(['a1']);
    // The replacement's own reason is deliberately the opposite of its source's: the answer can only come from the source.
    w.winback({ id: 'price', lostDaysAgo: 4, lostReason: 'PRICE_TOO_HIGH', cancelReason: 'OTHER' });
    w.winback({ id: 'mind', lostDaysAgo: 5, lostReason: 'CUSTOMER_CHANGED_MIND', cancelReason: 'PRICE_TOO_HIGH' });
    w.switchWinbackPull(true);
    w.setEngine([rule('f', { filters: cond('is', 'PRICE_TOO_HIGH'), then: [pullFrom(['WINBACK_NEW'])] })]);
    const got = await w.pull(route, 'a1');
    expect(got.id).toBe('price');
    expect((await w.pull(route, 'a1')).id).toBeNull();
    expect(w.faults).toEqual([]);
  });

  it('a source with no reason reads as none (a rule on a reason never fits it)', async () => {
    const w = new World(['a1']);
    w.winback({ id: 'plain', lostDaysAgo: 4, lostReason: '' });
    w.switchWinbackPull(true);
    w.setEngine([rule('f', { filters: cond('is', 'PRICE_TOO_HIGH'), then: [pullFrom(['WINBACK_NEW'])] })]);
    expect((await w.pull(route, 'a1')).id).toBeNull();
  });
});
