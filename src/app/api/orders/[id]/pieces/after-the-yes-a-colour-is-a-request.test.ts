import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * AFTER THE YES, A COLOUR IS A REQUEST (7/12, «تصحيح الألوان والمرتجع بالقطعة») — the pieces door.
 *
 * For a product whose switch is ON and an order that is CONFIRMED, a girl cannot change a piece's colour directly (409
 * `PIECE_CHANGE_NEEDS_REQUEST`); the owner (`orders.piece_decide`) can, and his change is audited per piece. Before the yes, and for
 * every product with the switch OFF, the door answers what it always answered.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loose rows
type Row = Record<string, any>;
const S = vi.hoisted(() => ({
  perms: new Set<string>(),
  order: {} as Record<string, unknown>,
  pieceCorrection: false,
  corrections: [] as unknown[],
  written: 0,
}));

const VARIANTS = [
  { id: 'v-black', optionValues: '["black"]', label: 'أسود', sku: null, priceDelta: 0, onHand: 10, status: 'ACTIVE', sortOrder: 0 },
  { id: 'v-navy', optionValues: '["navy"]', label: 'كحلي', sku: null, priceDelta: 0, onHand: 10, status: 'ACTIVE', sortOrder: 1 },
];
const OPTIONS = JSON.stringify([{ id: 'colour', name: 'اللون', values: [{ id: 'black', label: 'أسود' }, { id: 'navy', label: 'كحلي' }] }]);

vi.mock('@/lib/db', () => {
  const tx = {
    orderItemVariant: {
      findMany: async () => [{ variantId: 'v-black', label: 'أسود', quantity: 1, freeQuantity: 0, priceDelta: 0 }],
      deleteMany: async () => ({ count: 1 }),
      createMany: async () => {
        S.written++;
        return { count: 1 };
      },
    },
    orderItem: { update: async () => ({}) },
    orderActivity: { create: async () => ({}) },
    orderPieceCorrection: { createMany: async ({ data }: Row) => void S.corrections.push(...data) },
  };
  return {
    db: {
      order: { findFirst: async () => S.order },
      orderItem: {
        findFirst: async () => ({
          id: 'i1', productId: 'p1', quantity: 1, freeQuantity: 0, variantSummary: 'أسود',
          product: { id: 'p1', variantOptions: OPTIONS, pieceCorrection: S.pieceCorrection },
        }),
      },
      productVariant: { findMany: async () => VARIANTS },
      $transaction: async (fn: (t: unknown) => unknown) => fn(tx),
    },
  };
});
vi.mock('@/lib/geo-context', () => ({ requireContext: async () => ({ user: { id: 'u1', status: 'ACTIVE' }, companyId: 'c1', storeId: 's1' }) }));
vi.mock('@/lib/rbac', () => ({
  assertOrderAccess: async () => ({ allowed: true, order: { id: 'o1', companyId: 'c1' } }),
  assertOrderReadable: async () => ({ allowed: true }),
  ORDER_ACCESS_STATUS: { NOT_FOUND: 404, WRONG_COMPANY: 404, NOT_ASSIGNED: 404 },
}));
vi.mock('@/lib/authorization', () => ({
  authorize: () => ({ allowed: true }),
  can: (_u: unknown, k: string) => S.perms.has(k),
}));
vi.mock('@/lib/audit', () => ({ logAudit: async () => undefined }));
vi.mock('@/lib/product-variants', async (orig) => {
  const real = await orig<typeof import('@/lib/product-variants')>();
  return { ...real, freeOfVariants: async (_t: unknown, p: { rows: { id: string; onHand: number }[] }) => new Map(p.rows.map((r) => [r.id, r.onHand])) };
});

import { PUT } from './route';

const put = (units: string[]) =>
  PUT(new Request('http://x/api/orders/o1/pieces', { method: 'PUT', body: JSON.stringify({ itemId: 'i1', units }) }), { params: Promise.resolve({ id: 'o1' }) });

beforeEach(() => {
  S.perms = new Set();
  S.corrections = [];
  S.written = 0;
  S.pieceCorrection = false;
  S.order = { id: 'o1', storeId: 's1', confirmationStatus: 'CONFIRMED', shippingStatus: 'PENDING', shippedAt: null, labelPrintedAt: null, shippingBatch: null };
});

describe('the pieces door after the yes', () => {
  it('switch ON + CONFIRMED + a girl: refused, nothing written', async () => {
    S.pieceCorrection = true;
    const res = await put(['v-navy']);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('PIECE_CHANGE_NEEDS_REQUEST');
    expect(S.written).toBe(0);
  });
  it('switch ON + CONFIRMED + the owner (orders.piece_decide): changed directly, audited per piece as DIRECT', async () => {
    S.pieceCorrection = true;
    S.perms.add('orders.piece_decide');
    const res = await put(['v-navy']);
    expect(res.status).toBe(200);
    expect(S.written).toBe(1);
    expect(S.corrections).toMatchObject([{ source: 'DIRECT', fromVariantId: 'v-black', toVariantId: 'v-navy', createdById: 'u1', pieceNo: 1 }]);
  });
  it('switch ON but NOT yet confirmed: free, as ever, no audit row', async () => {
    S.pieceCorrection = true;
    S.order = { ...S.order, confirmationStatus: 'IN_PROGRESS' };
    const res = await put(['v-navy']);
    expect(res.status).toBe(200);
    expect(S.corrections).toEqual([]);
  });
  it('switch OFF + CONFIRMED: the door is the one it always was (no refusal, no audit row)', async () => {
    const res = await put(['v-navy']);
    expect(res.status).toBe(200);
    expect(S.corrections).toEqual([]);
  });
});
