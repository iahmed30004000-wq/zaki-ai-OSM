# a-draft-read-in-one-store-is-never-saved-into-another.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-123** — The chosen store is one cookie for the whole browser: a second tab keeps the old store's name and currency while every read and every write goes to the other store — «احفظ» in the rules editor writes store A's whole draft as store B's rules

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import { docWith, ruleOf } from '@/components/confirmation/rules-editor/simple/state/engine.fixture';

/**
 * AUDIT PROOF (rules) — the editor's draft belongs to the store it was READ from.
 *
 * The store the server writes to is not in the save: it is the signed cookie `salesflow_ctx` (`geo-context.ts › requireContext`), one per BROWSER, not per tab. The editor reads the door once,
 * keeps the whole document as its draft and «احفظ» sends that whole document as a RESTORE with no store in it (`simple/state/door.ts › saveEngine`). So an owner with the editor open on store A
 * who picks store B in a second tab, then comes back and presses «احفظ», writes store A's whole rule set (rules, plans, assignments and the switches the draft carries) as store B's document.
 * The door's own answer names the store (`rulesEngine.storeId`) and `save()` even re-reads the door right before it writes — it only never compares.
 *
 * The door below is a stand-in for `apiJson` with two stores behind one «cookie».
 */

interface StoreState { document: EngineDocument; savedAt: string }
const world: { cookie: 'store-a' | 'store-b'; stores: Record<string, StoreState>; puts: { store: string; document: EngineDocument }[] } = { cookie: 'store-a', stores: {}, puts: [] };

const answer = () => {
  const s = world.stores[world.cookie];
  return { rulesEngine: { storeId: world.cookie, enabled: true, document: s.document, conflicts: [], pending: null, previous: [], savedAt: s.savedAt, unreadable: false, nextWorkStart: '2026-12-11T06:00:00.000Z', wired: [] }, canEdit: true };
};
vi.mock('@/lib/api-client', () => ({
  apiJson: async (_url: string, init?: { method?: string; body?: string }) => {
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(init.body) as { action?: string; change?: { document: EngineDocument } }) : null;
    if (method === 'GET') return answer();
    if (method === 'POST' && body?.action === 'check') return { conflicts: [], warnings: [] };
    if (method === 'PUT' && body?.change) {
      // The server writes to the store of the cookie — it has nothing else to go by.
      world.puts.push({ store: world.cookie, document: body.change.document });
      world.stores[world.cookie] = { document: body.change.document, savedAt: '2026-12-10T12:00:00.000Z' };
      return answer();
    }
    throw new Error('unexpected call');
  },
}));

import { useEngineEditor } from '@/components/confirmation/rules-editor/simple/state/useEngineEditor';

beforeEach(() => {
  world.cookie = 'store-a';
  world.puts = [];
  world.stores = {
    'store-a': { document: docWith('rule-of-store-a'), savedAt: '2026-12-01T08:00:00.000Z' },
    'store-b': { document: docWith('rule-of-store-b'), savedAt: '2026-12-02T08:00:00.000Z' },
  };
});
afterEach(() => cleanup());

describe('rules-04 — the store was changed in another tab while a draft is open', () => {
  it('«احفظ» does not write the draft of store A into store B', async () => {
    const { result } = renderHook(() => useEngineEditor());
    await waitFor(() => expect(result.current.load.status).toBe('ready'));
    expect(result.current.snapshot?.storeId).toBe('store-a');
    act(() => void result.current.apply({ kind: 'SAVE_RULE', rule: ruleOf('new-rule-typed-for-a') }));
    expect(result.current.dirty).toBe(true);

    // The other tab: the owner picks store B. The cookie is the browser's, so this tab's next request is store B's.
    world.cookie = 'store-b';

    let out: { ok: boolean } | undefined;
    await act(async () => {
      out = await result.current.save('NOW');
    });

    // Store B's rules are still store B's: nothing of store A's draft was written there.
    expect(world.puts.filter((p) => p.store === 'store-b')).toEqual([]);
    expect(world.stores['store-b'].document.rules.map((r) => r.id)).toEqual(['rule-of-store-b']);
    // And the person is told the save did not go through, with her draft still in her hands.
    expect(out?.ok).toBe(false);
    expect(result.current.dirty).toBe(true);
  });
});
```
