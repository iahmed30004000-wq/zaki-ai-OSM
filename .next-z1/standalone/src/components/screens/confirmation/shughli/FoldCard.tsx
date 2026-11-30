'use client';

import React, { useId, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { RiArrowDownSLine } from '@remixicon/react';
import { Card } from '@/components/ui/Card';

/**
 * A COLLAPSED CARD THAT SHOWS ONE FIGURE AND READS NOTHING UNTIL IT IS OPENED. Not a `<details>`: that draws its inside while shut, and a list that fetches on
 * mount (the postponed one) would ask the server for something she never looked at.
 */
export function FoldCard({
  title,
  count,
  tone,
  children,
  open: controlled,
  onToggle,
}: {
  title: string;
  /** The one thing the shut card says: a count, or the rate. Absent = nothing. */
  count?: React.ReactNode;
  tone?: 'warning';
  children: React.ReactNode;
  /** Held by the caller when something else must open it (an address that asks for a list). */
  open?: boolean;
  onToggle?: (open: boolean) => void;
}) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const id = useId();
  return (
    <Card padding="none">
      <Button variant="quiet"
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          setOwn(!open);
          onToggle?.(!open);
        }}
        className="flex w-full min-h-11 items-center gap-2 px-3 py-2 text-start text-sm font-semibold text-[var(--sys-heading)]"
      >
        <span className="min-w-0 flex-1">{title}</span>
        {count !== undefined && (
          <span
            className={`rounded-md border px-2 py-0.5 text-note tabular-nums ${
              tone === 'warning'
                ? 'border-[var(--sys-warning)]/30 bg-[var(--sys-warning-soft)] text-[var(--sys-warning)]'
                : 'border-[var(--sys-border)] bg-[var(--sys-surface)] text-[var(--sys-muted-foreground)]'
            }`}
          >
            {count}
          </span>
        )}
        <RiArrowDownSLine className={`h-4 w-4 shrink-0 text-[var(--sys-muted)]${open ? ' rotate-180' : ''}`} aria-hidden />
      </Button>
      {open && (
        <div id={id} className="space-y-3 border-t border-[var(--sys-border)] p-3">
          {children}
        </div>
      )}
    </Card>
  );
}
