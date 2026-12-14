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

/**
 * THE SAME REGIONS ON THE DESK AND ON A PHONE, IN ONE TREE (F-15b · A-040). `PhoneRegions` is drawn only on a phone and the desk draws the same cards elsewhere, so a phone turned on its side swapped one for the other and React
 * unmounted every card with what she had typed in it. Here the tree never changes with the width: the same panels, in the same places, whatever the screen; the phone adds the row of buttons and hides the closed panels, the desk shows them
 * all one under the other. `group` is what the desk draws side by side (the library and the store's cards); `regions` come after it. A closed panel is only `hidden`, still mounted.
 */
export function EditorRegions({ phone, group = [], regions, initial, hasLibrary = false }: { phone: boolean; group?: readonly PhoneRegion[]; regions: readonly PhoneRegion[]; initial?: string; hasLibrary?: boolean }) {
  const [open, setOpen] = useState<string | null>(initial ?? null);
  const all = [...group, ...regions];
  const panel = (r: PhoneRegion) => (
    <div
      key={r.id}
      className={phone ? 'zre-phone-sheet' : 'zre-region'}
      {...(phone ? { id: `zre-region-${r.id}`, role: 'tabpanel', 'aria-labelledby': `zre-region-tab-${r.id}`, 'data-region': r.id } : {})}
      hidden={phone && open !== r.id}
    >
      {r.body}
    </div>
  );
  if (all.length === 0) return null;
  return (
    <div className={phone ? 'zre-phone-regions' : 'space-y-4'} {...(phone ? { 'data-phone-regions': '' } : {})}>
      {phone && (
        <div role="tablist" aria-label="أقسام المحرر" className="zre-phone-tabs">
          {all.map((r) => {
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
      )}
      {group.length > 0 && (
        <div className={phone ? undefined : 'zre-body'} {...(!phone && hasLibrary ? { 'data-has-library': '' } : {})}>
          {group.map(panel)}
        </div>
      )}
      {regions.map(panel)}
    </div>
  );
}
