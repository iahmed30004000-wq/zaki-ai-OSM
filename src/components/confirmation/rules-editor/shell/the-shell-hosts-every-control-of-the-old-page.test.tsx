// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/hooks/useCan', () => ({ useCan: () => true }));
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
  it('has exactly P01…P30 without P23 (the issues control left with the issues screen — Part 3), each once', () => {
    expect(PARITY_CHECKLIST.map((p) => p.id)).toEqual(
      Array.from({ length: 30 }, (_, i) => `P${String(i + 1).padStart(2, '0')}`).filter((id) => id !== 'P23'),
    );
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
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('محرر القواعد');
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
  it('the pro editor is wired (RE4f): both choices are drawn, «بسيط» and «محترف»', () => {
    expect(proEditorWired).toBe(true);
    render(<RulesEditorShell lines={LINES} pro={<div data-pro-canvas />} />);
    const group = screen.getByRole('radiogroup', { name: 'وضع المحرر' });
    expect(within(group).getAllByRole('radio').map((r) => r.textContent)).toEqual(['بسيط', 'محترف']);
  });

  it('NEGATIVE: while it is not wired «محترف» is nowhere on the page — only «بسيط» — and a stored `pro` is ignored', () => {
    window.localStorage.setItem(EDITOR_MODE_STORAGE_KEY, 'pro');
    const { container } = render(<RulesEditorShell lines={LINES} proWired={false} canEdit pro={<div data-pro-canvas />} />);
    expect(container.textContent).not.toContain('محترف');
    expect(container.querySelector('[data-editor-mode="simple"]')?.textContent).toBe('بسيط');
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(container.querySelector('[data-pro-canvas]')).toBeNull();
    expect(container.querySelector('[data-hosted="rules-center"]')).toBeTruthy();
  });

  it('the default: a viewer who may edit and has chosen nothing opens «محترف»; a read-only one, and one whose rights are not known yet, open «بسيط»', () => {
    const owner = render(<RulesEditorShell lines={LINES} proWired canEdit pro={<div data-pro-canvas />} />);
    expect(owner.container.querySelector('[data-pro-canvas]')).toBeTruthy();
    owner.unmount();
    const supervisor = render(<RulesEditorShell lines={LINES} proWired canEdit={false} pro={<div data-pro-canvas />} />);
    expect(supervisor.container.querySelector('[data-pro-canvas]')).toBeNull();
    expect(supervisor.container.querySelector('[data-hosted="rules-center"]')).toBeTruthy();
    supervisor.unmount();
    const unknown = render(<RulesEditorShell lines={LINES} proWired canEdit={null} pro={<div data-pro-canvas />} />);
    expect(unknown.container.querySelector('[data-pro-canvas]')).toBeNull();
  });

  it('the stored choice always wins: «بسيط» for the owner stays «بسيط»; «محترف» for a read-only viewer stays «محترف» (the same screen, no edit anywhere)', () => {
    window.localStorage.setItem(EDITOR_MODE_STORAGE_KEY, 'simple');
    const owner = render(<RulesEditorShell lines={LINES} proWired canEdit pro={<div data-pro-canvas />} />);
    expect(owner.container.querySelector('[data-pro-canvas]')).toBeNull();
    owner.unmount();
    window.localStorage.setItem(EDITOR_MODE_STORAGE_KEY, 'pro');
    const supervisor = render(<RulesEditorShell lines={LINES} proWired canEdit={false} pro={<div data-pro-canvas />} />);
    expect(supervisor.container.querySelector('[data-pro-canvas]')).toBeTruthy();
  });

  it('a storage that refuses reads «بسيط» even for the owner: nothing is known of her choice', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    try {
      const { container } = render(<RulesEditorShell lines={LINES} proWired canEdit pro={<div data-pro-canvas />} />);
      expect(container.querySelector('[data-pro-canvas]')).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it('choosing swaps the body both ways and is remembered', () => {
    const { container } = render(<RulesEditorShell lines={LINES} proWired canEdit={false} pro={<div data-pro-canvas />} />);
    const group = screen.getByRole('radiogroup', { name: 'وضع المحرر' });
    fireEvent.click(within(group).getByRole('radio', { name: 'محترف' }));
    expect(container.querySelector('[data-pro-canvas]')).toBeTruthy();
    // F-15b (A-040): the simple body she left stays mounted but hidden (never drawn twice on screen).
    expect(container.querySelector('[data-hosted="rules-center"]')?.closest('[hidden]')).toBeTruthy();
    expect(window.localStorage.getItem(EDITOR_MODE_STORAGE_KEY)).toBe('pro');
    fireEvent.click(within(group).getByRole('radio', { name: 'بسيط' }));
    // F-15b (A-040): the body she left is kept mounted and only hidden, so what she typed in it is still there when she comes back.
    expect(container.querySelector('[data-pro-canvas]')?.closest('[hidden]')).toBeTruthy();
    expect(window.localStorage.getItem(EDITOR_MODE_STORAGE_KEY)).toBe('simple');
  });

  it('wired but with nothing mounted in `pro`: «محترف» draws no empty canvas — the simple body stays', () => {
    window.localStorage.setItem(EDITOR_MODE_STORAGE_KEY, 'pro');
    const { container } = render(<RulesEditorShell lines={LINES} proWired />);
    expect(container.querySelector('[data-editor-pro]')).toBeNull();
    expect(container.querySelector('[data-hosted="rules-center"]')).toBeTruthy();
  });
});

describe('BOTH MODES keep every control of the old page (P01–P30)', () => {
  it('pro: the old cards are NOT mounted until «إعدادات المتجر العامة» is opened — then the box, the flow card and the centre are all there, once each', () => {
    window.localStorage.setItem(EDITOR_MODE_STORAGE_KEY, 'pro');
    const { container } = render(<RulesEditorShell lines={LINES} proWired canEdit pro={<div data-pro-canvas />} />);
    expect(container.querySelector('[data-hosted="rules-center"]')).toBeNull();
    const drawer = container.querySelector('[data-store-settings]') as HTMLElement;
    expect(drawer).toBeTruthy();
    fireEvent.click(within(drawer).getByRole('button', { name: /إعدادات المتجر العامة/ }));
    expect(container.querySelectorAll('[data-hosted="rules-center"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-hosted="agent-flow"]')).toHaveLength(1);
    expect([...container.querySelectorAll('[data-rule-summary] li')].map((li) => li.textContent)).toEqual(LINES);
    expect(container.querySelector('[data-hosted="mode-indicator"]')).toBeTruthy();
  });

  it('pro: the summary, the performance and the versions regions stay reachable under the editor; the library is the dock’s, not drawn twice', () => {
    window.localStorage.setItem(EDITOR_MODE_STORAGE_KEY, 'pro');
    const { container } = render(<RulesEditorShell lines={LINES} proWired canEdit pro={<div data-pro-canvas />} slots={{ summary: <i />, dryRun: <i />, performance: <i />, analysis: <i />, versions: <i />, library: <i />, builderCard: <i />, saveBar: <i />, banner: <i /> }} />);
    expect([...container.querySelectorAll('[data-slot]')].map((n) => n.getAttribute('data-slot'))).toEqual(['banner', 'summary', 'dryRun', 'performance', 'analysis', 'versions', 'saveBar']);
  });

  it('P01 (FIX-F1 · C04): the page description «كل قواعد التأكيد بمكان واحد» is drawn in BOTH modes', () => {
    for (const mode of ['simple', 'pro'] as const) {
      window.localStorage.setItem(EDITOR_MODE_STORAGE_KEY, mode);
      const { container, unmount } = render(<RulesEditorShell lines={LINES} proWired canEdit pro={<div data-pro-canvas />} />);
      expect(container.textContent).toContain('كل قواعد التأكيد بمكان واحد');
      unmount();
    }
  });

  it('every label of the checklist is in a file the shell reaches in either mode (F-15b: the simple body and the pro drawer show the ONE `storeCards` mount)', () => {
    const shell = read('src/components/confirmation/rules-editor/shell/RulesEditorShell.tsx');
    expect(shell.match(/\{storeCards\}/g)).toHaveLength(1);
    expect(shell).toContain('<StoreSettingsDrawer open=');
  });

  it('read-only: the drawer holds only what the old page holds — the shell draws no control of its own', () => {
    const drawer = read('src/components/confirmation/rules-editor/shell/StoreSettingsDrawer.tsx');
    expect(drawer).not.toMatch(/fetch\s*\(|apiJson|localStorage/);
  });
});

describe('the mount points', () => {
  it('are exactly builderCard · library · summary · saveBar · banner · versions · performance · dryRun · analysis · start', () => {
    expect([...SHELL_SLOTS]).toEqual(['builderCard', 'library', 'summary', 'saveBar', 'banner', 'versions', 'performance', 'dryRun', 'analysis', 'start', 'duplicates']);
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
    const { container } = render(<RulesEditorShell lines={LINES} slots={{ builderCard: <i />, library: <i />, summary: <i />, saveBar: <i />, banner: <i />, versions: <i />, performance: <i />, dryRun: <i />, analysis: <i /> }} />);
    expect(container.querySelector('[data-has-library]')).toBeTruthy();
    const order = [...container.querySelectorAll('[data-slot],[data-hosted="rules-center"]')].map((n) => n.getAttribute('data-slot') ?? 'center');
    expect(order).toEqual(['banner', 'builderCard', 'library', 'center', 'summary', 'dryRun', 'performance', 'analysis', 'versions', 'saveBar']);
  });
});
