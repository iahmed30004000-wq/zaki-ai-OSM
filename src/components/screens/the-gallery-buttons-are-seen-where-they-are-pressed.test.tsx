// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE PRODUCT GALLERY: NO BUTTON WORKS WHILE IT CANNOT BE SEEN, AND EVERY PRESS SAYS HOW IT WENT (A-065, audit F-49).
 *
 * «تعيين كرئيسية · تحريك · حذف» sat in a see-through layer over each thumbnail, shown on hover only. A finger has no hover:
 * a touch meant to enlarge the second picture pressed «تعيين كرئيسية» unseen, and the picture the shop and the landing pages
 * show changed. And none of the three read the answer: a refusal showed nothing.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { fetchMock, failed } = vi.hoisted(() => ({ fetchMock: vi.fn(), failed: vi.fn() }));

vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'p-1' }) }));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({ currentUser: { id: 'u1', role: 'COMPANY_ADMIN', permissions: ['products.view', 'products.edit', 'products.upload_images'] }, locale: 'ar', t: {} }),
}));
vi.mock('@/components/ui/Confirm', () => ({ useConfirm: () => async () => true, useTell: () => vi.fn() }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ done: vi.fn(), warn: vi.fn(), failed }) }));
vi.mock('@/components/products/ProductHeadline', () => ({ ProductHeadline: () => null }));
vi.mock('@/components/products/ProductStock', () => ({ ProductStock: () => null }));
vi.mock('@/components/products/ProductAttributes', () => ({ ProductAttributes: () => null }));
vi.mock('@/components/products/ProductOffers', () => ({ ProductOffers: () => null }));
vi.mock('@/components/products/ProductPerformance', () => ({ ProductPerformance: () => null }));
vi.mock('@/components/products/ProductRecentOrders', () => ({ ProductRecentOrders: () => null }));
vi.mock('@/components/products/ProductEditDialog', () => ({ ProductEditDialog: () => null }));

import { ProductDetailScreen } from './ProductDetailScreen';

const image = (n: number) => ({ id: `img${n}`, url: `/uploads/${n}.jpg`, isPrimary: n === 1, altText: null });
const product = { id: 'p-1', name: 'طاقية إنبات الشعر', sku: 'LEG-23', status: 'ACTIVE', sourceType: 'PURCHASED', description: '', basePrice: 25, images: [image(1), image(2), image(3)], batches: [] };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const productReads = () => fetchMock.mock.calls.filter(([u, init]) => u === '/api/products/p-1' && !(init as RequestInit | undefined)?.method).length;

/** A phone: the width query answers yes (and a screen with no hover is asked the same way). */
function asTouch(query: '(max-width: 767.98px)' | '(hover: none)') {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === query, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
  window.matchMedia = globalThis.matchMedia;
}

let write: () => Promise<Response>;
beforeEach(() => {
  vi.clearAllMocks();
  write = async () => json({ ok: true });
  fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => (init?.method ? write() : json({ product, currencyCode: 'JOD' })));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  // @ts-expect-error — jsdom has no matchMedia of its own; the test's stand-in is taken away again.
  delete window.matchMedia;
});

const draw = async () => {
  render(<ProductDetailScreen />);
  await screen.findByText('طاقية إنبات الشعر');
};

