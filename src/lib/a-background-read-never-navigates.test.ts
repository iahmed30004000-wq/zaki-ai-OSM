// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import React from 'react';
import { apiFetch, apiJson } from './api-client';
import { inBackground } from './background-request';
import { dashboardFiles, stripComments } from './guard-source';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * A READ NOBODY PRESSED FOR NEVER SENDS HER AWAY FROM WHAT SHE IS TYPING (A-134, audit F-49 — the part D-46 does not wait for).
 *
 * `apiFetch` sends the tab to /login on a 401 and to /entry on a 400 that says the store is missing. Right for a press. But ten
 * screens read on a timer through it — the orders list under an open «طلب سريع جديد», «شغلي»'s queue, the dashboard, the
 * carts badge of every sidebar… — so a context changed in another tab, or a session ended from outside, sent her away 30 to
 * 120 seconds later, at a moment she pressed nothing, and the order she was typing was gone.
 *
 * A background request hands that refusal back to the caller like any other; the shell's own «who am I» re-read decides that
 * she was really signed out. The places that drive such requests say so once (`inBackground`: `useLiveRefresh`'s tick and
 * return, the carts badge's minute, the lock's heartbeat), and `apiFetch` also takes `background: true` from a caller.
 * (Where the sign-in brings her back to is D-46's, not built.)
 * ═══════════════════════════════════════════════════════════════════════
 */

let href = '';
beforeEach(() => {
  href = '';
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      get href() {
        return href;
      },
      set href(to: string) {
        href = to;
      },
    },
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const answer = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));

describe('apiFetch with `background: true`', () => {
  it('a 401 is handed back, and the tab stays where it is', async () => {
    answer(401, { error: 'Unauthorized' });
    const res = await apiFetch('/api/orders', { background: true });
    expect(res.status).toBe(401);
    expect(href, 'قراءة خلفية ودّتها على صفحة الدخول وهي عم تكتب').toBe('');
  });

  it('a 400 «choose the store» is handed back too — no trip to the picker', async () => {
    for (const code of ['STORE_REQUIRED', 'CONTEXT_REQUIRED']) {
      answer(400, { error: 'x', code });
      const res = await apiFetch('/api/confirmation/queue', { background: true });
      expect(res.status).toBe(400);
      expect(href, code).toBe('');
    }
  });

  it('and through `apiJson` it is an error the screen\u2019s quiet read already catches, with its status', async () => {
    answer(401, { error: 'Unauthorized', errorAr: 'انتهت الجلسة' });
    await expect(apiJson('/api/confirmation/health', { background: true })).rejects.toMatchObject({ status: 401 });
    expect(href).toBe('');
  });

  it('NEGATIVE: a press (no `background`) still goes to sign in, and to the picker, as before', async () => {
    answer(401, { error: 'Unauthorized' });
    await expect(apiFetch('/api/orders')).rejects.toThrow();
    expect(href).toBe('/login');
    answer(400, { error: 'x', code: 'STORE_REQUIRED' });
    await expect(apiFetch('/api/orders')).rejects.toThrow();
    expect(href).toBe('/entry');
  });

  it('and `background` is never sent to the server as part of the request', async () => {
    const seen = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', seen);
    await apiFetch('/api/orders', { background: true });
    expect(Object.keys(seen.mock.calls[0][1] ?? {})).not.toContain('background');
  });
});

