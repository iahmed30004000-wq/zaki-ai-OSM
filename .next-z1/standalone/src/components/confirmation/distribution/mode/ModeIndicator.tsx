'use client';

import React from 'react';
import { Badge } from '@/components/ui/Badge';
import { modeLine, sinceWords, useDistributionMode } from './useDistributionMode';

/**
 * THE PERSISTENT «شغّال هلّق: …» CHIP (section 2.3) — the store's one mode and since when, for the top of every confirmation screen of the owner
 * and the supervisor. Reads `/api/confirmation/distribution/mode` itself and follows a switch made anywhere on the page. A store the server cannot
 * read says so instead of guessing; a viewer the door refuses sees nothing at all (this is not a screen for the agent).
 */
export function ModeIndicator() {
  const { state, error } = useDistributionMode();
  if (error) return <span className="text-note text-[var(--sys-muted-foreground)]" role="status">وضع التوزيع مش واضح هلّق</span>;
  if (!state) return null;
  if (state.unreadable) return <Badge variant="warning">إعدادات الوضع مش مفهومة — راجع المبرمج</Badge>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5" role="status" aria-live="polite" data-testid="mode-indicator">
      <Badge variant="info">شغّال هلّق: {modeLine(state)}</Badge>
      <span className="text-note text-[var(--sys-muted-foreground)]">{sinceWords(state.since)}</span>
    </span>
  );
}
