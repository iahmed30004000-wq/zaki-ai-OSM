// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { defaultRules } from '@/lib/confirmation-center/rules-engine/defaults';
import type { Rule } from '@/lib/confirmation-center/rules-engine/model';
import { EMPTY_DOC } from '../model/world.fixture';
import { fakeDoor, freshFake, type FakeState } from '../state/engine.fixture';
import { useEngineEditor, type EngineEditor } from '../state';
import { DuplicatesCard, duplicatesShow } from './DuplicatesCard';

let fake: FakeState;
let tap: EngineEditor;
vi.mock('@/lib/api-client', () => ({ apiJson: (url: string, init?: { method?: string; body?: string }) => fakeDoor(fake)(url, init) }));
vi.mock('../state', async (original) => {
  const real = await original<typeof import('../state')>();
  return { ...real, useEngineEditor: () => (tap = real.useEngineEditor()) };
});

/**
 * P4-8 — «قواعد المكرر», driven by clicks and typing over the REAL editor and an in-memory door. DEFINITION OF DONE it pins: the owner reads his rules as sentences and switches one off · writes one (name, the
 * situation as chips, a verdict, a word to the supervisors) and it lands in the draft as an ordinary INTAKE rule with nobody assigned · edits one and gets the same rule back · sets the window · a rule that does nothing
 * is refused in one sentence · a viewer reads but sees no control · nothing is drawn for a store that has none and may not write.
 */
let ids = 0;
const makeId = () => `dup-${String.fromCharCode(97 + ids++)}`;
function Harness() {
  const editor = useEngineEditor();
  return editor.load.status === 'ready' && duplicatesShow(editor) ? <DuplicatesCard editor={editor} makeId={makeId} /> : null;
}
const withDefaults = (over: Partial<FakeState> = {}) => freshFake({ document: { ...EMPTY_DOC, rules: defaultRules() }, ...over });
const mount = async () => {
  const utils = render(<Harness />);
  await waitFor(() => expect(tap?.load.status).toBe('ready'));
  return utils;
};
const saved = (id: string): Rule | undefined => tap.draft?.rules.find((r) => r.id === id);
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
beforeEach(() => {
  ids = 0;
});
afterEach(cleanup);

describe('reading', () => {
  it('lists the nine default rules as sentences, each starting with its trigger', async () => {
    fake = withDefaults();
    const { container } = await mount();
    const rows = container.querySelectorAll('[data-dup-rule]');
    expect(rows).toHaveLength(9);
    for (const row of rows) expect(row.querySelector('.zre-dup-sentence')?.textContent).toMatch(/^لما يدخل طلب: /);
  });

  it('a viewer reads the rules and sees no control at all', async () => {
    fake = withDefaults({ canEdit: false });
    const { container } = await mount();
    expect(container.querySelectorAll('[data-dup-rule]')).toHaveLength(9);
    expect(container.querySelector('[data-dup-form]')).toBeNull();
    expect(container.querySelector('[data-dup-window]')).toBeNull();
    expect(container.querySelectorAll('button, input, select')).toHaveLength(0);
  });

  it('NEGATIVE: a store with no duplicates rule and a viewer who may not write draws nothing', async () => {
    fake = freshFake({ canEdit: false });
    const { container } = await mount();
    expect(container.innerHTML).toBe('');
  });

  it('an editor of a store with none sees the empty line and the form', async () => {
    fake = freshFake();
    const { container } = await mount();
    expect(container.querySelector('[data-dup-empty]')).not.toBeNull();
    expect(container.querySelector('[data-dup-form]')).not.toBeNull();
  });
});

describe('switching and editing', () => {
  it('switching a rule off writes it to the draft, and nothing else about it changes', async () => {
    fake = withDefaults();
    await mount();
    const before = saved('default-dup-a')!;
    fireEvent.click(screen.getByRole('switch', { name: /مكرر: كلهم مفتوحين.*شغّالة/ }));
    await waitFor(() => expect(saved('default-dup-a')?.enabled).toBe(false));
    expect(saved('default-dup-a')).toEqual({ ...before, enabled: false });
  });

  it('edit → change the verdict → save: the same rule with only the verdict changed', async () => {
    fake = withDefaults();
    const { container } = await mount();
    const before = saved('default-dup-b1')!;
    const row = container.querySelector('[data-dup-rule="default-dup-b1"]') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'عدّل' }));
    fireEvent.change(screen.getByLabelText('القرار'), { target: { value: 'KEEP_OLDEST' } });
    press('احفظ القاعدة');
    expect(saved('default-dup-b1')).toEqual({ ...before, then: [{ action: 'DUPLICATE', verdict: 'KEEP_OLDEST' }] });
    expect(container.querySelector('[data-dup-said]')?.textContent).toMatch(/انضافت القاعدة/);
  });
});

