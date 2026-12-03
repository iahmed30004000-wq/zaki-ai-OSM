import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findEngineConflicts } from '@/lib/confirmation-center/rules-engine/conflicts';
import { createHistory, edit, jumpTo, presentOf, redo, undo, type History } from '@/components/confirmation/rules-editor/pro/history';
import { genChange, rngOf as proRng } from '@/components/confirmation/rules-editor/pro/history/world.fixture';
import { EMPTY_DOC } from '../model/world.fixture';
import { clientContext } from './context';
import { ENGINE_DOOR } from './door';
import { ruleOf } from './engine.fixture';

/**
 * RE3c1 — the draft of the editor can NEVER hold an ERROR state, with the REAL `applyChange` (no fake judge): hundreds of random edits, undos, redos and jumps from a clean baseline, judged after every
 * step by the real checker under the same client context the draft runs in. And the privacy guard of the state and the versions: no customer field, one door, no model, no clock of its own in the judgement.
 */
const AT = new Date('2026-12-01T09:00:00Z');
const errorsOf = (h: History) => {
  const ctx = clientContext(AT);
  const s = presentOf(h);
  return findEngineConflicts({ document: s.document, pending: s.pending }, ctx.desk, ctx.base, undefined, AT).filter((c) => c.severity === 'ERROR');
};

describe('the draft never holds an ERROR (real applyChange)', () => {
  it.each([1, 7, 42, 2026])('seed %i: every step of a random session leaves a draft with no error', (seed) => {
    const r = proRng(seed);
    let h = createHistory({ document: EMPTY_DOC, context: clientContext(AT) });
    for (let i = 0; i < 250; i++) {
      const roll = r.int(10);
      if (roll === 0) h = undo(h).history;
      else if (roll === 1) h = redo(h).history;
      else if (roll === 2) h = jumpTo(h, r.int(h.entries.length)).history;
      else {
        const res = edit(h, genChange(r, presentOf(h), i), { at: i * 2000 });
        h = res.history;
      }
      expect(errorsOf(h), `seed ${seed} step ${i}`).toEqual([]);
    }
    expect(h.entries.length).toBeGreaterThan(1);
  });

  it('the client\'s judge is real though it holds no desk: a contradiction that needs no desk (a rule that switches itself) is refused, with the engine\'s sentence, and the history is the same object', () => {
    const h = createHistory({ document: EMPTY_DOC, context: clientContext(AT) });
    const rule = { ...ruleOf('self'), then: [{ action: 'SWITCH_RULE', ruleId: 'self', enabled: false }] };
    const res = edit(h, { kind: 'SAVE_RULE', rule }, { at: 1 });
    expect(res.ok).toBe(false);
    expect(res.history).toBe(h);
    if (!res.ok) expect(res.conflicts[0]?.messageAr.length).toBeGreaterThan(0);
  });

  it('and it never refuses what the real desk would allow: a rule bound to a person the browser does not know is accepted (the server judges her hours)', () => {
    const h = createHistory({ document: EMPTY_DOC, context: clientContext(AT) });
    const res = edit(h, { kind: 'SAVE_RULE', rule: ruleOf('r1'), assignment: { userIds: ['someone-the-browser-never-heard-of'], roleIds: [] } }, { at: 1 });
    expect(res.ok).toBe(true);
  });
});

const DIRS = ['state', 'versions'].map((d) => join(process.cwd(), 'src', 'components', 'confirmation', 'rules-editor', 'simple', d));
const FILES = DIRS.flatMap((dir) =>
  readdirSync(dir)
    .filter((n) => /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) && !/\.fixture\.ts$/.test(n))
    .map((n): [string, string] => [n, readFileSync(join(dir, n), 'utf8')]),
);
const code = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('the state and the versions hold no customer and talk to one door', () => {
  it('found its own files', () => {
    expect(FILES.length).toBeGreaterThanOrEqual(10);
  });

  it('names no customer field, and draws no id of a person (a version shows when, never who)', () => {
    const customer = /\b(?:customer\w*|phone\w*|mobile|address\w*|whatsapp|email|byUserId|userName)\b|زبون|زبائن|هاتف|رقم الجوال/i;
    expect(FILES.filter(([n, src]) => n !== 'types.ts' && customer.test(code(src))).map(([n]) => n)).toEqual([]);
  });

  it('the only address it calls is the engine\'s door; it reaches no model and runs no conflict checker', () => {
    expect(ENGINE_DOOR).toBe('/api/settings/confirmation-center/rules-engine');
    for (const [n, src] of FILES) {
      expect(code(src), n).not.toMatch(/\/api\/(?!settings\/confirmation-center\/rules-engine)|aiChat|openai|glm\.|findEngineConflicts\s*\(|\bfetch\s*\(/);
    }
  });

  it('every write goes through the door as the whole draft judged by the server (RESTORE) or a revert — never a rule removal of its own', () => {
    const door = FILES.find(([n]) => n === 'door.ts')?.[1] ?? '';
    expect(door).toMatch(/kind: 'RESTORE'/);
    expect(door).toMatch(/action: 'revert'/);
    for (const [n, src] of FILES) expect(code(src), n).not.toMatch(/REMOVE_RULE/);
  });

  it('the door it calls asks `rules_view` to read and `rules_edit` to write, so an agent never reaches it', () => {
    const route = readFileSync(join(process.cwd(), 'src/app/api/settings/confirmation-center/rules-engine/route.ts'), 'utf8');
    expect(route).toMatch(/export async function GET[\s\S]*?requireRulesView\(\)/);
    expect(route).toMatch(/export async function PUT[\s\S]*?requireRulesEdit\(\)/);
    expect(route).toMatch(/export async function POST[\s\S]*?requireRulesEdit\(\)/);
    const catalog = readFileSync(join(process.cwd(), 'src/lib/permission-catalog.ts'), 'utf8');
    expect(catalog).toMatch(/key: 'confirmation\.rules_edit', requires: 'confirmation\.rules_view'/);
  });
});
