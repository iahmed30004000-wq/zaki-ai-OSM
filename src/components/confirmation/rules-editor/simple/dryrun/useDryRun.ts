'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import type { Failure } from '../../data/errors';
import { runDryRun } from './client';
import type { DryRunAnswer } from './types';

export type DryRunState = { state: 'idle' } | { state: 'loading' } | { state: 'ready'; data: DryRunAnswer } | { state: 'failed'; failure: Failure };

/**
 * ONE PRESS = ONE RUN (RE5a2). Nothing is asked until `run()`. A late answer of an older press never overwrites a newer one; when what is being compared changes (`key`), an old answer is dropped — it
 * would describe rules that are no longer the ones on screen — and the card goes back to «جرّب».
 */
export function useDryRun(draft: EngineDocument | null, key: string): { value: DryRunState; run: () => void } {
  // The answer is kept WITH the key it was asked for: under another key it simply is not this card's answer any more (no effect, no extra render).
  const [held, setHeld] = useState<{ key: string; value: DryRunState }>({ key, value: { state: 'idle' } });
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
    setHeld({ key, value: { state: 'loading' } });
    void runDryRun(draft).then((loaded) => {
      if (!alive.current || mine !== turn.current) return;
      setHeld({ key, value: loaded.ok ? { state: 'ready', data: loaded.data } : { state: 'failed', failure: loaded.failure } });
    });
  }, [draft, key]);
  return { value: held.key === key ? held.value : { state: 'idle' }, run };
}
