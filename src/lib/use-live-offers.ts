'use client';

import { useEffect, useMemo, useState } from 'react';

/**
 * AN OFFER THAT HAS ENDED LEAVES THE PAGE ON ITS OWN (F44-1 / A-106).
 *
 * A cached landing page is built once and served until something refreshes it, and nothing runs at the moment an offer
 * reaches its `endsAt` (the jobs worker is a separate process and cannot refresh a page). So the page hides an ended
 * offer itself, in the browser, by `endsAt` — the same column the countdown and the order door read. The door already
 * refuses an ended offer (`public-order.ts`), so this only stops the page from offering what it would refuse.
 *
 *   · Before the first effect nothing is hidden: the server's HTML and the first client render are the same, so the
 *     page hydrates without a mismatch. An ended offer disappears right after mount.
 *   · A timer is set for the NEXT ending, so a visitor who keeps the page open sees the offer go at its moment.
 *   · An offer with no `endsAt` never ends. A list that never ends anything is returned as it came (same array), so
 *     a page with no timed offer renders exactly as before.
 */
export interface MaybeTimed {
  endsAt?: Date | string | number | null;
}

const MAX_TIMER_MS = 2_147_483_647; // setTimeout's ceiling (about 24.8 days)

function endMs(o: MaybeTimed): number | null {
  if (o.endsAt === null || o.endsAt === undefined) return null;
  const ms = o.endsAt instanceof Date ? o.endsAt.getTime() : new Date(o.endsAt).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/** The offers still running at `now` (ms), in their order. Same array when none has ended. */
export function offersLiveAt<T extends MaybeTimed>(offers: T[], now: number): T[] {
  const live = offers.filter((o) => {
    const end = endMs(o);
    return end === null || end > now;
  });
  return live.length === offers.length ? offers : live;
}

/** The soonest ending still ahead of `now`, or null when no running offer is timed. */
export function nextEndingAfter(offers: MaybeTimed[], now: number): number | null {
  let soonest: number | null = null;
  for (const o of offers) {
    const end = endMs(o);
    if (end !== null && end > now && (soonest === null || end < soonest)) soonest = end;
  }
  return soonest;
}

export function useLiveOffers<T extends MaybeTimed>(offers: T[]): T[] {
  // null = «not yet looked at the clock» (the server render and the first client render).
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    // A page with no timed offer has nothing to watch: no state change, no timer, no extra render.
    if (!offers.some((o) => endMs(o) !== null)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      if (timer) clearTimeout(timer);
      const t = Date.now();
      setNow(t);
      const next = nextEndingAfter(offers, t);
      if (next !== null) timer = setTimeout(tick, Math.min(next - t + 50, MAX_TIMER_MS));
    };
    tick();
    // A sleeping or backgrounded tab fires its timer late: look again when it comes back.
    const onVisible = () => { if (document.visibilityState === 'visible') tick(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [offers]);

  // One array per (offers, clock) — a consumer's effects and memos do not re-run on every render of the form.
  return useMemo(() => (now === null ? offers : offersLiveAt(offers, now)), [offers, now]);
}
