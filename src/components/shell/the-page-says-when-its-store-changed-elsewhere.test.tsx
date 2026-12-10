// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/**
 * F-08 · A-123 — a tab drawn for store A says so, before anything is pressed, when the browser's store became B in another tab; and once a write was refused for it.
 */

const { apiJson, setPageStore } = vi.hoisted(() => ({ apiJson: vi.fn(), setPageStore: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a), setPageStore: (...a: unknown[]) => setPageStore(...a) }));

import { StoreGuard } from './StoreGuard';
import { STORE_CHANGED_AR, STORE_CHANGED_EVENT } from '@/lib/store-header';

const comeBack = () => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  apiJson.mockReset();
  setPageStore.mockReset();
});
afterEach(() => cleanup());

describe('StoreGuard', () => {
  it('tells apiFetch which store the page was drawn for, and says nothing while the store is the same', async () => {
    apiJson.mockResolvedValue({ selection: { storeId: 'store-a' } });
    render(<StoreGuard storeId="store-a" />);
    expect(setPageStore).toHaveBeenCalledWith('store-a');
    act(comeBack);
    await waitFor(() => expect(apiJson).toHaveBeenCalledWith('/api/context'));
    expect(screen.queryByTestId('store-changed')).toBeNull();
  });

  it('NEGATIVE: a tab coming back after the store changed elsewhere says so, with a reload button', async () => {
    apiJson.mockResolvedValue({ selection: { storeId: 'store-b' } });
    render(<StoreGuard storeId="store-a" />);
    act(comeBack);
    const note = await screen.findByTestId('store-changed');
    expect(note.textContent).toContain(STORE_CHANGED_AR);
    const reload = vi.fn();
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload } });
    fireEvent.click(screen.getByRole('button', { name: 'حمّل الصفحة' }));
    expect(reload).toHaveBeenCalled();
  });

  it('a refused write (the event apiFetch raises) says so at once', async () => {
    render(<StoreGuard storeId="store-a" />);
    expect(screen.queryByTestId('store-changed')).toBeNull();
    act(() => void window.dispatchEvent(new CustomEvent(STORE_CHANGED_EVENT)));
    expect(await screen.findByTestId('store-changed')).toBeTruthy();
  });

  it('a read that failed says nothing (the writes are still refused by the server)', async () => {
    apiJson.mockRejectedValue(new Error('offline'));
    render(<StoreGuard storeId="store-a" />);
    act(comeBack);
    await waitFor(() => expect(apiJson).toHaveBeenCalled());
    expect(screen.queryByTestId('store-changed')).toBeNull();
  });

  it('a page with no store (the pickers) does not look', async () => {
    render(<StoreGuard />);
    act(comeBack);
    expect(apiJson).not.toHaveBeenCalled();
  });
});