describe('no button works while it cannot be seen', () => {
  it('on a desk the layer over the thumbnail is `invisible` (not drawn, takes no press) until the pointer or the keyboard is on it', async () => {
    await draw();
    const layer = screen.getAllByRole('button', { name: 'تعيين كرئيسية' })[1].parentElement!;
    const thumb = layer.parentElement!;
    const hidden = () => layer.className.split(/\s+/).includes('invisible');
    expect(hidden(), 'الطبقة الشفافة بتلتقط اللمسة').toBe(true);
    // The pointer over the thumbnail shows it; leaving hides it again.
    fireEvent.mouseEnter(thumb);
    expect(hidden()).toBe(false);
    fireEvent.mouseLeave(thumb);
    expect(hidden()).toBe(true);
    // The keyboard: focus on the thumbnail's zoom button shows its buttons, so Tab reaches them; focus leaving the thumbnail hides them.
    const zoom = screen.getByRole('button', { name: 'كبّر الصورة 2' });
    act(() => zoom.focus());
    expect(hidden()).toBe(false);
    act(() => (screen.getAllByRole('button', { name: 'حذف' })[1] as HTMLButtonElement).focus());
    expect(hidden(), 'التركيز لسا جوّا المصغّرة والأزرار اختفت').toBe(false);
    act(() => (document.activeElement as HTMLElement).blur());
    expect(hidden()).toBe(true);
    // …and the other thumbnails stay hidden throughout.
    expect(screen.getAllByRole('button', { name: 'تعيين كرئيسية' })[0].parentElement!.className).toContain('invisible');
  });

  it.each([['a phone', '(max-width: 767.98px)'], ['a touch screen as wide as a desk', '(hover: none)']] as const)(
    'on %s the buttons are drawn in sight beside the thumbnail, never over it',
    async (_name, query) => {
      asTouch(query);
      await draw();
      const zoom = screen.getByRole('button', { name: 'كبّر الصورة 2' });
      const star = screen.getAllByRole('button', { name: 'تعيين كرئيسية' })[1];
      // Not inside a see-through layer…
      for (let el: HTMLElement | null = star; el && el !== document.body; el = el.parentElement) {
        expect(el.className, 'زر مخفي فوق الصورة على اللمس').not.toMatch(/\bopacity-0\b|\babsolute\b/);
      }
      // …and the thumbnail is not under it: they sit side by side in one row.
      const row = zoom.closest('.flex')!;
      expect(row.contains(star)).toBe(true);
      expect(zoom.contains(star)).toBe(false);
      // Each picture keeps its four presses (the middle one can move both ways).
      expect(screen.getAllByRole('button', { name: 'حذف' })).toHaveLength(3);
    }
  );
});

describe('every press says how it went, and the gallery is what the server holds', () => {
  it('a refused «تعيين كرئيسية» is said in the server’s words, and the product is read again', async () => {
    await draw();
    const before = productReads();
    write = async () => json({ error: 'Forbidden', errorAr: 'ما عندك صلاحية رفع صور المنتجات' }, 403);
    fireEvent.click(screen.getAllByRole('button', { name: 'تعيين كرئيسية' })[1]);
    await waitFor(() => expect(failed).toHaveBeenCalledWith('ما عندك صلاحية رفع صور المنتجات'));
    await waitFor(() => expect(productReads()).toBe(before + 1));
  });

  it('a refused move and a refused delete are said too (the route’s Arabic `error`)', async () => {
    await draw();
    write = async () => json({ error: 'ترتيب غير صالح' }, 400);
    fireEvent.click(screen.getAllByRole('button', { name: 'تحريك يمين' })[0]);
    await waitFor(() => expect(failed).toHaveBeenCalledWith('ترتيب غير صالح'));
    write = async () => json({ error: 'الصورة غير موجودة' }, 404);
    fireEvent.click(screen.getAllByRole('button', { name: 'حذف' })[2]);
    await waitFor(() => expect(failed).toHaveBeenCalledWith('الصورة غير موجودة'));
  });

  it('a press that never reached the server says so', async () => {
    await draw();
    write = async () => {
      throw new TypeError('Failed to fetch');
    };
    fireEvent.click(screen.getAllByRole('button', { name: 'حذف' })[0]);
    await waitFor(() => expect(failed).toHaveBeenCalledWith('تعذّر حذف الصورة', 'تحقق من الاتصال وحاول مجدداً.'));
  });

  it('NEGATIVE: a press the server took says nothing — the gallery redraws', async () => {
    await draw();
    const before = productReads();
    fireEvent.click(screen.getAllByRole('button', { name: 'تعيين كرئيسية' })[1]);
    await waitFor(() => expect(productReads()).toBe(before + 1));
    expect(failed).not.toHaveBeenCalled();
  });
});
