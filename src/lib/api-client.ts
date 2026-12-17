/**
 * Shared fetch wrappers for client components.
 * - apiFetch: same-origin credentials by default; on 401 redirects to /login
 *   (layout dir/lang untouched) and throws a user-facing Arabic message.
 * - apiJson: parses JSON and throws a readable error from errorAr/error fields.
 * - All requests carry a 15s timeout via AbortSignal.timeout, merged with any
 *   caller-provided signal so a caller abort also cancels the request. A call
 *   that is slow by nature (handing a few parcels to a courier) names its own
 *   wait with `timeoutMs`; nothing else gets more than 15s.
 * - A request nobody pressed for (a screen's own timer) is `background`: see
 *   `TimedInit` below and `background-request.ts`.
 */

import { STORE_CHANGED_AR, STORE_CHANGED_CODE, STORE_CHANGED_EVENT, STORE_HEADER } from './store-header';
import { workChanged } from './work-changed';
import { isBackgroundNow, SESSION_DOUBT_EVENT } from './background-request';

const REQUEST_TIMEOUT_MS = 15_000;

/**
 * The store this page was DRAWN for (F-08 · A-123). The chosen store is one cookie for the whole browser, so a second tab can move it under a page that stays open; a write from the old page must not land in the new store.
 * The shell sets it once (`setPageStore`); every write (not a read) from then on carries it in `x-zaki-store`, and the server refuses with 409 `STORE_CHANGED` when the cookie holds another store.
 * No page store set (the login screens, the picker, tests) = no header = as before.
 */
let pageStore: string | null = null;
export function setPageStore(storeId: string | null): void {
  pageStore = storeId && storeId.trim() ? storeId.trim() : null;
}
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** What a caller may add to a `RequestInit`: how long THIS request may take, and whether anybody pressed for it. */
type TimedInit = RequestInit & {
  timeoutMs?: number;
  /**
   * A REQUEST NOBODY PRESSED FOR (A-134, audit F-49) — a screen's own timer, a return to the tab, a lock kept alive while
   * she works. Left out, it is whatever the caller is running inside (`inBackground`, `background-request.ts`): the timer
   * loaders are marked once where they are driven, not at every call.
   *
   * Sending the tab to the sign-in on a 401, or to the store picker on a 400 that says the store is missing, is right for a
   * press and wrong for a request nobody made: it throws away whatever is being typed, at a moment she pressed nothing
   * (`poll-timeout.ts` says the same of the header's polls). With `background: true` that 401 / 400 is handed back to the
   * caller like any other refusal — `apiJson` throws it with its status, a screen's quiet read keeps what is drawn — and
   * the shell's own «who am I» re-read (`AppContext`) is what decides that she was really signed out.
   * It is not her action either, so it does not move the shell's counters (`work-changed.ts`).
   */
  background?: boolean;
  /**
   * A POST that only ASKS — a search, a preview, a dry run (A-136): the server writes nothing, so the shell's counters are
   * not read again for it. Stripped before the request leaves, like `background`. `a-write-that-only-asks-is-quiet.test.ts`
   * holds the known ones to it.
   */
  quiet?: boolean;
};

/** Merge the timeout signal (the default, or the caller's own) with a caller-provided signal. */
function withTimeout(signal?: AbortSignal | null, timeoutMs: number = REQUEST_TIMEOUT_MS): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!signal) return timeoutSignal;
  // AbortSignal.any is widely available; fall back for older runtimes
  if (typeof (AbortSignal as any).any === 'function') {
    return (AbortSignal as any).any([signal, timeoutSignal]);
  }
  // Small combined-abort helper: abort when either source fires
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) controller.abort();
  else signal.addEventListener('abort', abort, { once: true });
  timeoutSignal.addEventListener('abort', abort, { once: true });
  return controller.signal;
}

