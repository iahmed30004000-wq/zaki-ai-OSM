'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { RiMore2Line } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';

/**
 * «⋯» — THE QUIET ACTIONS OF A ROW, BEHIND ONE BUTTON.
 *
 * /ops/tracking drew five controls stacked in the actions column (استلم · رفض/ملغى · استلم جزءاً · تحويل · ملاحظة); «رفض / ملغى»
 * broke onto two lines and every row grew tall. The two answers the screen exists for stay in the row, side by side; the rest
 * go here. THIS IS SHAPE ONLY: the caller decides which items exist and when (the same conditions as before), and each item is
 * the same button with the same handler — this component only holds them in a list.
 *
 * The list is `fixed` at a position taken from the button, so the table's own scroll box cannot clip it.
 * It closes on Escape, on a press outside, and after a choice.
 */
export function RowMenu({ label = 'المزيد', children }: { label?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  const trigger = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();

  const place = useCallback(() => {
    const r = trigger.current?.getBoundingClientRect();
    if (r) setAt({ top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) });
  }, []);

  useEffect(() => {
    if (!open) return;
    place();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        trigger.current?.querySelector('button')?.focus();
      }
    };
    const onDown = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (!list.current?.contains(t) && !trigger.current?.contains(t)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, place]);

  return (
    <>
      <span ref={trigger} className="inline-flex shrink-0">
      <Button
        type="button"
        variant="quiet"
        size="sm"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        title={label}
        onClick={() => setOpen((v) => !v)}
      >
        <RiMore2Line className="w-4 h-4" aria-hidden />
      </Button>
      </span>
      {/*
        ALWAYS MOUNTED, HIDDEN BY A CLASS WHEN CLOSED. The items keep their handlers, their conditions and their place in the tree
        whether the list is open or not; only the browser's stylesheet hides them. `fixed` (never `absolute`) so the table's own
        scroll box cannot clip the list.
      */}
      <div
        ref={list}
        id={id}
        role="menu"
        style={open && at ? { position: 'fixed', top: at.top, right: at.right } : undefined}
        className={`${open ? 'block' : 'hidden'} z-50 min-w-40 shadow-overlay`}
      >
        <Card plain padding="sm">
          <div className="flex flex-col gap-1">
            {/* A choice closes the list AFTER the item's own handler ran (and returns what it returned, so a pending press stays pending). */}
            {React.Children.map(children, (child) =>
              React.isValidElement<{ onClick?: (e: React.MouseEvent<HTMLButtonElement>) => unknown }>(child)
                ? React.cloneElement(child, {
                    onClick: (e) => {
                      const out = child.props.onClick?.(e);
                      setOpen(false);
                      return out;
                    },
                  })
                : child,
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