describe('a request begun inside `inBackground` is a background one, with no flag at the call', () => {
  it('a 401 and a missing store are handed back — and only what was begun inside it', async () => {
    answer(401, { error: 'Unauthorized' });
    const res = await inBackground(() => apiFetch('/api/orders'));
    expect(res.status).toBe(401);
    expect(href).toBe('');
    answer(400, { error: 'x', code: 'STORE_REQUIRED' });
    await expect(inBackground(() => apiJson('/api/confirmation/queue'))).rejects.toMatchObject({ status: 400 });
    expect(href).toBe('');
    // Outside it again: a press.
    await expect(apiFetch('/api/orders')).rejects.toThrow();
    expect(href).toBe('/entry');
  });

  it('`useLiveRefresh`: the tick and the return never navigate; the opening still does (it is a press)', async () => {
    vi.useFakeTimers();
    answer(401, { error: 'Unauthorized' });
    const loads: string[] = [];
    function Screen() {
      useLiveRefresh(
        async () => {
          try {
            await apiJson('/api/orders');
          } catch (e) {
            loads.push(String((e as { status?: number }).status ?? 'redirect'));
          }
        },
        { everyMs: 30_000 }
      );
      return null;
    }
    render(React.createElement(Screen));
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    expect(href, 'الفتحة ضغطة: بتودّي على الدخول متل قبل').toBe('/login');
    href = '';
    await act(async () => void (await vi.advanceTimersByTimeAsync(30_000)));
    expect(href, 'دقّة الساعة ودّتها على صفحة الدخول وهي عم تكتب').toBe('');
    await act(async () => void (await vi.advanceTimersByTimeAsync(4_000)));
    await act(async () => void window.dispatchEvent(new Event('focus')));
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    expect(href, 'الرجوع للنافذة ودّاها على صفحة الدخول').toBe('');
    expect(loads).toEqual(['redirect', '401', '401']);
  });
});

/** From the `(` at `open`, the text up to its matching `)`. */
function argsAt(src: string, open: number): string {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '(') depth++;
    else if (src[i] === ')' && --depth === 0) return src.slice(open + 1, i);
  }
  return src.slice(open + 1);
}

/** The first argument of an argument list (up to the first comma at depth 0). */
function firstArg(args: string): string {
  let depth = 0;
  for (let i = 0; i < args.length; i++) {
    const c = args[i];
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (c === ',' && depth === 0) return args.slice(0, i).trim();
  }
  return args.trim();
}

