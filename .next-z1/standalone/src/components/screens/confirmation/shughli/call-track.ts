/**
 * WHICH CALL THE TRACKER IS ABOUT — counted from the order's own contact log plus the press she has just made, which may not have landed yet. Pure.
 *
 * A call is one «اتصال» press: an `OPENED` line by phone. The log's times are the SERVER's; everything here is answered on the PHONE's clock (`offsetMs` is
 * server minus phone), which is also the clock the call helper stamps its reading with. Display only: the call proof is the server's.
 */
export interface LoggedLine {
  result?: string;
  contactMethod?: string;
  createdAt?: string;
}

/** A line this close to the press (or after it) is that press, landed. */
const SAME_PRESS_MS = 5_000;

export interface TrackedCall {
  /** The call's number on this order, from 1. */
  number: number;
  /** When it started, on the phone's clock. */
  startedAt: number;
}

export function trackedCall(ask: {
  lines: readonly LoggedLine[];
  /** Her latest press on this screen (phone clock), if she made one since it was drawn. */
  pressedAt: number | null;
  /** When she took the order (server time): a call from before is not hers now. */
  claimedAt: string | null;
  offsetMs: number;
}): TrackedCall | null {
  const presses = ask.lines
    .filter((l) => l.result === 'OPENED' && l.contactMethod === 'PHONE' && typeof l.createdAt === 'string')
    .map((l) => Date.parse(l.createdAt!) - ask.offsetMs)
    .filter((t) => Number.isFinite(t))
    .sort((a, b) => a - b);
  const last = presses.length ? presses[presses.length - 1] : null;
  if (ask.pressedAt !== null) {
    const landed = last !== null && last >= ask.pressedAt - SAME_PRESS_MS;
    return { number: presses.length + (landed ? 0 : 1), startedAt: landed ? Math.min(last, ask.pressedAt) : ask.pressedAt };
  }
  if (last === null) return null;
  const claimed = ask.claimedAt ? Date.parse(ask.claimedAt) - ask.offsetMs : null;
  if (claimed !== null && Number.isFinite(claimed) && last < claimed - SAME_PRESS_MS) return null;
  return { number: presses.length, startedAt: last };
}
