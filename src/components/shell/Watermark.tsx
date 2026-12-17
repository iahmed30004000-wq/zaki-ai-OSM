'use client';

import React, { useSyncExternalStore } from 'react';
import { watermarkText } from '@/lib/exposure';

/**
 * A NAME IN EVERY PHOTOGRAPH OF THIS SCREEN.
 *
 * Say the true thing first: this does not stop a screenshot. Nothing a web
 * page can do stops a screenshot — there is no API, on any phone, in any
 * PWA, and even a browser that had one would not stop a second phone
 * pointed at the first. Anyone who tells you otherwise is selling
 * something.
 *
 * What it does is make a leaked image answer a question. A screen full of
 * customers' phone numbers, forwarded to a competitor, is currently an
 * anonymous image. With this it carries the name of the account that was
 * looking at it, and the hour. That does not prevent the first leak. It
 * makes the second one much less likely, which is the entire and honest
 * claim.
 *
 * It is drawn OVER everything, dialogs included, because the dialogs are
 * where a single customer's address and phone are largest on the screen.
 * It cannot be clicked, selected or copied, and there is no setting to turn
 * it off — a watermark with a switch is a watermark for the honest.
 */

/** Enough tiles to cross any screen at this angle. */
const TILES = 24;

/** The clock rounded down to its minute — the stamp prints minutes, so two reads in one render always agree. */
function thisMinute(): Date {
  return new Date(Math.floor(Date.now() / 60_000) * 60_000);
}

/** The clock as a store the watermark subscribes to: it ticks once a minute. */
function everyMinute(onTick: () => void): () => void {
  const id = setInterval(onTick, 60_000);
  return () => clearInterval(id);
}

export function Watermark({ viewer }: { viewer: { name: string; id: string } }) {
  /*
   * THE STAMP IS WRITTEN AFTER MOUNT, NEVER ON THE SERVER (F-33 · A-116).
   *
   * The stamp is the viewer's own clock, and it does not go stale on a screen left open across an afternoon. It used to be
   * computed in the first render: the server (UTC) printed «… 10:31», a browser in Damascus or Amman hydrated with «… 13:31»,
   * and React threw the whole server page away on every load of every shell page (error #418). Nothing that reads the clock is
   * rendered on the server: the server's render and the browser's hydrating render are both the EMPTY stamp (the third argument),
   * and React writes the browser's clock right after — then again every minute (the subscription).
   */
  const text = useSyncExternalStore(everyMinute, () => watermarkText(viewer, thisMinute()), () => '');

  return (
    <div
      aria-hidden
      data-testid="watermark"
      className="pointer-events-none fixed inset-0 z-[60] select-none overflow-hidden"
    >
      <div className="absolute -inset-[40%] grid grid-cols-3 content-center justify-items-center gap-y-28 rotate-[-24deg]">
        {Array.from({ length: TILES }, (_, i) => (
          <span
            key={i}
            /*
             * Faint to the point of being a texture rather than text.
             *
             * The first attempt was 5.5% at semibold, and on a real screen
             * it read as a sentence written across the page — which fights
             * the numbers somebody is trying to read all day, and a mark
             * people resent is a mark that gets argued out of the product.
             *
             * At 2.8% the ink is about seven levels away from the page. The
             * eye does not resolve it; a PNG screenshot keeps every one of
             * those levels, and raising the contrast on a leaked image
             * brings the name straight back. Invisible in use, recoverable
             * when it matters, which is the whole shape of the thing.
             */
            className="whitespace-nowrap text-sm font-medium tracking-wide text-[var(--sys-heading)] opacity-[0.028]"
            dir="auto"
          >
            {text}
          </span>
        ))}
      </div>
    </div>
  );
}
