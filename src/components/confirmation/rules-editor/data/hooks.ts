'use client';

import { useCallback, useEffect, useState } from 'react';
import { readLibrary, readOptions, type Loaded } from './client';
import type { Failure } from './errors';
import type { LibraryAnswer, OptionsAnswer } from './types';

/**
 * THE HOOKS OF THE EDITOR'S READ DOORS (RE3b) — what RE3c/RE3d draw from. `loading` → `ready` | `failed`; `reload()` asks again. A late answer of an older request never
 * overwrites a newer one, and nothing is set after the hook is gone.
 */
export type Loadable<T> = { state: 'loading' } | { state: 'ready'; data: T } | { state: 'failed'; failure: Failure };
export type LoadedHook<T> = Loadable<T> & { reload: () => void };

function useLoaded<T>(read: () => Promise<Loaded<T>>): LoadedHook<T> {
  const [value, setValue] = useState<Loadable<T>>({ state: 'loading' });
  const [round, setRound] = useState(0);

  useEffect(() => {
    // One flag per request: the cleanup runs when a newer request starts or the hook goes away, and makes THIS answer stale.
    let alive = true;
    read().then((loaded) => {
      if (!alive) return;
      setValue(loaded.ok ? { state: 'ready', data: loaded.data } : { state: 'failed', failure: loaded.failure });
    });
    return () => {
      alive = false;
    };
  }, [round, read]);

  const reload = useCallback(() => {
    setValue({ state: 'loading' });
    setRound((n) => n + 1);
  }, []);
  return { ...value, reload } as LoadedHook<T>;
}

// Stable references, so the effect runs once per round and not once per render.
const loadLibrary = () => readLibrary();
const loadOptions = () => readOptions();

/** The rules library of the open store. */
export const useEditorLibrary = (): LoadedHook<LibraryAnswer> => useLoaded(loadLibrary);

/** The live options of the wired fields of the open store. */
export const useEditorOptions = (): LoadedHook<OptionsAnswer> => useLoaded(loadOptions);
