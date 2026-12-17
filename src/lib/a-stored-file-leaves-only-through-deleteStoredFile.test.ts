import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stripComments } from '@/lib/guard-source';

/**
 * A STORED FILE LEAVES ONLY THROUGH `deleteStoredFile` (F44-2, F-44 / A-105).
 *
 * A public picture keeps up to four saved renders beside it (`<file>.w<width>.webp`). They go with their original only
 * in `deleteStoredFile` (`storage.ts`); any other way of removing a file leaves them behind, and nothing sweeps them.
 * So no code under `src/` removes a file itself: no `unlink`, `rm`, `rmdir` (or their `Sync` forms), no reference to
 * them that could be passed along (`promisify(fs.unlink)`, `fs.promises['unlink']`), no import or destructure that
 * names one (`import { unlink as drop }`, `const { unlink: drop } = fs.promises`), and no shell `rm`
 * (`spawn('rm', …)`, `'rm -f …'`).
 *
 * Comments are not code: a whole-line comment is blanked before the rules read the file. A comment at the END of a
 * line of code (`x(); // fs.unlink(p)`) is not blanked, so it counts as a removal — the safe side: move the comment
 * above the line.
 *
 * The storage module is the one place allowed. The other entries are files that are not uploads at all, each with
 * the number of removals it holds today and why — a new removal in them fails too, and an entry that no longer
 * removes anything must leave the list.
 *
 * That `deleteStoredFile` takes the renders with it is proven on a real directory in
 * `storage-keeps-and-drops-the-stored-renders.test.ts` («goes with its original when the original is deleted»).
 */

const STORAGE_MODULE = '/src/lib/storage.ts';

const NOT_UPLOADS: Record<string, { hits: number; why: string }> = {
  '/src/lib/backup.ts': {
    hits: 5,
    why: 'database dump files in the backup folder, never under uploads/: a dump pg_dump failed on or never started is removed (F-45), an unreadable dump is removed, and dumps beyond BACKUP_KEEP are pruned',
  },
};

const REMOVERS = '(?:unlink|unlinkSync|rm|rmSync|rmdir|rmdirSync)';
const RULES: { name: string; re: RegExp }[] = [
  { name: 'a removal is called', re: new RegExp(`(?<![\\w$])${REMOVERS}\\s*\\(`) },
  { name: 'a removal is referenced', re: new RegExp(`\\.\\s*${REMOVERS}(?![\\w$])`) },
  {
    // Renamed or not: `import { unlink as drop } from 'fs'`, `const { unlink: drop } = fs.promises`, `= require('fs')`.
    // Any destructure that names a remover counts, whatever it is taken from — the safe side.
    name: 'a removal is imported or destructured',
    re: new RegExp(`\\{[^}]*(?<![\\w$])${REMOVERS}(?![\\w$])[^}]*\\}\\s*(?:=|from\\s*['"](?:node:)?fs(?:/promises)?['"])`),
  },
  { name: 'a removal is taken by its name in brackets', re: new RegExp(`\\[\\s*['"\`]${REMOVERS}['"\`]\\s*\\]`) },
  { name: 'a shell rm', re: /['"`]rm(?:\s|['"`])/ },
];
/** The rule that can span lines (an import written one name per line). */
const IMPORT_RULE = RULES[2];

function sourceFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (/\.(ts|tsx|js|mjs|cjs)$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) out.push(p);
    }
  };
  walk(path.join(process.cwd(), 'src'));
  return out;
}

/** `flat` is the file with its comments already blanked (`stripComments`, once per file). */
function removalsIn(flat: string): { line: number; rule: string; text: string }[] {
  const found: { line: number; rule: string; text: string }[] = [];
  const lines = flat.split('\n');
  lines.forEach((text, i) => {
    // One finding per line: `fs.rmSync(` is both called and referenced, and it is one removal.
    const rule = RULES.find((r) => r.re.test(text));
    if (rule) found.push({ line: i + 1, rule: rule.name, text: text.trim() });
  });
  // An import spread over several lines: judged once, as a whole, and counted on its first line.
  const multi = new RegExp(IMPORT_RULE.re.source, 'g');
  for (const m of flat.matchAll(multi)) {
    if (!m[0].includes('\n')) continue;
    const line = flat.slice(0, m.index).split('\n').length;
    found.push({ line, rule: IMPORT_RULE.name, text: m[0].replace(/\s+/g, ' ') });
  }
  return found;
}

