'use client';

import { Button } from '@/components/ui/Button';
import React from 'react';
import { versionsOf, type History } from '../history';

export const NO_STEPS_AR = 'ما في تعديلات بعد — كل تعديل بتعمليه بيظهر هون.';
export const SHORTCUTS_AR = 'Ctrl+Z تراجع · Ctrl+Shift+Z إعادة';

/**
 * «السجل» (RE4d): every step of the draft in the history's own words (`versionsOf`), the present one marked, the steps after it dimmed (they are what «إعادة» brings back). Pressing a step is the
 * history's own `jumpTo` — the same as undo and redo, so it is refused by the engine the same way. Undo and redo are the keys, handled by the dock: no arrow is drawn.
 */
export function HistoryPanel({ history, canEdit, onJump }: { history: History | null; canEdit: boolean; onJump: (index: number) => void }) {
  const steps = history ? versionsOf(history) : [];
  if (steps.length <= 1) return <p className="zre-panel-note">{NO_STEPS_AR}</p>;
  const present = steps.findIndex((s) => s.isPresent);
  return (
    <div className="zre-history" data-history>
      <ol className="zre-history-list">
        {steps.map((s) => (
          <li key={s.index} className="zre-history-item" data-step={s.index} data-present={s.isPresent || undefined} data-later={s.index > present || undefined}>
            {canEdit ? (
              <Button variant="quiet" size="sm" className="zre-history-step" aria-current={s.isPresent ? 'step' : undefined} onClick={() => onJump(s.index)}>
                <span className="zre-history-text">{s.summaryAr}</span>
                {s.isSaved && <span className="zre-chip">محفوظ</span>}
              </Button>
            ) : (
              <span className="zre-history-step" aria-current={s.isPresent ? 'step' : undefined}>
                <span className="zre-history-text">{s.summaryAr}</span>
                {s.isSaved && <span className="zre-chip">محفوظ</span>}
              </span>
            )}
          </li>
        ))}
      </ol>
      {canEdit && <p className="zre-panel-note">{SHORTCUTS_AR}</p>}
    </div>
  );
}
