# one-note-is-sent-once.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-014** — «ملاحظات داخلية»: Enter twice writes the note twice

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * orders-08 — «ملاحظات داخلية»: ONE NOTE TYPED, ONE NOTE WRITTEN.
 *
 * `OrderNotes.tsx:154-159` sends on Enter by calling `send()` directly; `send()` (line 80) has no `if (busy) return`, the
 * textarea is not disabled while the request is in flight and the draft stays in the box until the answer comes back
 * (`setDraft('')` is after the `await`). The send BUTTON is disabled while busy — the key is not.
 *
 * Correct behaviour (asserted): Enter pressed twice before the first answer arrives writes the note once.
 */

const { apiJson } = vi.hoisted(() => ({ apiJson: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a), apiFetch: vi.fn() }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ failed: vi.fn(), done: vi.fn(), success: vi.fn() }) }));

import { OrderNotes } from '@/components/orders/OrderNotes';

let release: (() => void) | null = null;

beforeEach(() => {
  vi.clearAllMocks();
  apiJson.mockImplementation((_url: string, init?: { method?: string }) => {
    if (init?.method === 'POST') {
      // The server has not answered yet: this is the moment a second Enter lands.
      return new Promise((resolve) => {
        release = () => resolve({ note: { id: 'n1' } });
      });
    }
    return Promise.resolve({ notes: [] });
  });
});
afterEach(cleanup);

describe('the note box of the order window', () => {
  it('Enter twice (a key held, a double tap) writes ONE note', async () => {
    render(<OrderNotes orderId="o1" />);
    const box = (await screen.findByPlaceholderText('اكتب ملاحظة لمن يكمل هذا الطلب…')) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'الزبون طلب الاتصال بعد الظهر' } });

    fireEvent.keyDown(box, { key: 'Enter' });
    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(apiJson.mock.calls.some((c) => (c[1] as { method?: string } | undefined)?.method === 'POST')).toBe(true));
    release?.();

    const posts = apiJson.mock.calls.filter((c) => (c[1] as { method?: string } | undefined)?.method === 'POST');
    expect(posts.map((c) => `${(c[1] as { method: string }).method} ${String(c[0])}`), 'the same note was posted more than once').toEqual([
      'POST /api/orders/o1/notes',
    ]);
  });
});
```
