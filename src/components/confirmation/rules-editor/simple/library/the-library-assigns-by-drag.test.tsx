// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { applyChange, type GuardState } from '@/lib/confirmation-center/rules-engine/guard';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import { ERROR_CONFLICT, fakeDoor, freshFake, type FakeState } from '../state/engine.fixture';
import { AGENT_IDS, EMPTY_DOC, genRule, guardOf, rngOf } from '../model/world.fixture';
import { dropEmployee, NO_CONFLICT_AR } from '../model';
import type { EngineEditor } from '../state';
import { rosterOf, type Roster } from './roster';

let fake: FakeState;
let tap: EngineEditor;
let rosterNow: Roster;
/** The props DndContext was last given: a jsdom has no layout, so the pointer drag is driven through the very handlers the library hands to dnd-kit. */
let dnd: Record<string, (e: unknown) => void> = {};
vi.mock('@/lib/api-client', () => ({ apiJson: (url: string, init?: { method?: string; body?: string }) => fakeDoor(fake)(url, init) }));
// The browser's own judge has an empty desk; here it is given the test desk, so a drop can be refused the way the engine refuses it.
vi.mock('../state/context', async () => {
  const w = await import('../model/world.fixture');
  return { clientContext: () => ({ desk: w.DESK, base: w.BASE, instant: w.INSTANT }) };
});
vi.mock('./roster', async (original) => ({ ...(await original<typeof import('./roster')>()), useRoster: () => rosterNow }));
vi.mock('@dnd-kit/core', async (original) => {
  const real = await original<typeof import('@dnd-kit/core')>();
  return {
    ...real,
    DndContext: (props: React.ComponentProps<typeof real.DndContext>) => {
      dnd = { start: props.onDragStart as never, over: props.onDragOver as never, end: props.onDragEnd as never, cancel: props.onDragCancel as never };
      return <real.DndContext {...props} />;
    },
  };
});

import { RuleLibrary } from './RuleLibrary';
import { LibrarySelectionProvider, useLibrarySelection } from './selection';
import { useEngineEditor } from '../state';

/**
 * RE3d — THE LIBRARY AND THE ASSIGNMENTS, as the editor mounts them (a real `useEngineEditor` against an in-memory door). Pinned: drop / move / × on a real draft through the UI (and undoable) · the engine's sentence on a refusal,
 * the red target BEFORE release and the card keeping the reason after · duplicate / rename / switch off never delete · a girl who leaves leaves the rule · names only with users.view · a viewer who may not edit has no grips ·
 * the keyboard alternative · the templates in the empty state · the selection the builder reads.
 */
const hhmm = (h: number) => ({ kind: 'SCHEDULE' as const, schedule: { kind: 'RECURRING' as const, weekdays: [], window: { from: `${String(h).padStart(2, '0')}:00`, to: `${String(h + 2).padStart(2, '0')}:00` } } });
const rule = (id: string, h: number) => ({ ...genRule(rngOf(3), id), nameAr: `قاعدة ${id}`, enabled: true, locked: false, blend: 'REPLACE' as const, when: hhmm(h), filters: null, limits: {}, then: [{ action: 'PULL' as const, buckets: ['NEW' as const] }], end: null, oneOff: false });
const docOf = (assign: Record<string, string[]>, ...rules: ReturnType<typeof rule>[]): EngineDocument => ({
  ...EMPTY_DOC,
  rules,
  assignments: Object.entries(assign).map(([ruleId, userIds]) => ({ id: `as-${ruleId}`, ruleId, userIds, roleIds: [] })),
});
/** A desk that the engine itself refuses a drop on: found the way the model's tests find one. */
function refusedScenario(): { document: EngineDocument; who: string; ruleId: string; sentence: string } {
  for (let seed = 1; seed < 3000; seed++) {
    const g = rngOf(seed);
    let s: GuardState = guardOf();
    for (let i = 0; i < 4; i++) {
      const res = applyChange(s, { kind: 'SAVE_RULE', rule: genRule(g, `g${i}`), assignment: { userIds: [g.pick(AGENT_IDS)], roleIds: [] } });
      if (res.ok) s = res.state;
    }
    for (const rl of s.document.rules) for (const id of AGENT_IDS) {
      const out = dropEmployee(s, { userId: id }, rl.id);
      if (!out.ok) return { document: s.document, who: id, ruleId: rl.id, sentence: out.sentence };
    }
  }
  throw new Error('no refused drop found');
}

