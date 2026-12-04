// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
// The hosted components are markers here: their own tests pin what each says. THIS file pins that the shell hosts them, once each, and that the checklist's labels are still in them.
vi.mock('@/components/confirmation/distribution/ModeIndicatorGate', () => ({ ModeIndicatorGate: () => <span data-hosted="mode-indicator" /> }));
vi.mock('@/components/confirmation/rules/AgentFlowCard', () => ({ AgentFlowCard: () => <section data-hosted="agent-flow" /> }));
vi.mock('@/components/confirmation/rules/RulesCenter', () => ({ RulesCenter: () => <section data-hosted="rules-center" /> }));

import { RulesEditorShell, CLASSIC_HREF } from './RulesEditorShell';
import { PARITY_CHECKLIST } from './parity';
import { SHELL_SLOTS } from './slots';
import { proEditorWired } from './flags';
import { EDITOR_MODE_STORAGE_KEY } from './mode';

/**
 * RE3a — THE SHELL HOSTS THE OLD PAGE'S CONTROLS (the parity checklist P01–P30 of PLAN §2 is the contract). Pinned: the checklist is complete and its ids are P01…P30 · every label is still
 * in the file that prints it, and that file is reachable from the shell · the shell mounts the box, the girls' flow card and the rules centre once each (and the old screen mounts the same) ·
 * the title and the mode badge · «الصفحة القديمة» goes to `?classic=1` · the «محترف» choice is absent while `proEditorWired` is false and present — and remembered — when it is wired · each mount point
 * draws in its own named region when filled and leaves no trace when empty.
 */
afterEach(cleanup);
beforeEach(() => window.localStorage.clear());
const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');
const LINES = ['السطر الأول.', 'السطر التاني.'];

describe('the checklist', () => {
  it('has exactly P01…P30, each once', () => {
    expect(PARITY_CHECKLIST.map((p) => p.id)).toEqual(Array.from({ length: 30 }, (_, i) => `P${String(i + 1).padStart(2, '0')}`));
  });

  it.each(PARITY_CHECKLIST.map((p) => [p.id, p] as const))('%s — its label is still printed by its file', (_id, item) => {
    for (const file of item.files) expect(existsSync(join(process.cwd(), file)), `${item.id}: ${file} exists`).toBe(true);
    expect(item.files.some((file) => read(file).includes(item.label)), `${item.id} «${item.label}» in ${item.files.join(' / ')}`).toBe(true);
  });

  it('every file it names is one the shell reaches: the shell imports the hosts, and the hosts import the rest', () => {
    const reach = new Set<string>(['src/components/confirmation/rules-editor/shell/RulesEditorShell.tsx']);
    const resolve = (spec: string, from: string): string | null => {
      const base = spec.startsWith('@/') ? `src/${spec.slice(2)}` : spec.startsWith('.') ? join(from, '..', spec) : null;
      if (!base) return null;
      return ['.tsx', '.ts', '/index.tsx'].map((ext) => base + ext).find((f) => existsSync(join(process.cwd(), f))) ?? null;
    };
    const queue = [...reach];
    while (queue.length) {
      const file = queue.pop()!;
      for (const m of read(file).matchAll(/from '((?:@\/|\.)[^']+)'/g)) {
        const next = resolve(m[1], file);
        if (next && !reach.has(next)) {
          reach.add(next);
          queue.push(next);
        }
      }
    }
    for (const item of PARITY_CHECKLIST) for (const file of item.files) expect(reach.has(file), `${item.id}: ${file} is reached from the shell`).toBe(true);
  });
});

