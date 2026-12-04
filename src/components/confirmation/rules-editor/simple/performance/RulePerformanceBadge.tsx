import React from 'react';
import { RiBarChartBoxLine } from '@remixicon/react';
import type { Figure } from '@/lib/confirmation-center/rules-engine/performance/types';
import { badgeAr } from './figures';

/**
 * THE «الأداء» BADGE THE LIBRARY CAN WEAR (RE5b) — a typed, presentational hook: it says one line about one rule (its confirmation rate and the verdict against the base rules, or «عيّنة صغيرة»,
 * or «ما اشتغلت بعد»). The library is not edited in this change; whoever integrates it passes the figures the door answered. It reads nothing and holds no customer and no money.
 */
export interface RulePerformanceBadgeProps {
  /** The figures of the door's answer for this rule; null while they are not known. */
  figures: readonly Figure[] | null;
  /** The rule was active at some moment. */
  everActive: boolean;
}

export function RulePerformanceBadge({ figures, everActive }: RulePerformanceBadgeProps) {
  return (
    <span className="zre-p-badge" data-performance-badge>
      <RiBarChartBoxLine aria-hidden className="zre-p-badge-icon" />
      {badgeAr(figures, everActive)}
    </span>
  );
}
