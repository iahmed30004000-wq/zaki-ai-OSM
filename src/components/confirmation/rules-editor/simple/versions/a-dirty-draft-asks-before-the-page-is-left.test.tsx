// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import type { EngineEditor } from '../state';

/**
 * F-15b (A-040) — leaving the page with an unsaved engine draft asks first; a clean draft never asks. The mount's own effect, with the editor and its neighbours stood in.
 */
let dirty = false;
vi.mock('../state', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('../state');
  return { ...actual, useEngineEditor: () => ({ dirty, snapshot: null, canEdit: false, history: null, stored: null, notice: null, error: null, load: { status: 'ready' }, draft: null, reload: () => undefined }) as unknown as EngineEditor };
});
vi.mock('../start', () => ({ useStart: () => ({ shows: false }), StartCard: () => null }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ show: () => undefined }) }));
vi.mock('@/components/confirmation/rules-editor/shell/RulesEditorShell', () => ({ RulesEditorShell: () => null }));

import { EngineEditorMount } from './EngineEditorMount';

afterEach(() => cleanup());

const press = (): Event => {
  const e = new Event('beforeunload', { cancelable: true });
  act(() => void window.dispatchEvent(e));
  return e;
};

describe('the editor draft and the way out of the page', () => {
  it('asks before the page is left while the draft is unsaved', () => {
    dirty = true;
    render(<EngineEditorMount lines={[]} />);
    expect(press().defaultPrevented).toBe(true);
  });
  it('does not ask when there is nothing to lose', () => {
    dirty = false;
    render(<EngineEditorMount lines={[]} />);
    expect(press().defaultPrevented).toBe(false);
  });
});
