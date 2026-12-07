import { beforeEach, describe, expect, it, vi } from 'vitest';
import { missingPiecesOf, variantRequiredSentence } from '@/lib/variant-required';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — «طلباتي» draws a card with its yes already shut (the owner, 2026-12-07)
 *
 * Eleven confirmed orders went out with no colour. A product with variants (`Product.variantOptions`) is sold piece by piece, so a
 * held card whose lines name fewer pieces than the line holds carries `variantRequired` — the server's own sentence
 * (`variantRequiredSentence`), the one the confirmation door answers with — and the screen shuts the button on it.
 *
 *  1. A line of 3 pieces of a product with {colour} and 2 pieces chosen → the card carries `variantRequired` = «حددي اللون للقطعة 3».
 *  2. A card whose product has no variants carries no such key — and no piece is read for it.
 *  3. A fully chosen line carries none.
 *  4. The desk's reads are flat: the lines, the products, and the pieces only for a product that has variants.
 *
 * Blockers: no money, no permission, no order creation, no migration, no customer data in the sentence (pieces and the product's own
 * words only).
 * ═══════════════════════════════════════════════════════════════════════
 */

const COLOUR = JSON.stringify([
  { id: 'o-colour', name: 'اللون', values: [{ id: 'v-black', label: 'أسود' }, { id: 'v-white', label: 'أبيض' }] },
]);

const { db } = vi.hoisted(() => ({
  db: {
    order: { findMany: vi.fn(), count: vi.fn(async () => 0) },
    orderItem: { findMany: vi.fn() },
    product: { findMany: vi.fn() },
    orderItemVariant: { findMany: vi.fn() },
    orderContactAttempt: { groupBy: vi.fn(async () => []), findMany: vi.fn(async () => []) },
  },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({
    user: { id: 'u1', name: 'Sara', role: 'CONFIRMATION_AGENT', companyId: 'c1', permissions: [] },
    companyId: 'c1',
    storeId: 's1',
    countryId: 'co1',
    country: { id: 'co1', code: 'JO', timezone: 'Asia/Amman', workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5, 6] },
  }),
}));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined, can: () => false }));
vi.mock('@/lib/insights-key', () => ({ mayReadInsights: () => false }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: async () => undefined }));
vi.mock('@/lib/response-clock', () => ({ firstActionTimes: async () => new Map() }));
vi.mock('@/lib/no-answer-rounds-switch', () => ({ roundsSwitch: async () => ({ enabled: false, enabledAt: null }) }));

import { GET } from './route';

const held = (id: string) => ({
  id,
  orderNumber: `ORD-${id}`,
  confirmationStatus: 'IN_PROGRESS',
  claimedAt: new Date(),
  postponedUntil: null,
  nextFollowUpAt: null,
  customer: { id: `c-${id}`, totalOrders: 1 },
  _count: { contactAttempts: 0, notes: 0 },
});

const line = (id: string, orderId: string, productId: string, quantity: number, freeQuantity = 0) => ({
  id,
  orderId,
  productId,
  productName: `منتج ${productId}`,
  quantity,
  freeQuantity,
});

const desk = async () => (await GET(new Request('http://localhost/api/confirmation/mine'))).json();

type Card = { id: string; variantRequired?: string };
const cardOf = (data: { work: Card[]; noAnswer: Card[] }, id: string): Card => {
  const found = [...data.work, ...data.noAnswer].find((c) => c.id === id);
  if (!found) throw new Error(`card ${id} is not on the desk`);
  return found;
};

beforeEach(() => {
  vi.clearAllMocks();
  // The first findMany is the desk's open orders; the other two (closed today, confirmed) are empty.
  db.order.findMany.mockReset();
  db.order.findMany.mockResolvedValueOnce([held('short'), held('plain'), held('whole')]).mockResolvedValue([]);
  db.orderItem.findMany.mockResolvedValue([
    line('i-short', 'short', 'hoodie', 3),
    line('i-plain', 'plain', 'mug', 2),
    line('i-whole', 'whole', 'hoodie', 3),
  ]);
  db.product.findMany.mockResolvedValue([
    { id: 'hoodie', variantOptions: COLOUR },
    { id: 'mug', variantOptions: null },
  ]);
  db.orderItemVariant.findMany.mockResolvedValue([
    // «short»: 2 of 3 pieces named; «whole»: all 3 named (one row of 2 and one of 1).
    { orderItemId: 'i-short', quantity: 2, freeQuantity: 0 },
    { orderItemId: 'i-whole', quantity: 2, freeQuantity: 0 },
    { orderItemId: 'i-whole', quantity: 1, freeQuantity: 0 },
  ]);
});

describe('the yes is shut on the card of a piece with no choice', () => {
  it('a line of 3 with 2 pieces chosen carries the server’s sentence, naming the piece still missing', async () => {
    const card = cardOf(await desk(), 'short');
    const sentence = variantRequiredSentence(missingPiecesOf([{ productName: 'منتج hoodie', variantOptions: COLOUR, quantity: 3, freeQuantity: 0, chosen: 2 }]));
    expect(sentence).toBe('حددي اللون للقطعة 3');
    expect(card.variantRequired).toBe(sentence);
  });

  it('a card of a product without variants carries no such key', async () => {
    expect(cardOf(await desk(), 'plain')).not.toHaveProperty('variantRequired');
  });

  it('a fully chosen line carries none', async () => {
    expect(cardOf(await desk(), 'whole')).not.toHaveProperty('variantRequired');
  });

  it('the reads are flat, scoped to her held orders, and the pieces are asked only for the product that has variants', async () => {
    await desk();
    expect(db.orderItem.findMany).toHaveBeenCalledTimes(1);
    expect(db.orderItem.findMany.mock.calls[0][0].where).toMatchObject({ companyId: 'c1', orderId: { in: ['short', 'plain', 'whole'] } });
    expect(db.product.findMany).toHaveBeenCalledTimes(1);
    expect(db.orderItemVariant.findMany).toHaveBeenCalledTimes(1);
    expect(db.orderItemVariant.findMany.mock.calls[0][0].where.orderItemId.in).toEqual(['i-short', 'i-whole']);
  });

  it('with no product that has variants, no piece is read at all', async () => {
    db.product.findMany.mockResolvedValue([{ id: 'hoodie', variantOptions: null }, { id: 'mug', variantOptions: null }]);
    const data = await desk();
    expect(db.orderItemVariant.findMany).not.toHaveBeenCalled();
    for (const id of ['short', 'plain', 'whole']) expect(cardOf(data, id)).not.toHaveProperty('variantRequired');
  });
});
