import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as history from '../history';
import * as model from './index';
import * as workspaces from '../workspaces/model';

/**
 * RE4a is the MODEL of the pro editor: pure TypeScript. No React, no DOM, no network, no database, no clock of its own — and no customer anywhere (ids and engine
 * nouns only). It reads its own source to keep it so, the way the engine's facts do.
 */

const PRO = join(process.cwd(), 'src', 'components', 'confirmation', 'rules-editor', 'pro');
const FOLDERS = ['model', 'history', join('workspaces', 'model')];

function sources(dir: string): [string, string][] {
  const out: [string, string][] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...sources(p));
    else if (/\.ts$/.test(name) && !/\.test\.ts$/.test(name) && !/\.fixture\.ts$/.test(name)) out.push([p, readFileSync(p, 'utf8')]);
  }
  return out;
}
const code = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const FILES = FOLDERS.flatMap((f) => sources(join(PRO, f)));

describe('the pro editor’s model is pure and holds no customer', () => {
  it('found its own files', () => {
    expect(FILES.length).toBeGreaterThanOrEqual(5);
  });

  it('imports no React, DOM, network, database or server code, and reads no clock, storage or global of its own', () => {
    const forbidden = /from\s+['"](?:react|react-dom|next[^'"]*|@prisma[^'"]*|@\/lib\/db|[^'"]*\/db)['"]|\b(?:window|localStorage|sessionStorage|navigator)\b|\bdocument\.(?:body|cookie|getElement|querySelector|createElement|addEventListener)|\bfetch\s*\(|\bDate\.now\s*\(|\bnew Date\s*\(|Math\.random\s*\(|\bprocess\.env\b/;
    const offenders = FILES.filter(([, src]) => forbidden.test(code(src))).map(([p]) => p);
    expect(offenders).toEqual([]);
  });

  it('names no customer field: no name, phone or address of a customer exists in it', () => {
    const customer = /\b(?:customer\w*|phone\w*|mobile|address\w*|whatsapp|email)\b|زبون|زبائن|هاتف|عنوان|رقم الجوال/i;
    const offenders = FILES.filter(([, src]) => customer.test(code(src))).map(([p]) => p);
    expect(offenders).toEqual([]);
  });

  it('takes the guard from the engine and does not judge conflicts on its own', () => {
    const history = FILES.find(([p]) => p.endsWith('history.ts'))?.[1] ?? '';
    expect(history).toMatch(/applyChange/);
    for (const [p, src] of FILES) expect(code(src), p).not.toMatch(/findEngineConflicts\s*\(/);
  });

  it('exports exactly what the later screens need, and nothing else', () => {
    expect(Object.keys(model).sort()).toEqual(
      ['INITIAL_VIEW', 'PANEL_IDS', 'PANEL_SIZE', 'ZOOM_MAX', 'ZOOM_MIN', 'createEditor', 'draftOf', 'itemKey', 'layoutOf', 'presentOf', 'primaryOf', 'reduceEditor', 'reduceView', 'selectedRuleIds'].sort()
    );
    expect(Object.keys(history).sort()).toEqual(['COALESCE_WINDOW_MS', 'HISTORY_DEPTH', 'canRedo', 'canUndo', 'createHistory', 'edit', 'editMany', 'foldChanges', 'isDirty', 'jumpTo', 'markSaved', 'presentOf', 'previewMany', 'redo', 'undo', 'versionsOf'].sort());
    expect(Object.keys(workspaces).sort()).toEqual(
      ['DEFAULT_WORKSPACE_ID', 'WORKSPACES_STORAGE_KEY', 'activeWorkspace', 'defaultBook', 'deleteWorkspace', 'nextWorkspaceId', 'readWorkspaces', 'renameWorkspace', 'saveWorkspaceAs', 'switchWorkspace', 'updateWorkspace', 'writeWorkspaces'].sort()
    );
  });
});
