# the-shelf-price-is-the-price-the-door-charges.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-107** — The shelf's «من …» price ignores the offer's discount, so it differs from what the door charges

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * AUDIT PROOF (storefront) — «من …» ON THE SHELF IS THE PRICE THE DOOR CHARGES.
 *
 * `storefrontProducts` says of its own figure: «computed from the same offers the order path charges from, so a listing
 * can never advertise a price the checkout will not honour». The door charges `sellingPrice − discount` for a bundle
 * (`toOfferView` → `allocateDiscount`; `createPublicOrder` passes the same reduction to `computeCod`), and the cart's
 * quote was taught the same (`quote-discount.test.ts`: «the cart said 25, the order charged 22»).
 *
 * The shelf was not: it reads `sellingPrice / pieces` and never selects `discount`. The same bundle — 25 for two
 * pieces, reduced by 3 — is 11.000 a piece at the door and «من 12.500» on the card, in the search-engine price
 * (`productJsonLd`) and in the link preview.
 *
 * The real function; the database answers with the offer row as the table holds it (discount included).
 * Asserts the CORRECT behaviour, so it fails today.
 */

const { db } = vi.hoisted(() => ({ db: { product: { findMany: vi.fn() } } }));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/storefront-images', () => ({
  missingStoredImages: vi.fn(async () => new Set<string>()),
  firstShown: (urls: (string | null | undefined)[]) => urls.find(Boolean) ?? null,
}));

import { storefrontProducts } from '@/lib/storefront';

const product = (offers: Record<string, unknown>[]) => ({
  id: 'p1', sku: 'SKU1', name: 'كريم تجريبي', nameEn: null, description: null, image: null, basePrice: 15, attributes: null,
  slug: 'cream', previousSlugs: null, category: null, images: [], offers,
});

beforeEach(() => vi.clearAllMocks());

describe('the «from» price on a product card', () => {
  it('CONTROL (passes today): a bundle with no reduction — 25 for two — is 12.5 a piece', async () => {
    db.product.findMany.mockResolvedValue([product([{ quantity: 2, freeQuantity: 0, sellingPrice: 25, discount: 0 }])]);
    const [card] = await storefrontProducts('c1', 's1');
    expect(card.fromPrice).toBe(12.5);
  });

  it('a bundle reduced by 3 — charged 22 for two — is 11 a piece, as the door charges it', async () => {
    db.product.findMany.mockResolvedValue([product([{ quantity: 2, freeQuantity: 0, sellingPrice: 25, discount: 3 }])]);
    const [card] = await storefrontProducts('c1', 's1');
    expect(card.fromPrice, 'الرف بيقول سعر القطعة قبل التخفيض، والباب بيحاسب بعده').toBe(11);
  });
});
```
