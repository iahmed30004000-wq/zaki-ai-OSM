'use client';

import { useEffect, useRef } from 'react';

/**
 * ON A PHONE, «BACK» CLOSES WHAT IS OPEN — as in WhatsApp: the phone's back button (or the browser's) from an open conversation
 * or from «محادثة جديدة» goes back to the list, not out of the inbox.
 *
 * Opening pushes one entry of the SAME address (Next.js keeps its own state in it), so nothing reloads; the back button pops it
 * and `close` runs. Closing from the screen's own arrow pops that entry too, so the history never holds a layer that is not drawn.
 * Only under the `lg` break: on a desk the list and the conversation are side by side and there is no layer to close.
 */
export function useBackCloses(open: boolean, close: () => void) {
  const pushed = useRef(false);
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  }, [close]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (open && !pushed.current && window.innerWidth < 1024) {
      window.history.pushState(window.history.state, '', window.location.href);
      pushed.current = true;
    } else if (!open && pushed.current) {
      pushed.current = false;
      window.history.back();
    }
  }, [open]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPop = () => {
      if (!pushed.current) return;
      pushed.current = false;
      closeRef.current();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
}
