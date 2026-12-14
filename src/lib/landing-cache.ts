import { revalidatePath } from 'next/cache';
import { db } from './db';
import { CACHED_LANDING_PREFIX } from './landing-cache-path';

/**
 * THE CACHED PAGE IS REFRESHED THE MOMENT WHAT IT SHOWS CHANGES.
 *
 * «إذا ما بيخرب … دقة الأرقام». A cached page refreshes itself within a minute anyway (`revalidate = 60` on
 * `/lp-cached/[slug]`, which Next documents as «a stale page may still be served ONCE after the minute, then rebuilt»);
 * this is the «at once» for the changes a seller expects to see at once: publishing the page, unpublishing or deleting
 * it, an offer or a price, the product it sells, what it recommends after the order, a review shown or hidden, a
 * tracking pixel added, changed or removed. The order itself never depends on any of it — its price and offers are
 * read from the database when it is placed.
 *
 * Harmless with the switch off: it refreshes a route nobody is being served from. Never throws — a refresh that fails
 * leaves the minute-long refresh to do the job, and must not fail the seller's save.
 *
 * BY STORE, for what a store decides on every page it sells through: its published look — the order form's fields,
 * its confirm button and its after-order line come from the store's «الدفع», and the page's family from its
 * template. Inside the company, like the product's, so a store id can never reach another tenant's pages.
 */
export async function refreshLandingPages(
  where:
    | { pageId: string }
    | { productId: string; companyId: string }
    | { storeId: string; companyId: string }
    | { companyId: string }
    | { slugs: string[] }
): Promise<void> {
  try {
    const slugs =
      'slugs' in where
        ? where.slugs
        : (
            await db.landingPage.findMany({
              where:
                'pageId' in where
                  ? { id: where.pageId }
                  : 'storeId' in where
                    ? { storeId: where.storeId, companyId: where.companyId }
                    : 'productId' in where
                      ? { productId: where.productId, companyId: where.companyId }
                      : { companyId: where.companyId },
              select: { slug: true },
            })
          ).map((p) => p.slug);
    for (const slug of new Set(slugs.filter(Boolean))) revalidatePath(`${CACHED_LANDING_PREFIX}/${slug}`);
  } catch {
    /* the minute-long refresh still stands */
  }
}

/**
 * A REVIEW WAS SHOWN OR HIDDEN — the pages that sell ITS product are rebuilt now. The review's product is read inside
 * the company, so an id from another tenant refreshes nothing. Never throws, like the refresh itself.
 */
export async function refreshLandingPagesOfReview(opts: { companyId: string; reviewId: string }): Promise<void> {
  try {
    const row = await db.productReview.findFirst({
      where: { id: opts.reviewId, companyId: opts.companyId },
      select: { productId: true },
    });
    if (row) await refreshLandingPages({ productId: row.productId, companyId: opts.companyId });
  } catch {
    /* the minute-long refresh still stands */
  }
}

/**
 * A TRACKING PIXEL CHANGED — the pages it reaches are rebuilt now. A pixel of one shop reaches that shop's pages; a
 * company-wide or country-wide one reaches pages of several shops, so every page of the company is refreshed (a rebuild
 * is cheap and the change is rare). `storeIds` takes both the old and the new scope of an edited pixel.
 */
export async function refreshLandingPagesOfPixel(opts: { companyId: string; storeIds: Array<string | null | undefined> }): Promise<void> {
  const shops = [...new Set(opts.storeIds)];
  if (shops.some((s) => !s)) {
    await refreshLandingPages({ companyId: opts.companyId });
    return;
  }
  for (const storeId of shops as string[]) await refreshLandingPages({ storeId, companyId: opts.companyId });
}
