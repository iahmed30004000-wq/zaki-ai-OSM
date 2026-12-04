'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Loadable } from '../../data/hooks';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import { useDraftPreview } from '../dryrun/preview';
import { readDayTable, readDayTablePreview } from './client';
import type { DayTableAnswer } from './types';

export type DayTableHook = Loadable<DayTableAnswer> & { reload: () => void };

/** How long the draft must rest before the preview asks again. */
export const PREVIEW_AFTER_MS = 600;

/**
 * Today's table by the engine; nothing is asked while `enabled` is false. While the editor holds an UNSAVED draft (`useDraftPreview`) the table is the draft's — asked through the door's POST, a moment after the typing stops, and it never saves. `loading` → `ready` | `failed`; a late answer of an older request never overwrites a newer one; nothing is set after the hook is gone. */
export function useDayTable(enabled = true): DayTableHook {
  const [value, setValue] = useState<Loadable<DayTableAnswer>>({ state: 'loading' });
  const [round, setRound] = useState(0);
  const draft = useDraftPreview();
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const ask: EngineDocument | null = draft;
    const go = () => (ask ? readDayTablePreview(ask) : readDayTable()).then((loaded) => {
      if (alive) setValue(loaded.ok ? { state: 'ready', data: loaded.data } : { state: 'failed', failure: loaded.failure });
    });
    // A draft waits for the typing to stop; the saved table is asked at once.
    const timer = ask ? setTimeout(() => void go(), PREVIEW_AFTER_MS) : null;
    if (!ask) void go();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [round, enabled, draft]);
  const reload = useCallback(() => {
    setValue({ state: 'loading' });
    setRound((n) => n + 1);
  }, []);
  return { ...value, reload } as DayTableHook;
}
