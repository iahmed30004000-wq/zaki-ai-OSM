// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-12 · A-062 (the owner's D-08, option أ) — «تشغيلات الإنتاج» DRAWS NO COST IT WAS NOT SENT.
 *
 * `GET /api/production` now answers `seesCost: false` and no cost field to whoever lacks «عرض التكلفة والهامش». The screen
 * graded every batch by its cost, so an absent cost would have read as «بلا كلفة» on every row and a red headline about
 * money the reader cannot check. Without `seesCost`: no «الكلفة الكلية» / «كلفة الوحدة» column, no «عدّل الكلفة», and
 * the grade column says «—» with why — the «cost not shown» state. With it (or with an answer that does not name it):
 * the screen it always was.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { phone } = vi.hoisted(() => ({ phone: { value: false } }));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/manufacturing',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('@/context/AppContext', () => ({ useApp: () => ({ t: { cancel: 'إلغاء' }, locale: 'ar', currentUser: null }) }));
vi.mock('@/hooks/useIsPhone', () => ({ useIsPhone: () => phone.value }));
vi.mock('@/hooks/useMayOpen', () => ({ useMayOpen: () => () => true }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ failed: vi.fn(), done: vi.fn() }) }));
vi.mock('@/components/ui/ProductPicker', () => ({ ProductPicker: () => <div data-picker /> }));
vi.mock('@/components/production/BatchCostDialog', () => ({ BatchCostDialog: () => <div data-testid="costing" /> }));

import { ManufacturingScreen } from './ManufacturingScreen';
import { COST_HIDDEN_WHY } from '@/lib/batch-grade';

vi.setConfig({ testTimeout: 15000 });

const PRODUCT = { id: 'prod-1', name: 'كريم', sku: 'KR-1', sourceType: 'MANUFACTURED', basePrice: 10 };
/** A run as the door sends it to somebody without «عرض التكلفة والهامش»: quantities and dates, no cost field at all. */
const bare = (over: Record<string, unknown> = {}) => ({
  id: 'b1', batchNumber: 'RUN-1', productId: 'prod-1', product: PRODUCT,
  quantityProduced: 100, quantitySold: 40, quantityRemaining: 60,
  productionDate: '2026-10-01T00:00:00.000Z', openingCountId: null,
  ...over,
});
const costed = (over: Record<string, unknown> = {}) =>
  bare({ manufacturingCost: 200, packagingCost: 50, rawMaterialCost: 100, otherCosts: 0, costPerUnit: 3.5, totalProductionCost: 350, costLines: [], ...over });

const draw = async (answer: Record<string, unknown>) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (String(url).startsWith('/api/products')) return { ok: true, json: async () => ({ products: [PRODUCT] }) } as any;
      return { ok: true, json: async () => ({ currency: 'JOD', ...answer }) } as any;
    })
  );
  render(<ManufacturingScreen />);
  await waitFor(() => expect(document.querySelector('li')).not.toBeNull(), { timeout: 8000 });
};
const text = () => document.body.textContent ?? '';
/** A label drawn on its own (a column head, a card's label) — the page's description also says «تكلفة الوحدة» in a sentence. */
const label = (words: string) => [...document.querySelectorAll('*')].some((e) => e.children.length === 0 && e.textContent?.trim() === words);

beforeEach(() => {
  vi.clearAllMocks();
  phone.value = false;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('without «عرض التكلفة والهامش» (seesCost: false)', () => {
  it.each([[false], [true]])('phone=%s: no cost column, no «عدّل الكلفة», no «بلا كلفة» — the grade is «—» and says why', async (onPhone) => {
    phone.value = onPhone;
    await draw({ seesCost: false, batches: [bare(), bare({ id: 'b2', batchNumber: 'OPEN-1', openingCountId: 'oc1' })] });
    expect(text()).not.toContain('الكلفة الكلية');
    expect(label('كلفة الوحدة')).toBe(false);
    expect(text()).not.toContain('عدّل الكلفة');
    expect(text()).not.toContain('بلا كلفة');
    expect(text()).not.toContain('undefined');
    expect(text()).not.toContain('NaN');
    expect(text()).toContain(COST_HIDDEN_WHY);
    // The rows are still there, with what she may see — and which door each came through.
    expect(text()).toContain('RUN-1');
    expect(text()).toContain('60 قطعة');
    expect(text()).toContain('رصيد افتتاحي');
  });

  it('the read over the list raises no alarm about a cost it cannot see', async () => {
    await draw({ seesCost: false, batches: [bare(), bare({ id: 'b2', batchNumber: 'RUN-2' })] });
    expect(text()).not.toMatch(/بلا درجة/);
    expect(text()).not.toMatch(/لا تكفي بياناتها/);
    expect(text()).not.toMatch(/تخالف بنودها/);
  });
});

describe('with «عرض التكلفة والهامش» — the screen it always was', () => {
  it.each([[{ seesCost: true }], [{}]])('answer %o: the cost columns and «عدّل الكلفة» are drawn', async (flag) => {
    await draw({ ...flag, batches: [costed()] });
    expect(text()).toContain('الكلفة الكلية');
    expect(label('كلفة الوحدة')).toBe(true);
    expect(text()).toContain('عدّل الكلفة');
    expect(text()).not.toContain(COST_HIDDEN_WHY);
  });
});
