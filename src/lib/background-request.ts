/**
 * A REQUEST NOBODY PRESSED FOR (A-134, audit F-49).
 *
 * `apiFetch` sends the tab to the sign-in on a 401 and to the store picker on a 400 that says the store is missing — right
 * for a press, wrong for a request nobody made: a screen's own timer (the orders list under an open «طلب سريع جديد»,
 * «شغلي»'s queue, the dashboard, the carts badge of every sidebar), a return to the tab, a lock kept alive while she types.
 * Those sent her away 30 to 120 seconds after a context changed in another tab, at a moment she pressed nothing, and the
 * order she was typing was gone. (`poll-timeout.ts` gives the same reason for the header's own polls.)
 *
 * The places that make such requests already exist — `useLiveRefresh`'s tick and return, the carts badge's minute, the
 * lock's heartbeat — so they say so ONCE, around the loader they call: `inBackground(() => load())`. Every `apiFetch` that
 * loader starts before its first `await` is then a background request (`apiFetch` reads `isBackgroundNow()` the moment it
 * is called, which is synchronous), with no change to any screen's own call. A loader that awaits something else first loses
 * the mark and behaves exactly as before — the safe side — and `a-background-read-never-navigates.test.ts` holds every
 * timer loader to reaching the client before its first `await`.
 *
 * Plain module state and no imports, so the client and the hook can both carry it and a test that stands in for the
 * client keeps working.
 */

let depth = 0;

/** Run `start` with every request it begins synchronously marked as background; returns what `start` returns. */
export function inBackground<T>(start: () => T): T {
  depth++;
  try {
    return start();
  } finally {
    depth--;
  }
}

/** Is a request begun right now one nobody pressed for? */
export function isBackgroundNow(): boolean {
  return depth > 0;
}

/**
 * A BACKGROUND READ WAS TOLD «SIGNED OUT» (401). It does not navigate — but a tab whose session ended must not keep orders
 * with customers' names on screen until somebody presses something. So `apiFetch` raises this, and `AppContext` asks «who am
 * I» at once (skipping its once-a-minute floor): two 401s there empty the screen and let the server send her to sign in.
 */
export const SESSION_DOUBT_EVENT = 'zaki:session-doubt';
