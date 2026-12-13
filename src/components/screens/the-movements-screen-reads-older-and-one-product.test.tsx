// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { repoFile } from '@/lib/guard-source';

/** F-48 / A-061: «حركات أقدم» sends the cursor of the last line shown and appends; the product page's link opens ONE product's ledger. */
const { apiJson, search } = vi.hoisted(() => ({ apiJson: vi.fn(), search: { value: '' } }));
vi.mock('@/lib/api-client', () => ({ apiJson }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(search.value) }));

import { InventoryMovementsScreen } from './InventoryMovementsScreen';

const m = (id: string, at: string, name = 'كريم') => ({
  id, type: 'SALE', quantity: -1, balanceAfter: 5, reason: null, createdAt: at, product: { id: 'p1', name, sku: null }, batchNumber: null, createdByName: null,
});
let asked: string[];
beforeEach(() => {
  asked = [];
  search.value = '';
  apiJson.mockImplementation(async (url: string) => {
    asked.push(url);
    return url.includes('before=')
      ? { movements: [m('m0', '2026-11-01T09:00:00.000Z', 'قديم')], types: [], hasMore: false }
      : { movements: [m('m2', '2026-11-03T09:00:00.000Z'), m('m1', '2026-11-02T09:00:00.000Z')], types: [], hasMore: true };
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('older movements', () => {
  it('pressing «حركات أقدم» sends before=<last line\'s time>|<its id> and appends the answer under the lines already shown', async () => {
    render(<InventoryMovementsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'حركات أقدم' }));
    await waitFor(() => expect(asked.some((u) => u.includes('before='))).toBe(true));
    const url = asked.find((u) => u.includes('before='))!;
    expect(decodeURIComponent(url)).toContain('before=2026-11-02T09:00:00.000Z|m1');
    await screen.findAllByText('قديم');
    expect(screen.getAllByText('كريم').length).toBeGreaterThan(0); // the newer ones are still there
    expect(screen.queryByRole('button', { name: 'حركات أقدم' })).toBeNull(); // the end
  });

  it('the filters ride with the cursor', async () => {
    render(<InventoryMovementsScreen />);
    fireEvent.change(await screen.findByPlaceholderText(/اسم المنتج/), { target: { value: 'كريم' } });
    fireEvent.click(screen.getByRole('button', { name: 'بحث' }));
    await waitFor(() => expect(asked.some((u) => u.includes('q='))).toBe(true));
    fireEvent.click(await screen.findByRole('button', { name: 'حركات أقدم' }));
    await waitFor(() => expect(asked.some((u) => u.includes('before=') && u.includes('q='))).toBe(true));
  });
});

describe('one product\'s movements', () => {
  it('?product=p1 asks the door for that product only, and says so with a way back', async () => {
    search.value = 'product=p1';
    render(<InventoryMovementsScreen />);
    await screen.findAllByText('كريم');
    expect(asked[0]).toContain('product=p1');
    expect(screen.getByText(/حركات منتج واحد: كريم/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'كل الحركات' }));
    await waitFor(() => expect(asked.some((u) => !u.includes('product='))).toBe(true));
  });

  it('the product page\'s link carries the product', () => {
    expect(repoFile('src/components/products/ProductStock.tsx')).toMatch(/href=\{`\/inventory\/movements\?product=\$\{encodeURIComponent\(productId\)\}`\}/);
  });
});

describe('the question changes while older pages are shown', () => {
  it('«كل الحركات» reads again (the old pages do not stay under the new filter)', async () => {
    search.value = 'product=p1';
    render(<InventoryMovementsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'حركات أقدم' }));
    await screen.findAllByText('قديم');
    const before = asked.length;
    fireEvent.click(screen.getByRole('button', { name: 'كل الحركات' }));
    await waitFor(() => expect(asked.length).toBeGreaterThan(before));
    expect(asked[asked.length - 1]).not.toContain('product=');
    expect(asked[asked.length - 1]).not.toContain('before=');
    await waitFor(() => expect(screen.queryAllByText('قديم')).toHaveLength(0));
  });
});
