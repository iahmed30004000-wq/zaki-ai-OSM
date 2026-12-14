import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A REVIEW SHOWN OR HIDDEN, AND A TRACKING PIXEL CHANGED, REACH THE CACHED LANDING PAGE AT ONCE (A-106).
 *
 * Both are read when the page is built and kept in its cached copy. Before this, only the timed refresh (a stale copy
 * served once after the minute) picked them up: a review staff had hidden stayed in front of the next visitor, and an old
 * pixel id kept reporting. The routes now ask `landing-cache` to rebuild the pages the change reaches.
 */

const { refresh, refreshOfReview, refreshOfPixel, requireContext, requireCompanyTenant, requirePermission, db, reviews } = vi.hoisted(() => ({
  refresh: vi.fn(async () => {}),
  refreshOfReview: vi.fn(async () => {}),
  refreshOfPixel: vi.fn(async () => {}),
  requireContext: vi.fn(),
  requireCompanyTenant: vi.fn(),
  requirePermission: vi.fn(),
  db: {
    product: { findFirst: vi.fn() },
    trackingPixel: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    store: { findFirst: vi.fn() },
    country: { findFirst: vi.fn() },
  },
  reviews: { publishReview: vi.fn(), hideReview: vi.fn(), setReviewMode: vi.fn() },
}));

vi.mock('@/lib/landing-cache', () => ({
  refreshLandingPages: (...a: unknown[]) => refresh(...(a as [])),
  refreshLandingPagesOfReview: (...a: unknown[]) => refreshOfReview(...(a as [])),
  refreshLandingPagesOfPixel: (...a: unknown[]) => refreshOfPixel(...(a as [])),
}));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/auth', () => ({ requireCompanyTenant: (...a: unknown[]) => requireCompanyTenant(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn(), redactSensitiveValues: (v: unknown) => v }));
vi.mock('@/lib/product-reviews', async (orig) => ({
  ...(await orig<typeof import('@/lib/product-reviews')>()),
  publishReview: (...a: unknown[]) => reviews.publishReview(...a),
  hideReview: (...a: unknown[]) => reviews.hideReview(...a),
  setReviewMode: (...a: unknown[]) => reviews.setReviewMode(...a),
}));

import { PATCH as reviewPatch } from '@/app/api/reviews/[id]/route';
import { PUT as modePut } from '@/app/api/reviews/mode/route';
import { POST as pixelPost } from '@/app/api/settings/tracking-pixels/route';
import { PATCH as pixelPatch, DELETE as pixelDelete } from '@/app/api/settings/tracking-pixels/[id]/route';

const json = (body: unknown, method: string) =>
  new Request('http://localhost/x', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u1', name: 'A' }, companyId: 'co1', storeId: 's1' });
  requireCompanyTenant.mockResolvedValue({ user: { id: 'u1', name: 'A' }, companyId: 'co1' });
  requirePermission.mockResolvedValue({ id: 'u1' });
  db.store.findFirst.mockResolvedValue(null);
  db.country.findFirst.mockResolvedValue(null);
});

describe('a review', () => {
  it('published: the pages that sell its product are rebuilt', async () => {
    reviews.publishReview.mockResolvedValue({ ok: true, switched: false });
    const res = await reviewPatch(json({ action: 'publish' }, 'PATCH'), ctx('r1'));
    expect(res.status).toBe(200);
    expect(refreshOfReview).toHaveBeenCalledWith({ companyId: 'co1', reviewId: 'r1' });
  });

  it('hidden: the same', async () => {
    reviews.hideReview.mockResolvedValue({ ok: true });
    const res = await reviewPatch(json({ action: 'hide', reason: 'ABUSE' }, 'PATCH'), ctx('r1'));
    expect(res.status).toBe(200);
    expect(refreshOfReview).toHaveBeenCalledWith({ companyId: 'co1', reviewId: 'r1' });
  });

  it('refused (no consent, not found): nothing is rebuilt', async () => {
    reviews.publishReview.mockResolvedValue({ ok: false, switched: false });
    expect((await reviewPatch(json({ action: 'publish' }, 'PATCH'), ctx('r1'))).status).toBe(400);
    expect(refreshOfReview).not.toHaveBeenCalled();
  });

  it('the source (mode) of a product: its pages are rebuilt, inside the company', async () => {
    db.product.findFirst.mockResolvedValue({ id: 'p1' });
    reviews.setReviewMode.mockResolvedValue({ ok: true });
    const res = await modePut(json({ productId: 'p1', mode: 'auto' }, 'PUT'));
    expect(res.status).toBe(200);
    expect(refresh).toHaveBeenCalledWith({ productId: 'p1', companyId: 'co1' });
  });
});

describe('a tracking pixel', () => {
  const pixel = { id: 'px1', companyId: 'co1', storeId: 'sA', platform: 'META', name: 'n', pixelId: '123456789012345', scope: 'GLOBAL', enabled: true, countryId: null };

  it('added: the pages of its scope are rebuilt', async () => {
    db.trackingPixel.findFirst.mockResolvedValue(null);
    db.trackingPixel.create.mockResolvedValue({ ...pixel });
    const res = await pixelPost(json({ platform: 'META', name: 'Main', pixelId: '123456789012345', scope: 'GLOBAL', enabled: true }, 'POST'));
    expect(res.status).toBe(200);
    expect(refreshOfPixel).toHaveBeenCalledWith({ companyId: 'co1', storeIds: [null] });
  });

  it('moved from one shop to another: both shops’ pages are rebuilt', async () => {
    db.trackingPixel.findFirst.mockResolvedValue(pixel);
    db.trackingPixel.update.mockResolvedValue({ ...pixel, storeId: 'sB' });
    const res = await pixelPatch(json({ enabled: false }, 'PATCH'), ctx('px1'));
    expect(res.status).toBe(200);
    expect(refreshOfPixel).toHaveBeenCalledWith({ companyId: 'co1', storeIds: ['sA', 'sB'] });
  });

  it('removed: its shop’s pages are rebuilt', async () => {
    db.trackingPixel.findFirst.mockResolvedValue(pixel);
    db.trackingPixel.delete.mockResolvedValue(pixel);
    expect((await pixelDelete(json({}, 'DELETE'), ctx('px1'))).status).toBe(200);
    expect(refreshOfPixel).toHaveBeenCalledWith({ companyId: 'co1', storeIds: ['sA'] });
  });

  it('not found: nothing is rebuilt', async () => {
    db.trackingPixel.findFirst.mockResolvedValue(null);
    expect((await pixelDelete(json({}, 'DELETE'), ctx('nope'))).status).toBe(404);
    expect(refreshOfPixel).not.toHaveBeenCalled();
  });
});
