# the-page-screen-asks-before-taking-a-live-page-down.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-101** — «إلغاء النشر» on the page's own screen takes a live page down with one press and no question

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

/**
 * AUDIT PROOF (storefront) — «إلغاء النشر» ASKS FIRST ON THE PAGE'S OWN SCREEN TOO.
 *
 * `src/lib/landing-publish.ts` is the rule: «النشر بتأكيد … COMING DOWN IS THE PRESS THAT NEEDS THE QUESTION MORE … A
 * published page is usually a page an advert points at, and every click on that advert has already been paid for» —
 * and «ONE SOURCE FOR BOTH BUTTONS. The toggle is on the editor's header and on every row of the list».
 *
 * There is a THIRD button: the header of `/store/landing-pages/<id>` («تحرير صفحة الهبوط»). Its `togglePublish` sends
 * `PATCH { isPublished: false }` on the bare press — no question, no address named. One slip takes a live advert's
 * page down.
 *
 * The real screen inside the real `ConfirmProvider`; the network is stood in for. Asserts the CORRECT behaviour —
 * nothing is sent until the seller has answered — so it fails today.
 */

const { crmApi } = vi.hoisted(() => ({ crmApi: vi.fn() }));

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'lp1' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/lib/screen-api', () => ({ screenApi: (...a: unknown[]) => crmApi(...a) }));
vi.mock('@/hooks/useProducts', () => ({ useProducts: () => ({ products: [], loading: false }) }));
vi.mock('@/components/ui/PageHeader', () => ({ PageHeader: () => null }));
vi.mock('@/components/ui/ProductPicker', () => ({ ProductPicker: () => null }));
vi.mock('@/components/landing-flow/PageSummary', () => ({ PageSummary: () => null }));

import { LandingPageDetailScreen } from '@/components/screens/LandingPageDetailScreen';
import { ConfirmProvider } from '@/components/ui/Confirm';

const PAGE = {
  id: 'lp1', name: 'صفحة تجريبية', slug: 'demo', productId: 'p1', domain: null, domainVerifiedAt: null,
  isPublished: true, showInStore: false, viewsCount: 120, ordersCount: 9, upsellAddsCount: 0, upsellRevenue: 0,
  htmlContent: null, builderMode: 'BLOCKS', sections: null, theme: null,
  product: { id: 'p1', name: 'كريم تجريبي', basePrice: 12, image: null, status: 'ACTIVE' },
  store: { name: 'متجر تجريبي', logo: null, supportPhone: null, theme: null, country: { currencyCode: 'JOD', minorUnit: 3 } },
};

/** Every write the screen sent, as `METHOD path body`. */
let writes: string[] = [];

beforeEach(() => {
  writes = [];
  crmApi.mockImplementation(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method !== 'GET') writes.push(`${method} ${url} ${String(init?.body ?? '')}`);
    if (url === '/api/landing-pages/lp1' && method === 'GET') return { landingPage: PAGE, offers: [], hasUnpublished: false, canRevert: false };
    if (url === '/api/landing-pages/lp1' && method === 'PATCH') return { success: true, landingPage: { ...PAGE, isPublished: false } };
    if (url === '/api/landing-pages/lp1/recommendations') return { recommendations: [] };
    if (url === '/api/landing-pages/lp1/domain') return { domain: null, records: [], verifiedAt: null };
    if (url === '/api/landing-pages/lp1/preview-token') return { previewPath: '/lp/demo?p=token' };
    return {};
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('«إلغاء النشر» on the page’s own screen', () => {
  it('sends nothing until the seller has answered the question', async () => {
    render(
      <ConfirmProvider>
        <LandingPageDetailScreen />
      </ConfirmProvider>
    );
    const button = await screen.findByRole('button', { name: 'إلغاء النشر' });

    await act(async () => {
      fireEvent.click(button);
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 100));
    });

    expect(
      writes.filter((w) => w.includes('"isPublished":false')),
      'الصفحة انسحبت من النشر بكبسة وحدة بلا سؤال'
    ).toEqual([]);
  });
});
```
