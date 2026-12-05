import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as barrel from './index';

/**
 * RE4d — THE PANELS' SOURCE, READ TO KEEP IT SO: no customer anywhere (ids, engine nouns and rule names only) · no network and no database (the editor state is handed in) · no judgement of its own
 * (the engine's `applyChange` is reached only through `editor.apply`; the panels never call the checker) · no second store (the one storage touch is the workspaces helper, in `usePanelLayout`) ·
 * none of the builder's UI (RE3c2 owns it) · nothing the panel draws is a placeholder.
 */
const DIR = join(process.cwd(), 'src', 'components', 'confirmation', 'rules-editor', 'pro', 'panels');
const FILES = readdirSync(DIR)
  .filter((n) => /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) && !/\.fixture\.ts$/.test(n))
  .map((n): [string, string] => [n, readFileSync(join(DIR, n), 'utf8')]);
const code = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('the docked panels’ source', () => {
  it('found its own files', () => {
    expect(FILES.map(([n]) => n)).toEqual(expect.arrayContaining(['ProPanelsDock.tsx', 'PanelDock.tsx', 'LayersPanel.tsx', 'PropertiesPanel.tsx', 'HistoryPanel.tsx', 'ConflictsPanel.tsx', 'model.ts', 'usePanelLayout.ts']));
  });

  it('names no customer field: no name, phone or address of a customer exists in it', () => {
    const customer = /\b(?:customer\w*|phone\w*|mobile|address\w*|whatsapp|email)\b|زبون|زبائن|هاتف|عنوان|رقم الجوال/i;
    expect(FILES.filter(([, src]) => customer.test(code(src))).map(([n]) => n)).toEqual([]);
  });

  it('reaches no network and no database', () => {
    const forbidden = /\bfetch\s*\(|\bapiJson\b|@prisma|@\/lib\/db|XMLHttpRequest|navigator\.sendBeacon/;
    expect(FILES.filter(([, src]) => forbidden.test(code(src))).map(([n]) => n)).toEqual([]);
  });

  it('judges nothing: the engine’s guard and checker are never called by a panel', () => {
    const judge = /\bapplyChange\s*\(|\bfindEngineConflicts\s*\(|\bwouldConflict\s*\(|\bresolve\s*\(/;
    expect(FILES.filter(([, src]) => judge.test(code(src))).map(([n]) => n)).toEqual([]);
  });

  it('keeps no store of its own: the browser storage is touched in one place, `usePanelLayout`, and through the workspaces helper', () => {
    const touching = FILES.filter(([, src]) => /\b(?:localStorage|sessionStorage|indexedDB)\b/.test(code(src))).map(([n]) => n);
    expect(touching).toEqual(['usePanelLayout.ts']);
    const layout = FILES.find(([n]) => n === 'usePanelLayout.ts')?.[1] ?? '';
    expect(layout).toMatch(/readWorkspaces/);
    expect(layout).toMatch(/writeWorkspaces/);
  });

  it('imports no other agent’s folder, and from the builder only the rows and the model it shares (FIX-F2: ONE copy of what a rule’s schedule, filters, quotas and ordering say)', () => {
    const others = /from\s+['"][^'"]*(?:simple\/library|pro\/canvas|pro\/rail|pro\/minimap|pro\/heatmap|ProEditor)[^'"]*['"]/;
    expect(FILES.filter(([, src]) => others.test(code(src))).map(([n]) => n)).toEqual([]);
    const shared = new Set(['model', 'ScheduleRow', 'FilterRow', 'QuotaRow', 'StackRows']);
    const used = FILES.flatMap(([, src]) => [...code(src).matchAll(/from\s+['"][^'"]*simple\/builder\/(\w+)['"]/g)].map((m) => m[1]));
    expect(used.filter((name) => !shared.has(name))).toEqual([]);
  });

  it('no `any`, no disabled lint rule, no TODO', () => {
    for (const [n, src] of FILES) {
      expect(code(src), n).not.toMatch(/:\s*any\b|\bas any\b|<any>/);
      expect(src, n).not.toMatch(/eslint-disable(?!-next-line react-hooks\/exhaustive-deps)/);
      expect(src, n).not.toMatch(/TODO|FIXME/);
    }
  });

  it('exports the dock with its typed props, and the people type', () => {
    expect(Object.keys(barrel).sort()).toEqual(['NO_PEOPLE', 'ProPanelsDock']);
  });
});
