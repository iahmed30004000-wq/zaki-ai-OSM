'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { followWorkChanged } from '@/lib/work-changed';
import { pollGate } from '@/lib/poll-gate';
import { inBackground } from '@/lib/background-request';

/** Once a minute is fresh enough for a cart Zaki pages sends fifteen minutes after the visitor left. */
const EVERY_MS = 60_000;

/**
 * THE NUMBER ON «السلات المهجورة» IN THE MENU — the NEW carts this person may see in this store.
 *
 * Asked only while the menu draws that line (`enabled`): a person who may not open the screen never asks. A hidden tab
 * does not ask either, and a refused or failed answer leaves the badge empty rather than wrong. The minute's tick and the
 * read after her write are `inBackground` (A-134): they never send her to the sign-in or the store picker.
 */
export function useNewCartsCount(enabled: boolean): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    // A tick never asks on top of its own question (H2, 18/11 — the header polls' rule): while the last read is still out, the next tick does nothing.
    let inFlight = false;
    // What the last read told us (still out, was it slow): the read after her write asks this gate, as the shell's polls do.
    const gate = pollGate();
    const ask = async () => {
      inFlight = true;
      try {
        const res = await apiFetch('/api/abandoned-carts/summary');
        if (!res.ok) return;
        const body = (await res.json()) as { new?: unknown };
        if (alive && typeof body.new === 'number') setCount(body.new);
      } catch {
        /* the menu works without the number */
      } finally {
        inFlight = false;
      }
    };
    const read = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (inFlight) return;
      const call = ask();
      gate.follow(call, Date.now());
      return call;
    };
    void read();
    // A cart she just handled leaves the badge after her write, not a minute later (A-136): the same read, through the gate, and the
    // minute's tick right after it is skipped.
    const heard = followWorkChanged(gate, () => void inBackground(read));
    const timer = setInterval(() => {
      if (heard.tickWanted()) void inBackground(read);
    }, EVERY_MS);
    return () => {
      alive = false;
      clearInterval(timer);
      heard.stop();
    };
  }, [enabled]);

  return enabled ? count : 0;
}
