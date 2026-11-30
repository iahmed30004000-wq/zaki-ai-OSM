'use client';

import { Card } from '@/components/ui/Card';
import React from 'react';
import { RiArrowDownSLine } from '@remixicon/react';

/**
 * ONE FOLDED CARD OF THE RULES CENTRE: its name, one line of what it holds now, and its conflict count. Closed by default. The
 * body stays in the page while folded (a native `<details>`), so nothing inside loses what was typed. «ورجيني» opens it from
 * outside, which is why «open» is the parent's.
 */
export function Section({
  id,
  title,
  summary,
  conflicts = 0,
  open,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  summary?: string;
  conflicts?: number;
  open: boolean;
  onToggle: (open: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <Card plain className="min-w-0">
    <details
      id={`rules-${id}`}
      data-section={id}
      className="min-w-0"
      open={open}
      onToggle={(e) => {
        if (e.currentTarget.open !== open) onToggle(e.currentTarget.open);
      }}
    >
      <summary aria-expanded={open} className="flex min-h-11 cursor-pointer select-none items-center gap-2 p-3">
        <RiArrowDownSLine className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-[var(--sys-heading)]">{title}</span>
          {summary && (
            <span className="block break-words text-note text-[var(--sys-muted-foreground)]" data-section-summary>
              {summary}
            </span>
          )}
        </span>
        {conflicts > 0 && (
          <span className="shrink-0 text-note font-bold text-[var(--sys-destructive)]" data-section-conflicts>
            {`تعارض: ${conflicts}`}
          </span>
        )}
      </summary>
      <div className="min-w-0 space-y-3 border-t border-[var(--sys-border)] p-3">{children}</div>
    </details>
    </Card>
  );
}
