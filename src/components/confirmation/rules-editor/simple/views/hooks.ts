'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Loadable } from '../../data/hooks';
import { readDayTable } from './client';
import type { DayTableAnswer } from './types';

export type DayTableHook = Loadable<DayTableAnswer> & { reload: () => void };

/** Today's table by the engine; nothing is asked while `enabled` is false. `loading` → `ready` | `failed`; a late answer of an older request never overwrites a newer one; nothing is set after the hook is gone. */
export function useDayTable(enabled = true): DayTableHook {
  const [value, setValue] = useState<Loadable<DayTableAnswer>>({ state: 'loading' });
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    readDayTable().then((loaded) => {
      if (alive) setValue(loaded.ok ? { state: 'ready', data: loaded.data } : { state: 'failed', failure: loaded.failure });
    });
    return () => {
      alive = false;
    };
  }, [round, enabled]);
  const reload = useCallback(() => {
    setValue({ state: 'loading' });
    setRound((n) => n + 1);
  }, []);
  return { ...value, reload } as DayTableHook;
}
