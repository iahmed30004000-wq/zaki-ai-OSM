/**
 * HER OWN WRITE MOVES THE SHELL'S COUNTERS (A-136, audit F-49).
 *
 * The header's chips (`MyWork`), the bell and the sidebar badges (`NotificationsProvider`) and the carts badge
 * (`useNewCartsCount`) were read on their own clock only — on opening, every minute, and on a return to the tab. So she
 * confirmed her last order on «شغلي», the list under the header said N−1 at once, and the chip above it said N for up to a
 * minute.
 *
 * `apiFetch` calls `workChanged()` after every write of hers the server accepted (`res.ok`, not a read, not `background`), and
 * the three pollers listen for `WORK_CHANGED_EVENT` and read once more through the gates they already have (a hidden tab does not
 * ask, a call still out is not asked on top of).
 *
 * ── COALESCED BEFORE IT REACHES THEM ──
 * The gates stop only a hidden tab and a call still out, so an event per press would be three reads for every press of every
 * agent, on top of the desk's own read. The event is raised once, `QUIET_MS` after her LAST write: ten presses inside a second
 * are one read per poller. And at most once per `FLOOR_MS`, so a form that saves as she types does not turn three minute-long
 * polls into three ten-second ones.
 */

const WORK_CHANGED_EVENT = 'zaki:work-changed';

/** How long after her last write the counters are read again: the server has written, and a burst of presses is one read. */
const QUIET_MS = 1_500;
/** The smallest gap between two events, however many writes she makes. */
const FLOOR_MS = 10_000;

let timer: ReturnType<typeof setTimeout> | null = null;
let lastSent = 0;

/** One of her writes landed. Raises the event once things are quiet (see above); a no-op on the server. */
export function workChanged(): void {
  if (typeof window === 'undefined') return;
  if (timer) clearTimeout(timer);
  const wait = Math.max(QUIET_MS, lastSent + FLOOR_MS - Date.now());
  timer = setTimeout(() => {
    timer = null;
    lastSent = Date.now();
    window.dispatchEvent(new Event(WORK_CHANGED_EVENT));
  }, wait);
}

/** Listen for the event; returns the function that stops listening (for an effect's cleanup). */
export function onWorkChanged(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener(WORK_CHANGED_EVENT, listener);
  return () => window.removeEventListener(WORK_CHANGED_EVENT, listener);
}

/** What a poller's own gate answers (`poll-gate.ts`), named here so this module stays import-free. */
interface Gate {
  busy(now: number): boolean;
  tooSoonAfterSlow(now: number): boolean;
}

/**
 * HOW A POLLER HEARS THE EVENT — one rule for the bell, the work chips and the carts badge.
 *
 * The read the event asks for goes through the poller's own gate: not while the tab is hidden, not on top of a call still
 * out, and not while the server was slow (`tooSoonAfterSlow`, the rule every automatic call keeps). And it PUSHES the next
 * tick: a tick less than `FLOOR_MS` after such a read is skipped (`tickWanted`), so her write adds a read instead of adding
 * one and keeping the minute's as well.
 */
export function followWorkChanged(gate: Gate, read: () => void): { stop: () => void; tickWanted: () => boolean } {
  let readAt = 0;
  const stop = onWorkChanged(() => {
    const now = Date.now();
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (gate.busy(now) || gate.tooSoonAfterSlow(now)) return;
    readAt = now;
    read();
  });
  return { stop, tickWanted: () => Date.now() - readAt >= FLOOR_MS };
}