describe('writing', () => {
  it('a new rule: name, two chips, a verdict, a word to the supervisors → an INTAKE rule in the draft, nobody assigned', async () => {
    fake = freshFake();
    const { container } = await mount();
    fireEvent.change(screen.getByLabelText('اسم القاعدة'), { target: { value: 'مكرر مؤكد' } });
    const stage = container.querySelector('[data-dup-fact="intake.twin.stage"]') as HTMLElement;
    fireEvent.click(stage.querySelector('[data-value="CONFIRMED"]') as HTMLElement);
    const identity = container.querySelector('[data-dup-fact="intake.twin.identity"]') as HTMLElement;
    fireEvent.click(identity.querySelector('[data-value="SAME"]') as HTMLElement);
    fireEvent.change(screen.getByLabelText('القرار'), { target: { value: 'CANCEL_NEW' } });
    fireEvent.change(screen.getByLabelText('نبّه مشرفي التأكيد بهالنص'), { target: { value: 'ألغينا الجديد' } });
    expect(container.querySelector('[data-dup-sentence]')?.textContent).toContain('ألغي الجديد');
    press('احفظ القاعدة');
    const rule = saved('dup-a')!;
    expect(rule).toMatchObject({ trigger: 'INTAKE', section: 'DUPLICATES', blend: 'ADD', nameAr: 'مكرر مؤكد' });
    expect(rule.filters?.items).toEqual([{ field: 'intake.twin.stage', operator: 'is', value: 'CONFIRMED' }, { field: 'intake.twin.identity', operator: 'is', value: 'SAME' }]);
    expect(rule.then).toEqual([{ action: 'DUPLICATE', verdict: 'CANCEL_NEW' }, { action: 'ALERT', textAr: 'ألغينا الجديد', toSupervisors: true }]);
    expect(tap.draft?.assignments).toEqual([]);
    expect((screen.getByLabelText('اسم القاعدة') as HTMLInputElement).value).toBe('');
  });

  it('NEGATIVE: a rule that does nothing is refused in one sentence and the Save is shut', async () => {
    fake = freshFake();
    const { container } = await mount();
    fireEvent.change(screen.getByLabelText('اسم القاعدة'), { target: { value: 'فاضية' } });
    expect(container.querySelector('[data-dup-refusal]')?.textContent).toMatch(/قرار أو اكتبي تنبيه/);
    expect((screen.getByRole('button', { name: 'احفظ القاعدة' }) as HTMLButtonElement).disabled).toBe(true);
    expect(saved('dup-a')).toBeUndefined();
  });
});

describe('the window', () => {
  it('«آخر N ساعة» makes one window rule in the draft; empty switches it off, never deletes it', async () => {
    fake = freshFake();
    await mount();
    fireEvent.change(screen.getByLabelText('مدة البحث عن التوأم'), { target: { value: '48' } });
    press('احفظ المدة');
    expect(saved('dup-window')?.then).toEqual([{ action: 'DUPLICATE_WINDOW', hours: 48 }]);
    fireEvent.change(screen.getByLabelText('مدة البحث عن التوأم'), { target: { value: '' } });
    press('احفظ المدة');
    expect(saved('dup-window')?.enabled).toBe(false);
    expect(tap.draft?.rules.filter((r) => r.id === 'dup-window')).toHaveLength(1);
  });

  it('NEGATIVE: 500 hours is refused with the limits and writes nothing', async () => {
    fake = freshFake();
    const { container } = await mount();
    fireEvent.change(screen.getByLabelText('مدة البحث عن التوأم'), { target: { value: '500' } });
    press('احفظ المدة');
    expect(container.querySelector('[data-window-said]')?.textContent).toMatch(/1.*168/);
    expect(saved('dup-window')).toBeUndefined();
  });
});

describe('the list policy (A-038)', () => {
  const numbers = () => ({
    expire: screen.getByLabelText('بعد كم يوم اللي ما انلمس بيرجع للبنك') as HTMLInputElement,
    idle: screen.getByLabelText('بعد كم شفت كامل قايمة ما انلمست بتنتقل لموظفة شغّالة') as HTMLInputElement,
  });

  it('shows the two numbers of the rule, writes them as the same rule with only those changed, and refuses a number outside the limits', async () => {
    fake = withDefaults();
    await mount();
    const before = saved('default-list-policy')!;
    expect(numbers().expire.value).toBe('3');
    expect(numbers().idle.value).toBe('1');

    fireEvent.change(numbers().expire, { target: { value: '100' } });
    press('احفظ الرقمين');
    expect(screen.getByRole('alert').textContent).toMatch(/الأيام رقم صحيح من 1 لـ90/);
    expect(saved('default-list-policy')).toEqual(before);

    fireEvent.change(numbers().expire, { target: { value: '7' } });
    fireEvent.change(numbers().idle, { target: { value: '3' } });
    press('احفظ الرقمين');
    expect(saved('default-list-policy')).toEqual({ ...before, then: [{ ...before.then[0], expireDays: 7, idleShifts: 3 }] });
  });

  it('is not drawn for a viewer, nor for a store with no such rule', async () => {
    fake = withDefaults({ canEdit: false });
    const first = await mount();
    expect(first.container.querySelector('[data-list-policy]')).toBeNull();
    cleanup();
    fake = withDefaults();
    fake.document = { ...fake.document, rules: fake.document.rules.filter((r) => r.id !== 'default-list-policy') };
    const second = await mount();
    expect(second.container.querySelector('[data-list-policy]')).toBeNull();
  });
});
