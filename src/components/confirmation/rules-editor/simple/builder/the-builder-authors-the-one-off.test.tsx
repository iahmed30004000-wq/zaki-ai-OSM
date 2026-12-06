// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React, { useEffect } from 'react';
import type { Rule } from '@/lib/confirmation-center/rules-engine/model';
import { emptyForm, ruleOfForm, type RuleForm } from '../model';
import { fakeDoor, freshFake, type FakeState } from '../state/engine.fixture';
import { useEngineEditor, type EngineEditor } from '../state';
import { reduceBuilder, type BuilderAction } from './model';
import { RuleBuilderCard } from './RuleBuilderCard';

let fake: FakeState;
let tap: EngineEditor;
vi.mock('@/lib/api-client', () => ({ apiJson: (url: string, init?: { method?: string; body?: string }) => fakeDoor(fake)(url, init) }));

/**
 * ═══════════════════════════════════════════════════════════════════════
 * FIX-E4 — «عابرة» AND THE SCHEDULE KINDS, driven the way a person drives the builder (clicks, typing) over the REAL `useEngineEditor`.
 * DEFINITION OF DONE it pins: each kind of end, authored by the UI, is the exact engine `Rule` the form model makes · an invalid end is refused with the engine's own sentence and the Save stays shut ·
 * the schedule chips write the kinds the pull is proven on · the sentence says the one-off and its end, with an «ينتهي …» hint · only WIRED queues are offered for «لحد ما» · an ended one-off is shown, not edited ·
 * whoever may not edit sees no authoring control at all.
 * ═══════════════════════════════════════════════════════════════════════
 */
const NOW = Date.parse('2026-12-04T09:00:00.000Z'); // a Friday; the store's today is 2026-12-04
let ids = 0;
const makeId = () => `rule-${String.fromCharCode(97 + ids++)}`;

