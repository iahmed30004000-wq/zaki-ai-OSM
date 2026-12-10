# a-failed-catalogue-read-is-asked-again.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-017** — The product list behind «طلب سريع جديد» and the lines editor is empty for the whole visit after one failed read — or after the dialog was merely closed before the catalogue answered

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';

/**
 * AUDIT PROOF (frontend) — A CATALOGUE READ THAT FAILED ONCE IS ASKED AGAIN.
 *
 * `useProducts` (src/hooks/useProducts.ts) feeds the product picker of «طلب سريع جديد», «إدخال طلب بالذكاء الاصطناعي», the lines
 * editor of the order window and eight screens. It asks `GET /api/products` once per mounted component:
 *
 *     if (!enabled || asked.current) return;
 *     asked.current = true;
 *     …
 *     .catch(() => undefined)
 *
 * so ONE failed answer (the 15-second client timeout on a slow morning, a dropped connection on a phone) leaves `products = []`
 * for as long as that component stays mounted — and `CreateOrderModal` stays mounted under the orders screen and the desk for the
 * whole visit (`isOpen` only flips `enabled`). Nothing is said, and closing and reopening the dialog does not ask again: the
 * picker is simply empty, which the hook's own note calls «reads as "المنتج مش موجود"».
 *
 * CORRECT: after a failed read, opening the dialog again asks again (or the failure is surfaced with a retry). Fails today.
 */

const { apiJson } = vi.hoisted(() => ({ apiJson: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a), apiFetch: vi.fn() }));

import { useProducts } from '@/hooks/useProducts';

beforeEach(() => {
  vi.clearAllMocks();
  apiJson
    // The first read dies the way `apiFetch` says it: the client's 15 seconds ran out.
    .mockRejectedValueOnce(new Error('انتهت مهلة الطلب. تحقق من الاتصال وحاول مجدداً.'))
    .mockResolvedValue({ products: [{ id: 'p1', name: 'منتج تجريبي', basePrice: 10, offers: [] }] });
});
afterEach(cleanup);

describe('the product list behind «طلب سريع جديد»', () => {
  it('is asked for again when the dialog is opened again after a failed read', async () => {
    // The dialog is mounted with the screen and opened: `enabled` is its `isOpen`.
    const hook = renderHook(({ open }: { open: boolean }) => useProducts({ enabled: open }), { initialProps: { open: true } });
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    expect(apiJson).toHaveBeenCalledTimes(1);
    expect(hook.result.current.products).toEqual([]); // the read failed: an empty picker, and no word about why

    // She closes the dialog and opens it again — the only «retry» a person has without reloading the page.
    hook.rerender({ open: false });
    hook.rerender({ open: true });

    await waitFor(() => expect(apiJson).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(hook.result.current.products).toHaveLength(1));
  });
});

describe('the same list when the dialog is closed before the catalogue has answered', () => {
  it('is there when she opens the dialog again — a GOOD answer is not thrown away for the whole visit', async () => {
    // No failure at all here: the server answers correctly, only a little after she closed the dialog.
    apiJson.mockReset();
    let answer: (v: unknown) => void = () => {};
    apiJson.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    apiJson.mockResolvedValue({ products: [{ id: 'p1', name: 'منتج تجريبي', basePrice: 10, offers: [] }] });

    const hook = renderHook(({ open }: { open: boolean }) => useProducts({ enabled: open }), { initialProps: { open: true } });
    expect(apiJson).toHaveBeenCalledTimes(1);

    // She closes it at once (a wrong press), the answer arrives, and she opens it again.
    hook.rerender({ open: false });
    answer({ products: [{ id: 'p1', name: 'منتج تجريبي', basePrice: 10, offers: [] }] });
    await Promise.resolve();
    hook.rerender({ open: true });

    await waitFor(() => expect(hook.result.current.products).toHaveLength(1));
  });
});
```