describe('a stored file leaves only through deleteStoredFile', () => {
  // Each file is read and stripped ONCE; every rule below reads `flat`.
  const files = sourceFiles().map((p) => {
    const flat = stripComments(fs.readFileSync(p, 'utf8'));
    return { rel: `/${path.relative(process.cwd(), p).split(path.sep).join('/')}`, flat, hits: removalsIn(flat) };
  });

  it('reads the whole source tree', () => {
    expect(files.length).toBeGreaterThan(1000);
    expect(files.some((f) => f.rel === STORAGE_MODULE)).toBe(true);
  });

  it('no file outside the storage module removes a file itself', () => {
    const offenders = files
      .filter((f) => f.rel !== STORAGE_MODULE && !(f.rel in NOT_UPLOADS))
      .flatMap((f) => f.hits.map((h) => `${f.rel}:${h.line} — ${h.rule}: ${h.text}`));
    expect(offenders).toEqual([]);
  });

  it('a file that is not an upload holds exactly the removals it is listed with', () => {
    for (const [rel, entry] of Object.entries(NOT_UPLOADS)) {
      const file = files.find((f) => f.rel === rel);
      expect(file, `${rel} is listed but does not exist — take it off the list`).toBeDefined();
      expect(entry.why.length).toBeGreaterThan(20);
      expect(file!.hits.map((h) => `${rel}:${h.line} — ${h.text}`), entry.why).toHaveLength(entry.hits);
    }
  });

  it('the storage module is where the removals are', () => {
    expect(files.find((f) => f.rel === STORAGE_MODULE)!.hits.length).toBeGreaterThan(0);
  });

  it('every route that deletes an image or font row takes its file through deleteStoredFile', () => {
    const rowDeleters = files.filter((f) => /\.(productImage|storeFont)\.(delete|deleteMany)\s*\(/.test(f.flat));
    expect(rowDeleters.map((f) => f.rel).sort()).toEqual([
      '/src/app/api/products/[id]/images/[imageId]/route.ts',
      '/src/app/api/stores/fonts/[id]/route.ts',
    ]);
    const productRoute = files.find((f) => f.rel === '/src/app/api/products/[id]/route.ts');
    expect(productRoute).toBeDefined();
    for (const f of [...rowDeleters, productRoute!]) expect(f.flat, f.rel).toMatch(/await deleteStoredFile\(/);
  });

  it('the rules catch what they are written for, and not the words around them', () => {
    const caught = (s: string) => removalsIn(stripComments(s)).length;
    expect(caught("await fs.promises.unlink(p);")).toBe(1);
    expect(caught("fs.rmSync(dir, { recursive: true });")).toBe(1);
    expect(caught("await rm(p, { force: true });")).toBe(1);
    expect(caught("const drop = promisify(fs.unlink);")).toBe(1);
    expect(caught("import { unlink as drop } from 'node:fs/promises';")).toBe(1);
    expect(caught("import {\n  readFile,\n  rm,\n} from 'fs/promises';")).toBe(1);
    expect(caught("execFile('rm -f ' + p);")).toBe(1);
    expect(caught("const { unlink: drop } = fs.promises;")).toBe(1);
    expect(caught("const { rmSync } = require('fs');")).toBe(1);
    expect(caught("spawn('rm', ['-f', p]);")).toBe(1);
    expect(caught("execFile(\"rm\", [p]);")).toBe(1);
    expect(caught("await fs.promises['unlink'](p);")).toBe(1);
    expect(caught("fs[\"rmSync\"](p);")).toBe(1);
    expect(caught("async function save(unlink = false) { return unlink ? 1 : 0; }")).toBe(0);
    expect(caught("fetch('/api/finance/statements/1/park-unlinked'); confirm(x); form(y);")).toBe(0);
    expect(caught('// fs.unlink(p) in a comment')).toBe(0);
    // A comment after code on the same line is not blanked: it counts (the safe side — see the header).
    expect(caught('x(); // fs.unlink(p)')).toBe(1);
  });
});

describe('a settlement proof leaves through the same door', () => {
  let root: string | null = null;
  const provider = process.env.STORAGE_PROVIDER;
  afterEach(() => {
    vi.restoreAllMocks();
    if (provider === undefined) delete process.env.STORAGE_PROVIDER;
    else process.env.STORAGE_PROVIDER = provider;
    if (root) fs.rmSync(root, { recursive: true, force: true });
    root = null;
  });

  const REVISION = '5b1e7c2a-3f4d-4e8a-9c0b-1d2e3f4a5b6c';

  /** A proof folder with the proof, a revised proof of the same receipt (`r1-<uuid>.pdf`) and another receipt's. */
  async function setUp(storageProvider: string | undefined) {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zaki-proof-'));
    if (storageProvider === undefined) delete process.env.STORAGE_PROVIDER;
    else process.env.STORAGE_PROVIDER = storageProvider;
    vi.resetModules();
    vi.spyOn(process, 'cwd').mockReturnValue(root);
    const { removeProofFile } = await import('./settlement-proof');
    const dir = path.join(root, 'uploads', 'companies', 'c1', 'settlement', 's1', 'receipts');
    fs.mkdirSync(dir, { recursive: true });
    for (const name of ['r1.pdf', `r1-${REVISION}.pdf`, 'r2.pdf']) fs.writeFileSync(path.join(dir, name), name);
    return { removeProofFile, dir };
  }

  it('removeProofFile takes the proof away and nothing beside it — not even its own revision', async () => {
    const { removeProofFile, dir } = await setUp(undefined);
    await removeProofFile('companies/c1/settlement/s1/receipts/r1.pdf');
    await removeProofFile('companies/c1/settlement/s1/receipts/gone.pdf'); // already gone: no throw
    await removeProofFile('companies/../../etc/passwd'); // unsafe: nothing
    expect(fs.readdirSync(dir).sort()).toEqual([`r1-${REVISION}.pdf`, 'r2.pdf']);
  });

  it('removes nothing when the storage is not the local disk', async () => {
    const { removeProofFile, dir } = await setUp('s3');
    await removeProofFile('companies/c1/settlement/s1/receipts/r1.pdf');
    expect(fs.readdirSync(dir).sort()).toEqual([`r1-${REVISION}.pdf`, 'r1.pdf', 'r2.pdf']);
  });
});
