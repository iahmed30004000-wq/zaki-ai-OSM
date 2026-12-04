'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { INITIAL_VIEW, reduceView, type PanelLayout, type ViewAction } from '../model';
import { activeWorkspace, readWorkspaces, updateWorkspace, writeWorkspaces, type WorkspaceStorage } from '../workspaces/model';

/** The browser's own storage, or `null` where there is none (the server, a blocked page): the layout is then simply not remembered. */
export function browserStorage(): WorkspaceStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export interface PanelLayoutState {
  panels: PanelLayout[];
  dispatch: (action: ViewAction) => void;
}

/**
 * THE PANELS' OPEN / ORDER / SIZE — the pro model's own reducer (`reduceView`), kept in the active WORKSPACE of the workspaces storage helper and nowhere else. The stored layout is read once the
 * dock is first drawn — which is after the editor's data arrived in the browser, never on the server — and every change writes the active workspace's panels back, keeping the viewport that is stored.
 * `enabled: false` is for an owner that keeps the panels in its own `Editor` view and persists them itself: this then only mirrors nothing and writes nothing.
 */
export function usePanelLayout(storage: WorkspaceStorage | null | undefined, enabled = true): PanelLayoutState {
  const store = storage === undefined ? browserStorage : () => storage;
  const [panels, setPanels] = useState<PanelLayout[]>(() => {
    const s = enabled ? store() : null;
    return s ? activeWorkspace(readWorkspaces(s).book).layout.panels : INITIAL_VIEW.panels;
  });
  const current = useRef<PanelLayout[]>(panels);

  const dispatch = useCallback(
    (action: ViewAction) => {
      const next = reduceView({ ...INITIAL_VIEW, panels: current.current }, action).panels;
      current.current = next;
      setPanels(next);
      const s = store();
      if (!s) return;
      // Read again before writing: whatever else lives in the book (another workspace, the canvas's viewport) is kept.
      const { book } = readWorkspaces(s);
      const active = activeWorkspace(book);
      writeWorkspaces(s, updateWorkspace(book, active.id, { panels: next, viewport: active.layout.viewport }));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [storage],
  );

  return { panels, dispatch };
}

/** True while the screen is narrower than `maxPx` (a phone): the dock is then tabs and one sheet. Never true on the server. */
export function useNarrow(maxPx = 768): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(`(max-width: ${maxPx - 1}px)`);
    const sync = () => setNarrow(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, [maxPx]);
  return narrow;
}
