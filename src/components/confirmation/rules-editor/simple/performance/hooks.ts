'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Loadable } from '../../data/hooks';
import { readPerformanceRules, readRulePerformance } from './client';
import type { PerformanceAnswer, RuleListAnswer } from './types';

export type PerformanceRulesHook = Loadable<RuleListAnswer> & { reload: () => void };
export type RulePerformanceHook = Loadable<PerformanceAnswer> & { reload: () => void };

/** Which rules were ever active. Nothing is asked while `enabled` is false; a late answer never overwrites a newer one. */
export function usePerformanceRules(enabled: boolean): PerformanceRulesHook {
  const [value, setValue] = useState<Loadable<RuleListAnswer>>({ state: 'loading' });
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    readPerformanceRules().then((loaded) => {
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
  return { ...value, reload } as PerformanceRulesHook;
}

/** One rule's figures; nothing is asked while `ruleId` is null. The answer is kept with the request it belongs to, so a rule (or a retry) not yet answered reads as loading. */
export function useRulePerformance(ruleId: string | null): RulePerformanceHook {
  const [held, setHeld] = useState<{ key: string; value: Loadable<PerformanceAnswer> } | null>(null);
  const [round, setRound] = useState(0);
  const key = `${ruleId}:${round}`;
  useEffect(() => {
    if (ruleId === null) return;
    let alive = true;
    readRulePerformance(ruleId).then((loaded) => {
      if (alive) setHeld({ key, value: loaded.ok ? { state: 'ready', data: loaded.data } : { state: 'failed', failure: loaded.failure } });
    });
    return () => {
      alive = false;
    };
  }, [ruleId, key]);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  const value: Loadable<PerformanceAnswer> = held && held.key === key ? held.value : { state: 'loading' };
  return { ...value, reload } as RulePerformanceHook;
}
