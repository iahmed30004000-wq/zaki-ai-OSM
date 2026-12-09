import React from 'react';
import type { TypeBadgeData, TypeKey } from '@/lib/type-badge';

/**
 * THE TYPE OF A CARD ON «طلباتي» (the owner, 2/12): its name in words and one fixed colour per type, from the system's own colours (both themes). Which type it is, and
 * what it says beside the name, is the server's answer (`type-badge.ts`): nothing is guessed here.
 */
const TONE: Record<TypeKey, string> = {
  // Card v2: «جديد» blue — the chart's blue, never the action colour (`--sys-primary` carries no state).
  NEW: 'bg-[var(--sys-chart-2)]/15 text-[var(--sys-heading)] border-[var(--sys-chart-2)]',
  POSTPONED: 'bg-[var(--sys-chart-3)]/20 text-[var(--sys-heading)] border-[var(--sys-chart-3)]',
  NO_ANSWER: 'bg-[var(--sys-warning-soft)] text-[var(--sys-warning)] border-[var(--sys-warning)]/30',
  FOLLOW_UP: 'bg-[var(--sys-success-soft)] text-[var(--sys-success)] border-[var(--sys-success)]/30',
  // Card v2: «استرجاع» teal, «مرتجع» coral (the destructive tone), «الزبون رجع رن» pink.
  WINBACK: 'bg-[var(--sys-chart-1)]/15 text-[var(--sys-heading)] border-[var(--sys-chart-1)]',
  RETURN: 'bg-[var(--sys-destructive-soft)] text-[var(--sys-destructive)] border-[var(--sys-destructive-border)]',
  CALLBACK: 'bg-[var(--sys-chart-6)]/15 text-[var(--sys-heading)] border-[var(--sys-chart-6)]',
};

export function TypeBadge({ badge, duplicate }: { badge?: TypeBadgeData | null; duplicate?: boolean }) {
  if (!badge && !duplicate) return null;
  return (
    <>
      {badge && (
        <span data-type-badge={badge.key} className={`rounded-md border px-2 py-0.5 text-note font-semibold ${TONE[badge.key]}`}>
          {badge.label}
          {badge.detail && <span className="tabular-nums"> · {badge.detail}</span>}
        </span>
      )}
      {/* Card v2: the extra red badge beside the case badge — another order of the same number is alive (the lines say which). */}
      {duplicate && (
        <span data-duplicate-badge className="rounded-md border px-2 py-0.5 text-note font-semibold bg-[var(--sys-destructive-soft)] text-[var(--sys-destructive)] border-[var(--sys-destructive-border)]">
          مكرر؟
        </span>
      )}
    </>
  );
}
