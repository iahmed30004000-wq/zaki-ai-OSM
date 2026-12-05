'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { DndContext, DragOverlay, MouseSensor, TouchSensor, pointerWithin, useSensor, useSensors, type Announcements, type DragEndEvent, type DragMoveEvent, type DragOverEvent, type DragStartEvent } from '@dnd-kit/core';
import { Button } from '@/components/ui/Button';
import { presentOf } from '../../pro/history';
import { pointerOf, useDropBridge, type DropPayload } from '../../pro/drop';
import { NO_CONFLICT_AR, libraryCards, previewDrop, templateOffers, type Drag, type LibraryOp, type Who } from '../model';
import type { EngineEditor } from '../state';
import { StaticChip, DraggableChip } from './Chip';
import { storeToday } from '../../data/today';
import { commit, freshRuleId } from './ops';
import { RuleCard } from './RuleCard';
import { RuleGrip } from './RuleGrip';
import { labelOf, useRoster, whoKey, type Roster } from './roster';
import { useLibrarySelection } from './selection';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE RULE LIBRARY AND THE ASSIGNMENTS (RE3d) — «مكتبة القواعد». Every saved rule is a card AND a drop zone; the people and the store's roles are chips on a rail.
 *
 *   • BUILD ONCE, ASSIGN AFTER. A rule holds nobody; a chip dropped on a card is `dropEmployee`, a chip dragged to another card is `moveAssignment`, × is `removeAssignment` — each through `commit` →
 *     `useEngineEditor().apply()`, so the draft stays conflict-free and undoable. Nothing is deleted: switching off, renaming and copying are all there is.
 *   • THE ENGINE ANSWERS BEFORE THE FINGER LETS GO. While a chip is over a card, `previewDrop` asks the engine the same question the drop will ask: the card turns red and its line says why; letting go there
 *     refuses (the chip springs back, the sentence stays on the card). Under a card there is always ONE line: the engine's sentence, or «ما في تعارض».
 *   • THREE WAYS IN, ONE FUNCTION: mouse (a few pixels first), touch (a short hold first, so a thumb still scrolls the rail) and the keyboard — on a focused chip, Enter picks it up, the arrows choose a card, Enter drops,
 *     Esc cancels. A shortcut, not a drawn button. Every step is announced in a live region.
 *   • WHO MAY NOT EDIT sees the cards and their people and no grips, no ×, no switch, no rail.
 * It judges nothing itself: conflicts are the engine's; the desk-dependent ones arrive from the server's check and are shown on the card of the rule they name.
 * ═══════════════════════════════════════════════════════════════════════
 */
type Line = { ok: boolean; text: string };
type Pick = { key: string; drag: Drag; label: string; index: number };

const KEYS_NEXT = ['ArrowDown', 'ArrowRight'];
const KEYS_PREV = ['ArrowUp', 'ArrowLeft'];

export const NO_RULES_AR = 'ما في قواعد محفوظة بعد. ابدأ من قالب جاهز، أو ابني قاعدة من فوق.';
export const ROSTER_NOTE_AR = 'اسحب موظفة أو دور على قاعدة. الاسم بيظهر بس لمين معه صلاحية عرض المستخدمين.';

export function RuleLibrary({ editor }: { editor: EngineEditor }) {
  const roster = useRoster();
  return <LibraryView editor={editor} roster={roster} />;
}

