import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * RE3a (owner's decision Q1) — THE EDITOR'S STYLES ARE A ROUTE-SCOPED LAZY FILE, FOUND BY ITS PREFIX. Pinned from the source (the build-side numbers are `quality-gates.test.ts`):
 * every class in `rules-editor.css` starts with `zre-` (that prefix is how a build's chunk is recognised) · no raw colour, no fixed width · only `RulesEditorShell.tsx` imports it · only
 * `RulesEditorLoader.tsx` imports the shell, through `next/dynamic` and never statically · the page reaches the shell through the loader alone · and no other file in the repository uses
 * a `zre-` class, so «the chunk that has the prefix» is the editor's and nothing else's.
 */
const ROOT = process.cwd();
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');
const SHELL = 'src/components/confirmation/rules-editor/shell';
const CSS = `${SHELL}/rules-editor.css`;

const walk = (dir: string, out: string[] = []): string[] => {
  for (const name of readdirSync(join(ROOT, dir))) {
    const rel = `${dir}/${name}`;
    if (statSync(join(ROOT, rel)).isDirectory()) walk(rel, out);
    else if (/\.(tsx?|css)$/.test(name)) out.push(rel);
  }
  return out;
};
const sources = walk('src').filter((f) => !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'));

describe('the editor stylesheet', () => {
  const css = read(CSS).replace(/\/\*[\s\S]*?\*\//g, '');

  it('every class selector starts with `zre-`', () => {
    const classes = [...css.matchAll(/\.([A-Za-z_][\w-]*)/g)].map((m) => m[1]);
    expect(classes.length).toBeGreaterThan(5);
    for (const c of classes) expect(c, c).toMatch(/^zre-/);
  });

  it('NEGATIVE: no raw colour, no fixed width, no `!important`, no physical left/right', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|rgba\(|hsl\(/);
    expect(css).not.toMatch(/(^|[;{\s])width:\s*\d/m);
    expect(css).not.toContain('!important');
    expect(css).not.toMatch(/(margin|padding|border)-(left|right)|(^|[;{\s])(left|right):/m);
  });

  it('colours and borders come from `--sys-*` tokens', () => {
    for (const m of css.matchAll(/(?:color|background|border(?!-radius)[\w-]*):\s*([^;]+);/g)) {
      const value = m[1];
      if (/^(none|transparent|inherit)$/.test(value.trim())) continue;
      expect(value, value).toMatch(/var\(--sys-|^\d+px solid var\(--sys-/);
    }
  });
});

describe('who loads it', () => {
  it('only the shell imports the stylesheet', () => {
    const importers = sources.filter((f) => /import\s+['"][^'"]*rules-editor\.css['"]/.test(read(f)));
    expect(importers).toEqual([`${SHELL}/RulesEditorShell.tsx`]);
  });

  it('only the editor\'s mount imports the shell, and only the loader imports the mount — through `next/dynamic`, never statically', () => {
    const MOUNT = 'src/components/confirmation/rules-editor/simple/versions/EngineEditorMount.tsx';
    const importers = sources.filter((f) => /RulesEditorShell['"]/.test(read(f)) && f !== `${SHELL}/RulesEditorShell.tsx`);
    expect(importers).toEqual([MOUNT]);
    const mountImporters = sources.filter((f) => /EngineEditorMount['"]/.test(read(f)) && f !== MOUNT);
    expect(mountImporters).toEqual([`${SHELL}/RulesEditorLoader.tsx`]);
    const loader = read(`${SHELL}/RulesEditorLoader.tsx`);
    expect(loader).toMatch(/dynamic\(\(\) => import\('\.\.\/simple\/versions\/EngineEditorMount'\)/);
    expect(loader).not.toMatch(/^import .* from '[^']*EngineEditorMount'/m);
  });

  it('the page draws the editor through the loader alone', () => {
    const page = read('src/app/(system)/(shell)/confirmation/rules/page.tsx');
    expect(page).toContain("from '@/components/confirmation/rules-editor/shell/RulesEditorLoader'");
    expect(page).not.toMatch(/RulesEditorShell/);
  });

  it('NEGATIVE: no other file of the app uses a `zre-` class (the prefix is the editor’s alone) — the shell, the drag orderings (RE3p2) and the three engine views (RE3f), the rule library (RE3d) and the rule builder (RE3c2) the shell mounts, the save bar and versions (RE3c1), «الأداء» (RE5b) «ابدأ بسرعة» (P6b-1) and the pro editor (RE4c canvas, RE4d panels — all of `pro/**`) are the editor', () => {
    const ORDER = 'src/components/confirmation/rules-editor/simple/order';
    const VIEWS = 'src/components/confirmation/rules-editor/simple/views';
    const LIBRARY = 'src/components/confirmation/rules-editor/simple/library';
    const users = sources.filter((f) => !f.startsWith(SHELL) && !f.startsWith(ORDER) && !f.startsWith(VIEWS) && !f.startsWith(LIBRARY) && !f.startsWith('src/components/confirmation/rules-editor/simple/versions/') && !f.startsWith('src/components/confirmation/rules-editor/simple/builder/') && !f.startsWith('src/components/confirmation/rules-editor/simple/performance/') && !f.startsWith('src/components/confirmation/rules-editor/simple/analysis/') && !f.startsWith('src/components/confirmation/rules-editor/simple/dryrun/') && !f.startsWith('src/components/confirmation/rules-editor/simple/start/') && !f.startsWith('src/components/confirmation/rules-editor/simple/duplicates/') && !f.startsWith('src/components/confirmation/rules-editor/pro/') && !f.startsWith('src/components/confirmation/rules-editor/shared/') && !/rules-editor\/pro\/(minimap|heatmap|workspaces|zoom)\//.test(f) && /zre-/.test(read(f)));
    expect(users).toEqual([]);
  });

  it('the drag orderings reach the page only through the shell: nothing but the shell imports them, so their classes are in the editor’s lazy chunk (RE3p2)', () => {
    const importers = sources.filter((f) => /simple\/order\/dragOrderControls['"]/.test(read(f)));
    expect(importers).toEqual([`${SHELL}/RulesEditorShell.tsx`]);
  });

  it('the stylesheet exists where the shell says', () => {
    expect(existsSync(join(ROOT, CSS))).toBe(true);
  });
});
