'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Loadable } from '../../data/hooks';
import { readDayTable } from './client';
import type { DayTableAnswer } from './types';

export type DayTableHook = Loadable<DayTableAnswer> & { reload: () => void };

/** Today's table by the engine. `loading` → `ready` | `failed`; a late answer of an older request never overwrites a newer one; nothing is set after the hook is gone. */
export function useDayTable(read: typeof readDayTable = readDayTable): DayTableHook {
  const [value, setValue] = useState<Loadable<DayTableAnswer>>({ state: 'loading' });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let alive = true;
    read().then((loaded) => {
      if (alive) setValue(loaded.ok ? { state: 'ready', data: loaded.data } : { state: 'failed', failure: loaded.failure });
    });
    return () => {
      alive = false;
    };
  }, [round, read]);
  const reload = useCallback(() => {
    setValue({ state: 'loading' });
    setRound((n) => n + 1);
  }, []);
  return { ...value, reload } as DayTableHook;
}
