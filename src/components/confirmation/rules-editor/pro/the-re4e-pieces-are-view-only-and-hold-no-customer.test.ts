import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * RE4e — PRIVACY AND SELF-CONTAINMENT, FROM THE SOURCE. The four pieces (`minimap/` · `heatmap/` · `workspaces/` · `zoom/`, the files beside the models) name no customer field, make no
 * network call, read no server, and write only `zre-pm-*` classes; the heatmap reads the engine only through its model (it never imports `resolve`).
 */
const ROOT = join(process.cwd(), 'src/components/confirmation/rules-editor/pro');
const files = ['minimap', 'heatmap', 'workspaces', 'zoom'].flatMap((d) => readdirSync(join(ROOT, d)).filter((n) => /\.(tsx?)$/.test(n) && !/\.test\./.test(n)).map((n) => `${d}/${n}`));
const src = (f: string) => readFileSync(join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('the RE4e pieces', () => {
  it('exist', () => expect(files.length).toBeGreaterThanOrEqual(12));
  it.each(files)('%s names no customer field, calls no server', (f) => {
    const s = src(f);
    expect(s).not.toMatch(/customer|phone|address|mobile|fetch\(|XMLHttpRequest|axios|\bany\b|eslint-disable|TODO/i);
  });
  it.each(files.filter((f) => f.endsWith('.tsx')))('%s writes only `zre-pm-` classes and no raw colour', (f) => {
    const s = src(f);
    for (const m of s.matchAll(/className="([^"]+)"/g)) for (const c of m[1].split(' ')) expect(c, c).toMatch(/^zre-pm-/);
    expect(s).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|style=\{\{[^}]*color/);
  });
  it('the heatmap reads the engine only through its model', () => {
    for (const f of files.filter((x) => x.startsWith('heatmap/'))) expect(src(f), f).not.toMatch(/rules-engine\/resolve|\bresolve\(/);
  });
});