function LibraryView({ editor, roster }: { editor: EngineEditor; roster: Roster }) {
  const { select, selectedRuleId } = useLibrarySelection();
  const state = editor.history ? presentOf(editor.history) : null;
  const canEdit = editor.canEdit;
  const [nowMs] = useState(Date.now);
  const cards = useMemo(() => (state ? libraryCards(state, undefined, { today: storeToday(nowMs, roster.timezone), nowMs }) : []), [state, nowMs, roster.timezone]);
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [active, setActive] = useState<{ drag: Drag; label: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const [said, setSaid] = useState('');
  // THE DROP BRIDGE (RL-B1, pro editor only): a rule or a template carried toward the canvas (by the pointer), or picked up by the keyboard and sent to a seat.
  const bridge = useDropBridge();
  const [carry, setCarry] = useState<{ payload: DropPayload; label: string } | null>(null);
  const [gripPick, setGripPick] = useState<{ key: string; payload: DropPayload; label: string; lane: number } | null>(null);
  const templates = useMemo(() => (bridge ? templateOffers({ id: freshRuleId() }) : []), [bridge]);
  /** The last drop that went in, until the server's check has spoken about it (the browser's judge has no desk, so desk-dependent conflicts only come from the server). */
  const [watch, setWatch] = useState<{ ruleId: string; base: number; before: Set<string> } | null>(null);

  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }));

  const ruleName = (id: string) => cards.find((c) => c.ruleId === id)?.nameAr ?? id;
  const note = (ruleId: string, line: Line) => setLines((l) => ({ ...l, [ruleId]: line }));

  /** The one place a drop is made: the engine's answer is kept on the card and spoken. */
  const drop = (drag: Drag, ruleId: string, label: string) => {
    if (drag.kind === 'MOVE' && drag.fromRuleId === ruleId) return;
    const op: LibraryOp = drag.kind === 'DROP' ? { kind: 'DROP', who: drag.who, ruleId } : { kind: 'MOVE', who: drag.who, fromRuleId: drag.fromRuleId, toRuleId: ruleId };
    const done = commit(editor, op);
    if (done.ok) {
      if (editor.history) setWatch({ ruleId, base: editor.history.cursor, before: new Set(editor.conflicts.map((c) => c.key)) });
      note(ruleId, { ok: true, text: NO_CONFLICT_AR });
      if (drag.kind === 'MOVE') note(drag.fromRuleId, { ok: true, text: NO_CONFLICT_AR });
      setSaid(`${label} صارت على «${ruleName(ruleId)}». ${NO_CONFLICT_AR}`);
    } else {
      note(ruleId, { ok: false, text: done.sentence });
      setSaid(`ما انحفظ. ${done.sentence}`);
    }
  };
  const remove = (who: Who, ruleId: string) => {
    const done = commit(editor, { kind: 'REMOVE', who, ruleId });
    note(ruleId, done.ok ? { ok: true, text: NO_CONFLICT_AR } : { ok: false, text: done.sentence });
    setSaid(done.ok ? `${labelOf(roster, who)} انشالت من «${ruleName(ruleId)}». القاعدة بقيت.` : `ما انحفظ. ${done.sentence}`);
  };
  const run = (op: LibraryOp, ruleId: string) => {
    const done = commit(editor, op);
    note(ruleId, done.ok ? { ok: true, text: NO_CONFLICT_AR } : { ok: false, text: done.sentence });
    return done;
  };

  // SNAP-BACK FOR WHAT ONLY THE SERVER KNOWS: when its check answers about the draft that the drop made and names a NEW conflict on that rule, the drop is taken back and the sentence stays on the card.
  useEffect(() => {
    if (!watch || !editor.history) return;
    if (editor.history.cursor !== watch.base + 1) return setWatch(null);
    if (editor.checking) return;
    const fresh = editor.conflicts.find((c) => c.ruleIds.includes(watch.ruleId) && !watch.before.has(c.key));
    if (fresh) {
      editor.undo();
      note(watch.ruleId, { ok: false, text: fresh.messageAr });
      setSaid(`ما انحفظ. ${fresh.messageAr}`);
    }
    setWatch(null);
  }, [watch, editor]);

  // What the chip in hand (pointer or keyboard) would do on the card it is over — the engine's own question, asked before release.
  const target = pick ? (cards[pick.index]?.ruleId ?? null) : over;
  const carried = pick ?? active;
  const preview = useMemo(() => (state && carried && target ? { ruleId: target, ...previewDrop(state, carried.drag, target) } : null), [state, carried, target]);
  const dropOf = (ruleId: string) => (preview && preview.ruleId === ruleId && !(carried?.drag.kind === 'MOVE' && carried.drag.fromRuleId === ruleId) ? { ok: preview.ok, sentence: preview.sentence } : null);

  const carried_ = (e: { active?: { data: { current?: unknown } } }) => (e.active?.data.current as { canvas?: DropPayload; label?: string } | undefined) ?? {};
  const onStart = (e: DragStartEvent) => {
    const { canvas, label } = carried_(e);
    if (canvas) {
      setCarry({ payload: canvas, label: label ?? '' });
      return;
    }
    const data = e.active.data.current as { drag: Drag; label: string } | undefined;
    if (data) setActive({ drag: data.drag, label: data.label });
    setOver(null);
  };
  const onMove = (e: DragMoveEvent) => {
    const { canvas } = carried_(e);
    const at = canvas ? pointerOf(e.activatorEvent, e.delta) : null;
    if (canvas && at) bridge?.target()?.hover(canvas, { kind: 'POINT', ...at });
  };
  const endCarry = (e: DragEndEvent) => {
    const { canvas, label } = carried_(e);
    const at = pointerOf(e.activatorEvent, e.delta);
    const target = bridge?.target();
    setCarry(null);
    if (!canvas || !target) return;
    const out = at ? target.drop(canvas, { kind: 'POINT', ...at }) : null;
    target.clear();
    setSaid(out ? (out.ok ? `${label} انحطّت على ${out.said}. ${NO_CONFLICT_AR}` : `ما انحفظ. ${out.sentence}`) : 'انلغى.');
  };
  const onOver = (e: DragOverEvent) => {
    if (carried_(e).canvas) return;
    setOver(e.over ? String(e.over.data.current?.ruleId ?? '') || null : null);
  };
  const onEnd = (e: DragEndEvent) => {
    if (carried_(e).canvas) return endCarry(e);
    const data = e.active.data.current as { drag: Drag; label: string } | undefined;
    const ruleId = e.over?.data.current?.ruleId as string | undefined;
    if (data && ruleId) drop(data.drag, ruleId, data.label);
    setActive(null);
    setOver(null);
  };
  const clear = () => {
    setActive(null);
    setOver(null);
    setCarry(null);
    bridge?.target()?.clear();
  };

  const announcements: Announcements = {
    onDragStart: ({ active: a }) => `أمسكت ${(a.data.current as { label?: string } | undefined)?.label ?? ''}.`,
    onDragOver: ({ over: o }) => (o?.data.current?.ruleId ? `فوق «${ruleName(String(o.data.current.ruleId))}».` : undefined),
    onDragEnd: () => undefined,
    onDragCancel: () => 'انلغى السحب.',
  };

  /** The keyboard alternative: Enter picks the chip up, the arrows choose the card, Enter drops, Esc puts it back. */
  const chipKeys = (key: string, drag: Drag, label: string) => (e: React.KeyboardEvent<HTMLElement>) => {
    if (cards.length === 0) return;
    const mine = pick?.key === key;
    if (!mine) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const first = Math.max(0, cards.findIndex((c) => !(drag.kind === 'MOVE' && drag.fromRuleId === c.ruleId)));
      setPick({ key, drag, label, index: first });
      setSaid(`أمسكت ${label}. استعمل الأسهم لتختار القاعدة، وEnter لتفلتها، وEsc للإلغاء. القاعدة هلق: «${cards[first].nameAr}».`);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      drop(drag, cards[pick.index].ruleId, label);
      setPick(null);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setPick(null);
      setSaid('انلغى.');
    } else if (KEYS_NEXT.includes(e.key) || KEYS_PREV.includes(e.key)) {
      e.preventDefault();
      const index = (pick.index + (KEYS_NEXT.includes(e.key) ? 1 : cards.length - 1)) % cards.length;
      setPick({ ...pick, index });
      const answer = state ? previewDrop(state, drag, cards[index].ruleId) : null;
      setSaid(`«${cards[index].nameAr}». ${answer?.sentence ?? ''}`);
    }
  };

  /** The keyboard alternative toward the canvas: Enter picks the rule up, the arrows choose the seat, Enter drops, Esc puts it back. */
  const gripKeys = (key: string, payload: DropPayload, label: string) => (e: React.KeyboardEvent<HTMLElement>) => {
    const target = bridge?.target();
    if (!target || target.lanes() === 0) return;
    if (gripPick?.key !== key) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const said = target.hover(payload, { kind: 'LANE', lane: 0 });
      setGripPick({ key, payload, label, lane: 0 });
      setSaid(`أمسكت ${label}. الأسهم لتختاري الموظفة، وEnter لتفلتها، وEsc للإلغاء. «${target.laneLabel(0)}». ${said ?? NO_CONFLICT_AR}`);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const out = target.drop(payload, { kind: 'LANE', lane: gripPick.lane });
      target.clear();
      setGripPick(null);
      setSaid(out.ok ? `${label} انحطّت على ${out.said}. ${NO_CONFLICT_AR}` : `ما انحفظ. ${out.sentence}`);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      target.clear();
      setGripPick(null);
      setSaid('انلغى.');
    } else if (KEYS_NEXT.includes(e.key) || KEYS_PREV.includes(e.key)) {
      e.preventDefault();
      const n = target.lanes();
      const lane = (gripPick.lane + (KEYS_NEXT.includes(e.key) ? 1 : n - 1)) % n;
      const said = target.hover(payload, { kind: 'LANE', lane });
      setGripPick({ ...gripPick, lane });
      setSaid(`«${target.laneLabel(lane)}». ${said ?? NO_CONFLICT_AR}`);
    }
  };
  const dropGrip = (key: string, payload: DropPayload, label: string) =>
    bridge && canEdit ? { id: key, payload, picked: gripPick?.key === key, onKeyDown: gripKeys(key, payload, label), onBlur: () => (bridge.target()?.clear(), setGripPick(null)) } : undefined;

  const adoptTemplate = (index: number) => {
    const offer = templateOffers({ id: freshRuleId() })[index];
    if (offer) {
      const rule = { ...offer.rule, id: freshRuleId() };
      const done = commit(editor, { kind: 'SAVE', rule });
      setSaid(done.ok ? `انضافت «${rule.nameAr}» للمكتبة.` : `ما انحفظ. ${done.sentence}`);
      if (done.ok) select(rule.id);
    }
  };

  if (!state) return null;
  const serverLine = (ruleId: string): Line | null => {
    const c = editor.conflicts.find((x) => x.ruleIds.includes(ruleId));
    return c ? { ok: false, text: c.messageAr } : null;
  };

  return (
    <section className="zre-lib" data-rule-library aria-label="مكتبة القواعد">
      <h2 className="zre-lib-title">مكتبة القواعد</h2>
      <DndContext sensors={sensors} collisionDetection={pointerWithin} accessibility={{ announcements }} onDragStart={onStart} onDragMove={onMove} onDragOver={onOver} onDragEnd={onEnd} onDragCancel={clear}>
        {canEdit && (roster.people.length > 0 || roster.roles.length > 0 || roster.status === 'loading') && (
          <div className="zre-lib-rail" data-roster aria-label="الموظفات والأدوار">
            {roster.status === 'loading' && <span className="zre-lib-hint">عم نحمّل الموظفات…</span>}
            {[...roster.people, ...roster.roles].map((e) => {
              const id = `roster:${e.key}`;
              return <DraggableChip key={id} id={id} who={e.who} label={e.label} drag={{ kind: 'DROP', who: e.who }} picked={pick?.key === id} onKeyDown={chipKeys(id, { kind: 'DROP', who: e.who }, e.label)} onBlur={() => setPick(null)} />;
            })}
          </div>
        )}
        {canEdit && <p className="zre-lib-note">{ROSTER_NOTE_AR}</p>}
        {bridge && canEdit && cards.length > 0 && (
          <details className="zre-lib-more" data-templates-more>
            <summary>قوالب جاهزة — اسحبي قالب على صف موظفة</summary>
            <ul className="zre-lib-templates">
              {templates.map((t) => {
                const grip = dropGrip(`tpl:${t.key}`, { kind: 'TEMPLATE', rule: t.rule }, t.titleAr);
                return (
                  <li key={t.key} className="zre-lib-template">
                    <span className="zre-lib-name">{t.titleAr}</span>
                    {grip && <RuleGrip {...grip} label={t.titleAr} />}
                  </li>
                );
              })}
            </ul>
          </details>
        )}
        {cards.length === 0 ? (
          <div className="zre-lib-empty" data-empty>
            <p className="zre-lib-note">{NO_RULES_AR}</p>
            {canEdit && (
              <ul className="zre-lib-templates">
                {templateOffers({ id: 'preview' }).map((t, i) => (
                  <li key={t.key} className="zre-lib-template">
                    <span className="zre-lib-name">{t.titleAr}</span>
                    <span className="zre-lib-sentence">{t.sentenceAr}</span>
                    {bridge && templates[i] && <RuleGrip {...(dropGrip(`tpl:${t.key}`, { kind: 'TEMPLATE', rule: templates[i].rule }, t.titleAr) as NonNullable<ReturnType<typeof dropGrip>>)} label={t.titleAr} />}
                    <Button size="sm" variant="secondary" onClick={() => adoptTemplate(i)}>
                      استعمل القالب
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="zre-lib-cards">
            {cards.map((c) => {
              const cardKey = (w: Who) => `card:${c.ruleId}:${whoKey(w)}`;
              return (
                <RuleCard
                  key={c.ruleId}
                  card={c}
                  roster={roster}
                  canEdit={canEdit}
                  selected={selectedRuleId === c.ruleId}
                  onSelect={() => select(c.ruleId)}
                  drop={dropOf(c.ruleId)}
                  line={serverLine(c.ruleId) ?? lines[c.ruleId] ?? null}
                  targeted={pick !== null && cards[pick.index]?.ruleId === c.ruleId}
                  onSwitch={(enabled) => {
                    const done = run({ kind: 'SWITCH', ruleId: c.ruleId, enabled }, c.ruleId);
                    if (!done.ok) throw new Error(done.sentence);
                  }}
                  onDuplicate={() => {
                    const newId = freshRuleId();
                    if (run({ kind: 'DUPLICATE', ruleId: c.ruleId, newId }, c.ruleId).ok) select(newId);
                  }}
                  onRename={(nameAr) => void run({ kind: 'RENAME', ruleId: c.ruleId, nameAr }, c.ruleId)}
                  onRemove={(w) => remove(w, c.ruleId)}
                  chipKeyDown={(w, from) => chipKeys(cardKey(w), { kind: 'MOVE', who: w, fromRuleId: from }, labelOf(roster, w))}
                  chipBlur={() => setPick(null)}
                  pickedKey={pick?.key ?? null}
                  grip={dropGrip(`grip:${c.ruleId}`, { kind: 'RULE', ruleId: c.ruleId }, c.nameAr)}
                />
              );
            })}
          </div>
        )}
        <DragOverlay>{carry ? <span className="zre-lib-chip" data-carry>{carry.label}</span> : active && <StaticChip who={active.drag.who} label={active.label} />}</DragOverlay>
      </DndContext>
      <div className="sr-only" role="status" aria-live="polite" data-library-live>
        {said}
      </div>
    </section>
  );
}
