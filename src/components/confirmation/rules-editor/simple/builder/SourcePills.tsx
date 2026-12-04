'use client';

import React, { useState } from 'react';
import { closestCenter, DndContext, DragOverlay, MouseSensor, TouchSensor, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core';
import { restrictToHorizontalAxis, restrictToParentElement } from '@dnd-kit/modifiers';
import { horizontalListSortingStrategy, SortableContext, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Button } from '@/components/ui/Button';
import type { OptionValue } from '../../data/types';
import { sourceParamsOf, sourcePills, type SourcePill } from '../model';
import { altStep, indexesAfterDrag } from '../order/reorder';
import type { RuleForm } from '../model';
import type { BuilderAction } from './model';

export const SOURCES_AR = 'ترتيب المصدر';
export const SOURCES_HINT = 'اسحب المصدر ليتغيّر ترتيبه، واضغط عليه ليطلع من الترتيب أو يرجع. اللي ما انرتّب بيروح آخر.';

const labelOf = (p: SourcePill) => (p.live ? p.labelAr : `${p.labelAr} (مش موجود هلق)`);

function Pill({ pill, rank, onToggle, onKeyMove }: { pill: SourcePill; rank: number | null; onToggle: () => void; onKeyMove: (dir: 'up' | 'down') => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } = useSortable({ id: pill.value, attributes: { roleDescription: 'مصدر قابل للترتيب' } });
  const state = pill.state === 'RANKED' ? 'ranked' : 'unranked';
  return (
    <li ref={setNodeRef} className="zre-bld-pill-slot" data-over={isOver && !isDragging ? '' : undefined} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}>
      <Button
        variant="secondary"
        {...attributes}
        {...listeners}
        className="zre-bld-pill"
        data-source={pill.value}
        data-state={state}
        aria-label={`${labelOf(pill)} — ${rank ? `رقم ${rank}` : 'ما انرتّب'} — اضغط ليطلع من الترتيب، أو Alt مع السهم لتحريكه`}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
            e.preventDefault();
            onKeyMove(e.key === 'ArrowUp' ? 'up' : 'down');
          }
        }}
      >
        <span className="zre-bld-num-badge" aria-hidden>
          {rank ?? '–'}
        </span>
        {labelOf(pill)}
      </Button>
    </li>
  );
}

/**
 * «ترتيب المصدر»: the LIVE sources as drag-and-drop pills (the ranked ones in the owner's order, then the unranked, which go last). A click puts a pill out of the ranking without deleting it
 * and brings it back. A mouse drag starts after a few pixels, a touch drag after a short press (so a thumb still scrolls the page); Alt+↑/↓ on a focused pill moves it. The drop and the key
 * are the same reducer action (`SOURCE_REORDER`), so they cannot disagree.
 */
export function SourcePills({ form, live, dispatch }: { form: RuleForm; live: readonly OptionValue[]; dispatch: (a: BuilderAction) => void }) {
  const piece = form.stack.pieces.find((p) => p.piece === 'SOURCE_RANK');
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }));
  const [held, setHeld] = useState<string | null>(null);
  if (!piece) return null;
  const pills = sourcePills(sourceParamsOf(piece.params), live);
  const playing = pills.filter((p) => p.state !== 'EXCLUDED');
  const out = pills.filter((p) => p.state === 'EXCLUDED');
  const ids = playing.map((p) => p.value);
  const move = (from: number, to: number) => dispatch({ type: 'SOURCE_REORDER', from, to, live });
  const toggle = (source: string) => dispatch({ type: 'SOURCE_TOGGLE', source });
  const rankOf = (p: SourcePill) => (p.state === 'RANKED' ? playing.filter((x) => x.state === 'RANKED').indexOf(p) + 1 : null);
  const heldPill = playing.find((p) => p.value === held);
  const onEnd = (e: DragEndEvent) => {
    setHeld(null);
    const moved = indexesAfterDrag(ids, e);
    if (moved) move(moved.from, moved.to);
  };

  return (
    <div className="zre-bld-sources" data-sources>
      <p className="zre-bld-hint">{SOURCES_HINT}</p>
      {pills.length === 0 && <p className="zre-bld-hint">ما في مصادر بالطلبات لسا.</p>}
      <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToHorizontalAxis, restrictToParentElement]} onDragStart={(e: DragStartEvent) => setHeld(String(e.active.id))} onDragCancel={() => setHeld(null)} onDragEnd={onEnd}>
        <SortableContext items={ids} strategy={horizontalListSortingStrategy}>
          <ul className="zre-bld-pills" aria-label={SOURCES_AR}>
            {playing.map((p, i) => (
              <Pill key={p.value} pill={p} rank={rankOf(p)} onToggle={() => toggle(p.value)} onKeyMove={(dir) => { const to = altStep({ altKey: true, key: dir === 'up' ? 'ArrowUp' : 'ArrowDown' }, i, playing.length); if (to !== null) move(i, to); }} />
            ))}
          </ul>
        </SortableContext>
        <DragOverlay>{heldPill ? <span className="zre-bld-pill zre-bld-pill-ghost">{labelOf(heldPill)}</span> : null}</DragOverlay>
      </DndContext>
      {out.length > 0 && (
        <ul className="zre-bld-pills" aria-label="برّا الترتيب">
          {out.map((p) => (
            <li key={p.value}>
              <Button variant="secondary" className="zre-bld-pill" data-source={p.value} data-state="excluded" aria-pressed aria-label={`${labelOf(p)} — برّا الترتيب — اضغط ليرجع`} onClick={() => toggle(p.value)}>
                {labelOf(p)}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
