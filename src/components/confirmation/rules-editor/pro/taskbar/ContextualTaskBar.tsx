'use client';

import React, { useState } from 'react';
import { Button } from '@/components/ui/Button';
import type { Rect } from '../geometry';
import type { ActionDef } from './actions';

export const SEAT_PICK_AR = 'سلّميها لمين؟';
export const TASKBAR_LABEL_AR = 'إجراءات القاعدة المختارة';

/**
 * THE CONTEXTUAL TASK BAR (RE4c2) — it floats next to the selection with the few actions that can work on it (`actions.ts`: انسخ لكل الأيام · طفّيها · بدّل البنت · افتح الخصائص). «بدّل البنت» opens the
 * list of the other seats; every other button runs its edit at once. It draws what it is given and decides nothing: the canvas runs the edit through the engine's guard and says its sentence.
 */
export function ContextualTaskBar({ actions, at, seats, onRun, onSeat }: { actions: readonly ActionDef[]; at: Rect; seats: readonly { lane: number; label: string }[]; onRun: (a: ActionDef) => void; onSeat: (lane: number) => void }) {
  const [picking, setPicking] = useState(false);
  if (actions.length === 0) return null;
  return (
    <div className="zre-tb" role="toolbar" aria-label={TASKBAR_LABEL_AR} style={{ left: at.x, top: at.y }} data-taskbar>
      {picking ? (
        <div className="zre-tb-seats" role="group" aria-label={SEAT_PICK_AR}>
          {seats.map((s) => (
            <Button key={s.lane} variant="quiet" size="sm" data-seat-choice={s.lane} onClick={() => (setPicking(false), onSeat(s.lane))}>
              {s.label}
            </Button>
          ))}
        </div>
      ) : (
        actions.map((a) => (
          <Button key={a.id} variant="quiet" size="sm" data-action={a.id} onClick={() => (a.id === 'SWITCH_SEAT' ? setPicking(true) : onRun(a))}>
            {a.labelAr}
          </Button>
        ))
      )}
    </div>
  );
}