export async function apiFetch(input: string, init?: TimedInit): Promise<Response> {
  let res: Response;
  // Read at once, before any await: `inBackground` marks only what is begun synchronously inside it.
  const { timeoutMs, background = isBackgroundNow(), quiet = false, ...rest } = init ?? {};
  // Same-origin writes only: a header must never travel to another site.
  if (pageStore && !READ_METHODS.has((rest.method ?? 'GET').toUpperCase()) && input.startsWith('/') && !input.startsWith('//') && !input.includes('\\')) {
    const headers = new Headers(rest.headers);
    if (!headers.has(STORE_HEADER)) headers.set(STORE_HEADER, pageStore);
    rest.headers = headers;
  }
  try {
    res = await fetch(input, {
      credentials: 'same-origin',
      ...rest,
      signal: withTimeout(rest.signal, timeoutMs),
    });
  } catch (e: any) {
    // Timeout abort surfaces as AbortError ("signal timed out" for AbortSignal.timeout)
    if (e?.name === 'AbortError' || e?.name === 'TimeoutError') {
      throw new Error('انتهت مهلة الطلب. تحقق من الاتصال وحاول مجدداً.');
    }
    throw e;
  }
  /*
   * THE THREE REFUSALS THAT MEAN SOMETHING TO THE TAB — 401, 400 and 409 — each read the body's `code`, once, here.
   * `Promise.resolve().then`: a response that cannot be cloned or parsed (a test's stand-in) reads as «no code», never a throw.
   * (One read for the three — the same three reads were written out three times, and this file sits on «طلباتي»'s budget.)
   */
  const status = res.status;
  const code =
    status === 401 || status === 400 || status === 409
      ? await Promise.resolve()
          .then(() => res.clone().json())
          .then((d: { code?: string }) => d?.code)
          .catch(() => undefined)
      : undefined;
  if (status === 401) {
    // Session expired — hard redirect to login; keeps app dir/rtl untouched.
    // ONLY a real 401: a 503 (SERVICE_BUSY — the database did not answer, the owner's ruling 4/11) is returned to the
    // caller like any other refusal, because a busy server is not a sign-out.
    // When a newer sign-in on a third device ended this one, the login page says so (`?replaced=1`) — a background request too:
    // that session is over for certain. Any OTHER 401 on a background request is handed back (see `background` above), and the
    // shell asks «who am I» at once (`SESSION_DOUBT_EVENT`): a tab whose session ended does not keep customers' names on
    // screen until the next minute or the next press.
    if (background && code !== 'SESSION_REPLACED') {
      window.dispatchEvent(new Event(SESSION_DOUBT_EVENT));
      return res;
    }
    window.location.href = code === 'SESSION_REPLACED' ? '/login?replaced=1' : '/login';
    throw new Error('انتهت الجلسة، جارٍ إعادة التوجيه');
  }
  // Country/store selection missing or revoked (src/lib/geo-context.ts) —
  // back to the picker instead of showing a half-scoped screen. Never for a background request: the refusal is the caller's.
  if (!background && (code === 'CONTEXT_REQUIRED' || code === 'STORE_REQUIRED') && status === 400) {
    window.location.href = '/entry';
    throw new Error('يجب اختيار البلد والمتجر');
  }
  // The store changed in another window (F-08): nothing was written. The shell hears it and says so with a reload button; the caller gets the sentence.
  if (status === 409 && code === STORE_CHANGED_CODE) {
    window.dispatchEvent(new CustomEvent(STORE_CHANGED_EVENT));
    throw new Error(STORE_CHANGED_AR);
  }
  // Her own write landed: the header's counters read again, once she stops pressing (A-136, `work-changed.ts`).
  if (res.ok && !background && !quiet && !READ_METHODS.has((rest.method ?? 'GET').toUpperCase())) workChanged();
  return res;
}

/**
 * WHAT THE SERVER SAID WHEN IT SAID NO — in Arabic, or the fallback.
 *
 * A board that reads its numbers with `res.ok` and does nothing else draws a
 * refusal as zeros: «٠ طلب، ٠٪» is a statement about the shop, and a 403 is
 * not. The screens that read a response by hand say what came back with this.
 */
export async function saidBy(res: Response, fallback: string): Promise<string> {
  const data = await res.json().catch(() => ({}));
  const said = (data as { errorAr?: unknown }).errorAr;
  return typeof said === 'string' && said ? said : fallback;
}

export async function apiJson<T>(input: string, init?: TimedInit): Promise<T> {
  const res = await apiFetch(input, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    /*
     * The body travels with the error. Some refusals carry more than one sentence — the shipment door answers
     * `exceptions` (order by order, with the reason of each) beside its generic line — and a screen that only
     * ever saw `message` could only show the generic one. Read as `(e as { data?: ... }).data`; no new export,
     * so the many tests that stand in for this module keep working.
     */
    throw Object.assign(
      new Error((data as any).errorAr || (data as any).error || `HTTP ${res.status}`),
      { status: res.status, data }
    );
  }
  return data as T;
}