const CLIENT_CALL = /\bapi(?:Fetch|Json)\s*(?:<[^>()]*>)?\s*\(/;

/**
 * Does this loader begin its client call before anything it awaits? (`inBackground` marks only what is begun synchronously.)
 * `null` = it calls no client itself.
 */
function reachesTheClientFirst(body: string): boolean | null {
  const m = CLIENT_CALL.exec(body);
  if (!m) return null;
  const before = body.slice(0, m.index).replace(/await\s*$/, '');
  return !/\bawait\b|\.then\(|setTimeout\(|queueMicrotask\(/.test(before);
}

/** The body of `const <name> = useCallback(…)` in `src`, or null. */
function callbackBody(src: string, name: string): string | null {
  const def = new RegExp(`const\\s+${name}\\s*=\\s*useCallback\\s*\\(`).exec(src);
  return def ? argsAt(src, def.index + def[0].length - 1) : null;
}

/** Loaders that read through a callback of their own: the callback the loader hands the work to. */
const HANDS_IT_DOWN: Record<string, { loader: string; callback: string }> = {
  '/src/components/screens/OrdersScreen.tsx': { loader: 'loadOrdersRef.current(', callback: 'loadOrders' },
};

/**
 * Loaders whose read is a plain `fetch` — which never navigates, so the mark does not matter — in a file that uses the client for
 * its presses only: the loader, and the read it reaches.
 */
const READS_WITH_PLAIN_FETCH: Record<string, { loader: string; read: string }> = {
  '/src/components/screens/ProductDetailScreen.tsx': { loader: 'loadProduct()', read: 'const res = await fetch(`/api/products/${productId}`);' },
};

/**
 * RETURN-ONLY LOADERS NOT YET PROVEN (no `everyMs`: read on opening and on a return to the tab). The return is marked too, but
 * these read through a helper the guard cannot follow, or await something first, so their return read may still navigate as it
 * always did. The list may only shrink: a file that starts to pass must leave it. A TIMER loader (`everyMs`) is never allowed here.
 */
const RETURN_ONLY_UNPROVEN = new Set([
  '/src/components/screens/AiSettingsScreen.tsx',
  '/src/components/screens/AppErrorsScreen.tsx',
  '/src/components/screens/CampaignsScreen.tsx',
  '/src/components/screens/ChangeRequestsScreen.tsx',
  '/src/components/screens/ConfirmationMineScreen.tsx',
  '/src/components/screens/CustomersScreen.tsx',
  '/src/components/screens/FinanceProfitScreen.tsx',
  '/src/components/screens/InstalledAppsScreen.tsx',
  '/src/components/screens/InventoryMovementsScreen.tsx',
  '/src/components/screens/PerformanceScreen.tsx',
  '/src/components/screens/PreparationScreen.tsx',
  '/src/components/screens/ShipmentsNewScreen.tsx',
  '/src/components/screens/StoreMenusScreen.tsx',
  '/src/components/screens/StoreThemeScreen.tsx',
  '/src/hooks/usePagedList.ts',
]);

describe('every loader `useLiveRefresh` drives reaches the client before it awaits anything', () => {
  it('a timer loader (`everyMs`) always, a return-only loader unless it is on the shrinking list — so the mark is on its read', () => {
    const bad: string[] = [];
    const unproven = new Set<string>();
    let timers = 0;
    let all = 0;
    for (const f of dashboardFiles('both')) {
      const src = stripComments(f.src);
      const usesClient = /\bapi(?:Fetch|Json)\b/.test(src.replace(/import[^;]*;/g, ''));
      for (const m of src.matchAll(/\buseLiveRefresh\s*\(/g)) {
        const args = argsAt(src, m.index + m[0].length - 1);
        if (!usesClient) continue; // the screen reads with a client that never navigates (e.g. `screenApi`)
        const timer = /\beveryMs\b/.test(args);
        all++;
        if (timer) timers++;
        const first = firstArg(args);
        let body = /^[A-Za-z_$][\w$]*$/.test(first) ? callbackBody(src, first) : first;
        let verdict = body === null ? false : reachesTheClientFirst(body);
        const down = HANDS_IT_DOWN[f.rel];
        if (verdict === null && down && body!.includes(down.loader)) {
          body = callbackBody(src, down.callback) ?? '';
          verdict = reachesTheClientFirst(body);
        }
        if (verdict === true) continue;
        const plain = READS_WITH_PLAIN_FETCH[f.rel];
        if (verdict === null && plain && body!.includes(plain.loader) && src.includes(plain.read)) continue;
        if (!timer && RETURN_ONLY_UNPROVEN.has(f.rel)) {
          unproven.add(f.rel);
          continue;
        }
        bad.push(
          `${f.rel}: «${first.slice(0, 60)}» ${verdict === null ? 'بيقرا بدالة تانية — سمّيها بـHANDS_IT_DOWN' : 'بيستنّى شي قبل ما يقرا (أو ما انلقى) — العلامة الخلفية بتضيع'}`
        );
      }
    }
    // The nine timer loaders of the finding (its tenth is the carts badge, below), and the two of «التوزيع» F-49's first part added.
    expect(timers, 'الحارس ما لقى المحمّلات اللي بيحرسها').toBeGreaterThanOrEqual(11);
    expect(all).toBeGreaterThan(timers);
    expect(bad, bad.join('\n')).toEqual([]);
    const stale = [...RETURN_ONLY_UNPROVEN].filter((rel) => !unproven.has(rel));
    expect(stale, `صاروا مثبوتين — شيلهم من RETURN_ONLY_UNPROVEN:\n${stale.join('\n')}`).toEqual([]);
  });

  it('and the timers that are not `useLiveRefresh` — the carts badge’s minute, the lock’s heartbeat — run inside `inBackground`', () => {
    const read = (rel: string) => stripComments(dashboardFiles('both').find((f) => f.rel === rel)!.src);
    const carts = read('/src/hooks/useNewCartsCount.ts');
    expect(carts).toContain('if (heard.tickWanted()) void inBackground(read);');
    expect(carts).toContain('followWorkChanged(gate, () => void inBackground(read))');
    const lock = read('/src/hooks/useOrderOwnership.ts');
    expect(lock).toContain('setInterval(() => { void inBackground(renewLock); }, heartbeatIntervalMs)');
    expect(lock).toContain('void inBackground(renewLock).then(');
    // …and both reach the client before they await anything.
    expect(reachesTheClientFirst(carts.slice(carts.indexOf('const ask = async () =>')))).toBe(true);
    expect(reachesTheClientFirst(callbackBody(lock, 'renewLock')!)).toBe(true);
    // And the hook marks its tick and its return, never its opening.
    const hook = read('/src/hooks/useLiveRefresh.ts');
    expect(hook).toContain("why === 'first' ? loadRef.current() : inBackground(() => loadRef.current())");
  });
});
