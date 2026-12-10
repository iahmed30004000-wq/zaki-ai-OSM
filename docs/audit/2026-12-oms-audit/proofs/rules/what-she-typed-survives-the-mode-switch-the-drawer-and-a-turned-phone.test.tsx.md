# what-she-typed-survives-the-mode-switch-the-drawer-and-a-turned-phone.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-040** — typing below the engine draft is lost on «بسيط ⇄ محترف», on closing the drawer, on a turned phone, on leaving

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

/**
 * AUDIT PROOF (rules) — what she typed and has not saved must still be there after a press that is not «تراجع».
 *
 * The page holds three kinds of unsaved work BELOW the editor's own draft:
 *   · the old centre's draft (`RulesCenter` → `useCenter`: `useState` of the whole settings draft, with its own save bar) — hosted by the shell as «قواعد المتجر» / «إعدادات المتجر العامة»;
 *   · the rule being built (`RuleBuilderCard`: `useReducer` of the form) — the shell's `builderCard` slot;
 *   · the forms of the regions («قواعد المكرر», «ابدأ بسرعة» with its fetched suggestions …).
 * PH1 says it in words: «a closed one only `hidden` (still mounted, so nothing typed is lost)». The shell keeps that promise between two regions of a phone, and breaks it in three other
 * presses, because each of them changes WHERE the same cards are drawn, so React unmounts them and their state is gone — with no word to the person:
 *   1. «بسيط ⇄ محترف» (the builder card is not drawn in «محترف»; the store's cards move into a closed drawer);
 *   2. closing «إعدادات المتجر العامة» (`{open && …}`: closed, the cards are not mounted);
 *   3. a phone turned on its side (390 → 844 px: `useIsPhone` flips, `PhoneRegions` is replaced by the desk's layout).
 *
 * The real `RulesEditorShell`, `PhoneRegions` and `StoreSettingsDrawer`; the hosted cards are stand-ins that hold what was typed in `useState`, exactly as the real ones do.
 */

vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/hooks/useCan', () => ({ useCan: () => true }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
vi.mock('@/components/confirmation/distribution/ModeIndicatorGate', () => ({ ModeIndicatorGate: () => null }));
vi.mock('@/components/confirmation/rules/AgentFlowCard', () => ({ AgentFlowCard: () => null }));
vi.mock('@/components/confirmation/rules/RulesCenter', async () => {
  const R = await import('react');
  // Stands for `useCenter()`'s draft: typed, unsaved, kept in the component's own state.
  const RulesCenter = () => {
    const [v, setV] = R.useState('');
    return R.createElement('input', { 'aria-label': 'مسودة إعدادات المتجر', value: v, onChange: (e: { target: { value: string } }) => setV(e.target.value) });
  };
  return { RulesCenter };
});

import { RulesEditorShell } from '@/components/confirmation/rules-editor/shell/RulesEditorShell';
import { StoreSettingsDrawer, STORE_SETTINGS_AR } from '@/components/confirmation/rules-editor/shell/StoreSettingsDrawer';
import { EDITOR_MODE_STORAGE_KEY } from '@/components/confirmation/rules-editor/shell/mode';

/** A card that holds what was typed in its own state — the builder's form, a duplicates rule being written. */
function Typed({ label }: { label: string }) {
  const [v, setV] = React.useState('');
  return <input aria-label={label} value={v} onChange={(e) => setV(e.target.value)} />;
}
const type = (label: string, text: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
const valueOf = (label: string) => (screen.queryByLabelText(label) as HTMLInputElement | null)?.value ?? null;

const media = { phone: false, listeners: new Set<() => void>() };
const installMatchMedia = () => {
  window.matchMedia = ((query: string) => ({
    get matches() {
      return media.phone;
    },
    media: query,
    addEventListener: (_: string, fn: () => void) => media.listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => media.listeners.delete(fn),
  })) as unknown as typeof window.matchMedia;
};
const turn = (phone: boolean) =>
  act(() => {
    media.phone = phone;
    for (const fn of [...media.listeners]) fn();
  });

beforeEach(() => {
  window.localStorage.clear();
  media.phone = false;
  media.listeners.clear();
});
afterEach(() => {
  cleanup();
  // @ts-expect-error — jsdom has no matchMedia of its own.
  delete window.matchMedia;
});

const slots = () => ({ builderCard: <Typed label="اسم القاعدة" />, duplicates: <Typed label="قاعدة مكرر جديدة" /> });

describe('rules-06 — unsaved typing under the editor survives a press that is not «تراجع»', () => {
  it('«بسيط ⇄ محترف» and back: the rule being built and the store settings she typed are still there', () => {
    window.localStorage.setItem(EDITOR_MODE_STORAGE_KEY, 'simple');
    render(<RulesEditorShell lines={['سطر']} slots={slots()} proWired pro={<div data-pro-canvas />} canEdit />);
    type('اسم القاعدة', 'عروض المسا');
    type('مسودة إعدادات المتجر', '40');
    fireEvent.click(screen.getByRole('radio', { name: 'محترف' }));
    fireEvent.click(screen.getByRole('radio', { name: 'بسيط' }));
    expect({ builder: valueOf('اسم القاعدة'), center: valueOf('مسودة إعدادات المتجر') }).toEqual({ builder: 'عروض المسا', center: '40' });
  });

  it('«إعدادات المتجر العامة» closed and opened again: what she typed in it is still there', () => {
    render(
      <StoreSettingsDrawer>
        <Typed label="مسودة إعدادات المتجر" />
      </StoreSettingsDrawer>,
    );
    const head = screen.getByRole('button', { name: STORE_SETTINGS_AR });
    fireEvent.click(head); // open
    type('مسودة إعدادات المتجر', '40');
    fireEvent.click(head); // close
    fireEvent.click(head); // open again
    expect(valueOf('مسودة إعدادات المتجر')).toBe('40');
  });

  it('a phone turned on its side (portrait → landscape): the open forms keep what she typed', () => {
    installMatchMedia();
    media.phone = true;
    window.localStorage.setItem(EDITOR_MODE_STORAGE_KEY, 'simple');
    render(<RulesEditorShell lines={['سطر']} slots={slots()} canEdit />);
    type('قاعدة مكرر جديدة', 'نفس المنتج بخيارين');
    type('مسودة إعدادات المتجر', '40');
    turn(false); // 390 px → 844 px
    expect({ duplicates: valueOf('قاعدة مكرر جديدة'), center: valueOf('مسودة إعدادات المتجر') }).toEqual({ duplicates: 'نفس المنتج بخيارين', center: '40' });
  });
});
```
