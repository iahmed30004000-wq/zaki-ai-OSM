import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * F-49 (A-019) — EVERY DOOR THAT STAMPS A CHANGE REQUEST APPLIED ALSO WRITES ITS «طُبِّق مباشرةً».
 *
 * The raising door stores a self-decided request's sentence said as WAITING; whichever door carries it out (the order's
 * PATCH, the hold, the stand-down and its two writers, the replacement order, the courier's cancel) writes it back in the
 * same write as `appliedAt`, through `noteOnApply`. A carry-out door that stamped `appliedAt` without it would leave an
 * applied request saying it waits. This walks the source: every `orderChangeRequest.update` / `.updateMany` that writes `appliedAt`
 * also spreads `noteOnApply(`.
 *
 * ONE DECLARED EXCEPTION: the parcel swap of the statements (`parcel-swap.ts`) closes a box's requests in bulk — the PENDING
 * ones with its own sentence («نُفِّذ بتبديل الطرد»), the open approved ones by one `updateMany` over several rows, which
 * cannot write each row's own sentence. It is a money door and is not touched here (BACKLOG AU-F49-1): a self-decided
 * request it closes keeps its «waiting» sentence beside its `appliedAt`.
 */

const DECLARED = new Set(['lib/parcel-swap.ts']);

const ROOT = join(__dirname, '..');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

const stamps = walk(ROOT).flatMap((file) => {
  const src = readFileSync(file, 'utf8');
  const found: { file: string; write: string }[] = [];
  // `.update(` as well as `.updateMany(`: a stamp written through either is a carry-out (F-49 review).
  const re = /orderChangeRequest\.update(?:Many)?\(\{[\s\S]*?\n\s*\}\);/g;
  for (const m of src.matchAll(re)) {
    if (/data:\s*\{[^}]*appliedAt:\s*(new Date\(\)|at)/.test(m[0]) && !DECLARED.has(relative(ROOT, file))) {
      found.push({ file: relative(ROOT, file), write: m[0] });
    }
  }
  return found;
});

describe('the doors that carry out a change request', () => {
  it('are found (the walk reads the source it means to)', () => {
    const files = new Set(stamps.map((s) => s.file));
    expect(files.size).toBeGreaterThanOrEqual(5);
    expect([...files].some((f) => f.includes('order-cancel'))).toBe(true);
  });

  it.each(stamps.map((s) => [s.file, s.write] as const))('%s writes «طُبِّق مباشرةً» with the stamp', (_file, write) => {
    expect(write).toContain('noteOnApply(');
  });
});
