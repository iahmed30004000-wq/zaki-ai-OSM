import { beforeEach, describe, expect, it, vi } from 'vitest';

const { revalidatePath, findManyPages, findReview } = vi.hoisted(() => ({
  revalidatePath: vi.fn(), findManyPages: vi.fn(), findReview: vi.fn(),
}));
vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('@/lib/db', () => ({ db: { landingPage: { findMany: findManyPages }, productReview: { findFirst: findReview } } }));

import { refreshLandingPages, refreshLandingPagesOfPixel, refreshLandingPagesOfReview } from './landing-cache';

beforeEach(() => {
  vi.clearAllMocks();
  findManyPages.mockResolvedValue([{ slug: 'a' }, { slug: 'b' }]);
});

describe('the cached landing page is rebuilt for what changed', () => {
  it('a whole company: every page of the company, nothing else', async () => {
    await refreshLandingPages({ companyId: 'co1' });
    expect(findManyPages).toHaveBeenCalledWith({ where: { companyId: 'co1' }, select: { slug: true } });
    expect(revalidatePath).toHaveBeenCalledTimes(2);
  });

  it('a review: the pages of ITS product, looked up inside the company', async () => {
    findReview.mockResolvedValue({ productId: 'p9' });
    await refreshLandingPagesOfReview({ companyId: 'co1', reviewId: 'r1' });
    expect(findReview).toHaveBeenCalledWith({ where: { id: 'r1', companyId: 'co1' }, select: { productId: true } });
    expect(findManyPages).toHaveBeenCalledWith({ where: { productId: 'p9', companyId: 'co1' }, select: { slug: true } });
  });

  it('a review of another company refreshes nothing', async () => {
    findReview.mockResolvedValue(null);
    await refreshLandingPagesOfReview({ companyId: 'co1', reviewId: 'foreign' });
    expect(findManyPages).not.toHaveBeenCalled();
  });

  it('a pixel of shops: those shops’ pages; a pixel of no shop: the company’s pages', async () => {
    await refreshLandingPagesOfPixel({ companyId: 'co1', storeIds: ['sA', 'sB', 'sA'] });
    expect(findManyPages).toHaveBeenCalledTimes(2);
    expect(findManyPages).toHaveBeenCalledWith({ where: { storeId: 'sA', companyId: 'co1' }, select: { slug: true } });
    findManyPages.mockClear();
    await refreshLandingPagesOfPixel({ companyId: 'co1', storeIds: ['sA', null] });
    expect(findManyPages).toHaveBeenCalledTimes(1);
    expect(findManyPages).toHaveBeenCalledWith({ where: { companyId: 'co1' }, select: { slug: true } });
  });

  it('never throws — a failed refresh leaves the timed one to do the job', async () => {
    findManyPages.mockRejectedValue(new Error('db down'));
    await expect(refreshLandingPagesOfPixel({ companyId: 'co1', storeIds: [null] })).resolves.toBeUndefined();
    findReview.mockRejectedValue(new Error('db down'));
    await expect(refreshLandingPagesOfReview({ companyId: 'co1', reviewId: 'r' })).resolves.toBeUndefined();
  });
});
