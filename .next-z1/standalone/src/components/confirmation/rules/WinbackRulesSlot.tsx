'use client';

import React from 'react';
import { Button } from '@/components/ui/Button';
import type { CenterSettings, CenterWinback } from '@/lib/confirmation-center/settings-model';
import { AS_TODAY, winbackSummary } from './words';

export const EDITOR_NOT_HERE = 'جدول الأسباب وخصومات العروض بيوصل مع مرحلة الاسترجاع. لهلق: قاعدة الاسترجاع الحالية بتنعدّل من «المتابعة».';

/**
 * THE ONE PLACE OF THE WIN-BACK RULES IN THE CENTRE. The reasons table and the per-offer discounts are stage 6's own editor
 * (`components/confirmation/winback/WinbackRulesSection`, same three props) — there is no second editor: this slot is
 * replaced by it, in this file, once it is on main. Until then the slot says what the store has saved, keeps it untouched
 * through every save of the page, and lets whoever edits put it back to today.
 */
export function WinbackRulesSlot({ value, onChange, canEdit }: { value: CenterWinback | null; onChange: (winback: CenterWinback | null) => void; canEdit: boolean }) {
  return (
    <div className="space-y-2" data-winback-slot>
      <p className="text-sm text-[var(--sys-foreground)]">{winbackSummary({ winback: value } as CenterSettings)}</p>
      <p className="text-note text-[var(--sys-muted-foreground)]">{EDITOR_NOT_HERE}</p>
      {canEdit && value && (
        <Button variant="secondary" size="sm" onClick={() => onChange(null)}>
          {`رجّعها ${AS_TODAY}`}
        </Button>
      )}
    </div>
  );
}
