// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { failureOf, optionsOf, readLibrary, readOptions, useEditorLibrary, useEditorOptions, type LibraryAnswer, type OptionsAnswer } from './index';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * RE3b — THE EDITOR'S DATA LAYER (`rules-editor/data/**`): the typed client and the hooks RE3c/RE3d will use. No UI.
 *
 * DEFINITION OF DONE it pins:
 *  1. `readLibrary` / `readOptions` GET their own door (no body, never cached), check the SHAPE of the answer, and never throw: a failure is a value with a kind and a sentence;
 *  2. every failure has its words in Jordanian Arabic (no permission, the editor is off, unreadable, too many, no store, a bad answer, offline) — the server's own Arabic sentence
 *     wins when it sent one, and nothing English or technical ever reaches the screen;
 *  3. the hooks go loading → ready | failed, `reload` asks again, a late answer of a stale request never overwrites a newer one, and an unmounted hook sets nothing;
 *  4. the files of the layer write no class literal and name no customer field.
 * ═══════════════════════════════════════════════════════════════════════
 */
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const LIBRARY: LibraryAnswer = {
  storeId: 's1',
  engine: { enabled: true, pending: null },
  editor: { simple: true, pro: false },
  access: { canEdit: false, readOnly: true, readOnlyReasonAr: 'بتشوف القواعد وما بتقدر تعدّلها.', canReadPeople: false, peopleNoteAr: 'الأسماء مخفية.' },
  rules: [],
  plans: [],
  assignments: [{ id: 'a1', ruleId: 'r1', roleIds: [], people: [{ id: 'u1', seat: 1 }] }],
};
const OPTIONS: OptionsAnswer = {
  storeId: 's1',
  fields: [
    { key: 'order.source', noun: 'ORDER', labelAr: 'المصدر', type: 'text', operators: ['is', 'in'], source: 'LIVE', options: [{ value: 'فيسبوك', labelAr: 'فيسبوك' }] },
    { key: 'order.product', noun: 'ORDER', labelAr: 'المنتج', type: 'id', operators: ['is'], source: 'LIVE', options: [], failed: true, messageAr: 'ما قدرنا نجيب المنتجات.' },
  ],
};

const reply = (status: number, body: unknown) => Promise.resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
const fetcher = (status: number, body: unknown) => vi.fn((..._a: Parameters<typeof fetch>) => reply(status, body)) as unknown as typeof fetch & ReturnType<typeof vi.fn>;

describe('1 · the client', () => {
  it('GETs its own door, with no body and no cache, and hands back the answer', async () => {
    const f = fetcher(200, LIBRARY);
    expect(await readLibrary(f)).toEqual({ ok: true, data: LIBRARY });
    const [url, init] = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/confirmation/rules-editor/library');
    expect(init.method ?? 'GET').toBe('GET');
    expect(init.body).toBeUndefined();
    expect(init.cache).toBe('no-store');
    const o = fetcher(200, OPTIONS);
    expect(await readOptions(o)).toEqual({ ok: true, data: OPTIONS });
    expect((o as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe('/api/confirmation/rules-editor/options');
  });

  it('NEGATIVE: an answer of the wrong shape is a BAD_ANSWER, not a half-built screen', async () => {
    for (const body of [{}, { rules: 'x' }, { ...LIBRARY, rules: undefined }, { ...LIBRARY, assignments: [{ id: 'a1' }] }, { ...LIBRARY, access: null }, 'not json at all', []]) {
      const out = await readLibrary(fetcher(200, body));
      expect(out.ok).toBe(false);
      if (!out.ok) expect(out.failure.kind).toBe('BAD_ANSWER');
    }
    for (const body of [{}, { fields: 3 }, { storeId: 's1', fields: [{ key: 'x' }] }]) {
      const out = await readOptions(fetcher(200, body));
      expect(out.ok && 'ok').toBe(false);
    }
  });

  it('NEGATIVE: a fetch that throws (offline) is a value, never a throw', async () => {
    const f = vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))) as unknown as typeof fetch;
    const out = await readLibrary(f);
    expect(out).toMatchObject({ ok: false, failure: { kind: 'OFFLINE', status: null } });
  });

  it('options of a field are found by key; a field the door did not list has none', () => {
    expect(optionsOf(OPTIONS, 'order.source')?.options).toHaveLength(1);
    expect(optionsOf(OPTIONS, 'order.cancelReason')).toBeUndefined();
  });
});