describe('what the shell draws', () => {
  it('title, description, the mode badge, the box with the server’s lines, the flow card and the centre — once each, in that order', () => {
    const { container } = render(<RulesEditorShell lines={LINES} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('قواعد مركز التأكيد');
    expect(screen.getByText('كل قواعد التأكيد بمكان واحد.')).toBeTruthy();
    expect(container.querySelectorAll('[data-hosted="mode-indicator"]')).toHaveLength(1);
    expect([...container.querySelectorAll('[data-rule-summary] li')].map((li) => li.textContent)).toEqual(LINES);
    expect(container.querySelector('[data-rule-replaced]')).toBeTruthy();
    const order = [...container.querySelectorAll('[data-rule-summary],[data-hosted="agent-flow"],[data-hosted="rules-center"]')].map((n) => n.getAttribute('data-hosted') ?? 'summary');
    expect(order).toEqual(['summary', 'agent-flow', 'rules-center']);
  });

  it('the old screen and the shell mount the same three (the box, the flow card, the centre) — one `<RulesCenter ` each', () => {
    for (const file of ['src/components/screens/ConfirmationRulesScreen.tsx', 'src/components/confirmation/rules-editor/shell/RulesEditorShell.tsx']) {
      const text = read(file);
      expect(text.match(/<RulesCenter /g), file).toHaveLength(1);
      expect(text.match(/<AgentFlowCard \/>/g), file).toHaveLength(1);
      expect(text, file).toContain('<RuleSummaryBox lines={lines} />');
    }
  });

  it('«الصفحة القديمة» is a link to the same address with `?classic=1`', () => {
    render(<RulesEditorShell lines={LINES} />);
    const link = screen.getByRole('link', { name: 'الصفحة القديمة' });
    expect(link.getAttribute('href')).toBe('/confirmation/rules?classic=1');
    expect(CLASSIC_HREF).toBe('/confirmation/rules?classic=1');
  });

  it('draws no customer field of its own: no name, phone or address in the shell’s files', () => {
    for (const file of ['RulesEditorShell.tsx', 'RulesEditorLoader.tsx', 'mode.ts', 'slots.ts', 'flags.ts']) {
      expect(read(`src/components/confirmation/rules-editor/shell/${file}`), file).not.toMatch(/customer(Name|Phone|Address)|\.(phone|address)\b/i);
    }
  });
});

describe('the «بسيط ⇄ محترف» choice', () => {
  it('NEGATIVE: today `proEditorWired` is false and «محترف» is nowhere on the page — only «بسيط»', () => {
    expect(proEditorWired).toBe(false);
    const { container } = render(<RulesEditorShell lines={LINES} />);
    expect(container.textContent).not.toContain('محترف');
    expect(container.querySelector('[data-editor-mode="simple"]')?.textContent).toBe('بسيط');
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('NEGATIVE: a stored `pro` from some other build is ignored while it is not wired', () => {
    window.localStorage.setItem(EDITOR_MODE_STORAGE_KEY, 'pro');
    const { container } = render(<RulesEditorShell lines={LINES} pro={<div data-pro-canvas />} />);
    expect(container.querySelector('[data-pro-canvas]')).toBeNull();
    expect(container.querySelector('[data-hosted="rules-center"]')).toBeTruthy();
  });

  it('wired: both choices show, «بسيط» is chosen, choosing «محترف» swaps the body for the pro slot and is remembered', () => {
    const { container } = render(<RulesEditorShell lines={LINES} proWired pro={<div data-pro-canvas />} />);
    const group = screen.getByRole('radiogroup', { name: 'وضع المحرر' });
    expect(within(group).getAllByRole('radio').map((r) => r.textContent)).toEqual(['بسيط', 'محترف']);
    expect(container.querySelector('[data-pro-canvas]')).toBeNull();
    fireEvent.click(within(group).getByRole('radio', { name: 'محترف' }));
    expect(container.querySelector('[data-pro-canvas]')).toBeTruthy();
    expect(container.querySelector('[data-hosted="rules-center"]')).toBeNull();
    expect(window.localStorage.getItem(EDITOR_MODE_STORAGE_KEY)).toBe('pro');
  });

  it('wired and remembered: the next visit opens in the choice the user made', () => {
    window.localStorage.setItem(EDITOR_MODE_STORAGE_KEY, 'pro');
    const { container } = render(<RulesEditorShell lines={LINES} proWired pro={<div data-pro-canvas />} />);
    expect(container.querySelector('[data-pro-canvas]')).toBeTruthy();
  });

  it('wired but with nothing mounted in `pro`: «محترف» draws no empty canvas — the simple body stays', () => {
    window.localStorage.setItem(EDITOR_MODE_STORAGE_KEY, 'pro');
    const { container } = render(<RulesEditorShell lines={LINES} proWired />);
    expect(container.querySelector('[data-editor-pro]')).toBeNull();
    expect(container.querySelector('[data-hosted="rules-center"]')).toBeTruthy();
  });
});

describe('the mount points', () => {
  it('are exactly builderCard · library · summary · saveBar · banner · versions · performance · dryRun', () => {
    expect([...SHELL_SLOTS]).toEqual(['builderCard', 'library', 'summary', 'saveBar', 'banner', 'versions', 'performance', 'dryRun']);
  });

  it('NEGATIVE: with nothing filled, no slot region exists at all', () => {
    const { container } = render(<RulesEditorShell lines={LINES} />);
    expect(container.querySelectorAll('[data-slot]')).toHaveLength(0);
    expect(container.querySelector('[data-has-library]')).toBeNull();
  });

  it.each(SHELL_SLOTS)('%s — filled, it lands in its own named region and only that one is drawn', (slot) => {
    const { container } = render(<RulesEditorShell lines={LINES} slots={{ [slot]: <p data-probe>مرحبا</p> }} />);
    const regions = container.querySelectorAll('[data-slot]');
    expect(regions).toHaveLength(1);
    expect(regions[0].getAttribute('data-slot')).toBe(slot);
    expect(within(regions[0] as HTMLElement).getByText('مرحبا')).toBeTruthy();
  });

  it('the library opens a side column; the builder sits above the body, the summary and the versions under it, the save bar last; the banner above all', () => {
    const { container } = render(<RulesEditorShell lines={LINES} slots={{ builderCard: <i />, library: <i />, summary: <i />, saveBar: <i />, banner: <i />, versions: <i />, performance: <i />, dryRun: <i /> }} />);
    expect(container.querySelector('[data-has-library]')).toBeTruthy();
    const order = [...container.querySelectorAll('[data-slot],[data-hosted="rules-center"]')].map((n) => n.getAttribute('data-slot') ?? 'center');
    expect(order).toEqual(['banner', 'builderCard', 'library', 'center', 'summary', 'dryRun', 'performance', 'versions', 'saveBar']);
  });
});
