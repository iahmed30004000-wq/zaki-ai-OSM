import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as model from './index';

/**
 * RE3b is the MODEL of the simple editor: pure TypeScript. No React, no DOM, no network, no database, no clock and no randomness of its own — and no customer anywhere
 * (ids and engine nouns only). It reads its own source to keep it so, the way the pro model and the engine’s facts do; and it never judges a conflict itself.
 */

const DIR = join(process.cwd(), 'src', 'components', 'confirmation', 'rules-editor', 'simple', 'model');
const FILES = readdirSync(DIR)
  .filter((n) => /\.ts$/.test(n) && !/\.test\.ts$/.test(n) && !/\.fixture\.ts$/.test(n))
  .map((n): [string, string] => [n, readFileSync(join(DIR, n), 'utf8')]);
const code = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('the simple editor’s model is pure and holds no customer', () => {
  it('found its own files', () => {
    expect(FILES.length).toBeGreaterThanOrEqual(6);
  });

  it('imports no React, DOM, network, database or server code, and reads no clock, storage or randomness', () => {
    const forbidden = /from\s+['"](?:react|react-dom|next[^'"]*|@prisma[^'"]*|@\/lib\/db|[^'"]*\/db)['"]|(?<![.\w'])(?:window|localStorage|sessionStorage|navigator|globalThis)\s*[.\[]|typeof\s+(?:window|document)|\bdocument\.(?:body|cookie|getElement|querySelector|createElement|addEventListener)|\bfetch\s*\(|\bDate\.now\s*\(|\bnew Date\s*\(|Math\.random\s*\(|\bprocess\.env\b|from\s+['"]node:/;
    expect(FILES.filter(([, src]) => forbidden.test(code(src))).map(([n]) => n)).toEqual([]);
  });

  it('names no customer field: no name, phone or address of a customer exists in it', () => {
    const customer = /\b(?:customer\w*|phone\w*|mobile|address\w*|whatsapp|email)\b|زبون|زبائن|هاتف|عنوان|رقم الجوال/i;
    expect(FILES.filter(([, src]) => customer.test(code(src))).map(([n]) => n)).toEqual([]);
  });

  it('takes every judgement from the engine’s guard and never runs the conflict checker itself', () => {
    for (const [n, src] of FILES) expect(code(src), n).not.toMatch(/findEngineConflicts\s*\(/);
    const library = FILES.find(([n]) => n === 'library.ts')?.[1] ?? '';
    expect(library).toMatch(/applyChange/);
    expect(library).toMatch(/wouldConflict/);
    expect(FILES.find(([n]) => n === 'rule-form.ts')?.[1]).toMatch(/choiceBlocked/);
    expect(FILES.find(([n]) => n === 'session.ts')?.[1]).toMatch(/pro\/history/);
  });

  it('has no operation that deletes a rule', () => {
    for (const [n, src] of FILES) expect(code(src), n).not.toMatch(/REMOVE_RULE/);
  });

  it('exports exactly what the screens of RE3c/d/e need, and nothing else', () => {
    expect(Object.keys(model).sort()).toEqual(
      [
        'NO_CONFLICT_AR', 'WEEKDAYS_AR', 'bucketChips', 'canRedo', 'canUndo', 'createSession', 'describeRule', 'dropEmployee', 'emptyForm', 'employeeLeft', 'formOfRule', 'isDirty', 'libraryCards', 'markSaved',
        'moveAssignment', 'moveByKeyboard', 'perform', 'pieceOffers', 'previewDrop', 'previewOf', 'reduceForm', 'redoStep', 'removeAssignment', 'reorderSources', 'reorderStack', 'ruleOfForm', 'ruleOfSentence',
        'runOp', 'sentenceOfRule', 'sourcePills', 'stateOf', 'templateOffers', 'toggleSource', 'undoStep', 'validateForm', 'sourceParamsOf',
        // FIX-E4: the one-off's end and the schedule chips
        'DURATION_UNITS', 'END_KINDS', 'END_KIND_AR', 'UNIT_AR', 'durationParts', 'endHintAr', 'endKindOf', 'nextWeekOf', 'tomorrowOf', 'untilBucketOf', 'untilOffers',
      ].sort()
    );
  });
});
