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
 * THE SAME REGIONS ON THE DESK AND ON A PHONE, IN ONE TREE (F-15b · A-040). `PhoneRegions` is drawn only on a phone and the desk draws the same cards elsewhere, so a phone turned on its side swapped one for the other and React
 * unmounted every card with what she had typed in it. Here the tree never changes with the width — nor with the mode: every card is drawn ONCE, in the same place, and a press only hides or shows it. The phone adds the row of
 * buttons and folds the panels to one open; the desk shows them one under the other. `group` is what the desk draws side by side (the library and the store's cards); `regions` come after it. `hiddenIds` are panels the mode does not
 * show (still mounted, only `hidden`); `pinnedIds` are panels something else opens (the drawer): on a phone they follow no button and are shown when not hidden.
 */
export function EditorRegions({
  phone,
  group = [],
  regions,
  initial,
  hasLibrary = false,
  hiddenIds = [],
  pinnedIds = [],
}: {
  phone: boolean;
  group?: readonly PhoneRegion[];
  regions: readonly PhoneRegion[];
  initial?: string;
  hasLibrary?: boolean;
  hiddenIds?: readonly string[];
  pinnedIds?: readonly string[];
}) {
  const [open, setOpen] = useState<string | null>(initial ?? null);
  const all = [...group, ...regions];
  const hiddenOf = (id: string) => hiddenIds.includes(id);
  const pinned = (id: string) => pinnedIds.includes(id);
  const tabs = all.filter((r) => !hiddenOf(r.id) && !pinned(r.id));
  const panel = (r: PhoneRegion) => (
    <div
      key={r.id}
      className={phone ? 'zre-phone-sheet' : 'zre-region'}
      {...(phone ? { 'data-region': r.id, ...(hiddenOf(r.id) || pinned(r.id) ? {} : { id: `zre-region-${r.id}`, role: 'tabpanel', 'aria-labelledby': `zre-region-tab-${r.id}` }) } : {})}
      hidden={hiddenOf(r.id) || (phone && !pinned(r.id) && open !== r.id)}
    >
      {r.body}
    </div>
  );
  if (all.length === 0) return null;
  return (
    <div className={phone ? 'zre-phone-regions' : 'space-y-4'} {...(phone ? { 'data-phone-regions': '' } : {})}>
      {phone && tabs.length > 0 && (
        <div role="tablist" aria-label="أقسام المحرر" className="zre-phone-tabs">
          {tabs.map((r) => {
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
