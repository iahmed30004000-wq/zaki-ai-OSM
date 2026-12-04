// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fakeDoor, freshFake, type FakeState } from '../state/engine.fixture';
import type { EngineEditor } from '../state';

let fake: FakeState;
let tap: EngineEditor;
vi.mock('@/hooks/useCan', () => ({ useCan: () => true }));
vi.mock('@/lib/api-client', () => ({ apiJson: (url: string, init?: { method?: string; body?: string }) => fakeDoor(fake)(url, init) }));
vi.mock('../state', async (original) => {
  const real = await original<typeof import('../state')>();
  return { ...real, useEngineEditor: () => (tap = real.useEngineEditor()) };
});
vi.mock('../../data', async (original) => ({ ...(await original<typeof import('../../data')>()), useEditorOptions: () => ({ state: 'ready', data: { storeId: 's1', fields: [] }, reload: () => undefined }) }));
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
vi.mock('@/components/confirmation/distribution/ModeIndicatorGate', () => ({ ModeIndicatorGate: () => null }));
vi.mock('@/components/confirmation/rules/AgentFlowCard', () => ({ AgentFlowCard: () => null }));
vi.mock('@/components/confirmation/rules/RulesCenter', () => ({ RulesCenter: () => null }));
vi.mock('@/components/confirmation/rules/RuleSummaryBox', () => ({ RuleSummaryBox: () => null }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ done: () => undefined, warn: () => undefined, failed: () => undefined }) }));

import { EngineEditorMount } from '../versions/EngineEditorMount';

beforeEach(() => {
  // These pin the SIMPLE body: a viewer who may edit opens «محترف» by default (RE4f), so the choice is stored.
  window.localStorage.setItem('zaki.rulesEditor.mode', 'simple');
  fake = freshFake();
});
afterEach(cleanup);

describe('the builder in the shell’s builderCard slot', () => {
  it('is drawn in its own region for someone who may edit', async () => {
    const { container } = render(<EngineEditorMount lines={[]} />);
    await waitFor(() => expect(container.querySelector('[data-slot="builderCard"] [data-rule-builder]')).toBeTruthy());
  });

  it('opens the rule the page selects', async () => {
    const { container } = render(<EngineEditorMount lines={[]} selectedRuleId="r1" />);
    await waitFor(() => expect((container.querySelector('[data-rule-builder] input') as HTMLInputElement | null)?.value).toBe('قاعدة r1'));
  });

  it('leaves no region and no builder for a reader without rules_edit', async () => {
    fake = freshFake({ canEdit: false });
    const { container } = render(<EngineEditorMount lines={[]} />);
    await waitFor(() => expect(tap?.load.status).toBe('ready'));
    expect(container.querySelector('[data-slot="builderCard"]')).toBeNull();
    expect(container.querySelector('[data-rule-builder]')).toBeNull();
  });
});

describe('the builder holds no customer, judges nothing and writes only through `apply`', () => {
  const DIR = __dirname;
  const FILES = readdirSync(DIR)
    .filter((n) => /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n))
    .map((n): [string, string] => [n, readFileSync(join(DIR, n), 'utf8')]);
  const code = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

  it('found its own files', () => {
    expect(FILES.length).toBeGreaterThanOrEqual(8);
  });
  it('names no customer field', () => {
    const customer = /\b(?:customer\w*|phone\w*|mobile|address\w*|whatsapp|email)\b|زبون|زبائن|هاتف|رقم الجوال/i;
    expect(FILES.filter(([, src]) => customer.test(code(src))).map(([n]) => n)).toEqual([]);
  });
  it('never fetches, never runs the conflict checker and never saves: the state hook and the guard do', () => {
    for (const [n, src] of FILES) {
      expect(code(src), n).not.toMatch(/\bfetch\s*\(|apiJson|findEngineConflicts\s*\(|\.save\s*\(|REMOVE_RULE|localStorage/);
    }
  });
});
