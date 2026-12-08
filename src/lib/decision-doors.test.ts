import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DECISION_DOORS } from './decision-doors';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE («call logging» C1, the doors) — every writer of «مؤكَّد» / «مرفوض» is the guard's or is declared.
 *   1. a file that writes a confirmation or a rejection and is not in `DECISION_DOORS` fails this test;
 *   2. a declared door that no longer writes one (a dead entry) fails it;
 *   3. a HUMAN_GATED door really calls `assertCallLoggedBeforeDecision`; an AUTOMATION door never does (a bot is not bound);
 *   4. the detector sees a write and ignores a where-clause and a `null`.
 * ═══════════════════════════════════════════════════════════════════════
 */
const ROOT = join(__dirname, '..', '..');

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sources(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(relative(ROOT, full).split('\\').join('/'));
  }
  return out;
}

/** The text of every `data: { … }` / `updateData = { … }` / `columns: { … }` block. */
function dataBlocks(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\b(?:data|updateData|columns):\s*\{/g)) {
    let depth = 1;
    let i = (m.index ?? 0) + m[0].length;
    const start = i;
    while (i < text.length && depth > 0) {
      if (text[i] === '{') depth++;
      else if (text[i] === '}') depth--;
      i++;
    }
    out.push(text.slice(start, i));
  }
  return out;
}

/** A write of a decision: a data block that sets CONFIRMED/REJECTED (or the dynamic `target`) or stamps `confirmedAt`, or an `endOrder` that ends as REJECTED/«target». */
export function writesADecision(text: string): boolean {
  const inData = dataBlocks(text).some(
    (b) => /\bconfirmationStatus:\s*(?:'(?:CONFIRMED|REJECTED)'|target\b)/.test(b) || /\bconfirmedAt:\s*(?!null\b|undefined\b)[^\s,}]/.test(b)
  );
  const assigned = /\bupdateData\.(?:confirmationStatus|confirmedAt)\s*=\s*(?!null\b)/.test(text);
  const ends = /\bendAs:\s*[^\n]*(?:REJECTED|target)/.test(text);
  return inData || assigned || ends;
}

const files = sources(join(ROOT, 'src'));
const writers = files.filter((f) => writesADecision(readFileSync(join(ROOT, f), 'utf8')));

describe('every door that decides an order is the guard’s or is declared', () => {
  it('no undeclared file writes a confirmation or a rejection', () => {
    expect(writers.filter((f) => !(f in DECISION_DOORS)), 'declare it in decision-doors.ts or send it through call-before-decision.ts').toEqual([]);
  });
  it('a declared door still writes one (no dead entries)', () => {
    expect(Object.keys(DECISION_DOORS).filter((f) => !writers.includes(f))).toEqual([]);
  });
  it('every HUMAN_GATED door asks the guard, and no AUTOMATION door does', () => {
    for (const [file, door] of Object.entries(DECISION_DOORS)) {
      const asks = /assertCallLoggedBeforeDecision\(/.test(readFileSync(join(ROOT, file), 'utf8'));
      if (door.kind === 'HUMAN_GATED') expect(asks, `${file} must call the guard`).toBe(true);
      if (door.kind === 'AUTOMATION') expect(asks, `${file} is a bot door: it is not bound`).toBe(false);
    }
  });
  it('the detector sees a write and ignores a where-clause and a null', () => {
    expect(writesADecision("tx.order.update({ where: { id }, data: { confirmationStatus: 'CONFIRMED' } })")).toBe(true);
    expect(writesADecision("tx.order.update({ where: { id }, data: { confirmedAt: now } })")).toBe(true);
    expect(writesADecision("endOrder({ endAs: 'REJECTED' })")).toBe(true);
    expect(writesADecision("db.order.findMany({ where: { confirmationStatus: 'CONFIRMED' } })")).toBe(false);
    expect(writesADecision('tx.order.update({ where: { id }, data: { confirmedAt: null } })')).toBe(false);
  });
});
