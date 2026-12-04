'use client';

import { usePerformanceRules } from '../performance/hooks';
import type { Plan } from '@/lib/confirmation-center/rules-engine/model';
import type { Choice } from './CompareCard';

/** What the compare card may choose from: the rules that were ever active (the performance door's own list — one source), and the plans of the document in force with at least one rule. Generated dated rules of an experiment are not offered. */
export function usePerformanceRulesOf(on: boolean, plans: readonly Plan[]): { ready: boolean; rules: Choice[]; plans: Choice[] } {
  const lives = usePerformanceRules(on);
  const rules = lives.state === 'ready' ? lives.data.rules.filter((r) => r.everActive && !r.ruleId.startsWith('exp-')).map((r) => ({ id: r.ruleId, nameAr: r.nameAr })) : [];
  return { ready: lives.state !== 'loading', rules, plans: plans.filter((p) => p.ruleIds.length > 0).map((p) => ({ id: p.id, nameAr: p.nameAr })) };
}
