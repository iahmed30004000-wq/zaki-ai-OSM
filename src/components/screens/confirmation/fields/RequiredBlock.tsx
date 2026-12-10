'use client';

import React, { useState } from 'react';
import type { RequiredField } from '@/lib/required-before-confirm';
import type { Chip } from '@/lib/missing-chips';
import { MissingChips } from './MissingChips';

/** The editors the screen draws for a card, by field (the call has none: its chip focuses «اتصال»). */
export type FieldEditors = Partial<Record<Exclude<RequiredField, 'CALL'>, React.ReactNode>>;

/**
 * THE CHIPS AND THE FIELDS UNDER THEM (card v2, Part 5). A missing field opens by itself when the card opens; a tap on a chip opens (or closes) its field; the call chip scrolls to «اتصال» and focuses it.
 * A field that was opened stays open while she types in it (it is never unmounted when its chip turns green). PRESENTATION ONLY: the screen owns every save.
 */
export function RequiredBlock({ chips, editors, cardId }: { chips: readonly Chip[]; editors?: FieldEditors; cardId: string }) {
  const [open, setOpen] = useState<ReadonlySet<RequiredField>>(
    () => new Set(chips.filter((c) => !c.done && c.field !== 'CALL').map((c) => c.field))
  );
  if (chips.length === 0) return null;

  const pick = (field: RequiredField) => {
    if (field === 'CALL') {
      const card = document.getElementById(cardId);
      const target = card?.querySelector<HTMLElement>('a[title="اتصال"]');
      target?.scrollIntoView?.({ block: 'center' });
      target?.focus?.();
      return;
    }
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(field)) next.delete(field);
      else next.add(field);
      return next;
    });
  };

  return (
    <div data-required-block className="space-y-2">
      <MissingChips chips={chips} onPick={pick} />
      {chips.map((c) => {
        if (c.field === 'CALL' || !open.has(c.field)) return null;
        const node = editors?.[c.field];
        return node ? (
          <div key={c.field} data-field-slot={c.field} className="space-y-1">
            {node}
          </div>
        ) : null;
      })}
    </div>
  );
}