const ROSTER = rosterOf([{ id: 'a1', turn: 1, nameAr: null }, { id: 'a2', turn: 2, nameAr: null }, { id: 'a3', turn: 3, nameAr: null }], [{ value: 'role-a', labelAr: 'دور تجريبي' }]);
let seenSelected = '';
function Probe() {
  const selected = useLibrarySelection().selectedRuleId ?? '';
  React.useEffect(() => {
    seenSelected = selected;
  });
  return null;
}
function Harness() {
  const editor = useEngineEditor();
  React.useEffect(() => {
    tap = editor;
  });
  return editor.load.status === 'ready' ? <RuleLibrary editor={editor} /> : null;
}
const mount = async (document: EngineDocument, over: Partial<FakeState> = {}, roster = ROSTER) => {
  rosterNow = roster;
  fake = freshFake({ document, ...over });
  const utils = render(
    <LibrarySelectionProvider>
      <Probe />
      <Harness />
    </LibrarySelectionProvider>,
  );
  await waitFor(() => expect(tap?.load.status).toBe('ready'));
  return utils;
};
const card = (id: string) => document.querySelector(`[data-rule-id="${id}"]`) as HTMLElement;
const peopleOf = (id: string) => tap.draft?.assignments.find((a) => a.ruleId === id)?.userIds ?? [];
const live = () => document.querySelector('[data-library-live]')?.textContent ?? '';
const press = (el: Element, key: string) => fireEvent.keyDown(el, { key });
const chip = (label: string, within_: HTMLElement | Document = document) => within(within_ as HTMLElement).getAllByRole('button', { name: new RegExp(`^${label}،`) })[0];
const dragOf = (who: string, from?: string) => ({ active: { data: { current: { drag: from ? { kind: 'MOVE', who: { userId: who }, fromRuleId: from } : { kind: 'DROP', who: { userId: who } }, label: `الموظفة رقم ${who.slice(1)}` } } } });
const overOf = (ruleId: string) => ({ over: { data: { current: { ruleId } } } });

beforeEach(() => {
  seenSelected = '';
});
afterEach(cleanup);

describe('the cards', () => {
  it('every saved rule is a card with its name, its sentence, its switch and its people — and nothing deletes', async () => {
    await mount(docOf({ r1: ['a1', 'a2'] }, rule('r1', 10), rule('r2', 14)));
    expect(document.querySelectorAll('[data-rule-id]')).toHaveLength(2);
    const c = card('r1');
    expect(within(c).getByText('قاعدة r1')).toBeTruthy();
    expect(c.textContent).toContain('كل يوم من 10 لـ12');
    expect(within(c).getByRole('switch')).toBeTruthy();
    expect(within(c).getByText('الموظفة رقم 1')).toBeTruthy();
    expect(within(c).getByText('الموظفة رقم 2')).toBeTruthy();
    expect(within(card('r2')).getByText(/ما حدا مربوط فيها/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /حذف|امسح|احذف|delete/i })).toBeNull();
  });

  it('duplicate, rename and switch off keep every rule, and the copy holds nobody', async () => {
    await mount(docOf({ r1: ['a1'] }, rule('r1', 10)));
    fireEvent.click(within(card('r1')).getByRole('button', { name: /انسخ/ }));
    await waitFor(() => expect(tap.draft?.rules).toHaveLength(2));
    const copy = tap.draft!.rules[1];
    expect(copy.nameAr).toBe('قاعدة r1 (نسخة)');
    expect(peopleOf(copy.id)).toEqual([]);
    expect(seenSelected).toBe(copy.id);

    fireEvent.click(within(card('r1')).getByRole('button', { name: /غيّر اسم/ }));
    const input = within(card('r1')).getByLabelText('اسم القاعدة');
    fireEvent.change(input, { target: { value: 'اسم جديد' } });
    press(input, 'Enter');
    await waitFor(() => expect(tap.draft?.rules[0].nameAr).toBe('اسم جديد'));
    expect(peopleOf('r1')).toEqual(['a1']);

    fireEvent.click(within(card('r1')).getByRole('switch'));
    await waitFor(() => expect(tap.draft?.rules[0].enabled).toBe(false));
    expect(tap.draft?.rules).toHaveLength(2);
    expect(peopleOf('r1')).toEqual(['a1']);
  });

  it('choosing a card tells whoever reads the selection', async () => {
    await mount(docOf({}, rule('r1', 10), rule('r2', 14)));
    fireEvent.click(within(card('r2')).getByText('قاعدة r2'));
    expect(seenSelected).toBe('r2');
    expect(card('r2').hasAttribute('data-selected')).toBe(true);
  });
});

