'use client';

import React from 'react';
import { RiArrowDownLine, RiArrowUpLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';

/**
 * THE TWO ARROWS OF A LONG LIST OF CARDS: «السطر المفتوح السابق / التالي».
 *
 * A statement of a hundred lines is a hundred cards, and the ones still waiting for an answer are scattered among the ones already
 * answered. The arrows carry the person from the card she is on to the previous or next one that is STILL OPEN, without a hand on
 * the scroll bar — the list keeps its place when she answers (the rows are swapped in place), and these move it only when she asks.
 *
 * `keys` are the open cards in the order they are drawn. A card is found by the `data-row-key` the kit's `Rows` puts on it (on the
 * desk's table and the phone's cards alike — only one of them is on screen, so the one that is laid out is the one scrolled to).
 * «The one she is on» is whichever sits at the top of the window; a jump lands a card there (`scroll-mt-24`), so the next press
 * moves on from it and never back to it.
 */

/** A card whose top is this far down (or more) is «below the one I am on»; this far up (or more) is «above». */
const ABOVE = 60;
const BELOW = 100;

/** The elements actually laid out, by key — the desk's row or the phone's card — read in ONE pass over the page per press. */
function laidOutByKey(): Map<string, HTMLElement> {
  const found = new Map<string, HTMLElement>();
  // Compared as text, not built into a selector: a key is whatever the screen calls its rows, and needs no escaping this way.
  for (const el of document.querySelectorAll<HTMLElement>('[data-row-key]')) {
    const key = el.getAttribute('data-row-key');
    if (key && !found.has(key) && el.getClientRects().length > 0) found.set(key, el);
  }
  return found;
}

export function OpenCardArrows({ keys, label }: { keys: string[]; label?: string }) {
  // The card the last press carried her to. A card near the END of the page cannot be scrolled up to the top, so it would be found
  // again by every press and the arrow would never move on; while that card is still in the window it is «the one she is on».
  const landedOn = React.useRef<string | null>(null);
  function go(direction: 1 | -1) {
    const laidOut = laidOutByKey();
    const tops = keys
      .map((key) => ({ key, el: laidOut.get(key) ?? null }))
      .filter((x): x is { key: string; el: HTMLElement } => !!x.el)
      .map((x) => ({ ...x, top: x.el.getBoundingClientRect().top }));
    const here = (x: { key: string; top: number }) =>
      x.key === landedOn.current && x.top >= -ABOVE && x.top < window.innerHeight;
    const target =
      direction === 1
        ? tops.find((x) => x.top > BELOW && !here(x))
        : [...tops].reverse().find((x) => x.top < ABOVE && !here(x));
    if (target) landedOn.current = target.key;
    target?.el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  if (keys.length === 0) return null;
  return (
    <div className="sticky top-2 z-20 flex flex-wrap items-center justify-end gap-2 px-4 py-2" data-open-card-arrows="">
      <span className="text-note text-[var(--sys-muted-foreground)]">
        {label ?? 'بلا بتّ'}: <span className="tabular-nums">{keys.length}</span>
      </span>
      <Button type="button" variant="secondary" size="sm" onClick={() => go(-1)} aria-label="السطر المفتوح السابق">
        <RiArrowUpLine className="h-4 w-4" aria-hidden />
        السابق
      </Button>
      <Button type="button" variant="secondary" size="sm" onClick={() => go(1)} aria-label="السطر المفتوح التالي">
        <RiArrowDownLine className="h-4 w-4" aria-hidden />
        التالي
      </Button>
    </div>
  );
}
