// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * FIX-E C08 — in the editor, a viewer without the key a reused card's door asks for meets ONE sentence naming the key, and the card fires no request. The shell asks `useCan`
 * (never the server's 403); the centre draws what it is given; with nothing given (the old page) every card is as it was.
 */
const h = vi.hoisted(() => ({ keys: [] as string[], gates: undefined as unknown }));

vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
vi.mock('@/hooks/useCan', () => ({ useCan: (k: string) => h.keys.includes(k) }));
vi.mock('@/components/confirmation/distribution/ModeIndicatorGate', () => ({ ModeIndicatorGate: () => null }));
vi.mock('@/components/confirmation/rules/AgentFlowCard', () => ({ AgentFlowCard: () => null }));
vi.mock('@/components/confirmation/rules/RuleSummaryBox', () => ({ RuleSummaryBox: () => null }));
vi.mock('@/components/confirmation/rules/RulesCenter', () => ({ RulesCenter: (p: { cardGates?: unknown }) => { h.gates = p.cardGates; return null; } }));

import { RulesEditorShell } from './RulesEditorShell';
import { needsKey } from './needs-key';

afterEach(cleanup);
beforeEach(() => {
  h.gates = undefined;
  window.localStorage.clear();
});

const text = (n: React.ReactNode) => {
  const { container } = render(<>{n}</>);
  const out = container.textContent;
  cleanup();
  return out;
};

describe('the shell asks useCan', () => {
  it('a supervisor without users.view / settings.view: one gate per card, each naming its key', () => {
    h.keys = ['confirmation.rules_view'];
    render(<RulesEditorShell lines={[]} />);
    const g = h.gates as { people: React.ReactNode; roles: React.ReactNode; winback: React.ReactNode };
    expect(text(g.people)).toContain('بدها صلاحية «عرض المستخدمين»');
    expect(text(g.roles)).toContain('بدها صلاحية «عرض المستخدمين»');
    expect(text(g.winback)).toContain('بدها صلاحية «عرض الإعدادات»');
  });

  it('a viewer with the keys: no gate at all', () => {
    h.keys = ['users.view', 'settings.view'];
    render(<RulesEditorShell lines={[]} />);
    expect(h.gates).toEqual({ people: undefined, roles: undefined, winback: undefined });
  });
});

describe('privacy source guard', () => {
  it('the sentence file names no customer field and calls no model or door', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/confirmation/rules-editor/shell/needs-key.tsx'), 'utf8');
    expect(src).not.toMatch(/phone|address|customer|fetch\(|apiJson|aiChat|openai/i);
    expect(needsKey('«س»', 'تشوفي', 'x')).toBeTruthy();
  });
});
