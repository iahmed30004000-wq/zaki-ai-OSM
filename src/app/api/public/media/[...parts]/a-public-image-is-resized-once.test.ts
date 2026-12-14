import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A PUBLIC IMAGE IS RESIZED ONCE (A-105).
 *
 * The first request for a width pays for the resize and the render is kept beside the original; the second reads the
 * stored render and never calls the resizer; `If-None-Match` answers 304; a render over the limit serves the original
 * while a stored render is still served to everybody; a replaced original drops the old render; a disk that refuses
 * costs nothing; a width off the list is the original.
 */

const CO = 'e4fcc15a-05de-48e5-80d9-37bfd191adae';
const OWNER = '22222222-2222-4222-8222-222222222222';
const FILE = '77fca75e-9831-4147-b8ef-9431e970e963.webp';
const KEY = `companies/${CO}/products/${OWNER}/${FILE}`;

const { disk, resize, state } = vi.hoisted(() => ({
  disk: new Map<string, { bytes: Buffer; mtimeMs: number }>(),
  resize: vi.fn(),
  state: { diskFull: false, company: 'co' as string | null },
}));

vi.mock('@/lib/storage', () => ({
  isSafeStorageKey: (k: string) => !k.includes('..'),
  readStoredFile: vi.fn(async (k: string) => {
    const f = disk.get(k);
    return f ? { stream: Readable.from([f.bytes]), size: f.bytes.length, mimeType: 'image/webp', mtimeMs: f.mtimeMs } : null;
  }),
  writeStoredVariant: vi.fn(async (k: string, b: Buffer) => {
    if (state.diskFull) return false;
    disk.set(k, { bytes: b, mtimeMs: 2_000 });
    return true;
  }),
}));
vi.mock('@/lib/landing-pages', () => ({ verifyPreviewToken: async () => null }));
vi.mock('@/lib/public-media-server', () => ({ publicMediaCompany: vi.fn(async () => (state.company ? CO : null)) }));
vi.mock('sharp', () => ({
  default: () => ({
    resize: () => ({ webp: () => ({ toBuffer: async () => { resize(); return Buffer.from('small'); } }) }),
  }),
}));

const get = async (qs = '?w=320', headers: Record<string, string> = {}) => {
  // The route is loaded after `resetModules`, so every test starts with fresh limiter buckets.
  const { GET } = await import('./route');
  const res = await GET(new Request(`http://localhost/api/public/media/${OWNER}/${FILE}${qs}`, { headers }), {
    params: Promise.resolve({ parts: [OWNER, FILE] }),
  });
  return { res, body: Buffer.from(await res.arrayBuffer()).toString() };
};

beforeEach(() => {
  vi.clearAllMocks();
  disk.clear();
  state.diskFull = false;
  state.company = 'co';
  disk.set(KEY, { bytes: Buffer.from('the-original-picture'), mtimeMs: 1_000 });
  vi.resetModules();
});

describe('a public image', () => {
  it('is rendered on the first request and kept; the second request does not call the resizer', async () => {
    const first = await get();
    expect(first.body).toBe('small');
    expect(resize).toHaveBeenCalledTimes(1);
    expect(disk.has(`${KEY}.w320.webp`)).toBe(true);

    const second = await get();
    expect(second.body).toBe('small');
    expect(resize).toHaveBeenCalledTimes(1);
    expect(second.res.headers.get('ETag')).toMatch(/^"/);
  });

  it('answers 304 to a matching If-None-Match, with the validator and no body', async () => {
    await get();
    const tag = (await get()).res.headers.get('ETag')!;
    const again = await get('?w=320', { 'If-None-Match': tag });
    expect(again.res.status).toBe(304);
    expect(again.body).toBe('');
    expect(again.res.headers.get('ETag')).toBe(tag);
    const other = await get('?w=320', { 'If-None-Match': '"nope"' });
    expect(other.res.status).toBe(200);
  });

  it('keeps one render per width — and a width off the list is the original, with no render', async () => {
    await get('?w=320');
    await get('?w=480');
    expect(resize).toHaveBeenCalledTimes(2);
    const off = await get('?w=777');
    expect(off.body).toBe('the-original-picture');
    expect(resize).toHaveBeenCalledTimes(2);
    expect(disk.has(`${KEY}.w777.webp`)).toBe(false);
  });

  it('the original has its own validator and answers 304 too', async () => {
    const plain = await get('');
    const tag = plain.res.headers.get('ETag')!;
    expect(tag).toBeTruthy();
    expect((await get('', { 'If-None-Match': tag })).res.status).toBe(304);
  });

  it('a replaced original is not shown through its old render', async () => {
    await get();
    disk.set(KEY, { bytes: Buffer.from('a-new-original'), mtimeMs: 9_000 });
    await get();
    expect(resize).toHaveBeenCalledTimes(2);
  });

  it('a disk that refuses the render still serves the picture, unstored', async () => {
    state.diskFull = true;
    const first = await get();
    expect(first.res.status).toBe(200);
    expect(first.body).toBe('small');
    expect(disk.has(`${KEY}.w320.webp`)).toBe(false);
  });

  it('a file that is not public is a 404 and never reaches the resizer or a 304', async () => {
    state.company = null;
    await get().then(({ res }) => expect(res.status).toBe(404));
    expect(resize).not.toHaveBeenCalled();
  });
});

describe('the limit on rendering', () => {
  it('a render over the limit serves the original, while a stored render is still served to everybody', async () => {
    // One width already rendered and kept.
    await get('?w=320');
    expect(resize).toHaveBeenCalledTimes(1);
    // Behind no trusted proxy: per-file ceiling of 8 renders a minute. Spend it on misses of other widths…
    const { RENDERS_PER_FILE_PER_MINUTE } = await import('@/lib/public-media-variants');
    for (let i = 0; i < RENDERS_PER_FILE_PER_MINUTE; i++) {
      disk.delete(`${KEY}.w480.webp`);
      await get('?w=480');
    }
    // …the next miss is over the limit: the ORIGINAL, never an empty picture.
    disk.delete(`${KEY}.w640.webp`);
    const calls = resize.mock.calls.length;
    const over = await get('?w=640');
    expect(over.res.status).toBe(200);
    expect(over.body).toBe('the-original-picture');
    expect(resize.mock.calls.length).toBe(calls);
    // The stored render of the first width is read by everybody, limit or not.
    const kept = await get('?w=320');
    expect(kept.body).toBe('small');
    expect(resize.mock.calls.length).toBe(calls);
  });
});

describe('many first requests at once', () => {
  it('wait for one resize, not one each', async () => {
    const all = await Promise.all([get(), get(), get(), get()]);
    expect(all.every((a) => a.body === 'small')).toBe(true);
    expect(resize).toHaveBeenCalledTimes(1);
  });
});

describe('the original served under a width address (over the render limit)', () => {
  it('is not kept for a day by a shared cache and carries no validator', async () => {
    const { RENDERS_PER_FILE_PER_MINUTE } = await import('@/lib/public-media-variants');
    for (let i = 0; i < RENDERS_PER_FILE_PER_MINUTE; i++) {
      disk.delete(`${KEY}.w480.webp`);
      await get('?w=480');
    }
    disk.delete(`${KEY}.w640.webp`);
    const over = await get('?w=640');
    expect(over.body).toBe('the-original-picture');
    expect(over.res.headers.get('Cache-Control')).toBe('public, max-age=60');
    expect(over.res.headers.get('ETag')).toBeNull();
  });
});
