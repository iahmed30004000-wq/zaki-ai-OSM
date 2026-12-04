'use client';

import React from 'react';
import { useDraggable } from '@dnd-kit/core';
import { RiDragMove2Line } from '@remixicon/react';
import type { DropPayload } from '../../pro/drop';

/**
 * THE GRIP OF A RULE (RL-B1) — drawn only inside the pro editor (a drop bridge exists): the handle that drags a saved rule, or a template, onto a seat's row of the canvas. One more draggable of the library's own
 * `DndContext`; its keyboard alternative (Enter, arrows, Enter) is the library's `gripKeys`.
 */
export const GRIP_AR = 'اسحبها على صف موظفة بلوحة القواعد، أو Enter وبعدين الأسهم لتختاري الموظفة وEnter مرة تانية';

export interface RuleGripProps {
  id: string;
  payload: DropPayload;
  label: string;
  picked?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLElement>) => void;
  onBlur?: () => void;
}

export function RuleGrip({ id, payload, label, picked, onKeyDown, onBlur }: RuleGripProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id, data: { canvas: payload, label }, attributes: { roleDescription: 'قاعدة قابلة للسحب' } });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className="zre-lib-rule-grip"
      data-rule-grip={id}
      data-dragging={isDragging ? '' : undefined}
      data-picked={picked ? '' : undefined}
      aria-label={`${label}، ${GRIP_AR}`}
      aria-pressed={picked ? true : undefined}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    >
      <RiDragMove2Line aria-hidden className="h-4 w-4" />
    </div>
  );
}