function Harness({ selected = null }: { selected?: string | null }) {
  const editor = useEngineEditor();
  useEffect(() => {
    tap = editor;
  });
  return editor.load.status === 'ready' ? <RuleBuilderCard editor={editor} options={null} selectedRuleId={selected} makeId={makeId} now={() => NOW} /> : null;
}
beforeEach(() => {
  fake = freshFake();
  ids = 0;
  // The engine's door judges dates against the clock (a one-off for a past day is refused): the test's «today» is pinned, or it only passes on the day it was written.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const mount = async (props: React.ComponentProps<typeof Harness> = {}) => {
  const utils = render(<Harness {...props} />);
  await waitFor(() => expect(tap?.load.status).toBe('ready'));
  return utils;
};
const typeIn = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (c: HTMLElement, selector: string) => fireEvent.click(c.querySelector(selector) as HTMLElement);
const saveButton = () => screen.getByRole('button', { name: 'احفظ القاعدة' }) as HTMLButtonElement;
const saved = (id: string): Rule | undefined => tap.draft?.rules.find((r) => r.id === id);
const modelRule = (id: string, nameAr: string, steps: BuilderAction[]): Rule => ruleOfForm(steps.reduce<RuleForm>(reduceBuilder, { ...emptyForm(id), nameAr }));
const TODAY = '2026-12-04';
const bucket: BuilderAction = { type: 'BUCKET', key: 'NO_ANSWER_DUE' };
const oneOff: BuilderAction = { type: 'ONE_OFF', on: true, today: TODAY };

describe('each kind of end, authored by the UI, is the exact engine Rule', () => {
  const cases: { name: string; ui: (c: HTMLElement) => void; steps: BuilderAction[]; end: Rule['end'] }[] = [
    { name: 'a date', ui: (c) => { click(c, '[data-end-kind="AT"]'); typeIn('تاريخ النهاية', '2026-12-10'); }, steps: [{ type: 'END_AT', date: '2026-12-10' }], end: { at: '2026-12-10' } },
    { name: 'a duration in hours', ui: (c) => { click(c, '[data-end-kind="DURATION"]'); typeIn('مدة العابرة', '3'); }, steps: [{ type: 'END_DURATION', amount: 3, unit: 'HOURS' }], end: { durationMinutes: 180 } },
    { name: 'a duration in days', ui: (c) => { click(c, '[data-end-kind="DURATION"]'); typeIn('وحدة المدة', 'DAYS'); typeIn('مدة العابرة', '2'); }, steps: [{ type: 'END_DURATION', amount: 2, unit: 'DAYS' }], end: { durationMinutes: 2880 } },
    { name: 'a count', ui: (c) => { click(c, '[data-end-kind="COUNT"]'); typeIn('عدد طلبات العابرة', '30'); }, steps: [{ type: 'END_COUNT', count: 30 }], end: { count: 30 } },
    { name: 'a queue emptying', ui: (c) => { click(c, '[data-end-kind="UNTIL"]'); typeIn('شرط النهاية', 'NEW'); }, steps: [{ type: 'END_UNTIL', bucket: 'NEW' }], end: { until: { op: 'AND', items: [{ field: 'queue.count.NEW', operator: 'lte', value: 0 }] } } },
  ];
  for (const k of cases) {
    it(k.name, async () => {
      const { container } = await mount();
      typeIn('اسم القاعدة', 'عابرة تجربة');
      click(container, '[data-bucket="NO_ANSWER_DUE"]');
      click(container, '[data-one-off-toggle]');
      k.ui(container);
      fireEvent.click(saveButton());
      expect(saved('rule-a')).toEqual(modelRule('rule-a', 'عابرة تجربة', [bucket, oneOff, ...k.steps]));
      expect(saved('rule-a')).toMatchObject({ oneOff: true, end: k.end });
    });
  }

  it('the sentence under the form says the one-off and how it ends, with the «ينتهي …» hint', async () => {
    const { container } = await mount();
    typeIn('اسم القاعدة', 'عابرة');
    click(container, '[data-bucket="NEW"]');
    click(container, '[data-one-off-toggle]');
    click(container, '[data-end-kind="AT"]');
    expect(container.querySelector('[data-sentence]')?.textContent).toMatch(/عابرة · بتخلص بتاريخ 2026-12-05/);
    expect(container.querySelector('[data-end-hint]')?.textContent).toBe('ينتهي بعد يوم — آخر يوم 2026-12-05');
  });
});

describe('an invalid end is the engine’s sentence and nothing is saved', () => {
  it('zero minutes, a missing date and a zero count', async () => {
    const { container } = await mount();
    typeIn('اسم القاعدة', 'غلط');
    click(container, '[data-bucket="NEW"]');
    click(container, '[data-one-off-toggle]');
    click(container, '[data-end-kind="DURATION"]');
    typeIn('مدة العابرة', '0');
    expect(container.querySelector('[data-refusal]')?.textContent).toBe('المدة من دقيقة لسنة');
    expect(saveButton().disabled).toBe(true);
    click(container, '[data-end-kind="AT"]');
    typeIn('تاريخ النهاية', '');
    expect(container.querySelector('[data-refusal]')?.textContent).toBe('تاريخ النهاية بشكل سنة-شهر-يوم');
    click(container, '[data-end-kind="COUNT"]');
    typeIn('عدد طلبات العابرة', '0');
    expect(container.querySelector('[data-refusal]')?.textContent).toBe('العدد من 1 لمليون');
    expect(saveButton().disabled).toBe(true);
    expect(tap.draft?.rules.some((r) => r.nameAr === 'غلط')).toBe(false);
  });
});

describe('the schedule chips', () => {
  it('«بكرا» and «الأسبوع الجاي» write the day and the week they mean; «مرة وحدة» and «من تاريخ لتاريخ» take dates', async () => {
    const { container } = await mount();
    typeIn('اسم القاعدة', 'جدول');
    click(container, '[data-bucket="NEW"]');
    click(container, '[data-schedule="TOMORROW"]');
    fireEvent.click(saveButton());
    expect(saved('rule-a')?.when).toEqual({ kind: 'SCHEDULE', schedule: { kind: 'ONCE', date: '2026-12-05' } });
    typeIn('اسم القاعدة', 'أسبوع');
    click(container, '[data-bucket="NEW"]');
    click(container, '[data-schedule="NEXT_WEEK"]');
    fireEvent.click(saveButton());
    expect(saved('rule-b')?.when).toEqual({ kind: 'SCHEDULE', schedule: { kind: 'RANGE', from: '2026-12-06', to: '2026-12-12' } });
    typeIn('اسم القاعدة', 'فترة');
    click(container, '[data-bucket="NEW"]');
    click(container, '[data-schedule="RANGE"]');
    typeIn('من تاريخ', '2026-12-20');
    typeIn('لتاريخ', '2026-12-22');
    click(container, '[data-day="1"]');
    typeIn('من ساعة', '09:00');
    typeIn('لـ ساعة', '12:00');
    fireEvent.click(saveButton());
    expect(saved('rule-c')?.when).toEqual({ kind: 'SCHEDULE', schedule: { kind: 'RANGE', from: '2026-12-20', to: '2026-12-22', weekdays: [1], window: { from: '09:00', to: '12:00' } } });
    typeIn('اسم القاعدة', 'مرة');
    click(container, '[data-bucket="NEW"]');
    click(container, '[data-schedule="ONCE"]');
    typeIn('تاريخ القاعدة', '2026-12-30');
    typeIn('الساعة', '16:30');
    fireEvent.click(saveButton());
    expect(saved('rule-d')?.when).toEqual({ kind: 'SCHEDULE', schedule: { kind: 'ONCE', date: '2026-12-30', at: '16:30' } });
  });

  it('draws only the kinds the pull is proven on — no relative («بعد N أسبوع») chip, which has no date to count from in the real pull', async () => {
    const { container } = await mount();
    const kinds = [...container.querySelectorAll('[data-schedule]')].map((e) => e.getAttribute('data-schedule'));
    expect(kinds).toEqual(['ONCE', 'DAILY', 'WEEKDAYS', 'RANGE', 'TOMORROW', 'NEXT_WEEK']);
  });
});

describe('a one-off that already ended, and who may not edit', () => {
  it('opens as «انتهت»: the toggle and the schedule chips are shut, nothing to edit', async () => {
    const ended: Rule = { ...(fake.document.rules[0] as Rule), id: 'old', nameAr: 'قديمة', oneOff: true, end: { count: 5 }, startedAt: '2026-12-01T08:00:00.000Z', endedAt: '2026-12-02T08:00:00.000Z', endReason: 'COUNT' };
    fake = freshFake({ document: { ...fake.document, rules: [ended] } });
    const { container } = await mount({ selected: 'old' });
    await waitFor(() => expect(container.querySelector('[data-one-off-ended]')).toBeTruthy());
    expect((container.querySelector('[data-one-off-toggle]') as HTMLButtonElement).disabled).toBe(true);
    expect((container.querySelector('[data-schedule="TOMORROW"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('whoever may not edit gets no builder, so no one-off or schedule control', async () => {
    fake = freshFake({ canEdit: false });
    const { container } = render(<Harness />);
    await waitFor(() => expect(tap?.load.status).toBe('ready'));
    expect(container.querySelector('[data-one-off]')).toBeNull();
    expect(container.querySelector('[data-schedule-kinds]')).toBeNull();
    expect(container.querySelector('[data-rule-builder]')).toBeNull();
  });
});
