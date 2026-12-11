import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * EVERY WRITER OF A LINE'S HOLD TELLS THE COUNTERS (step S26c-3c) — the guard of the holds, beside the guard of the shelf facts.
 *
 * `reservedQty` is the legacy's «this line holds N units». `reserveOrderLines` and `releaseOrderLines` write it and call `shadowHold` (S26b). Any OTHER place that writes it — a line edit that rewrites the lines, a swap that gives part of a
 * box away, a creation with the hold already set — moves the shelf without the counters hearing, unless it calls `shadowHold` itself (or the file is on the list below, with the reason it needs nothing).
 *
 * A file is DETECTED when a value is written to a property named `reservedQty` outside a filter (`where`, `select`…) — in a TypeScript AST, not by a text search. A detected file must call `shadowHold(` or be in `EXEMPT`;
 * an exemption whose file no longer writes it fails too (the list can only shrink).
 */
const FILTER_KEYS = new Set(['where', 'select', 'orderBy', 'include', 'OR', 'AND', 'NOT', 'some', 'every', 'none', 'groupBy', 'having', 'cursor', 'distinct']);
const ROOT = process.cwd();

function* files(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === 'node_modules' || name === '.next') continue;
      yield* files(p);
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) yield p;
  }
}
const keyName = (p: ts.PropertyName) => p.getText().replace(/['"]/g, '');

function writesAHold(path: string, text: string): boolean {
  const sf = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  let found = false;
  const inFilter = (n: ts.Node) => {
    for (let p: ts.Node | undefined = n.parent; p; p = p.parent) if (ts.isPropertyAssignment(p) && FILTER_KEYS.has(keyName(p.name))) return true;
    return false;
  };
  const visit = (n: ts.Node) => {
    if (found) return;
    if ((ts.isPropertyAssignment(n) || ts.isShorthandPropertyAssignment(n)) && keyName(n.name) === 'reservedQty' && !inFilter(n)) {
      const v = ts.isPropertyAssignment(n) ? n.initializer : undefined;
      const isSelectFlag = !!v && (v.kind === ts.SyntaxKind.TrueKeyword || v.kind === ts.SyntaxKind.FalseKeyword);
      // a value copied from another object into a type (`reservedQty: item.reservedQty` in a read model) is not a write: only an object literal that is the `data` of an order-line write counts
      let isData = false;
      for (let p: ts.Node | undefined = n.parent; p && !isData; p = p.parent) {
        if (ts.isPropertyAssignment(p) && ['data', 'create', 'update'].includes(keyName(p.name))) isData = true;
      }
      if (!isSelectFlag && isData) found = true;
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

const EXEMPT: Record<string, string> = {
  'src/lib/return-receipt.ts': 'clears the holds AFTER `shadowReturn` told the counters what came back (sound / lost): the counters move by RETURN ops, not by a release',
  'src/lib/stock-consumption.ts': 'clears the holds AFTER `shadowDeliver` told the counters what was delivered: the counters move by DELIVER, not by a release',
};

function detected(): string[] {
  const out: string[] = [];
  for (const root of ['src', 'scripts']) {
    for (const f of files(join(ROOT, root))) {
      const text = readFileSync(f, 'utf8');
      if (!/reservedQty/.test(text)) continue;
      if (writesAHold(f, text)) out.push(relative(ROOT, f).split('\\').join('/'));
    }
  }
  return out.sort();
}

describe('every writer of a line’s hold tells the counters', () => {
  const all = detected();
  it('the sweep finds the known writers (a sweep that finds nothing proves nothing)', () => {
    expect(all).toContain('src/lib/reservation.ts');
    expect(all).toContain('src/lib/stock-consumption.ts');
  });
  it('and each calls shadowHold or says why not', () => {
    const missing = all.filter((f) => !(f in EXEMPT) && !/shadowHold\(/.test(readFileSync(join(ROOT, f), 'utf8')));
    expect(missing, `a writer of reservedQty that does not call shadowHold and is not exempt:\n${missing.join('\n')}`).toEqual([]);
  });
  it('and no exemption outlives its writer', () => {
    expect(Object.keys(EXEMPT).filter((f) => !all.includes(f))).toEqual([]);
  });
});
