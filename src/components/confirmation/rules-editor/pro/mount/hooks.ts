'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Loadable } from '../../data/hooks';
import { readWorld } from './client';
import type { WorldAnswer } from './types';

export type WorldHook = Loadable<WorldAnswer> & { reload: () => void };

/** The pro canvas's world; `loading` → `ready` | `failed`. A late answer of an older request never overwrites a newer one, and nothing is set after the hook is gone. */
export function useProWorld(): WorldHook {
  const [value, setValue] = useState<Loadable<WorldAnswer>>({ state: 'loading' });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let alive = true;
    void readWorld().then((loaded) => {
      if (alive) setValue(loaded.ok ? { state: 'ready', data: loaded.data } : { state: 'failed', failure: loaded.failure });
    });
    return () => {
      alive = false;
    };
  }, [round]);
  const reload = useCallback(() => {
    setValue({ state: 'loading' });
    setRound((n) => n + 1);
  }, []);
  return { ...value, reload } as WorldHook;
}
