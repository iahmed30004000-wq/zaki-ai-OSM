// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch, setPageStore } from './api-client';
import { STORE_CHANGED_AR, STORE_CHANGED_EVENT } from './store-header';

/**
 * F-08 · A-123 — every WRITE from a page says which store the page was drawn for; a read does not; and a 409 STORE_CHANGED is a sentence and an event, never a silent success.
 */

afterEach(() => {
  setPageStore(null);
  vi.unstubAllGlobals();
});

const stub = (status = 200, body: unknown = {}) => {
  const f = vi.fn(async (_u: string, _i?: RequestInit) => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', f);
  return f;
};
const sentHeader = (f: ReturnType<typeof stub>) => new Headers((f.mock.calls[0][1] as RequestInit).headers).get('x-zaki-store');

describe('apiFetch and the page store', () => {
  it('a write carries the store the page was drawn for', async () => {
    setPageStore('store-a');
    const f = stub();
    await apiFetch('/api/orders/1', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    expect(sentHeader(f)).toBe('store-a');
    expect(new Headers((f.mock.calls[0][1] as RequestInit).headers).get('content-type')).toBe('application/json');
  });

  it('a read does not (the cookie alone says what it reads)', async () => {
    setPageStore('store-a');
    const f = stub();
    await apiFetch('/api/orders');
    expect(sentHeader(f)).toBeNull();
  });

  it('a page that was drawn for no store (login, the picker) sends nothing', async () => {
    const f = stub();
    await apiFetch('/api/orders/1', { method: 'POST' });
    expect(sentHeader(f)).toBeNull();
  });

  it('never to another site', async () => {
    setPageStore('store-a');
    const f = stub();
    await apiFetch('https://elsewhere.example/x', { method: 'POST' });
    expect(sentHeader(f)).toBeNull();
  });

  it('NEGATIVE: a 409 STORE_CHANGED throws the sentence and tells the shell', async () => {
    setPageStore('store-a');
    stub(409, { code: 'STORE_CHANGED', errorAr: STORE_CHANGED_AR });
    const heard = vi.fn();
    window.addEventListener(STORE_CHANGED_EVENT, heard);
    await expect(apiFetch('/api/orders/1', { method: 'PATCH' })).rejects.toThrow(STORE_CHANGED_AR);
    expect(heard).toHaveBeenCalledTimes(1);
    window.removeEventListener(STORE_CHANGED_EVENT, heard);
  });

  it('any other 409 is handed back as before', async () => {
    stub(409, { code: 'VERSION_CONFLICT' });
    const res = await apiFetch('/api/orders/1', { method: 'PATCH' });
    expect(res.status).toBe(409);
  });
});
