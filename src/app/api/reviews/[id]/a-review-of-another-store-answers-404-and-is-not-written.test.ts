import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-12 · A-130 — A REVIEW OF ANOTHER STORE ANSWERS 404 AND IS NOT WRITTEN.
 *
 * `GET /api/reviews` lists the reviews of the store she stands in. `PATCH /api/reviews/[id]` found the review by
 * `{ id, companyId }` only: a moderator of one store published or hid a review of another store by its id — and moved
 * that product's average. Now `publishReview` / `hideReview` find it the way the list does (`storeId` from the context),
 * and a review that is not there answers «not found», not «not consented».
 *
 * The service is the real one (`src/lib/product-reviews.ts`); the table answers `findFirst` by the `where` it is given.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext, logAudit, refresh, reviews } = vi.hoisted(() => ({
  db: {
    productReview: { findFirst: vi.fn(), update: vi.fn(), count: vi.fn() },
    product: { findFirst: vi.fn(), update: vi.fn() },
  },
  requireContext: vi.fn(),
  logAudit: vi.fn(),
  refresh: vi.fn(),
  reviews: { rows: [] as Record<string, unknown>[] },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: vi.fn() }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/notify', () => ({ notify: vi.fn() }));
vi.mock('@/lib/landing-cache', () => ({ refreshLandingPagesOfReview: (...a: unknown[]) => refresh(...a) }));

import { PATCH } from './route';

const MINE = 'rev-jo';
const NEXT_DOOR = 'rev-sy';

const press = async (id: string, body: Record<string, unknown>) => {
  const res = await PATCH(new Request(`http://x/api/reviews/${id}`, { method: 'PATCH', body: JSON.stringify(body) }), {
    params: Promise.resolve({ id }),
  });
  return res.status;
};

beforeEach(() => {
  vi.clearAllMocks();
  reviews.rows = [
    { id: MINE, companyId: 'c1', storeId: 'store-jo', productId: 'p-jo', status: 'PENDING', consent: true, orderId: null },
    { id: NEXT_DOOR, companyId: 'c1', storeId: 'store-sy', productId: 'p-sy', status: 'PENDING', consent: true, orderId: null },
  ];
  requireContext.mockResolvedValue({ user: { id: 'u-mod', name: 'مشرفة' }, companyId: 'c1', storeId: 'store-jo' });
  db.productReview.findFirst.mockImplementation(async ({ where }: { where: Record<string, unknown> }) =>
    reviews.rows.find((r) => Object.entries(where).every(([k, v]) => v === undefined || r[k] === v)) ?? null
  );
  db.productReview.update.mockResolvedValue({});
  db.productReview.count.mockResolvedValue(0);
  db.product.findFirst.mockResolvedValue(null);
});

describe('standing in the Jordanian store', () => {
  it.each([
    ['publish', { action: 'publish' }],
    ['hide', { action: 'hide', reason: 'OFF_TOPIC' }],
  ])('%s on a review of ANOTHER store answers 404 — nothing written, nothing logged, no page refreshed', async (_name, body) => {
    expect(await press(NEXT_DOOR, body)).toBe(404);
    expect(db.productReview.update).not.toHaveBeenCalled();
    expect(logAudit).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each([
    ['publish', { action: 'publish' }, 'PUBLISHED'],
    ['hide', { action: 'hide', reason: 'OFF_TOPIC' }, 'HIDDEN'],
  ])('control — %s on a review of HER store is written', async (_name, body, status) => {
    expect(await press(MINE, body)).toBe(200);
    expect(db.productReview.update.mock.calls[0][0]).toMatchObject({ where: { id: MINE }, data: { status } });
  });

  it('a review with no consent is still «not consented» (400), not «not found»', async () => {
    reviews.rows[0].consent = false;
    expect(await press(MINE, { action: 'publish' })).toBe(400);
    expect(db.productReview.update).not.toHaveBeenCalled();
  });
});
