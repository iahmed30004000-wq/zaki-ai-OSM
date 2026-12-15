import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * «حركات المتجر» — THE ERP CLIENT AND THE KEPT PAGE (S29)
 *
 *  · The address and the read key come from the SITE's sealed settings only — a server variable of the same name is never read — and the key is sent as a bearer and nowhere else.
 *  · The client never throws: not configured, refused key, timeout, network error, a redirect, a wrong shape — each is a word.
 *  · An answer is checked against the contract; one bad row spoils the page; only the contract's seven fields are kept (a stray `customer` is dropped on the floor).
 *  · The first page of every good read is kept; when the ERP does not answer, THAT page comes back marked stale with its time; a later page has nothing kept.
 *  · The wallet filter is applied to what came back; no balance exists anywhere in the answer.
 * ═════════════════════════════════════════════════════════════════
 */
const h = vi.hoisted(() => ({ site: new Map<string, string>() }));
vi.mock('../integration-settings', () => ({ getSiteSetting: async (k: string) => h.site.get(k) ?? null }));
vi.mock('../system-settings', () => ({ readSystemSetting: async () => undefined, updateSystemSetting: async () => undefined }));

import { ERP_MAX_BODY_BYTES, ERP_TIMEOUT_MS, fetchStoreMovements, readMovementsPage } from './erp-client';
import { erpBaseOf } from './erp-base';
import { keptKey, loadStoreMovements } from './store-movements';

const item = (n: number, over: Record<string, unknown> = {}) => ({ number: `E-${n}`, wallet_id: n % 2 ? 'w1' : 'w2', direction: 'OUT' as 'IN' | 'OUT', amount: '12.750', currency: 'JOD', type: 'مصروف', occurred_on: '2026-12-10', ...over });
const bytes = (text: string) => new ReadableStream<Uint8Array>({ start: (c) => { c.enqueue(new TextEncoder().encode(text)); c.close(); } });
const ok = (body: unknown, status = 200) => ({ ok: status < 400, status, body: bytes(JSON.stringify(body)) });

beforeEach(() => {
  h.site.clear();
  h.site.set('ERP_BASE_URL', 'https://erp.example.test/');
  h.site.set('ERP_READ_KEY', 'read-key-123456');
  delete process.env.ERP_BASE_URL;
  delete process.env.ERP_READ_KEY;
});

describe('the connection comes from the site only', () => {
  it('asks the store’s door with the bearer, a limit and the store — and nothing else leaks into the url', async () => {
    const fetcher = vi.fn(async () => ok({ items: [item(1)], next_cursor: null }));
    const r = await fetchStoreMovements({ storeId: 's1', from: '2026-12-01', to: 'junk', cursor: '77' }, fetcher as never);
    expect(r).toEqual({ ok: true, items: [item(1)], next_cursor: null });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, { headers: Record<string, string>; redirect: string }];
    expect(url).toBe('https://erp.example.test/api/v1/store-movements?store_id=s1&limit=50&from=2026-12-01&cursor=77');
    expect(init.headers.Authorization).toBe('Bearer read-key-123456');
    expect(init.redirect).toBe('error'); // a redirect would carry the key to another host
  });

  it('NEGATIVE: a server variable is never the answer — with nothing saved on the site it is «not configured» and no call is made', async () => {
    h.site.clear();
    process.env.ERP_BASE_URL = 'https://env.example.test';
    process.env.ERP_READ_KEY = 'env-key-123456';
    const fetcher = vi.fn();
    expect(await fetchStoreMovements({ storeId: 's1' }, fetcher as never)).toEqual({ ok: false, reason: 'NOT_CONFIGURED' });
    expect(fetcher).not.toHaveBeenCalled();
    delete process.env.ERP_BASE_URL;
    delete process.env.ERP_READ_KEY;
  });

  it('an address that is not https (but a local one, off production) or carries a path is not an address', () => {
    expect(erpBaseOf('https://erp.example.test/', true)).toBe('https://erp.example.test');
    expect(erpBaseOf('https://erp.example.test:8443', true)).toBe('https://erp.example.test:8443');
    expect(erpBaseOf('http://localhost:3140', false)).toBe('http://localhost:3140');
    for (const bad of ['http://erp.example.test', 'https://erp.example.test/api', 'ftp://x', 'erp.example.test', '', null, 'https://user:pw@erp.example.test', 'https://erp.example.test?x=1']) expect(erpBaseOf(bad as string | null, false), String(bad)).toBeNull();
  });

  it('the server never dials the loopback, a private or link-local address, an IP literal or an internal name — and localhost never in production', () => {
    for (const bad of [
      'https://127.0.0.1', 'https://10.0.0.5', 'https://192.168.1.10:8443', 'https://172.16.0.1', 'https://169.254.169.254', 'https://[::1]', 'https://[::ffff:169.254.169.254]', 'https://[fd00::1]',
      'https://8.8.8.8', 'https://2130706433', 'https://0x7f.0.0.1', 'https://localhost', 'https://erp.local', 'https://erp.internal', 'https://intranet', 'https://foo.localhost', 'http://localhost:3140', 'http://127.0.0.1',
    ]) expect(erpBaseOf(bad, true), `${bad} in production`).toBeNull();
    for (const bad of ['https://127.0.0.1', 'https://10.0.0.5', 'https://169.254.169.254', 'https://[::1]', 'https://localhost', 'http://127.0.0.1']) expect(erpBaseOf(bad, false), `${bad} off production`).toBeNull();
  });
});

