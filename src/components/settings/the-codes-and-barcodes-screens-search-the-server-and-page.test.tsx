// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/** F-48 / A-067: «الرمز رقم 501 يُعثر عليه بالبحث» — the search is the SERVER's, the header counts the total, «اعرض المزيد» asks the next page. */
const { apiJson } = vi.hoisted(() => ({ apiJson: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson }));
vi.mock('next/navigation', () => ({ usePathname: () => '/settings/authenticity', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/hooks/useCan', () => ({ useCan: () => true }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ done: vi.fn(), failed: vi.fn() }) }));
vi.mock('@/components/ui/Confirm', () => ({ useConfirm: () => vi.fn() }));

import { AuthenticityCodesCard } from './AuthenticityCodesCard';
import { ProductBarcodesScreen } from '@/components/screens/ProductBarcodesScreen';

const code = (n: number) => ({ id: `c${n}`, code: `CODE-${n}`, note: null, productId: n === 501 ? 'p9' : null, productName: n === 501 ? 'منتج بعيد' : null, scanCount: 0, lastScanAt: null, createdAt: '2026-12-01T00:00:00Z' });
let asked: string[];
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('«رموز الأصالة»', () => {
  beforeEach(() => {
    asked = [];
    apiJson.mockImplementation(async (url: string) => {
      asked.push(url);
      if (url.includes('q=CODE-501')) return { codes: [code(501)], total: 1, hasMore: false, stores: [{ id: 's1', name: 'م' }], products: [] };
      if (url.includes('page=2')) return { codes: [code(101), code(102)], total: 102, hasMore: false, stores: [], products: [] };
      return { codes: [code(1), code(2)], total: 102, hasMore: true, stores: [{ id: 's1', name: 'م' }], products: [] };
    });
  });

  it('the header says how many EXIST (102), not how many came; «اعرض المزيد» asks page 2 and appends', async () => {
    render(<AuthenticityCodesCard />);
    await screen.findByText('CODE-1');
    expect(screen.getByText(/الرموز \(102\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /اعرض المزيد/ }));
    await screen.findByText('CODE-102');
    expect(asked.some((u) => u.includes('page=2'))).toBe(true);
    expect(screen.getByText('CODE-1')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /اعرض المزيد/ })).toBeNull();
  });

  it('a code beyond the first pages is found by the search, with its product\'s name (not «منتج محذوف»)', async () => {
    render(<AuthenticityCodesCard />);
    await screen.findByText('CODE-1');
    fireEvent.change(screen.getByLabelText('بحث في الرموز'), { target: { value: 'CODE-501' } });
    fireEvent.click(screen.getByRole('button', { name: 'بحث' }));
    await screen.findByText('CODE-501');
    expect(asked.some((u) => u.includes('q=CODE-501') && u.includes('page=1'))).toBe(true);
    expect(screen.getByText(/منتج بعيد/)).toBeTruthy();
    expect(screen.queryByText(/منتج محذوف/)).toBeNull();
  });
});

describe('«باركود المنتجات»', () => {
  const product = (n: number) => ({ id: `p${n}`, name: `منتج ${n}`, nameEn: null, sku: `S${n}`, image: null, status: 'ACTIVE', store: null });
  beforeEach(() => {
    asked = [];
    apiJson.mockImplementation(async (url: string) => {
      asked.push(url);
      if (url.includes(`q=${encodeURIComponent('الأخير')}`)) return { products: [product(501)], pages: [], total: 1, hasMore: false };
      if (url.includes('page=2')) return { products: [product(101)], pages: [], total: 101, hasMore: false };
      return { products: [product(1)], pages: [], total: 101, hasMore: true };
    });
  });

  it('the search goes to the server (the 501st product is not «ما في منتج»), and «اعرض المزيد» pages', async () => {
    render(<ProductBarcodesScreen />);
    await screen.findByText('منتج 1');
    fireEvent.click(screen.getByRole('button', { name: 'اعرض المزيد' }));
    await screen.findByText('منتج 101');
    expect(asked.some((u) => u.includes('page=2'))).toBe(true);
    fireEvent.change(screen.getByLabelText('بحث عن منتج'), { target: { value: 'الأخير' } });
    fireEvent.click(screen.getByRole('button', { name: 'بحث' }));
    await screen.findByText('منتج 501');
    expect(screen.queryByText('ما في منتج بهالاسم.')).toBeNull();
  });
});
