'use client';

import React from 'react';
import { useDraggable } from '@dnd-kit/core';
import { IconButton } from '@/components/ui/IconButton';
import { RiCloseLine, RiGroupLine, RiUserLine } from '@remixicon/react';
import type { Drag, Who } from '../model';

/**
 * A PERSON OR A ROLE AS A CHIP (RE3d) — on the roster rail (to drag onto a rule) or on a rule's card (to drag to another rule, or to take off with ×).
 * The handle is a focusable `role=button` (dnd-kit's own attributes) and the × is the kit's `IconButton`. The label is whatever the roster says: a name only when the viewer may read names, otherwise «الموظفة رقم N». The chip is one button (the drag handle and the keyboard's focus); the × is its own button beside it,
 * so a press on × never starts a drag. A viewer who may not edit gets the plain chip: no handle, no ×, nothing focusable that does nothing.
 */
export interface ChipProps {
  /** The drag id: unique among every chip on the screen. */
  id: string;
  who: Who;
  label: string;
  /** Where it sits: a rule's id, or nothing on the rail. */
  from?: string;
  /** What this chip drags: `DROP` from the rail, `MOVE` from a card. */
  drag: Drag;
  /** The keyboard has picked it up. */
  picked?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLElement>) => void;
  onBlur?: () => void;
  /** The × on a card's chip. */
  onRemove?: () => void;
  removeLabel?: string;
}

export const GRAB_AR = 'اسحبها على قاعدة، أو اضغط Enter وبعدين الأسهم واختار القاعدة وEnter مرة تانية';

const Icon = ({ who }: { who: Who }) => (who.userId !== undefined ? <RiUserLine className="zre-lib-chip-icon" aria-hidden="true" /> : <RiGroupLine className="zre-lib-chip-icon" aria-hidden="true" />);

export function StaticChip({ who, label }: { who: Who; label: string }) {
  return (
    <span className="zre-lib-chip" data-chip-kind={who.userId !== undefined ? 'user' : 'role'}>
      <span className="zre-lib-chip-face">
        <Icon who={who} />
        <span className="zre-lib-chip-text">{label}</span>
      </span>
    </span>
  );
}

export function DraggableChip({ id, who, label, from, drag, picked, onKeyDown, onBlur, onRemove, removeLabel }: ChipProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({ id, data: { drag, label }, attributes: { roleDescription: 'شريحة قابلة للسحب' } });
  return (
    <span
      ref={setNodeRef}
      className="zre-lib-chip"
      data-chip-kind={who.userId !== undefined ? 'user' : 'role'}
      data-chip={id}
      data-from={from}
      data-dragging={isDragging ? '' : undefined}
      data-picked={picked ? '' : undefined}
    >
      <div
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        className="zre-lib-chip-face zre-lib-grip"
        aria-label={`${label}، ${GRAB_AR}`}
        aria-pressed={picked ? true : undefined}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
      >
        <Icon who={who} />
        <span className="zre-lib-chip-text">{label}</span>
      </div>
      {onRemove && (
        <IconButton label={removeLabel ?? 'شيل'} size="sm" className="zre-lib-x" onClick={onRemove}>
          <RiCloseLine />
        </IconButton>
      )}
    </span>
  );
}
