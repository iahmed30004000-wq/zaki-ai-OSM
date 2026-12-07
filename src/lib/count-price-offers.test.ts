import { describe, expect, it } from 'vitest';
import { visibleOffersFor } from './count-price-offers';

/**
 * 7/12 — the server side of #673 («the price follows the visible offer of that many pieces») reads offers through the
 * one reader, so an offer stored as «2 + 1» is a THREE-piece offer to it, exactly like a converted row (3 + 0). The doors
 * that hold the screen to the count (PATCH, change requests) therefore find it when the count becomes 3, and a hidden
 * offer is never among what they read.
 */
const stored = (id: string, quantity: number, freeQuantity: number, sellingPrice: number, over: Record<string, unknown> = {}) => ({
  id, productId: 'p1', name: id, quantity, freeQuantity, sellingPrice, discount: 0, compareAtPrice: null, isDefault: false, deliveryIncluded: true, endsAt: null, ...over,
});

function clientWith(rows: ReturnType<typeof stored>[]) {
  const asked: unknown[] = [];
  return {
    asked,
    client: { offer: { findMany: async (args: { where: Record<string, unknown> }) => (asked.push(args.where), rows) } } as never,
  };
}

describe('the visible offers a changed count looks at', () => {
  it('an old «2 + 1» row comes back as three pieces, a converted «3 + 0» as the same three pieces', async () => {
    const { client } = clientWith([stored('old', 2, 1, 60), stored('conv', 3, 0, 60)]);
    const out = await visibleOffersFor(client, 'c1', ['p1'], 2);
    expect(out.map((o) => [o.quantity, o.price])).toEqual([[3, 60], [3, 60]]);
  });

  it('and there is no offer of the stored paid count any more (2 is not a count of the old offer)', async () => {
    const { client } = clientWith([stored('old', 2, 1, 60)]);
    const out = await visibleOffersFor(client, 'c1', ['p1'], 2);
    expect(out.some((o) => o.quantity === 2)).toBe(false);
  });

  it('the read excludes hidden offers, as before (the reader’s own predicate, not a filter here)', async () => {
    const { client, asked } = clientWith([stored('vis', 3, 0, 60)]);
    await visibleOffersFor(client, 'c1', ['p1'], 2);
    expect(JSON.stringify(asked[0])).toContain('hidden');
    expect(JSON.stringify(asked[0])).not.toContain('"hidden":true');
  });

  it('an unreadable catalogue fails closed: no offer is known', async () => {
    const client = { offer: { findMany: async () => { throw new Error('down'); } } } as never;
    expect(await visibleOffersFor(client, 'c1', ['p1'], 2)).toEqual([]);
  });
});
