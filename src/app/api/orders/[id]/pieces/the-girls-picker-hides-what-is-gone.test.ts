import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * THE GIRL'S COLOUR PICKER HIDES WHAT IS GONE (8/12, the owner) — the pieces door, GET.
 *
 * For a product with «تصحيح الألوان والمرتجع بالقطعة» ON: a combination with 0 free pieces is not in the answer at all (it came as
 * «نفدت», disabled, a row nobody can pick), every combination that is in it carries its free count, and the one a piece ALREADY
 * carries stays even at 0 so the order still reads. With the switch OFF the answer is the one this door has always sent: every
 * combination, `available`, no `free`. Fails before the change (the 0-free colours were in the answer, and no `free` anywhere).
 */
const S = vi.hoisted(() => ({ pieceCorrection: true, recorded: 'v-grey' }));

const VARIANTS = [
  { id: 'v-black', optionValues: '["black"]', label: 'أسود', sku: null, priceDelta: 0, onHand: 5, status: 'ACTIVE', sortOrder: 0 },
  { id: 'v-navy', optionValues: '["navy"]', label: 'كحلي', sku: null, priceDelta: 0, onHand: 0, status: 'ACTIVE', sortOrder: 1 },
  { id: 'v-grey', optionValues: '["grey"]', label: 'رمادي', sku: null, priceDelta: 0, onHand: 0, status: 'ACTIVE', sortOrder: 2 },
  { id: 'v-red', optionValues: '["red"]', label: 'أحمر', sku: null, priceDelta: 0, onHand: 1, status: 'ACTIVE', sortOrder: 3 },
];
const OPTIONS = JSON.stringify([
  { id: 'colour', name: 'اللون', values: ['black', 'navy', 'grey', 'red'].map((id) => ({ id, label: id })) },
]);

vi.mock('@/lib/db', () => ({
  db: {
    orderItem: {
      findMany: async () => [
        {
          id: 'i1', productName: 'هودي', quantity: 1, freeQuantity: 0, variantSummary: 'x',
          product: { id: 'p1', storeId: 's1', variantOptions: OPTIONS, pieceCorrection: S.pieceCorrection },
          variants: [{ variantId: S.recorded, label: 'x', quantity: 1, freeQuantity: 0 }],
        },
      ],
    },
    productVariant: { findMany: async () => VARIANTS },
    orderItemVariant: { groupBy: async () => [] },
  },
}));
vi.mock('@/lib/geo-context', () => ({ requireContext: async () => ({ user: { id: 'u1', status: 'ACTIVE' }, companyId: 'c1', storeId: 's1' }) }));
vi.mock('@/lib/rbac', () => ({
  assertOrderAccess: async () => ({ allowed: true }),
  assertOrderReadable: async () => ({ allowed: true }),
  ORDER_ACCESS_STATUS: { NOT_FOUND: 404, WRONG_COMPANY: 404, NOT_ASSIGNED: 404 },
}));
vi.mock('@/lib/authorization', () => ({ authorize: () => ({ allowed: true }), can: () => true }));
vi.mock('@/lib/product-variants', async (orig) => {
  const real = await orig<typeof import('@/lib/product-variants')>();
  return { ...real, freeOfVariants: async (_t: unknown, p: { rows: { id: string; onHand: number }[] }) => new Map(p.rows.map((r) => [r.id, r.onHand])) };
});

import { GET } from './route';

const read = async () => {
  const res = await GET(new Request('http://x/api/orders/o1/pieces'), { params: Promise.resolve({ id: 'o1' }) });
  return (await res.json()).lines[0].variants.combinations as { id: string; available: boolean; free?: number }[];
};

beforeEach(() => {
  S.pieceCorrection = true;
  S.recorded = 'v-grey';
});

describe('the pieces door, GET, for the girls’ picker', () => {
  it('switch ON: a 0-free combination is not shown, the others carry their free count — always, even when plenty', async () => {
    const combos = await read();
    expect(combos.map((c) => c.id)).toEqual(['v-black', 'v-grey', 'v-red']); // navy (0 free, not recorded) is gone
    expect(combos.find((c) => c.id === 'v-black')?.free).toBe(5);
    expect(combos.find((c) => c.id === 'v-red')?.free).toBe(1);
  });
  it('the combination the piece already carries stays at 0, so the order still reads', async () => {
    const combos = await read();
    expect(combos.find((c) => c.id === 'v-grey')).toMatchObject({ free: 0, available: false });
  });
  it('a piece recorded under an AVAILABLE combination: the other 0-free ones are all hidden', async () => {
    S.recorded = 'v-black';
    expect((await read()).map((c) => c.id)).toEqual(['v-black', 'v-red']);
  });
  it('switch OFF: every combination, `available` as ever, no `free` field — the answer is unchanged', async () => {
    S.pieceCorrection = false;
    const combos = await read();
    expect(combos.map((c) => c.id)).toEqual(['v-black', 'v-navy', 'v-grey', 'v-red']);
    expect(combos.map((c) => c.available)).toEqual([true, false, false, true]);
    expect(combos.every((c) => !('free' in c))).toBe(true);
  });
});
