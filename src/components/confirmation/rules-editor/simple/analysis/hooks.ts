'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Loadable } from '../../data/hooks';
import type { Loaded } from '../../data/client';
import { readCompare, readExperiments, readHeatmap } from './client';
import type { CompareAnswer, ExperimentsAnswer, HeatmapAnswer } from './types';

export type AnalysisHook<T> = Loadable<T> & { reload: () => void };

/** One read of an analysis door, kept with the request it belongs to (a late answer never overwrites a newer one; a changed request reads as loading). Nothing is asked while `request` is null. */
function useRead<T>(request: string | null, run: () => Promise<Loaded<T>>): AnalysisHook<T> {
  const [held, setHeld] = useState<{ key: string; value: Loadable<T> } | null>(null);
  const [round, setRound] = useState(0);
  const key = `${request}:${round}`;
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    if (request === null) return;
    let alive = true;
    latest.current().then((loaded) => {
      if (alive) setHeld({ key, value: loaded.ok ? { state: 'ready', data: loaded.data } : { state: 'failed', failure: loaded.failure } });
    });
    return () => {
      alive = false;
    };
  }, [key, request]);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  const value: Loadable<T> = held && held.key === key ? held.value : { state: 'loading' };
  return { ...value, reload } as AnalysisHook<T>;
}

export const useHeatmap = (on: boolean): AnalysisHook<HeatmapAnswer> => useRead(on ? 'heatmap' : null, () => readHeatmap());
export const useCompare = (kind: 'rule' | 'plan', a: string | null, b: string | null): AnalysisHook<CompareAnswer> =>
  useRead(a && b && a !== b ? `${kind}:${a}:${b}` : null, () => readCompare(kind, a as string, b as string));
export const useExperiments = (on: boolean): AnalysisHook<ExperimentsAnswer> => useRead(on ? 'experiments' : null, () => readExperiments());
