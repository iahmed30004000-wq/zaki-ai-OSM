'use client';

import React, { useEffect, useRef, useState } from 'react';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type Announcements } from '@dnd-kit/core';
import { restrictToParentElement, restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { RiDraggable } from '@remixicon/react';
import { IconButton } from '@/components/ui/IconButton';
import { altStep, indexesAfterDrag } from './reorder';

/**
 * ONE LIST THAT THE OWNER REORDERS — the engine of the three orderings of the simple editor (RE3e): the pull order, the roles of the cycle and the attempts of the no-answer plan.
 *
 *   • THREE WAYS, ONE FUNCTION. A pointer drag, the library's keyboard sensor (Space to pick a row up, ↑↓ to move it, Space to put it down, Esc to cancel — announced in Arabic) and
 *     `Alt`+`↑`/`↓` on the grip all end in the caller's `onMove(from, to)`. NO ARROW BUTTON IS DRAWN (the owner's requirement).
 *   • THE GRIP ALONE STARTS A DRAG and alone carries `touch-action: none`, so a thumb on the rest of a row scrolls the page. A drag starts after a few pixels (a tap or a scroll never
 *     moves a row). Pointer events cover the mouse, the pen and the finger.
 *   • THE ROWS' IDS ARE THE CALLER'S AND ARE ONLY AS STABLE AS THE CALLER MAKES THEM, so a row picks its own motion up only WHILE a drag is going: nothing animates after the drop.
 *   • A LIST THAT MAY NOT BE EDITED IS A PLAIN LIST: no drag context, no grip, no focusable handle — whoever may only read is not offered a handle that does nothing.
 *   • A LOCKED ROW («الجديد»، «المحاولة 1») is not in this list at all: the caller draws it before the list, so nothing can move it and nothing can be dropped above it.
 *
 * It keeps no order of its own and judges nothing: the caller moves its draft and the server's check says on the row whether the result may be saved.
 */
export interface ReorderItem {
  /** Unique in the list, and the same for the same row while a drag is going. */
  id: string;
  /** What the grip and the screen reader call the row. */
  label: string;
  /** `data-*` attributes naming what the row is, for whatever has to find it by what it IS and not by where it sits. */
  mark?: Record<string, string>;
  /** The row has something the server refuses. */
  flagged?: boolean;
  children: React.ReactNode;
}

export const REORDER_INSTRUCTIONS = {
  draggable: 'لتغيير ترتيب هذا الصف: اضغط مسافة لتمسكه، ثم السهم لأعلى أو لأسفل، ثم مسافة لتفلته. أو اضغط Alt مع السهم لأعلى أو لأسفل لتحريكه خطوة. اضغط Esc للإلغاء.',
};

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

function SortableRow({ item, index, total, onKeyMove }: { item: ReorderItem; index: number; total: number; onKeyMove: (from: number, to: number) => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging, isSorting } = useSortable({
    id: item.id,
    // The library announces the grip as «sortable» unless told otherwise — one English word in the middle of an Arabic sentence for a screen reader.
    attributes: { roleDescription: 'مقبض ترتيب' },
    animateLayoutChanges: () => false,
  });

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      // The shortcut is handled here and never reaches the keyboard sensor.
      e.preventDefault();
      e.stopPropagation();
      const to = altStep(e, index, total);
      if (to !== null) onKeyMove(index, to);
      return;
    }
    listeners?.onKeyDown?.(e);
  };

  return (
    <li
      ref={setNodeRef}
      className={join('zre-ord-row', item.flagged && 'zre-ord-row-flagged', isDragging && 'zre-ord-row-dragging')}
      data-order-row
      {...item.mark}
      style={{ transform: CSS.Transform.toString(transform), transition: isSorting ? transition : undefined }}
    >
      {/* The activator the library restores the focus to is the grip itself: a plain wrapper hands it over (the shared `IconButton` takes no `ref`). */}
      <span className="zre-ord-grip-slot" ref={(slot) => setActivatorNodeRef(slot?.querySelector<HTMLElement>('button[data-order-grip]') ?? null)}>
        <IconButton
          {...attributes}
          {...listeners}
          variant="quiet"
          size="md"
          label={`اسحب ${item.label} لتغيير الترتيب`}
          onKeyDown={onKeyDown}
          data-order-grip
          className="zre-ord-grip"
          // The grip, and only the grip, refuses the browser's own scroll gesture: this is what keeps the rest of the row scrollable.
          style={{ touchAction: 'none', cursor: isDragging ? 'grabbing' : 'grab' }}
        >
          <RiDraggable className="zre-ord-grip-icon" />
        </IconButton>
      </span>
      <div className="zre-ord-row-body">{item.children}</div>
    </li>
  );
}

export function ReorderList({ items, canEdit, onMove }: { items: readonly ReorderItem[]; canEdit: boolean; onMove: (from: number, to: number) => void }) {
  const listRef = useRef<HTMLOListElement>(null);
  // The place the focus goes to after an `Alt`+arrow. STATE, not a ref: it is set in the same batch as the caller's new order, so the effect below can only run in the render that has both
  // (a ref set at the key press could be read by an older render's effect that React flushes first, and the focus would land on the row that WAS there).
  const [focusAt, setFocusAt] = useState<{ at: number } | null>(null);
  const sensors = useSensors(
    // A few pixels first: a tap on the grip or the start of a scroll is not a drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = items.map((i) => i.id);
  const labelOf = (id: string | number) => items.find((i) => i.id === String(id))?.label ?? String(id);

  // After `Alt`+arrow the row has a new place: the focus goes with it, so the next press moves the same row.
  useEffect(() => {
    if (focusAt === null) return;
    listRef.current?.querySelectorAll<HTMLElement>('button[data-order-grip]')[focusAt.at]?.focus();
  }, [focusAt]);

  if (!canEdit) {
    return (
      <ol className="zre-ord-list" data-order-list>
        {items.map((item) => (
          <li key={item.id} className={join('zre-ord-row', item.flagged && 'zre-ord-row-flagged')} data-order-row {...item.mark}>
            <div className="zre-ord-row-body">{item.children}</div>
          </li>
        ))}
      </ol>
    );
  }

  const announcements: Announcements = {
    onDragStart: ({ active }) => `أمسكتَ «${labelOf(active.id)}».`,
    onDragOver: ({ active, over }) => (over && over.id !== active.id ? `«${labelOf(active.id)}» فوق «${labelOf(over.id)}».` : undefined),
    onDragEnd: ({ active, over }) => (over && over.id !== active.id ? `أُفلتت «${labelOf(active.id)}» مكان «${labelOf(over.id)}».` : `أُفلتت «${labelOf(active.id)}» في مكانها.`),
    onDragCancel: ({ active }) => `أُلغي تحريك «${labelOf(active.id)}».`,
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis, restrictToParentElement]}
      accessibility={{ announcements, screenReaderInstructions: REORDER_INSTRUCTIONS }}
      onDragEnd={(e) => {
        const moved = indexesAfterDrag(ids, e);
        if (moved) onMove(moved.from, moved.to);
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ol ref={listRef} className="zre-ord-list" data-order-list>
          {items.map((item, index) => (
            <SortableRow
              key={item.id}
              item={item}
              index={index}
              total={items.length}
              onKeyMove={(from, to) => {
                setFocusAt({ at: to });
                onMove(from, to);
              }}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}
