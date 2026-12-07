'use client';

import React, { useState } from 'react';
import { Button } from '@/components/ui/Button';

/** One region of the page the phone folds: a name for its button and what it holds. */
export interface PhoneRegion {
  id: string;
  label: string;
  body: React.ReactNode;
}

/**
 * THE PAGE'S REGIONS ON A PHONE — ONE OPEN AT A TIME. The desk draws the library, the store's cards, «ابدأ بسرعة», the duplicates, the summary, the dry run, the performance, the analysis and the
 * versions one under the other; on a phone that is a page nobody can find anything in. Here they are ONE ROW of buttons that scrolls by finger (each button its full size, the word beside nothing,
 * never cut) and ONE region open under it, the screen's whole width; pressing another closes the first, pressing the open one folds it. Nothing is removed: every region keeps its place and its own
 * state — a closed region stays mounted and only `hidden`, so a half-typed rule in it is still there when she comes back. Drawn only when `useIsPhone` says so (the shell decides).
 */
export function PhoneRegions({ regions, initial }: { regions: readonly PhoneRegion[]; initial?: string }) {
  const [open, setOpen] = useState<string | null>(initial ?? null);
  if (regions.length === 0) return null;
  return (
    <div className="zre-phone-regions" data-phone-regions>
      <div role="tablist" aria-label="أقسام المحرر" className="zre-phone-tabs">
        {regions.map((r) => {
          const on = open === r.id;
          return (
            <Button
              key={r.id}
              type="button"
              variant="quiet"
              size="sm"
              role="tab"
              id={`zre-region-tab-${r.id}`}
              aria-selected={on}
              aria-controls={`zre-region-${r.id}`}
              className="zre-phone-tab"
              data-region-tab={r.id}
              onClick={() => setOpen(on ? null : r.id)}
            >
              {r.label}
            </Button>
          );
        })}
      </div>
      {regions.map((r) => (
        <div key={r.id} id={`zre-region-${r.id}`} role="tabpanel" aria-labelledby={`zre-region-tab-${r.id}`} className="zre-phone-sheet" data-region={r.id} hidden={open !== r.id}>
          {r.body}
        </div>
      ))}
    </div>
  );
}