describe('it never throws — every failure is a word', () => {
  it.each([
    ['a refused key', () => ok({}, 401), 'DENIED'],
    ['a forbidden key', () => ok({}, 403), 'DENIED'],
    ['a server error', () => ok({}, 500), 'UNREACHABLE'],
    ['a network error', () => Promise.reject(new Error('ECONNREFUSED erp.example.test')), 'UNREACHABLE'],
    ['an answer that is not the contract’s', () => ok({ rows: [] }), 'BAD_ANSWER'],
    ['an answer that is not JSON', () => ({ ok: true, status: 200, body: bytes('<html>not json') }), 'BAD_ANSWER'],
  ])('%s', async (_n, make, reason) => {
    expect(await fetchStoreMovements({ storeId: 's1' }, (async () => make()) as never)).toEqual({ ok: false, reason });
  });

  it('an answer bigger than the cap is refused before it is parsed, by its stated length and by the bytes actually read', async () => {
    const big = JSON.stringify({ items: [], next_cursor: null, pad: 'x'.repeat(ERP_MAX_BODY_BYTES) });
    const declared = { ok: true, status: 200, headers: { get: () => String(ERP_MAX_BODY_BYTES + 1) }, body: bytes('{"items":[],"next_cursor":null}') };
    expect(await fetchStoreMovements({ storeId: 's1' }, (async () => declared) as never)).toEqual({ ok: false, reason: 'BAD_ANSWER' });
    const read = { ok: true, status: 200, body: bytes(big) };
    expect(await fetchStoreMovements({ storeId: 's1' }, (async () => read) as never)).toEqual({ ok: false, reason: 'BAD_ANSWER' });
  });

  it('a call that never answers is cut at the timeout', async () => {
    vi.useFakeTimers();
    try {
      const fetcher = (_u: string, init: { signal: AbortSignal }) => new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted'))));
      const pending = fetchStoreMovements({ storeId: 's1' }, fetcher as never);
      await vi.advanceTimersByTimeAsync(ERP_TIMEOUT_MS + 1);
      expect(await pending).toEqual({ ok: false, reason: 'UNREACHABLE' });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the answer is read, not trusted', () => {
  it('keeps the seven fields of the contract and drops anything else', () => {
    const page = readMovementsPage({ items: [{ ...item(1), customer_name: 'x', balance: '9' }], next_cursor: '5' });
    expect(page).toEqual({ items: [item(1)], next_cursor: '5' });
    expect(JSON.stringify(page)).not.toContain('customer');
    expect(JSON.stringify(page)).not.toContain('balance');
  });

  it('one row that does not fit spoils the page', () => {
    for (const bad of [{ amount: 12.75 }, { amount: '12,5' }, { direction: 'SIDEWAYS' }, { currency: 'jod' }, { occurred_on: 'yesterday' }, { number: '' }, { wallet_id: 3 }]) {
      expect(readMovementsPage({ items: [item(1), item(2, bad)], next_cursor: null }), JSON.stringify(bad)).toBeNull();
    }
    expect(readMovementsPage({ items: [], next_cursor: 5 })).toBeNull();
  });
});

describe('the last page seen', () => {
  const kept = { asOf: '2026-12-10T08:00:00.000Z', items: [item(1), item(2)], next_cursor: '9' };
  const now = () => new Date('2026-12-10T09:00:00.000Z');
  const base = { companyId: 'c1', storeId: 's1', linkedWalletIds: ['w1', 'w2'] };

  it('a good first page is kept (once, until it changes or grows old)', async () => {
    const keep = vi.fn(async () => undefined);
    const fetchPage = vi.fn(async () => ({ ok: true as const, items: [item(1)], next_cursor: null }));
    const v = await loadStoreMovements(base, { fetchPage, readKept: async () => undefined, keep, now });
    expect(v).toMatchObject({ items: [item(1)], stale: false, reason: null, nextCursor: null });
    expect(keep).toHaveBeenCalledWith(keptKey('c1', 's1'), { asOf: now().toISOString(), items: [item(1)], next_cursor: null });
    keep.mockClear();
    await loadStoreMovements(base, { fetchPage, readKept: async () => ({ asOf: '2026-12-10T08:55:00.000Z', items: [item(1)], next_cursor: null }), keep, now });
    expect(keep).not.toHaveBeenCalled(); // the same answer five minutes later: not written again
  });

  it('a later page and a day filter are never kept', async () => {
    const keep = vi.fn(async () => undefined);
    const fetchPage = vi.fn(async () => ({ ok: true as const, items: [item(3)], next_cursor: null }));
    await loadStoreMovements({ ...base, cursor: '9' }, { fetchPage, readKept: async () => undefined, keep, now });
    await loadStoreMovements({ ...base, from: '2026-12-01' }, { fetchPage, readKept: async () => undefined, keep, now });
    expect(keep).not.toHaveBeenCalled();
  });

  it('the ERP does not answer: the last page comes back, stale, with its time and the reason', async () => {
    const v = await loadStoreMovements(base, { fetchPage: async () => ({ ok: false as const, reason: 'UNREACHABLE' as const }), readKept: async () => kept, keep: async () => undefined, now });
    expect(v).toEqual({ items: [item(1), item(2)], nextCursor: '9', stale: true, asOf: kept.asOf, reason: 'UNREACHABLE' });
  });

  it('nothing kept, or a later page: the reason alone, no invented rows', async () => {
    const down = async () => ({ ok: false as const, reason: 'DENIED' as const });
    expect(await loadStoreMovements(base, { fetchPage: down, readKept: async () => undefined, keep: async () => undefined, now })).toEqual({ items: [], nextCursor: null, stale: false, asOf: null, reason: 'DENIED' });
    expect(await loadStoreMovements({ ...base, cursor: '9' }, { fetchPage: down, readKept: async () => kept, keep: async () => undefined, now })).toMatchObject({ items: [], stale: false, reason: 'DENIED' });
  });

  it('a kept page that no longer fits the contract is ignored, and a database that fails never breaks a good read', async () => {
    const down = async () => ({ ok: false as const, reason: 'UNREACHABLE' as const });
    expect(await loadStoreMovements(base, { fetchPage: down, readKept: async () => ({ asOf: 'x', items: [{ bad: 1 }] }), keep: async () => undefined, now })).toMatchObject({ items: [], stale: false });
    const good = async () => ({ ok: true as const, items: [item(1)], next_cursor: null });
    const v = await loadStoreMovements(base, { fetchPage: good, readKept: async () => { throw new Error('db'); }, keep: async () => { throw new Error('db'); }, now });
    expect(v.items).toEqual([item(1)]);
  });

  it('the wallet filter is applied to what came back, fresh or kept', async () => {
    const good = async () => ({ ok: true as const, items: [item(1), item(2), item(3)], next_cursor: null });
    expect((await loadStoreMovements({ ...base, walletId: 'w2' }, { fetchPage: good, readKept: async () => undefined, keep: async () => undefined, now })).items.map((m) => m.number)).toEqual(['E-2']);
    const down = async () => ({ ok: false as const, reason: 'UNREACHABLE' as const });
    expect((await loadStoreMovements({ ...base, walletId: 'w1' }, { fetchPage: down, readKept: async () => kept, keep: async () => undefined, now })).items.map((m) => m.number)).toEqual(['E-1']);
  });

  it('only the wallets linked to this store are shown — with no filter, fresh or kept', async () => {
    const good = async () => ({ ok: true as const, items: [item(1), item(2), item(3, { wallet_id: 'other-store-wallet' })], next_cursor: null });
    expect((await loadStoreMovements(base, { fetchPage: good, readKept: async () => undefined, keep: async () => undefined, now })).items.map((m) => m.number)).toEqual(['E-1', 'E-2']);
    const keptOther = { ...kept, items: [item(1), item(3, { wallet_id: 'other-store-wallet' })] };
    const down = async () => ({ ok: false as const, reason: 'UNREACHABLE' as const });
    expect((await loadStoreMovements(base, { fetchPage: down, readKept: async () => keptOther, keep: async () => undefined, now })).items.map((m) => m.number)).toEqual(['E-1']);
    expect((await loadStoreMovements({ ...base, linkedWalletIds: [] }, { fetchPage: good, readKept: async () => undefined, keep: async () => undefined, now })).items).toEqual([]);
    // a wallet filter cannot widen it either
    expect((await loadStoreMovements({ ...base, walletId: 'other-store-wallet' }, { fetchPage: good, readKept: async () => undefined, keep: async () => undefined, now })).items).toEqual([]);
  });

  it('no balance is anywhere in the view', async () => {
    const v = await loadStoreMovements(base, { fetchPage: async () => ({ ok: true as const, items: [item(1)], next_cursor: null }), readKept: async () => undefined, keep: async () => undefined, now });
    expect(JSON.stringify(v)).not.toMatch(/balance|رصيد/i);
  });
});
