# unsaved-store-edits-survive-returning-to-the-tab.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-112** — Coming back to the tab — or saving a neighbouring card — wipes everything typed and not saved: «الذكاء الاصطناعي والنصوص» and the store's design screens

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * AUDIT PROOF (storefront) — WHAT THE SELLER HAS NOT SAVED YET IS STILL THERE WHEN SHE COMES BACK TO THE TAB.
 *
 * «القالب والألوان» and «الصفحة الرئيسية» are editors: nothing is written until «احفظ المسوّدة» / «حفظ» is pressed.
 * Both call `useLiveRefresh(load)`, and `load()` puts the SERVER's copy over the editor (`history.reset(...)`,
 * `setSaved(...)`). `useLiveRefresh` runs `load` again on every `focus` / `visibilitychange` / `online` — so looking
 * at another tab, another window, or the operating system's own file picker, and coming back, throws away every
 * unsaved change without a word.
 *
 * Asserts the CORRECT behaviour (the unsaved edit survives the return), so it fails today.
 * Real screens; only the network and the heavy previews are stubbed.
 */

const { apiJson } = vi.hoisted(() => ({ apiJson: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a) }));
vi.mock('@/components/store/SkinGallery', () => ({ SkinGallery: () => null }));
vi.mock('@/components/store/LayoutPanel', () => ({ LayoutPanel: () => null }));
vi.mock('@/components/store/ContrastNotes', () => ({ ContrastNotes: () => null }));
vi.mock('@/components/ui/TemplateGallery', () => ({ TemplateGallery: () => null }));
vi.mock('@/components/landing-editor/StoreThemePreview', () => ({ StoreThemePreview: () => null }));
vi.mock('@/lib/store-image-upload', () => ({ uploadStoreImages: vi.fn() }));
vi.mock('@/components/ui/Confirm', () => ({ useConfirm: () => async () => true }));
// The builder is stood in for by one button that edits and one number that says what the canvas holds.
vi.mock('@/components/landing-editor/BlockBuilder', () => ({
  BlockBuilder: (props: { sections: unknown[]; onSections: (s: unknown[]) => void }) => (
    <div>
      <span data-testid="blocks">{props.sections.length}</span>
      <button type="button" onClick={() => props.onSections([...props.sections, { id: 'new', type: 'text', enabled: true }])}>
        أضف بلوك
      </button>
    </div>
  ),
}));

import { StoreThemeScreen } from '@/components/screens/StoreThemeScreen';
import { StoreDesignScreen } from '@/components/screens/StoreDesignScreen';
import { DEFAULT_STORE_THEME } from '@/lib/store-theme';

/** How many times each address was READ (a GET) — the proof that the return really went back to the server. */
let reads: Record<string, number> = {};

function serve() {
  reads = {};
  apiJson.mockImplementation(async (path: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method === 'GET') reads[path] = (reads[path] ?? 0) + 1;
    if (path === '/api/store/theme' && method === 'GET') {
      return {
        store: { id: 's1', name: 'متجر تجريبي', type: 'MULTI_PRODUCT', logo: null, favicon: null, cartBarApplies: true },
        theme: DEFAULT_STORE_THEME,
        hasUnpublished: false,
        canRevert: false,
      };
    }
    if (path === '/api/store/templates') return { skins: [], installed: null, sample: [], storeName: 'متجر تجريبي' };
    if (path === '/api/store/design' && method === 'GET') {
      return {
        store: {
          id: 's1', name: 'متجر تجريبي', slug: 'demo', type: 'MULTI_PRODUCT', logo: null, supportPhone: null,
          storefrontEnabled: true, singleProduct: false, landingPageId: null, currency: 'JOD',
        },
        theme: DEFAULT_STORE_THEME,
        draft: [],
        live: [],
        publishedAt: null,
        hasUnpublished: false,
      };
    }
    throw new Error(`unexpected ${method} ${path}`);
  });
}

/** The clock, moved forward: `useLiveRefresh` ignores a return that comes within 3 seconds of the last read. */
let shift = 0;
const realNow = Date.now.bind(Date);

beforeEach(() => {
  shift = 0;
  vi.spyOn(Date, 'now').mockImplementation(() => realNow() + shift);
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

/** She looks at another window (or picks a file) for a minute, and comes back. */
async function comeBackToTheTab() {
  shift += 60_000;
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
  });
  // Long enough for a re-read to finish and repaint, if one was made.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 150));
  });
}

const altPhoneShown = () => screen.getByLabelText('«هاتف بديل» يظهر بالنموذج') as HTMLInputElement;

describe('«القالب والألوان» — an unsaved change', () => {
  it('CONTROL (passes today): returning to the tab really does read the server again', async () => {
    serve();
    render(<StoreThemeScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'الدفع' }));
    await screen.findByText(/اسحب الحقل لترتيبه/);
    expect(reads['/api/store/theme']).toBe(1);
    await comeBackToTheTab();
    await waitFor(() => expect(reads['/api/store/theme']).toBe(2));
  });

  it('is still on the screen after she looks at another window and comes back', async () => {
    serve();
    render(<StoreThemeScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'الدفع' }));
    await screen.findByText(/اسحب الحقل لترتيبه/);

    // The edit: «هاتف بديل» is taken off the order form. Nothing is saved yet.
    expect(altPhoneShown().checked).toBe(true);
    fireEvent.click(altPhoneShown());
    expect(altPhoneShown().checked).toBe(false);
    expect((screen.getByRole('button', { name: /احفظ المسوّدة/ }) as HTMLButtonElement).disabled).toBe(false);

    await comeBackToTheTab();

    await screen.findByText(/اسحب الحقل لترتيبه/);
    expect(altPhoneShown().checked, 'التعديل غير المحفوظ انمسح لما رجعت للتبويب').toBe(false);
    expect(
      (screen.getByRole('button', { name: /احفظ المسوّدة/ }) as HTMLButtonElement).disabled,
      'زر «احفظ المسوّدة» انطفأ: الشاشة نسيت إنو في شي ما انحفظ'
    ).toBe(false);
  });
});

describe('«الصفحة الرئيسية» — an unsaved block', () => {
  it('is still on the canvas after she looks at another window and comes back', async () => {
    serve();
    render(<StoreDesignScreen />);
    const add = await screen.findByRole('button', { name: 'أضف بلوك' });
    expect(screen.getByTestId('blocks').textContent).toBe('0');
    fireEvent.click(add);
    fireEvent.click(screen.getByRole('button', { name: 'أضف بلوك' }));
    expect(screen.getByTestId('blocks').textContent).toBe('2');

    await comeBackToTheTab();

    await screen.findByRole('button', { name: 'أضف بلوك' });
    expect(screen.getByTestId('blocks').textContent, 'البلوكات غير المحفوظة انمسحت لما رجعت للتبويب').toBe('2');
  });
});
```
