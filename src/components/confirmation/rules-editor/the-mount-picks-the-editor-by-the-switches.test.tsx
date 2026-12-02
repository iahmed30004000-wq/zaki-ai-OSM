// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import React from 'react';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
vi.mock('@/components/confirmation/distribution/ModeIndicatorGate', () => ({ ModeIndicatorGate: () => <span data-mode-badge /> }));
vi.mock('@/components/confirmation/rules/AgentFlowCard', () => ({ AgentFlowCard: () => <section data-old="flow" /> }));
vi.mock('@/components/confirmation/rules/RulesCenter', () => ({ RulesCenter: () => <section data-old="center" /> }));
// RE3e replaced the order stub with the real section (it loads the centre's door and brings the drag library: `simple/order/*.test.tsx` pin it). Here it is a marker, so this file stays about the mount.
vi.mock('./simple/sections/OrderSection', () => ({ OrderSection: () => <section data-order-section-stands-in /> }));

import { ConfirmationRulesScreen } from '@/components/screens/ConfirmationRulesScreen';
import { RulesEditorMount, pickEditor } from './index';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * RE3a — THE MOUNT PICKS THE SCREEN BY THE TWO SWITCHES
 *
 * DEFINITION OF DONE it pins:
 *  1. both switches OFF (or absent, or the page was handed nothing) = the old page, element for element — the property «with every switch absent the page renders as today»;
 *  2. `simple` ON shows the simple editor; `pro` ON shows the pro editor and wins when both are ON; nothing of the old cards is drawn then;
 *  3. every stub is honest («قيد البناء»), names the PR that replaces it in one comment, and the editor is loaded LAZILY (no static import of either editor from the mount),
 *     so the editor's stylesheet leaves the first load (Q1);
 *  4. the editor's own files bring their CSS only as CSS Modules: no class literal that Tailwind would write into the global sheet.
 * ═══════════════════════════════════════════════════════════════════════
 */
afterEach(cleanup);
const ROOT = process.cwd();
const FOLDER = 'src/components/confirmation/rules-editor';
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const LINES = ['السطر الأول.', 'السطر التاني.'];
const OFF = { simple: false, pro: false };

describe('1 · pickEditor', () => {
  it('both OFF, absent or missing → the old page; simple → SIMPLE; pro → PRO; both → PRO', () => {
    expect(pickEditor(undefined)).toBe('OLD');
    expect(pickEditor({})).toBe('OLD');
    expect(pickEditor(OFF)).toBe('OLD');
    expect(pickEditor({ simple: true, pro: false })).toBe('SIMPLE');
    expect(pickEditor({ simple: false, pro: true })).toBe('PRO');
    expect(pickEditor({ simple: true, pro: true })).toBe('PRO');
    expect(pickEditor({ pro: true })).toBe('PRO');
  });

  it('NEGATIVE: only the boolean true switches anything on (a truthy string or a number does not)', () => {
    expect(pickEditor({ simple: 'true', pro: 1 } as never)).toBe('OLD');
  });
});

describe('2 · OFF is today, byte for byte', () => {
  const html = (node: React.ReactElement) => {
    const { container, unmount } = render(node);
    const out = container.innerHTML;
    unmount();
    return out;
  };

  it('the screen drawn with the switches OFF, absent, or not given at all is the same markup', () => {
    const today = html(<ConfirmationRulesScreen lines={LINES} />);
    expect(html(<ConfirmationRulesScreen lines={LINES} editor={OFF} />)).toBe(today);
    expect(html(<ConfirmationRulesScreen lines={LINES} editor={{}} />)).toBe(today);
    expect(today).toContain('data-rule-summary');
    expect(today).toContain('data-old="center"');
  });

  it('the mount with both OFF draws exactly what it was handed as the old screen, and nothing of its own', () => {
    const legacy = <p data-legacy>القديم</p>;
    expect(html(<RulesEditorMount switches={OFF} legacy={legacy} />)).toBe(html(legacy));
  });
});

