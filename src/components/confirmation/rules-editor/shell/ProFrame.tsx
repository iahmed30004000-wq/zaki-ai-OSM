'use client';

import React, { useEffect, useRef } from 'react';

/** From here the pro editor is a workspace under the top bar (a tablet and up); under it the page is the ordinary stacked page. */
export const WORKSPACE_QUERY = '(min-width: 768px)';

/**
 * THE PRO WORKSPACE FRAME (RL-A) — the Adobe-style frame the pro editor sits in: from a tablet up it is a panel pinned under the app's top bar (its height is the shell's own `--sys-header-h`, published
 * by the header; the side menu's width is `--shell-nav`) that fills the rest of the window, so the PAGE does not scroll in pro mode and the editor takes whatever height the window leaves.
 * What the page has below the editor (store settings, summary, dry run, versions…) is reached by scrolling INSIDE this frame — nothing is hidden.
 * The editor's height is measured: the frame's height minus where the editor starts, kept on the frame as `--zre-pro-h` (no fixed number of pixels). The look is `.zre-ws` in `rules-editor.css`.
 */
export function ProFrame({ active, children }: { active: boolean; children: React.ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = frame.current;
    if (!active || !el || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(WORKSPACE_QUERY);
    const root = document.documentElement;
    const measure = () => {
      if (!media.matches) {
        root.removeAttribute('data-zre-ws');
        el.style.removeProperty('--zre-pro-h');
        return;
      }
      root.setAttribute('data-zre-ws', '');
      const editor = el.querySelector<HTMLElement>('[data-editor-pro]');
      if (!editor) return;
      const top = editor.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
      el.style.setProperty('--zre-pro-h', `${Math.max(0, Math.floor(el.clientHeight - top))}px`);
    };
    measure();
    media.addEventListener?.('change', measure);
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(el);
    return () => {
      media.removeEventListener?.('change', measure);
      ro?.disconnect();
      root.removeAttribute('data-zre-ws');
    };
  }, [active]);
  return (
    <div ref={frame} className={active ? 'zre-ws' : undefined} data-pro-workspace={active ? '' : undefined}>
      {children}
    </div>
  );
}
