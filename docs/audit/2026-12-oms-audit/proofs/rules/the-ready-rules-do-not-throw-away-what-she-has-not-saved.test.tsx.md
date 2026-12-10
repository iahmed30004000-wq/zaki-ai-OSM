# the-ready-rules-do-not-throw-away-what-she-has-not-saved.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-035** — «حمّل القواعد الافتراضية» throws away the unsaved draft without a word

```tsx
// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import { docWith, ruleOf } from '@/components/confirmation/rules-editor/simple/state/engine.fixture';

/**
 * AUDIT PROOF (rules-07) — «حمّل القواعد الافتراضية» with an unsaved draft on screen.
 *
 * The defaults door looks at what is STORED: a store that saved nothing is offered the ready rules (`canInstall`). What the supervisor has typed and not yet saved is not stored, so the offer
 * is still drawn. The install writes the ready rules as a new version, then the card calls `editor.reload()` (`StartCard.tsx › useStart` → `useStart.ts › useDefaults.confirm` → `after()`),
 * and a reload replaces the draft's history with what the server answers (`useEngineEditor.ts › take` → `freshHistory`). Her unsaved rules are gone, the undo steps with them, and the sentence
 * she confirmed («بينكتبوا N قاعدة جاهزة كنسخة جديدة… ما بيشغّلوا المحرك وما بيغيّروا شي بالسحب») says nothing about it. The other presses that act on what is stored refuse while the draft is
 * dirty («رجّع هالنسخة», «إلغاء التعديل المعلّق»: `DIRTY_FIRST_AR`; the one-off's buttons: `ONE_OFF_DIRTY_AR`) — this one does not.
 *
 * The real `useEngineEditor`, `useStart` and `StartCard`; the two doors are stand-ins over one in-memory store.
 */
vi.mock('@/hooks/useCan', () => ({ useCan: () => true }));

const world: { document: EngineDocument; savedAt: string | null; installs: number } = { document: docWith(), savedAt: null, installs: 0 };
const READY = 'default-a';
const answer = () => ({ rulesEngine: { storeId: 'store-a', enabled: false, document: world.document, conflicts: [], pending: null, previous: [], savedAt: world.savedAt, unreadable: false, nextWorkStart: '2026-12-11T06:00:00.000Z', wired: [] }, canEdit: true });
vi.mock('@/lib/api-client', () => ({
  apiJson: async (_url: string, init?: { method?: string; body?: string }) => {
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(init.body) as { action?: string }) : null;
    if (method === 'GET') return answer();
    if (method === 'POST' && body?.action === 'check') return { conflicts: [], warnings: [] };
    throw new Error('unexpected call');
  },
}));

import { useEngineEditor } from '@/components/confirmation/rules-editor/simple/state/useEngineEditor';
import { StartCard, useStart } from '@/components/confirmation/rules-editor/simple/start/StartCard';

const DEFAULTS_URL = '/api/settings/confirmation-center/rules-engine/defaults';
const reply = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }));
const nothingStored = () => world.document.rules.length === 0 && world.document.plans.length === 0 && world.document.assignments.length === 0;

beforeEach(() => {
  world.document = docWith();
  world.savedAt = null;
  world.installs = 0;
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (url !== DEFAULTS_URL) return Promise.resolve(new Response('{}', { status: 404 }));
    // The door reads what is STORED (`installDefaults`: «only for a store that has written nothing»).
    if (method === 'GET') return reply({ defaults: { rules: [{ id: READY, nameAr: 'المكرر: الأفضل بيبقى' }], prefix: 'default-' }, canInstall: nothingStored(), isDefault: false, unreadable: false, canEdit: true });
    if (!nothingStored()) return reply({ installed: false, reason: 'HAS_RULES', errorAr: 'المتجر عنده قواعد' });
    world.installs += 1;
    world.document = docWith(READY);
    world.savedAt = '2026-12-10T12:00:00.000Z';
    return reply({ installed: true, rules: 1, enabled: false, isDefault: true });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Page() {
  const editor = useEngineEditor();
  const start = useStart(editor);
  return (
    <div>
      <button data-type-a-rule onClick={() => void editor.apply({ kind: 'SAVE_RULE', rule: ruleOf('her-own-rule') })} />
      <output data-draft>{(editor.draft?.rules ?? []).map((r) => r.id).join(',')}</output>
      <output data-dirty>{String(editor.dirty)}</output>
      <output data-undo>{String(editor.canUndo)}</output>
      <output data-load>{editor.load.status}</output>
      {start.shows && <StartCard editor={editor} start={start} />}
    </div>
  );
}

describe('rules-07 — the ready rules are installed while she has an unsaved draft', () => {
  it('the rule she built and did not save yet is still in her hands after «أكّد التحميل»', async () => {
    const { container } = render(<Page />);
    const text = (sel: string) => container.querySelector(sel)?.textContent ?? '';
    await waitFor(() => expect(text('[data-load]')).toBe('ready'));
    await waitFor(() => expect(container.querySelector('[data-install-press]')).not.toBeNull());

    // She builds her first rule: it is in the draft, not saved.
    fireEvent.click(container.querySelector('[data-type-a-rule]')!);
    expect(text('[data-draft]')).toBe('her-own-rule');
    expect(text('[data-dirty]')).toBe('true');
    // The offer is still on screen (the door only knows what is stored), and what it asks says nothing of her draft.
    fireEvent.click(container.querySelector('[data-install-press]')!);
    const asked = container.querySelector('[data-install-ask]')?.textContent ?? '';
    expect(asked).toContain('كنسخة جديدة');

    await act(async () => {
      fireEvent.click(container.querySelector('[data-install-confirm]')!);
    });
    await waitFor(() => expect(text('[data-load]')).toBe('ready'));
    await act(async () => undefined);

    // Whatever the screen does with the press (refuse it while the draft is dirty, like «رجّع هالنسخة», or install and keep her draft), her unsaved rule must not vanish without a word.
    expect({ installs: world.installs, draft: text('[data-draft]'), canUndo: text('[data-undo]') }).toEqual(
      world.installs === 0 ? { installs: 0, draft: 'her-own-rule', canUndo: 'true' } : { installs: 1, draft: expect.stringContaining('her-own-rule'), canUndo: 'true' },
    );
  });
});
```