describe('2 · the words of every failure', () => {
  const cases: [number, unknown, string][] = [
    [401, { error: 'Unauthorized' }, 'NO_PERMISSION'],
    [403, { error: 'Forbidden: missing required permission confirmation.rules_view' }, 'NO_PERMISSION'],
    [404, { code: 'EDITOR_OFF' }, 'EDITOR_OFF'],
    [409, { code: 'ENGINE_UNREADABLE' }, 'UNREADABLE'],
    [429, { code: 'RATE_LIMITED' }, 'TOO_MANY'],
    [400, { code: 'STORE_REQUIRED' }, 'NO_STORE'],
    [500, { error: 'Internal Server Error: ECONNRESET at pg' }, 'FAILED'],
    [502, 'upstream <html>bad gateway</html>', 'FAILED'],
  ];

  it.each(cases)('status %s → %s, in Arabic, and nothing technical', (status, body, kind) => {
    const failure = failureOf(status, body);
    expect(failure.kind).toBe(kind);
    expect(failure.status).toBe(status);
    expect(failure.messageAr).toMatch(/[؀-ۿ]/);
    expect(failure.messageAr).not.toMatch(/Forbidden|Unauthorized|ECONNRESET|html|Error|permission/i);
  });

  it('the server\'s own Arabic sentence wins when it sent one; an English one never does', () => {
    expect(failureOf(409, { code: 'ENGINE_UNREADABLE', errorAr: 'جملة من الخادم بالعربي.' }).messageAr).toBe('جملة من الخادم بالعربي.');
    expect(failureOf(403, { errorAr: 'Forbidden' }).messageAr).not.toBe('Forbidden');
  });

  it('a 403 says it is a missing permission (honest read-only), not «تعطّل» — and a 5xx says it is a fault', () => {
    expect(failureOf(403, {}).messageAr).toMatch(/صلاحية/);
    expect(failureOf(500, {}).messageAr).toMatch(/خلل|جرّب/);
  });

  it('flows through the client: a 404 EDITOR_OFF door answer is a failure of that kind', async () => {
    const out = await readOptions(fetcher(404, { code: 'EDITOR_OFF', errorAr: 'المحرر مش شغّال.' }));
    expect(out).toMatchObject({ ok: false, failure: { kind: 'EDITOR_OFF', messageAr: 'المحرر مش شغّال.', code: 'EDITOR_OFF', status: 404 } });
  });
});

describe('3 · the hooks', () => {
  it('loading → ready with the answer', async () => {
    vi.stubGlobal('fetch', fetcher(200, LIBRARY));
    const { result } = renderHook(() => useEditorLibrary());
    expect(result.current.state).toBe('loading');
    await waitFor(() => expect(result.current.state).toBe('ready'));
    expect(result.current.state === 'ready' && result.current.data).toEqual(LIBRARY);
  });

  it('loading → failed, with the failure the client built', async () => {
    vi.stubGlobal('fetch', fetcher(403, {}));
    const { result } = renderHook(() => useEditorOptions());
    await waitFor(() => expect(result.current.state).toBe('failed'));
    expect(result.current.state === 'failed' && result.current.failure.kind).toBe('NO_PERMISSION');
  });

  it('reload asks again (and shows loading while it does)', async () => {
    const f = fetcher(200, OPTIONS);
    vi.stubGlobal('fetch', f);
    const { result } = renderHook(() => useEditorOptions());
    await waitFor(() => expect(result.current.state).toBe('ready'));
    act(() => result.current.reload());
    expect(result.current.state).toBe('loading');
    await waitFor(() => expect(result.current.state).toBe('ready'));
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(2);
  });

  it('NEGATIVE: a slow stale answer never overwrites the newer one', async () => {
    let first: (r: Response) => void = () => undefined;
    const stale = new Promise<Response>((r) => (first = r));
    const calls: Promise<Response>[] = [stale, reply(200, { ...LIBRARY, storeId: 'newer' })];
    vi.stubGlobal('fetch', vi.fn(() => calls.shift()!));
    const { result } = renderHook(() => useEditorLibrary());
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.state === 'ready' && result.current.data.storeId).toBe('newer'));
    await act(async () => {
      first(new Response(JSON.stringify({ ...LIBRARY, storeId: 'stale' }), { status: 200 }));
      await stale;
    });
    expect(result.current.state === 'ready' && result.current.data.storeId).toBe('newer');
  });

  it('NEGATIVE: an unmounted hook sets nothing (no state update after unmount)', async () => {
    let resolve: (r: Response) => void = () => undefined;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((r) => (resolve = r))));
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { unmount } = renderHook(() => useEditorLibrary());
    unmount();
    await act(async () => {
      resolve(new Response(JSON.stringify(LIBRARY), { status: 200 }));
      await Promise.resolve();
    });
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});

describe('4 · the files of the layer', () => {
  const ROOT = process.cwd();
  const FOLDER = 'src/components/confirmation/rules-editor/data';
  const files = (): string[] => {
    const out: string[] = [];
    const walk = (d: string) => {
      for (const name of readdirSync(d)) {
        const p = join(d, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx|css)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(relative(ROOT, p).split(sep).join('/'));
      }
    };
    walk(join(ROOT, FOLDER));
    return out;
  };

  it('write no class literal, bring no stylesheet of their own, and name no customer field', () => {
    expect(files().length).toBeGreaterThanOrEqual(4);
    for (const file of files()) {
      const text = readFileSync(join(ROOT, file), 'utf8');
      expect(file).not.toMatch(/\.css$/);
      expect(text, `${file}: a class literal`).not.toMatch(/className=/);
      for (const word of ['phone', 'address', 'customerName', 'customer.', 'email', 'totalAmount']) expect(text, `${file}: ${word}`).not.toContain(word);
    }
  });

  it('call only the two read doors — no write verb anywhere', () => {
    for (const file of files()) {
      const text = readFileSync(join(ROOT, file), 'utf8');
      expect(text, file).not.toMatch(/method:\s*['"](POST|PUT|PATCH|DELETE)/);
      for (const m of text.matchAll(/'(\/api\/[^']+)'/g)) expect(['/api/confirmation/rules-editor/library', '/api/confirmation/rules-editor/options'], `${file}: ${m[1]}`).toContain(m[1]);
    }
  });
});
