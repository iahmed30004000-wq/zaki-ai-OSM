'use client';

import React from 'react';
import { RiTimeLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { arDateTime } from '@/lib/format';
import type { EngineEditor } from '../state';

/** «فيه تعديل معلّق بيسري {التاريخ والوقت} — إلغاء». Drawn only while a change is really waiting for its moment. */
export function PendingBanner({ editor }: { editor: EngineEditor }) {
  const pending = editor.snapshot?.pending;
  if (!pending) return null;
  return (
    <div className="zre-banner" role="status" data-pending-banner>
      <RiTimeLine aria-hidden className="h-4 w-4 shrink-0" />
      <span>{`فيه تعديل معلّق بيسري ${arDateTime(pending.effectiveAt)}`}</span>
      {editor.canEdit && (
        <Button variant="secondary" size="sm" disabled={editor.busy} onClick={() => void editor.cancelPending()}>
          إلغاء
        </Button>
      )}
    </div>
  );
}
