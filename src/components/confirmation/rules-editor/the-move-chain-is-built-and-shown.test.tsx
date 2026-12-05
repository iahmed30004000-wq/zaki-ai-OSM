// @vitest-environment jsdom
import React, { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import { documentMoves, moveChains } from '@/lib/confirmation-center/rules-engine/move-chains';
import { describeRule, libraryCards } from './simple/model';
import { fakeDoor, freshFake, type FakeState } from './simple/state/engine.fixture';
import { rule, seededDoc } from './pro/panels/world.fixture';

let fake: FakeState;
vi.mock('@/lib/api-client', () => ({ apiJson: (url: string, init?: { method?: string; body?: string }) => fakeDoor(fake)(url, init) }));

import { useEngineEditor, type EngineEditor } from './simple/state';
import { RuleBuilderCard } from './simple/builder/RuleBuilderCard';
import { ProPanelsDock } from './pro/panels/ProPanelsDock';
import type { SelectionItem } from './pro/model';

/**
 * RE5b-3 — «نقل بين السلال» CHAINS, built by hand in BOTH editors through the real `useEngineEditor` (the guard is the door's judge) and shown as one plain Arabic line:
 * «لا رد ← المؤجّل ← الجديد: بتنعطى بمكان الجديد». A loop is refused with its path.
 */
const CHAIN = 'لا رد ← المؤجّل ← الجديد: بتنعطى بمكان الجديد';
const mv = (from: 'NEW' | 'DEFERRED_DUE' | 'NO_ANSWER_DUE', to: 'NEW' | 'DEFERRED_DUE' | 'NO_ANSWER_DUE') => ({ action: 'MOVE', from, to });
const docWith = (...rules: ReturnType<typeof rule>[]): EngineDocument => ({ ...seededDoc(), rules: [...seededDoc().rules, ...rules] });

beforeEach(() => {
  fake = freshFake({ document: docWith() });
});
afterEach(cleanup);

describe('the one chain function', () => {
  it('resolves a→b, b→c to the final basket whatever the order, keeps only a real loop out, and cuts at a basket she does not hold', () => {
    const edges = [{ from: 'NO_ANSWER_DUE', to: 'DEFERRED_DUE' }, { from: 'DEFERRED_DUE', to: 'NEW' }] as const;
    const a = moveChains(edges);
    expect(a.finalOf).toEqual({ NO_ANSWER_DUE: 'NEW', DEFERRED_DUE: 'NEW' });
    expect(moveChains([...edges].reverse()).finalOf).toEqual(a.finalOf);
    expect(a.cycle).toBeNull();
    expect(moveChains([...edges, { from: 'NEW', to: 'NO_ANSWER_DUE' }]).cycle).toEqual(['NO_ANSWER_DUE', 'DEFERRED_DUE', 'NEW', 'NO_ANSWER_DUE']);
    expect(moveChains(edges, ['NO_ANSWER_DUE', 'NEW']).finalOf).toEqual({});
    expect(moveChains(edges, ['NO_ANSWER_DUE', 'DEFERRED_DUE']).finalOf).toEqual({ NO_ANSWER_DUE: 'DEFERRED_DUE' });
  });
  it('the library card and the sentence say the whole chain', () => {
    const d = docWith(rule('m1', 'نقل 1', { then: [mv('NO_ANSWER_DUE', 'DEFERRED_DUE')] }), rule('m2', 'نقل 2', { then: [mv('DEFERRED_DUE', 'NEW')] }));
    const card = libraryCards({ document: d, pending: null } as never).find((c) => c.ruleId === 'm1');
    expect(card?.sentenceAr).toContain(CHAIN);
    expect(describeRule(d.rules.find((r) => r.id === 'm1')!)).toContain('لا رد ← المؤجّل: بتنعطى بمكان المؤجّل');
    expect(describeRule(d.rules.find((r) => r.id === 'm1')!, { moves: documentMoves(d.rules) })).toContain(CHAIN);
  });
});

describe('the simple builder', () => {
  let tap: EngineEditor;
  function Builder({ id }: { id: () => string }) {
    const editor = useEngineEditor();
    useEffect(() => {
      tap = editor;
    });
    return editor.load.status === 'ready' ? <RuleBuilderCard editor={editor} options={null} selectedRuleId={null} makeId={id} /> : null;
  }
  let n = 0;
  const ids = ['m1', 'm2', 'm3'];
  const hop = (name: string, from: string, to: string) => {
    fireEvent.change(screen.getByLabelText('اسم القاعدة'), { target: { value: name } });
    fireEvent.click(screen.getByRole('button', { name: 'زيدي نقل' }));
    fireEvent.change(screen.getByLabelText('ينقل من سلة'), { target: { value: from } });
    fireEvent.change(screen.getByLabelText('ينقل لسلة'), { target: { value: to } });
  };
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'احفظ القاعدة' }));

  it('two hops from two rules make a chain: said in the builder, saved through the door; a third that loops is refused with its path', async () => {
    n = 0;
    render(<Builder id={() => ids[n++]} />);
    await waitFor(() => expect(tap?.load.status).toBe('ready'));
    hop('نقل لا رد', 'NO_ANSWER_DUE', 'DEFERRED_DUE');
    save();
    hop('نقل المؤجّل', 'DEFERRED_DUE', 'NEW');
    expect([...document.querySelectorAll('[data-move-chain]')].map((e) => e.textContent)).toContain(CHAIN);
    expect(document.querySelector('[data-sentence]')?.textContent).toContain('المؤجّل ← الجديد');
    save();
    expect(tap.draft?.rules.find((r) => r.id === 'm1')?.then).toEqual([mv('NO_ANSWER_DUE', 'DEFERRED_DUE')]);
    expect(tap.draft?.rules.find((r) => r.id === 'm2')?.then).toEqual([mv('DEFERRED_DUE', 'NEW')]);
    hop('نقل بيلف', 'NEW', 'NO_ANSWER_DUE');
    // the guard says it before the press (the Save button is greyed) — and the door would say the same
    await waitFor(() => expect(document.querySelector('[data-refusal]')?.textContent).toContain('النقل بيلف: لا رد ← المؤجّل ← الجديد ← لا رد'));
    expect((screen.getByRole('button', { name: 'احفظ القاعدة' }) as HTMLButtonElement).disabled).toBe(true);
    expect(tap.draft?.rules.find((r) => r.id === 'm3')).toBeUndefined();
  });

  it('a half-chosen hop is not a rule: the builder says to finish it', async () => {
    cleanup();
    render(<Builder id={() => 'mx'} />);
    await waitFor(() => expect(tap?.load.status).toBe('ready'));
    fireEvent.change(screen.getByLabelText('اسم القاعدة'), { target: { value: 'ناقصة' } });
    fireEvent.click(screen.getByRole('button', { name: 'زيدي نقل' }));
    fireEvent.change(screen.getByLabelText('ينقل من سلة'), { target: { value: 'NEW' } });
    expect((screen.getByRole('button', { name: 'احفظ القاعدة' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('the pro editor', () => {
  let latest: EngineEditor;
  let select: (i: SelectionItem) => void = () => undefined;
  const memory = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  function Harness() {
    const editor = useEngineEditor();
    const [selection, setSelection] = useState<SelectionItem[]>([]);
    useEffect(() => {
      latest = editor;
      select = (i) => setSelection([i]);
    });
    return <ProPanelsDock editor={editor} selection={selection} onSelect={(i) => setSelection([i])} storage={memory()} />;
  }
  const open = async (id: string) => {
    render(<Harness />);
    await waitFor(() => expect(latest?.load.status).toBe('ready'));
    await waitFor(() => expect(document.querySelector('[data-dock]')).toBeTruthy());
    act(() => select({ kind: 'RULE', id }));
    await waitFor(() => expect(document.querySelector(`[data-props="RULE"][data-rule="${id}"]`)).toBeTruthy());
  };
  const props = () => document.querySelector<HTMLElement>('[data-props="RULE"]') as HTMLElement;

  it('builds the second hop of a chain on another rule, shows the whole chain in the sentence and the section, and refuses the loop in Arabic', async () => {
    fake = freshFake({ document: docWith(rule('m1', 'نقل 1', { then: [mv('NO_ANSWER_DUE', 'DEFERRED_DUE')] }), rule('m2', 'نقل 2', { then: [{ action: 'PULL', buckets: ['NEW'] }] })) });
    await open('m2');
    await act(async () => void fireEvent.click(within(props()).getByRole('button', { name: 'زيدي نقل' })));
    // the default hop is «لا رد ← الجديد»; make it «المؤجّل ← الجديد»
    await act(async () => void fireEvent.change(within(props()).getByLabelText('ينقل من سلة'), { target: { value: 'DEFERRED_DUE' } }));
    expect(latest.draft?.rules.find((r) => r.id === 'm2')?.then).toContainEqual(mv('DEFERRED_DUE', 'NEW'));
    expect(props().querySelector('[data-rule-sentence]')?.textContent).toContain('المؤجّل ← الجديد: بتنعطى بمكان الجديد');
    expect([...props().querySelectorAll('[data-move-chain]')].map((e) => e.textContent)).toContain(CHAIN);
    // closing the loop: «المؤجّل ← لا رد» (with «لا رد ← المؤجّل») is refused with the path
    await act(async () => void fireEvent.change(within(props()).getByLabelText('ينقل لسلة'), { target: { value: 'NO_ANSWER_DUE' } }));
    expect(document.querySelector('[data-dock-refusal]')?.textContent).toContain('النقل بيلف');
  });
});
