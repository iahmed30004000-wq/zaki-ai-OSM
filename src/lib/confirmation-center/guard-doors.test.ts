import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GUARD_DOORS } from './guard-doors';

const ROOT = join(__dirname, '..', '..', '..');

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sources(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(relative(ROOT, full).split('\\').join('/'));
  }
  return out;
}

/** A write: `claimedById: <something>` inside a `data: { … }` block (a where-clause is a read and is not counted); null / undefined is a release, not a hand-out. */
export function handsOut(text: string): boolean {
  for (const m of text.matchAll(/\bdata:\s*\{/g)) {
    let depth = 1;
    let i = (m.index ?? 0) + m[0].length;
    const start = i;
    while (i < text.length && depth > 0) {
      if (text[i] === '{') depth++;
      else if (text[i] === '}') depth--;
      i++;
    }
    if (/\bclaimedById:\s*(?!null\b|undefined\b)[^\s,}]/.test(text.slice(start, i))) return true;
  }
  return false;
}

describe('every door that hands an order to an agent is the guard or is declared', () => {
  const writers = sources(join(ROOT, 'src')).filter((f) => handsOut(readFileSync(join(ROOT, f), 'utf8')));

  it('no undeclared file writes claimedById to a user', () => {
    expect(writers.filter((f) => !(f in GUARD_DOORS)), 'declare it in guard-doors.ts or send it through the pull').toEqual([]);
  });
  it('a declared door still exists and still hands out (no dead entries)', () => {
    const declaredButGone = Object.keys(GUARD_DOORS).filter((f) => !writers.includes(f));
    expect(declaredButGone).toEqual([]);
  });
  it('the detector sees a hand-out and ignores a where-clause and a release', () => {
    expect(handsOut('db.order.update({ where: { id }, data: { claimedById: user.id } })')).toBe(true);
    expect(handsOut('db.order.update({ where: { claimedById: u }, data: { claimedById: null } })')).toBe(false);
  });
});