describe('dropping, moving and taking off — on the real draft', () => {
  it('a chip dragged onto a card assigns her; the line says «ما في تعارض»; undo takes it back', async () => {
    await mount(docOf({ r1: ['a1'] }, rule('r1', 10), rule('r2', 14)));
    act(() => dnd.start(dragOf('a2')));
    act(() => dnd.over(overOf('r2')));
    expect(card('r2').getAttribute('data-drop')).toBe('ok');
    act(() => dnd.end({ ...dragOf('a2'), ...overOf('r2') }));
    await waitFor(() => expect(peopleOf('r2')).toEqual(['a2']));
    expect(within(card('r2')).getByText(NO_CONFLICT_AR)).toBeTruthy();
    expect(card('r2').hasAttribute('data-drop')).toBe(false);
    expect(tap.dirty).toBe(true);
    act(() => void tap.undo());
    expect(peopleOf('r2')).toEqual([]);
  });

  it('a chip dragged from one card to another MOVES her (one step), and the × takes her off while the rule stays', async () => {
    await mount(docOf({ r1: ['a1', 'a2'] }, rule('r1', 10), rule('r2', 14)));
    act(() => dnd.start(dragOf('a1', 'r1')));
    act(() => dnd.end({ ...dragOf('a1', 'r1'), ...overOf('r2') }));
    await waitFor(() => expect(peopleOf('r2')).toEqual(['a1']));
    expect(peopleOf('r1')).toEqual(['a2']);
    const steps = tap.history!.entries.length;
    // dropping a chip back on its own card is nothing at all
    act(() => dnd.end({ ...dragOf('a2', 'r1'), ...overOf('r1') }));
    expect(tap.history!.entries.length).toBe(steps);

    fireEvent.click(within(card('r2')).getByRole('button', { name: /^شيل الموظفة رقم 1 من/ }));
    await waitFor(() => expect(peopleOf('r2')).toEqual([]));
    expect(tap.draft?.rules.map((r) => r.id)).toEqual(['r1', 'r2']);
  });

  it('a girl who left the desk keeps her chip («خارج الطاولة») and the rule is whole', async () => {
    await mount(docOf({ r1: ['gone'] }, rule('r1', 10)));
    expect(within(card('r1')).getByText('موظفة خارج الطاولة')).toBeTruthy();
    expect(tap.draft?.rules).toHaveLength(1);
  });
});

describe('a refused drop', () => {
  it('is red BEFORE release with the engine’s reason, snaps back, and the reason stays on the card', async () => {
    const s = refusedScenario();
    await mount(s.document);
    const before = JSON.stringify(tap.draft);
    act(() => dnd.start(dragOf(s.who)));
    act(() => dnd.over(overOf(s.ruleId)));
    expect(card(s.ruleId).getAttribute('data-drop')).toBe('refused');
    expect(within(card(s.ruleId)).getByRole('alert').textContent).toBe(s.sentence);
    act(() => dnd.end({ ...dragOf(s.who), ...overOf(s.ruleId) }));
    expect(JSON.stringify(tap.draft)).toBe(before);
    expect(tap.dirty).toBe(false);
    expect(card(s.ruleId).hasAttribute('data-drop')).toBe(false);
    expect(within(card(s.ruleId)).getByRole('alert').textContent).toBe(s.sentence);
    expect(live()).toContain(s.sentence);
  });

  it('letting go outside every card changes nothing', async () => {
    await mount(docOf({}, rule('r1', 10)));
    act(() => dnd.start(dragOf('a1')));
    act(() => dnd.end(dragOf('a1')));
    expect(tap.dirty).toBe(false);
  });
});

describe('what only the server knows', () => {
  it('a drop whose server check names a NEW conflict on that rule is taken back, with the sentence on the card', async () => {
    await mount(docOf({ r1: ['a1'] }, rule('r1', 10), rule('r2', 14)), { check: [{ ...ERROR_CONFLICT, ruleIds: ['r2'], key: 'DESK:r2', messageAr: 'ما انحفظ: موظفة تجريبية 2 برّا دوامها' }] });
    act(() => dnd.end({ ...dragOf('a2'), ...overOf('r2') }));
    expect(peopleOf('r2')).toEqual(['a2']);
    await waitFor(() => expect(peopleOf('r2')).toEqual([]));
    expect(tap.dirty).toBe(false);
    expect(within(card('r2')).getByRole('alert').textContent).toBe('ما انحفظ: موظفة تجريبية 2 برّا دوامها');
  });

  it('a conflict that names another rule is not blamed on the drop', async () => {
    await mount(docOf({ r1: ['a1'] }, rule('r1', 10), rule('r2', 14)), { check: [{ ...ERROR_CONFLICT, ruleIds: ['r1'], key: 'OTHER' }] });
    act(() => dnd.end({ ...dragOf('a2'), ...overOf('r2') }));
    await waitFor(() => expect(tap.checking).toBe(false));
    expect(peopleOf('r2')).toEqual(['a2']);
  });
});