describe('3 · a switch ON shows its editor, and only it', () => {
  it('simple ON: the simple editor with its sections in the fixed order; none of the old cards, the title is still the page\'s', async () => {
    const { container } = render(<ConfirmationRulesScreen lines={LINES} editor={{ simple: true, pro: false }} />);
    expect(await screen.findByTestId('rules-editor-simple')).toBeTruthy();
    expect([...container.querySelectorAll('[data-rules-editor-stub]')].map((n) => n.getAttribute('data-rules-editor-stub'))).toEqual(['ReadOnlyNotice', 'TodaySection', 'PeopleSection', 'ComposerSection']);
    // RE3e: the last section is the real order section (a marker here), no longer a stub
    expect(container.querySelector('[data-order-section-stands-in]')).toBeTruthy();
    expect(container.querySelector('[data-rule-summary]')).toBeNull();
    expect(container.querySelector('[data-old]')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('قواعد مركز التأكيد');
    expect(container.textContent).toContain('قيد البناء');
  });

  it('pro ON: the pro editor (all six of its parts), never the simple one; both ON → pro wins', async () => {
    const { container } = render(<ConfirmationRulesScreen lines={LINES} editor={{ simple: true, pro: true }} />);
    expect(await screen.findByTestId('rules-editor-pro')).toBeTruthy();
    expect(screen.queryByTestId('rules-editor-simple')).toBeNull();
    expect([...container.querySelectorAll('[data-rules-editor-stub]')].map((n) => n.getAttribute('data-rules-editor-stub')).sort()).toEqual(['Canvas', 'Heatmap', 'Minimap', 'Panels', 'ToolRail', 'WorkspaceMenu']);
    expect(container.querySelector('[data-old]')).toBeNull();
  });
});

describe('4 · the files: stubs are honest and owned, the editor loads lazily, its CSS stays out of the global sheet', () => {
  const STUBS: Record<string, string> = {
    'simple/sections/TodaySection.tsx': 'RE3c',
    'simple/sections/PeopleSection.tsx': 'RE3c',
    'simple/sections/ReadOnlyNotice.tsx': 'RE3c',
    'simple/sections/ComposerSection.tsx': 'RE3d',
    // 'simple/sections/OrderSection.tsx': RE3e replaced it — the real section (`simple/order/`), pinned by its own tests
    'pro/ProEditor.tsx': 'RE4c',
    'pro/canvas/Canvas.tsx': 'RE4c',
    'pro/rail/ToolRail.tsx': 'RE4c',
    'pro/panels/Panels.tsx': 'RE4d',
    'pro/minimap/Minimap.tsx': 'RE4d',
    'pro/heatmap/Heatmap.tsx': 'RE4d',
    'pro/workspaces/WorkspaceMenu.tsx': 'RE4e',
  };

  it('every stub exists, says «قيد البناء», names the PR that replaces it in ONE comment line, and is self-contained (imports only react and the shared stylesheet)', () => {
    for (const [file, pr] of Object.entries(STUBS)) {
      const path = `${FOLDER}/${file}`;
      expect(existsSync(join(ROOT, path)), path).toBe(true);
      const text = read(path);
      expect(text, path).toContain('قيد البناء');
      expect(text.match(new RegExp(`^// STUB — replaced whole by ${pr}\\b.*$`, 'm')), `${path}: the owner comment`).not.toBeNull();
      // the pro entry is the one stub that also imports its own six parts (each a stub of its own)
      for (const m of text.matchAll(/^import .* from '([^']+)';?$/gm)) expect(['react'].includes(m[1]) || /editor\.module\.css$/.test(m[1]) || (file === 'pro/ProEditor.tsx' && m[1].startsWith('./')), `${path}: imports ${m[1]}`).toBe(true);
    }
  });

  it('the simple editor imports its five sections and nothing else of the editor; the pro stub entry imports its six parts', () => {
    const simple = read(`${FOLDER}/simple/SimpleEditor.tsx`);
    for (const name of ['ReadOnlyNotice', 'TodaySection', 'PeopleSection', 'ComposerSection', 'OrderSection']) expect(simple, name).toContain(`from './sections/${name}'`);
    const pro = read(`${FOLDER}/pro/ProEditor.tsx`);
    for (const dir of ['canvas/Canvas', 'rail/ToolRail', 'panels/Panels', 'minimap/Minimap', 'heatmap/Heatmap', 'workspaces/WorkspaceMenu']) expect(pro, dir).toContain(`from './${dir}'`);
  });

  it('the mount loads both editors with a dynamic import and never statically: their stylesheet is then a chunk of its own, fetched only when a switch is ON', () => {
    const mount = read(`${FOLDER}/RulesEditorMount.tsx`);
    expect(mount).toMatch(/dynamic\(\(\) => import\('\.\/simple\/SimpleEditor'\)/);
    expect(mount).toMatch(/dynamic\(\(\) => import\('\.\/pro\/ProEditor'\)/);
    expect(mount).not.toMatch(/^import .*(SimpleEditor|ProEditor)/m);
    expect(mount).not.toMatch(/\.css'/);
    // the barrel exports the mount only: an `export *` of an editor would pull it into the first load through the barrel
    const barrel = read(`${FOLDER}/index.ts`);
    expect(barrel).not.toMatch(/SimpleEditor|ProEditor|sections|canvas/);
  });

  it('only the page reads the switches; the old screen takes them as a prop and decides nothing', () => {
    const page = read('src/app/(system)/(shell)/confirmation/rules/page.tsx');
    expect(page).toContain('rulesEditorOn(');
    expect(page).toContain('editor=');
    const screen = read('src/components/screens/ConfirmationRulesScreen.tsx');
    expect(screen).not.toContain('rulesEditorOn');
    expect(screen.match(/<RulesEditorMount /g)).toHaveLength(1);
  });

  it('the editor\'s own files bring CSS only through CSS Modules and write no class literal (Tailwind would emit it into the GLOBAL sheet, the one with a ceiling — Q1)', () => {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const name of readdirSync(d)) {
        const p = join(d, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(tsx|ts|css)$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(relative(ROOT, p).split(sep).join('/'));
      }
    };
    walk(join(ROOT, FOLDER));
    for (const file of files) {
      const text = read(file);
      if (file.endsWith('.css')) {
        expect(file, 'a stylesheet of the editor is a CSS Module').toMatch(/\.module\.css$/);
        expect(text, file).not.toMatch(/@apply|@tailwind|@import\s+["']tailwindcss/);
        continue;
      }
      for (const m of text.matchAll(/import\s+(?:[^'"]*from\s+)?'([^']+\.css)'/g)) expect(m[1], `${file}: ${m[1]}`).toMatch(/\.module\.css$/);
      expect(text, `${file}: a class literal`).not.toMatch(/className=(?:"|'|\{`|\{'|\{")/);
    }
  });
});
