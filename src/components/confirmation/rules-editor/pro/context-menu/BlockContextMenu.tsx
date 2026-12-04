'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import type { ActionDef } from '../taskbar/actions';

export const MENU_LABEL_AR = 'قائمة القاعدة';

/**
 * THE BLOCK'S CONTEXT MENU (RE4c2) — right-click (or the browser's long-press) on a block: كرّرها · انقلها ليوم… · طفّيها · شيلي التعيين · افتح بالخصائص — only the ones that can work (`taskbar/actions.ts`).
 * «انقلها ليوم…» opens the days. Arrow keys move between entries, Enter presses, Escape and a press outside close it. It draws what it is given; the canvas runs the edit.
 */
export function BlockContextMenu({ actions, at, days, onRun, onDay, onClose }: { actions: readonly ActionDef[]; at: { x: number; y: number }; days: readonly { day: number; label: string }[]; onRun: (a: ActionDef) => void; onDay: (day: number) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [picking, setPicking] = useState(false);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && closeRef.current();
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [picking]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const here = items.indexOf(document.activeElement as HTMLElement);
    items[(here + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  };
  if (actions.length === 0) return null;
  return (
    <div ref={ref} className="zre-cm" role="menu" aria-label={MENU_LABEL_AR} style={{ left: at.x, top: at.y }} data-context-menu onKeyDown={onKeyDown}>
      {picking
        ? days.map((d) => (
            <Button key={d.day} variant="quiet" size="sm" role="menuitem" data-day-choice={d.day} onClick={() => onDay(d.day)}>
              {d.label}
            </Button>
          ))
        : actions.map((a) => (
            <Button key={a.id} variant="quiet" size="sm" role="menuitem" data-action={a.id} onClick={() => (a.id === 'MOVE_DAY' ? setPicking(true) : onRun(a))}>
              {a.labelAr}
            </Button>
          ))}
    </div>
  );
}
