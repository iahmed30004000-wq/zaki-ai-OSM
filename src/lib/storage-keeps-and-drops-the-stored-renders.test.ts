import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * THE STORED RENDERS OF A PUBLIC IMAGE, ON A REAL DIRECTORY (A-105).
 *
 * `writeStoredVariant` keeps a render beside its original through a temporary name, `deleteStoredFile` takes the renders
 * away with their original, and a key that is not safe writes nothing.
 */

let root: string;
const KEY = 'companies/c1/products/p1/77fca75e-9831-4147-b8ef-9431e970e963.webp';

async function load() {
  vi.resetModules();
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  return import('./storage');
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'zaki-storage-'));
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});

describe('a stored render', () => {
  it('is written beside its original, complete, with no temporary file left', async () => {
    const storage = await load();
    fs.mkdirSync(path.dirname(path.join(root, 'uploads', KEY)), { recursive: true });
    expect(await storage.writeStoredVariant(`${KEY}.w320.webp`, Buffer.from('render'))).toBe(true);
    const dir = path.dirname(path.join(root, 'uploads', KEY));
    expect(fs.readdirSync(dir)).toEqual([`${path.basename(KEY)}.w320.webp`]);
    const read = await storage.readStoredFile(`${KEY}.w320.webp`);
    expect(read?.size).toBe(6);
    expect(typeof read?.mtimeMs).toBe('number');
    // Read it to the end: a stream destroyed while still opening reports an error after the directory is gone.
    const chunks: Buffer[] = [];
    for await (const c of read!.stream) chunks.push(c as Buffer);
    expect(Buffer.concat(chunks).toString()).toBe('render');
  });

  it('is refused for an unsafe key, and a disk that refuses leaves nothing behind', async () => {
    const storage = await load();
    expect(await storage.writeStoredVariant('companies/../../etc/x.w320.webp', Buffer.from('x'))).toBe(false);
    // The folder does not exist: the write fails, says so, and leaves no temporary file.
    expect(await storage.writeStoredVariant(`${KEY}.w320.webp`, Buffer.from('x'))).toBe(false);
  });

  it('goes with its original when the original is deleted — every width, and only those', async () => {
    const storage = await load();
    const dir = path.dirname(path.join(root, 'uploads', KEY));
    fs.mkdirSync(dir, { recursive: true });
    const name = path.basename(KEY);
    fs.writeFileSync(path.join(dir, name), 'original');
    for (const w of [320, 480, 640, 960]) fs.writeFileSync(path.join(dir, `${name}.w${w}.webp`), 'r');
    fs.writeFileSync(path.join(dir, 'other.webp'), 'someone else');
    await storage.deleteStoredFile(KEY);
    expect(fs.readdirSync(dir)).toEqual(['other.webp']);
  });
});
