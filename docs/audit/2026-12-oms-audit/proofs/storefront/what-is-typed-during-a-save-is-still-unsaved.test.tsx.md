# what-is-typed-during-a-save-is-still-unsaved.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-102** — The editor calls text typed during a save «saved», and it has no guard on leaving

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * AUDIT PROOF (storefront) — WHAT IS TYPED WHILE A SAVE IS ON ITS WAY IS STILL «غير محفوظ» WHEN THE SAVE LANDS.
 *
 * The landing editor (`/store/landing-pages/<id>/editor`) has no autosave: «حفظ كمسودة» sends the editor's content as
 * it is AT THE PRESS, and when the answer arrives it runs `setDirty(false)` — unconditionally. The fields are not
 * locked while the request is out. So a line typed during the save (a slow connection makes this seconds) is on the
 * screen, is NOT in the draft, and the screen says nothing is unsaved:
 *
 *   · the «تغييرات غير محفوظة» mark goes out;
 *   · «نشر التعديلات» then runs `if (dirty) { PUT … }` — false — and publishes the OLDER draft while the screen shows
 *     the newer text and says «نُشرت التعديلات»;
 *   · leaving the page loses the line with no warning (there is no leave guard either).
 *
 * The real screen; the network is stood in for and the save is held open by the test.
 * Asserts the CORRECT behaviour, so it fails today.
 */

const { crmApi } = vi.hoisted(() => ({ crmApi: vi.fn() }));

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'lp1' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/lib/screen-api', () => ({ screenApi: (...a: unknown[]) => crmApi(...a) }));
vi.mock('@/components/ui/PageHeader', () => ({ PageHeader: () => null }));
vi.mock('@/components/landing-editor/BlockBuilder', () => ({ BlockBuilder: () => null }));

import { LandingPageEditorScreen } from '@/components/screens/LandingPageEditorScreen';

/** Every save the screen sent (the PUT's html), and the handle that lets the test finish the first one. */
let savedHtml: string[] = [];
let finishSave: (() => void) | null = null;

beforeEach(() => {
  savedHtml = [];
  finishSave = null;
  crmApi.mockImplementation(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (url === '/api/landing-pages/lp1' && method === 'GET') {
      return {
        landingPage: {
          id: 'lp1', slug: 'demo', productId: 'p1', isPublished: true, builderMode: 'HTML',
          sections: null, theme: null, htmlContent: '<p>البداية</p>', cssContent: null, pageSettings: null,
          product: { id: 'p1', name: 'كريم تجريبي', basePrice: 12, image: null },
          store: { name: 'متجر تجريبي', logo: null, supportPhone: null, country: { currencyCode: 'JOD' } },
        },
        family: null, hasUnpublished: false, canRevert: false,
      };
    }
    if (url === '/api/offers?productId=p1') return { offers: [] };
    if (url === '/api/landing-pages/lp1/recommendations') return { recommendations: [] };
    if (url === '/api/landing-pages/lp1/content' && method === 'PUT') {
      savedHtml.push(JSON.parse(String(init!.body)).html);
      // The request is out: it comes back when the test says so.
      await new Promise<void>((resolve) => { finishSave = resolve; });
      return { success: true, hasUnpublished: true };
    }
    throw new Error(`unexpected ${method} ${url}`);
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const unsavedMark = () => screen.queryByText('تغييرات غير محفوظة');

describe('the editor’s «تغييرات غير محفوظة»', () => {
  it('stays on for what was typed after «حفظ كمسودة» was pressed and before its answer arrived', async () => {
    render(<LandingPageEditorScreen />);
    const box = (await waitFor(() => {
      const el = document.querySelector('textarea');
      expect(el).not.toBeNull();
      return el!;
    })) as HTMLTextAreaElement;
    await waitFor(() => expect(box.value).toContain('البداية'));

    // 1. She types the first line, and saves.
    fireEvent.change(box, { target: { value: '<p>السطر الأول</p>' } });
    expect(unsavedMark()).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /حفظ كمسودة/ }));
    await waitFor(() => expect(savedHtml).toEqual(['<p>السطر الأول</p>']));

    // 2. The save is still out. She keeps typing.
    fireEvent.change(document.querySelector('textarea')!, { target: { value: '<p>السطر الأول</p><p>السطر الثاني</p>' } });

    // 3. The save lands.
    await act(async () => {
      finishSave!();
      await new Promise((r) => setTimeout(r, 50));
    });
    await screen.findByText(/حُفظت المسودة/);

    // CONTROL: the second line is on the screen and was never sent.
    expect((document.querySelector('textarea') as HTMLTextAreaElement).value).toContain('السطر الثاني');
    expect(savedHtml.join('\n')).not.toContain('السطر الثاني');

    // The proof: the screen still says there is something unsaved.
    expect(unsavedMark(), 'السطر الثاني مش محفوظ، والشاشة بتقول ما في شي غير محفوظ').not.toBeNull();
  });
});
```