describe('the keyboard alternative (a shortcut — no arrow button is drawn)', () => {
  it('Enter picks a chip up, the arrows choose a card, Enter drops, Esc puts it back — announced', async () => {
    await mount(docOf({}, rule('r1', 10), rule('r2', 14)));
    const a2 = chip('الموظفة رقم 2', document.querySelector('[data-roster]') as HTMLElement);
    press(a2, 'Enter');
    expect(live()).toContain('أمسكت');
    expect(card('r1').hasAttribute('data-targeted')).toBe(true);
    press(a2, 'ArrowDown');
    expect(card('r2').hasAttribute('data-targeted')).toBe(true);
    expect(live()).toContain('«قاعدة r2»');
    press(a2, 'ArrowUp');
    press(a2, 'ArrowUp'); // wraps
    expect(card('r2').hasAttribute('data-targeted')).toBe(true);
    press(a2, 'Escape');
    expect(card('r2').hasAttribute('data-targeted')).toBe(false);
    expect(tap.dirty).toBe(false);

    press(a2, 'Enter');
    press(a2, 'ArrowDown');
    press(a2, 'Enter');
    await waitFor(() => expect(peopleOf('r2')).toEqual(['a2']));
    expect(live()).toContain(NO_CONFLICT_AR);
  });

  it('a refusal by keyboard says the engine’s sentence and changes nothing', async () => {
    const s = refusedScenario();
    await mount(s.document);
    const index = s.document.rules.findIndex((r) => r.id === s.ruleId);
    const chipEl = chip(`الموظفة رقم ${s.who.slice(1)}`, document.querySelector('[data-roster]') as HTMLElement);
    press(chipEl, 'Enter');
    for (let i = 0; i < index; i++) press(chipEl, 'ArrowDown');
    expect(card(s.ruleId).getAttribute('data-drop')).toBe('refused');
    press(chipEl, 'Enter');
    expect(tap.dirty).toBe(false);
    expect(within(card(s.ruleId)).getByRole('alert').textContent).toBe(s.sentence);
  });
});

describe('who may not edit', () => {
  it('sees the cards and their people — no grip, no ×, no rail, no tools, and the switch is shut', async () => {
    await mount(docOf({ r1: ['a1'] }, rule('r1', 10)), { canEdit: false });
    expect(within(card('r1')).getByText('الموظفة رقم 1')).toBeTruthy();
    expect(document.querySelector('.zre-lib-grip')).toBeNull();
    expect(document.querySelector('.zre-lib-x')).toBeNull();
    expect(document.querySelector('[data-roster]')).toBeNull();
    expect(within(card('r1')).queryByRole('button', { name: /انسخ|غيّر اسم/ })).toBeNull();
    expect((within(card('r1')).getByRole('switch') as HTMLInputElement).disabled).toBe(true);
    expect(tap.apply({ kind: 'SWITCH_RULE', ruleId: 'r1', enabled: false }).ok).toBe(false);
  });
});

describe('the names', () => {
  it('without users.view a girl is «الموظفة رقم N»; with it, her name — and nothing else about her is on a chip', () => {
    expect(rosterOf([{ id: 'a1', turn: 1, nameAr: null }], []).people[0].label).toBe('الموظفة رقم 1');
    expect(rosterOf([{ id: 'a1', turn: 1, nameAr: 'موظفة تجريبية 1' }], []).people[0].label).toBe('موظفة تجريبية 1');
  });
});

describe('the empty state', () => {
  it('offers the templates as ready cards; «استعمل القالب» saves one into the library and selects it', async () => {
    await mount({ ...EMPTY_DOC });
    expect(document.querySelector('[data-empty]')).toBeTruthy();
    const button = screen.getAllByRole('button', { name: 'استعمل القالب' })[0];
    fireEvent.click(button);
    await waitFor(() => expect(tap.draft?.rules).toHaveLength(1));
    expect(seenSelected).toBe(tap.draft!.rules[0].id);
    expect(document.querySelector('[data-rule-id]')).toBeTruthy();
  });
});
