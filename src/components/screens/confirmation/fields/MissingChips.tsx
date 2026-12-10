import React from 'react';
import { RiCheckLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { FIELD_WORDS_AR, type RequiredField } from '@/lib/required-before-confirm';
import type { Chip } from '@/lib/missing-chips';

/**
 * THE CHIPS OF A CARD (card v2, Part 5): done = green and not a button, «<field>: <short value>»; missing = amber and a button, «ناقص: <field>». Tapping a missing chip is the screen's
 * business (the call chip focuses «اتصال», any other opens its field) — this draws and reports the tap. PRESENTATION ONLY.
 */
export function MissingChips({ chips, onPick }: { chips: readonly Chip[]; onPick: (field: RequiredField) => void }) {
  if (chips.length === 0) return null;
  return (
    <div data-missing-chips className="flex flex-wrap gap-2">
      {chips.map((c) =>
        c.done ? (
          <span key={c.field} data-chip="done" className="inline-flex min-h-8 items-center gap-1 rounded-full bg-[var(--sys-success-soft)] px-3 text-note text-[var(--sys-success)]">
            <RiCheckLine className="w-4 h-4" aria-hidden />
            {FIELD_WORDS_AR[c.field]}
            {c.value ? `: ${c.value}` : ''}
          </span>
        ) : (
          <Button
            key={c.field}
            type="button"
            variant="quiet"
            data-chip="missing"
            onClick={() => onPick(c.field)}
            className="rounded-full border-[var(--sys-warning)] bg-[var(--sys-warning-soft)] text-note text-[var(--sys-warning)]"
          >
            ناقص: {FIELD_WORDS_AR[c.field]}
          </Button>
        )
      )}
    </div>
  );
}
