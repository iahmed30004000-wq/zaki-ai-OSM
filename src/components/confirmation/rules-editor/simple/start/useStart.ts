'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Failure } from '../../data/errors';
import { askSuggestions, installDefaults, readDefaults } from './client';
import type { DefaultsAnswer, SuggestAnswer } from './types';

export type DefaultsState = { state: 'loading' } | { state: 'ready'; data: DefaultsAnswer } | { state: 'failed'; failure: Failure };
export type InstallState = { state: 'idle' } | { state: 'dirty' } | { state: 'asking' } | { state: 'installing' } | { state: 'failed'; failure: Failure } | { state: 'done'; rules: number } | { state: 'refused'; messageAr: string };
export type SuggestState = { state: 'idle' } | { state: 'loading' } | { state: 'ready'; data: SuggestAnswer } | { state: 'failed'; failure: Failure };

/**
 * THE DEFAULTS CARD'S STATE (P6b-1). One read when the card is drawn; the install is ask → confirm → write, so a press never writes by itself; after it goes through the card reads again (and the caller reloads the
 * editor). A late answer after the card is gone is dropped. The install is refused while the editor's draft has unsaved work (F-15b · A-035): the reload that follows it would replace that draft and its undo steps.
 */
export function useDefaults(after: () => void, dirty = false): { value: DefaultsState; install: InstallState; ask: () => void; cancel: () => void; confirm: () => void } {
  const [value, setValue] = useState<DefaultsState>({ state: 'loading' });
  const [install, setInstall] = useState<InstallState>({ state: 'idle' });
  const alive = useRef(true);
  const read = useCallback(async () => {
    const loaded = await readDefaults();
    if (!alive.current) return;
    setValue(loaded.ok ? { state: 'ready', data: loaded.data } : { state: 'failed', failure: loaded.failure });
  }, []);
  useEffect(() => {
    alive.current = true;
    void read();
    return () => {
      alive.current = false;
    };
  }, [read]);
  const confirm = useCallback(() => {
    if (dirty) return setInstall({ state: 'dirty' });
    setInstall({ state: 'installing' });
    void installDefaults().then(async (loaded) => {
      if (!alive.current) return;
      if (!loaded.ok) return setInstall({ state: 'failed', failure: loaded.failure });
      if (!loaded.data.installed) return setInstall({ state: 'refused', messageAr: loaded.data.errorAr });
      setInstall({ state: 'done', rules: loaded.data.rules });
      after();
      await read();
    });
  }, [after, read, dirty]);
  return { value, install, ask: () => setInstall({ state: 'asking' }), cancel: () => setInstall({ state: 'idle' }), confirm };
}

/** ONE PRESS = ONE ASK (P6b-1): the model is asked only when the owner presses, and a late answer of an older press never overwrites a newer one. */
export function useSuggestions(): { value: SuggestState; run: () => void } {
  const [value, setValue] = useState<SuggestState>({ state: 'idle' });
  const turn = useRef(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const run = useCallback(() => {
    const mine = ++turn.current;
    setValue({ state: 'loading' });
    void askSuggestions().then((loaded) => {
      if (!alive.current || mine !== turn.current) return;
      setValue(loaded.ok ? { state: 'ready', data: loaded.data } : { state: 'failed', failure: loaded.failure });
    });
  }, []);
  return { value, run };
}
