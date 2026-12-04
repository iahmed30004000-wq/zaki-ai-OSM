'use client';

import React, { useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { RiEdit2Line, RiFileCopyLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Switch } from '@/components/ui/Switch';
import { NO_CONFLICT_AR, type LibraryCard, type Who } from '../model';
import { DraggableChip, StaticChip } from './Chip';
import { labelOf, whoKey, type Roster } from './roster';
import { RuleGrip, type RuleGripProps } from './RuleGrip';

/**
 * ONE SAVED RULE (RE3d): a card AND a drop zone. Its name and its sentence (`describeRule`), the on/off switch, a copy and a rename — and NO delete: a rule is switched off, never removed.
 * Under them the people who take it, as chips with ×, and ONE line: the engine's sentence when the last drop (or the engine's check) refused something, otherwise «ما في تعارض».
 * `drop` says what a chip being dragged over it would do: `ok` (a calm accent) or `refused` (red, with the reason in the line before the chip is let go).
 */
export interface RuleCardProps {
  card: LibraryCard;
  roster: Roster;
  canEdit: boolean;
  selected: boolean;
  onSelect: () => void;
  /** What a chip over it would do, before release. */
  drop: { ok: boolean; sentence: string } | null;
  /** The last answer about this rule — a refusal (red) or the success line. */
  line: { ok: boolean; text: string } | null;
  /** The keyboard's chosen target. */
  targeted: boolean;
  onSwitch: (enabled: boolean) => void;
  onDuplicate: () => void;
  onRename: (nameAr: string) => void;
  onRemove: (who: Who) => void;
  chipKeyDown: (who: Who, from: string) => (e: React.KeyboardEvent<HTMLElement>) => void;
  chipBlur: () => void;
  pickedKey: string | null;
  /** The pro editor's grip (RL-B1): present only inside it; the simple editor draws none. */
  grip?: Omit<RuleGripProps, 'label'>;
}

export const REUSE_AR = 'استعمليها من جديد';
export const EMPTY_CARD_AR = 'ما حدا مربوط فيها — اسحب موظفة أو دور لهون';

export function RuleCard(p: RuleCardProps) {
  const { card, roster, canEdit } = p;
  const { setNodeRef } = useDroppable({ id: `rule:${card.ruleId}`, data: { ruleId: card.ruleId }, disabled: !canEdit });
  const [renaming, setRenaming] = useState<string | null>(null);
  const who: Who[] = [...card.userIds.map((userId): Who => ({ userId })), ...card.roleIds.map((roleId): Who => ({ roleId }))];
  const shown = p.drop ?? p.line ?? (who.length > 0 ? { ok: true, text: NO_CONFLICT_AR } : null);
  const text = shown && ('sentence' in shown ? shown.sentence : shown.text);
  const refused = shown ? !shown.ok : false;

  const finishRename = (commit: boolean) => {
    if (commit && renaming !== null && renaming.trim() !== '' && renaming.trim() !== card.nameAr) p.onRename(renaming);
    setRenaming(null);
  };

  return (
    <article
      ref={setNodeRef}
      className="zre-lib-card"
      data-rule-id={card.ruleId}
      data-enabled={card.enabled ? '' : undefined}
      data-selected={p.selected ? '' : undefined}
      data-drop={p.drop ? (p.drop.ok ? 'ok' : 'refused') : undefined}
      data-targeted={p.targeted ? '' : undefined}
      aria-label={card.nameAr}
    >
      <header className="zre-lib-card-head">
        {renaming === null ? (
          <div
            role="button"
            tabIndex={0}
            className="zre-lib-pick"
            aria-pressed={p.selected}
            onClick={p.onSelect}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                p.onSelect();
              }
            }}
          >
            <span className="zre-lib-name">{card.nameAr}</span>
            <span className="zre-lib-sentence">{card.sentenceAr}</span>
            {card.oneOff && (
              <span className="zre-lib-badge" data-oneoff-badge data-ended={card.oneOff.ended ? '' : undefined}>
                {card.oneOff.text}
              </span>
            )}
          </div>
        ) : (
          <input
            className="zre-lib-rename"
            aria-label="اسم القاعدة"
            value={renaming}
            maxLength={80}
            autoFocus
            onChange={(e) => setRenaming(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') finishRename(true);
              if (e.key === 'Escape') finishRename(false);
            }}
            onBlur={() => finishRename(true)}
          />
        )}
        {canEdit && p.grip && <RuleGrip {...p.grip} label={card.nameAr} />}
        {canEdit && (
          <div className="zre-lib-tools">
            {card.oneOff?.ended && (
              <Button size="sm" variant="secondary" onClick={p.onDuplicate} data-reuse>
                {REUSE_AR}
              </Button>
            )}
            <IconButton label={`غيّر اسم «${card.nameAr}»`} size="sm" onClick={() => setRenaming(card.nameAr)}>
              <RiEdit2Line />
            </IconButton>
            <IconButton label={`انسخ «${card.nameAr}»`} size="sm" onClick={p.onDuplicate}>
              <RiFileCopyLine />
            </IconButton>
          </div>
        )}
        <Switch checked={card.enabled} aria-label={`${card.enabled ? 'طفّي' : 'شغّل'} «${card.nameAr}»`} disabled={!canEdit} failureText={p.line && !p.line.ok ? p.line.text : undefined} onChange={p.onSwitch} />
      </header>
      <div className="zre-lib-people" data-empty={who.length === 0 ? '' : undefined}>
        {who.length === 0 && <span className="zre-lib-hint">{canEdit ? EMPTY_CARD_AR : 'ما حدا مربوط فيها'}</span>}
        {who.map((w) => {
          const label = labelOf(roster, w);
          const id = `card:${card.ruleId}:${whoKey(w)}`;
          return canEdit ? (
            <DraggableChip
              key={id}
              id={id}
              who={w}
              label={label}
              from={card.ruleId}
              drag={{ kind: 'MOVE', who: w, fromRuleId: card.ruleId }}
              picked={p.pickedKey === id}
              onKeyDown={p.chipKeyDown(w, card.ruleId)}
              onBlur={p.chipBlur}
              onRemove={() => p.onRemove(w)}
              removeLabel={`شيل ${label} من «${card.nameAr}»`}
            />
          ) : (
            <StaticChip key={id} who={w} label={label} />
          );
        })}
      </div>
      {text && (
        <p className="zre-lib-line" data-refused={refused ? '' : undefined} role={refused ? 'alert' : undefined}>
          {text}
        </p>
      )}
    </article>
  );
}
