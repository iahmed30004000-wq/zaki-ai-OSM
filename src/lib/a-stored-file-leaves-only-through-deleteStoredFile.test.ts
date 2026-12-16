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
 * them that could be passed along (`promisify(fs.unlink)`), no import of them from `fs`, and no shell `rm`.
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
    hits: 3,
    why: 'database dump files in the backup folder, never under uploads/: an unreadable dump is removed, and dumps beyond BACKUP_KEEP are pruned',
  },
};

const REMOVERS = '(?:unlink|unlinkSync|rm|rmSync|rmdir|rmdirSync)';
const RULES: { name: string; re: RegExp }[] = [
  { name: 'a removal is called', re: new RegExp(`(?<![\\w$])${REMOVERS}\\s*\\(`) },
  { name: 'a removal is referenced', re: new RegExp(`\\.\\s*${REMOVERS}(?![\\w$])`) },
  {
    name: 'a removal is imported from fs',
    re: new RegExp(`\\{[^}]*(?<![\\w$])${REMOVERS}(?![\\w$])[^}]*\\}\\s*(?:from\\s*|=\\s*require\\(\\s*)['"](?:node:)?fs(?:/promises)?['"]`),
  },
  { name: 'a shell rm', re: /['"`]rm\s/ },
];

function sourceFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx|js|mjs|cjs)$/.test(name) && !/\.(test|spec)\./.test(name)) out.push(p);
    }
  };
  walk(path.join(process.cwd(), 'src'));
  return out;
}

function removalsIn(src: string): { line: number; rule: string; text: string }[] {
  const found: { line: number; rule: string; text: string }[] = [];
  const lines = stripComments(src).split('\n');
  lines.forEach((text, i) => {
    // One finding per line: `fs.rmSync(` is both called and referenced, and it is one removal.
    const rule = RULES.find((r) => r.re.test(text));
    if (rule) found.push({ line: i + 1, rule: rule.name, text: text.trim() });
  });
  // An import spread over several lines: judged once, as a whole, and counted on its first line.
  const flat = stripComments(src);
  const multi = new RegExp(RULES[2].re.source, 'g');
  for (const m of flat.matchAll(multi)) {
    if (!m[0].includes('\n')) continue;
    const line = flat.slice(0, m.index).split('\n').length;
    found.push({ line, rule: RULES[2].name, text: m[0].replace(/\s+/g, ' ') });
  }
  return found;
}

describe('a stored file leaves only through deleteStoredFile', () => {
  const files = sourceFiles().map((p) => ({
    rel: `/${path.relative(process.cwd(), p).split(path.sep).join('/')}`,
    hits: removalsIn(fs.readFileSync(p, 'utf8')),
  }));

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
    const rowDeleters = files.filter((f) => {
      const src = stripComments(fs.readFileSync(path.join(process.cwd(), f.rel), 'utf8'));
      return /\.(productImage|storeFont)\.(delete|deleteMany)\s*\(/.test(src);
    });
    expect(rowDeleters.map((f) => f.rel).sort()).toEqual([
      '/src/app/api/products/[id]/images/[imageId]/route.ts',
      '/src/app/api/stores/fonts/[id]/route.ts',
    ]);
    for (const f of [...rowDeleters.map((r) => r.rel), '/src/app/api/products/[id]/route.ts']) {
      expect(fs.readFileSync(path.join(process.cwd(), f), 'utf8'), f).toMatch(/await deleteStoredFile\(/);
    }
  });

  it('the rules catch what they are written for, and not the words around them', () => {
    const caught = (s: string) => removalsIn(s).length;
    expect(caught("await fs.promises.unlink(p);")).toBe(1);
    expect(caught("fs.rmSync(dir, { recursive: true });")).toBe(1);
    expect(caught("await rm(p, { force: true });")).toBe(1);
    expect(caught("const drop = promisify(fs.unlink);")).toBe(1);
    expect(caught("import { unlink as drop } from 'node:fs/promises';")).toBe(1);
    expect(caught("import {\n  readFile,\n  rm,\n} from 'fs/promises';")).toBe(1);
    expect(caught("execFile('rm -f ' + p);")).toBe(1);
    expect(caught("async function save(unlink = false) { return unlink ? 1 : 0; }")).toBe(0);
    expect(caught("fetch('/api/finance/statements/1/park-unlinked'); confirm(x); form(y);")).toBe(0);
    expect(caught('// fs.unlink(p) in a comment')).toBe(0);
  });
});

describe('a settlement proof leaves through the same door', () => {
  let root: string | null = null;
  afterEach(() => {
    vi.restoreAllMocks();
    if (root) fs.rmSync(root, { recursive: true, force: true });
    root = null;
  });

  it('removeProofFile takes the proof away and nothing beside it', async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zaki-proof-'));
    vi.resetModules();
    vi.spyOn(process, 'cwd').mockReturnValue(root);
    const { removeProofFile } = await import('./settlement-proof');
    const dir = path.join(root, 'uploads', 'companies', 'c1', 'settlement', 's1', 'receipts');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'r1.pdf'), 'paper');
    fs.writeFileSync(path.join(dir, 'r2.pdf'), 'another');
    await removeProofFile('companies/c1/settlement/s1/receipts/r1.pdf');
    await removeProofFile('companies/c1/settlement/s1/receipts/gone.pdf'); // already gone: no throw
    await removeProofFile('companies/../../etc/passwd'); // unsafe: nothing
    expect(fs.readdirSync(dir)).toEqual(['r2.pdf']);
  });
});
