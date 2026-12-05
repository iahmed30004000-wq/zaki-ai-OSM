// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import type { Rule } from '@/lib/confirmation-center/rules-engine/model';
import type { OptionsAnswer } from '../../data/types';
import { emptyForm, ruleOfForm, type RuleForm } from '../model';
import { fakeDoor, freshFake, type FakeState } from '../state/engine.fixture';
import { useEngineEditor, type EngineEditor } from '../state';
import { reduceBuilder, type BuilderAction } from './model';
import { RuleBuilderCard, type BuilderEditor } from './RuleBuilderCard';

let fake: FakeState;
let tap: EngineEditor;
vi.mock('@/lib/api-client', () => ({ apiJson: (url: string, init?: { method?: string; body?: string }) => fakeDoor(fake)(url, init) }));
/** The test reaches the ONE editor the card is handed through this spy. */
vi.mock('../state', async (original) => {
  const real = await original<typeof import('../state')>();
  return { ...real, useEngineEditor: () => (tap = real.useEngineEditor()) };
});

/**
 * ═══════════════════════════════════════════════════════════════════════
 * RE3c2 — THE RULE BUILDER, driven the way a person drives it (clicks, typing, the keyboard) over the REAL `useEngineEditor` and an in-memory door.
 * DEFINITION OF DONE it pins: three owner examples built by the UI end as the engine `Rule` the form model makes · every refusal is ONE Arabic sentence · Alt+↑/↓ reorders the stack and the
 * sources · «بلا» and the per-row switch keep the settings · a saved rule opens for editing through `selectedRuleId` · the empty state offers the ready templates · only what the registry wires is offered
 * (see `only-wired-is-offered.test.tsx`) · whoever may not edit sees no builder · every control has a name.
 * Pointer dragging is proved by the screenshots and by the shared `ReorderList` tests: jsdom has no layout.
 * ═══════════════════════════════════════════════════════════════════════
 */
const OPTIONS: OptionsAnswer = {
  storeId: 's1',
  fields: [
    { key: 'order.source', noun: 'ORDER', labelAr: 'المصدر', type: 'text', operators: ['is', 'in'], source: 'LIVE', options: [{ value: 'facebook', labelAr: 'فيسبوك' }, { value: 'tiktok', labelAr: 'تيك توك' }, { value: 'instagram', labelAr: 'إنستغرام' }] },
    { key: 'order.region', noun: 'ORDER', labelAr: 'المحافظة / المنطقة', type: 'id', operators: ['is', 'in'], source: 'LIVE', options: [{ value: 'amman', labelAr: 'عمّان' }, { value: 'irbid', labelAr: 'إربد' }] },
  ],
};

let ids = 0;
const makeId = () => `rule-${String.fromCharCode(97 + ids++)}`;
type Wrap = (e: BuilderEditor) => BuilderEditor;

function Harness({ options = OPTIONS, selected = null, wrap = (e) => e }: { options?: OptionsAnswer | null; selected?: string | null; wrap?: Wrap }) {
  const editor = useEngineEditor();
  return editor.load.status === 'ready' ? <RuleBuilderCard editor={wrap(editor)} options={options} selectedRuleId={selected} makeId={makeId} /> : null;
}

beforeEach(() => {
  fake = freshFake();
  ids = 0;
});
afterEach(cleanup);

const mount = async (props: React.ComponentProps<typeof Harness> = {}) => {
  const utils = render(<Harness {...props} />);
  await waitFor(() => expect(tap?.load.status).toBe('ready'));
  return utils;
};
const typeIn = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const chip = (c: HTMLElement, selector: string) => c.querySelector(selector) as HTMLElement;
const pick = (piece: string) => fireEvent.change(screen.getByLabelText('أضف قطعة ترتيب'), { target: { value: piece } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'احفظ القاعدة' }));
const saved = (id: string): Rule | undefined => tap.draft?.rules.find((r) => r.id === id);
/** What the form model makes of the same steps — the builder must end exactly there. */
const modelRule = (id: string, nameAr: string, steps: BuilderAction[]): Rule => {
  const form = steps.reduce<RuleForm>(reduceBuilder, { ...emptyForm(id), nameAr });
  return ruleOfForm(form);
};

describe('three owner examples, built by driving the UI', () => {
  it('«طلبات الليل أول»: a bucket, the night window as an ordering piece', async () => {
    const { container } = await mount();
    typeIn('اسم القاعدة', 'طلبات الليل أول');
    fireEvent.click(chip(container, '[data-bucket="NEW"]'));
    pick('TIME_WINDOW');
    save();
    expect(saved('rule-a')).toEqual(modelRule('rule-a', 'طلبات الليل أول', [{ type: 'BUCKET', key: 'NEW' }, { type: 'ADD_PIECE', piece: 'TIME_WINDOW' }]));
    expect(screen.getByText(/انضافت القاعدة للمسودة/)).toBeTruthy();
    expect((screen.getByLabelText('اسم القاعدة') as HTMLInputElement).value).toBe('');
  });

  it('«ترتيب المصدر ثم الأقدم»: two buckets, the sources ranked by Alt+↓ and one put out by a click', async () => {
    const { container } = await mount();
    typeIn('اسم القاعدة', 'المصدر ثم الأقدم');
    fireEvent.click(chip(container, '[data-bucket="NEW"]'));
    fireEvent.click(chip(container, '[data-bucket="NO_ANSWER_DUE"]'));
    pick('SOURCE_RANK');
    pick('OLDEST');
    const live = OPTIONS.fields[0].options;
    fireEvent.keyDown(chip(container, '[data-source="facebook"]'), { key: 'ArrowDown', altKey: true });
    fireEvent.click(chip(container, '[data-source="instagram"]'));
    save();
    expect(saved('rule-a')).toEqual(
      modelRule('rule-a', 'المصدر ثم الأقدم', [
        { type: 'BUCKET', key: 'NEW' },
        { type: 'BUCKET', key: 'NO_ANSWER_DUE' },
        { type: 'ADD_PIECE', piece: 'SOURCE_RANK' },
        { type: 'ADD_PIECE', piece: 'OLDEST' },
        { type: 'SOURCE_REORDER', from: 0, to: 1, live },
        { type: 'SOURCE_TOGGLE', source: 'instagram' },
      ]),
    );
  });

  it('«100 جديد و20 استرجاع، من 10 لـ22، السبت والأحد»: hours, days and quotas, with «بلا حد» for the hour', async () => {
    const { container } = await mount();
    typeIn('اسم القاعدة', 'أرقام اليوم');
    fireEvent.click(chip(container, '[data-bucket="NEW"]'));
    fireEvent.click(chip(container, '[data-bucket="WINBACK_NEW"]'));
    typeIn('من ساعة', '10:00');
    typeIn('لـ ساعة', '22:00');
    fireEvent.click(chip(container, '[data-day="6"]'));
    fireEvent.click(chip(container, '[data-day="0"]'));
    typeIn('حصة «الجديد»', '100');
    typeIn('حصة «استرجاع جديد»', '20');
    fireEvent.click(screen.getByRole('button', { name: 'حصة بالساعة: بلا حد' }));
    save();
    expect(saved('rule-a')).toEqual(
      modelRule('rule-a', 'أرقام اليوم', [
        { type: 'BUCKET', key: 'NEW' },
        { type: 'BUCKET', key: 'WINBACK_NEW' },
        { type: 'TIME', from: '10:00', to: '22:00' },
        { type: 'DAY', day: 6 },
        { type: 'DAY', day: 0 },
        { type: 'LIMITS', limits: { perBucket: { NEW: 100, WINBACK_NEW: 20 }, perHour: 'UNLIMITED' } },
      ]),
    );
  });

  it('a filter chip, configured from the live list, lands in the rule', async () => {
    const { container } = await mount();
    typeIn('اسم القاعدة', 'من فيسبوك');
    fireEvent.click(chip(container, '[data-bucket="NEW"]'));
    fireEvent.click(screen.getByRole('button', { name: '+ المصدر' }));
    fireEvent.click(chip(container, '[data-value="facebook"]'));
    save();
    const rule = saved('rule-a');
    expect(rule?.filters).toEqual({ op: 'AND', items: [{ field: 'order.source', operator: 'in', value: ['facebook'] }] });
  });
});

describe('what the builder says', () => {
  it('shows ONE Arabic sentence for a rule the engine will not take, and keeps «احفظ» shut', async () => {
    const { container } = await mount();
    fireEvent.click(chip(container, '[data-bucket="NEW"]'));
    const refusal = container.querySelector('[data-refusal]') as HTMLElement;
    expect(refusal.textContent ?? '').toMatch(/[؀-ۿ]/);
    expect(refusal.textContent).not.toMatch(/\n/);
    expect((screen.getByRole('button', { name: 'احفظ القاعدة' }) as HTMLButtonElement).disabled).toBe(true);
    expect(container.querySelector('[data-no-conflict]')).toBeNull();
  });

  it('says «ما في تعارض» for a clean rule, and the live sentence follows the form', async () => {
    const { container } = await mount();
    typeIn('اسم القاعدة', 'قاعدة');
    fireEvent.click(chip(container, '[data-bucket="NEW"]'));
    expect(container.querySelector('[data-no-conflict]')?.textContent).toBe('ما في تعارض');
    expect(container.querySelector('[data-sentence]')?.textContent).toMatch(/جديد/);
    fireEvent.click(chip(container, '[data-bucket="DEFERRED_DUE"]'));
    expect(container.querySelector('[data-sentence]')?.textContent).toMatch(/مؤجّل/);
  });

  it('greys the last bucket with its reason', async () => {
    const { container } = await mount();
    fireEvent.click(chip(container, '[data-bucket="NEW"]'));
    const only = chip(container, '[data-bucket="NEW"]') as HTMLButtonElement;
    expect(only.disabled).toBe(true);
    expect(only.title).toBe('لازم تبقى سلة وحدة على الأقل');
    expect(container.querySelector('[data-why="NEW"]')?.textContent).toContain('لازم تبقى سلة وحدة على الأقل');
  });

  it('shows the engine’s own sentence when `apply` refuses, and only that sentence', async () => {
    const SENTENCE = 'ما انحفظت: القاعدة بتعارض قاعدة «ب».';
    const { container } = await mount({ wrap: (e) => ({ ...e, apply: () => ({ ok: false, sentence: SENTENCE }) }) });
    typeIn('اسم القاعدة', 'قاعدة');
    fireEvent.click(chip(container, '[data-bucket="NEW"]'));
    save();
    const said = container.querySelector('[data-said]') as HTMLElement;
    expect(said.textContent).toBe(SENTENCE);
    expect(said.getAttribute('role')).toBe('alert');
  });
});

describe('the ordering stack', () => {
  const withPieces = async () => {
    const utils = await mount();
    fireEvent.click(chip(utils.container, '[data-bucket="NEW"]'));
    pick('OLDEST');
    pick('FRESH_UNDER');
    pick('PROMISED_TIME');
    return utils;
  };
  const rows = (c: HTMLElement) => [...c.querySelectorAll('[data-piece]')].map((r) => r.getAttribute('data-piece'));

  it('moves a row with Alt+↓ and Alt+↑ on its grip, and the focus goes with it', async () => {
    const { container } = await withPieces();
    expect(rows(container)).toEqual(['OLDEST', 'FRESH_UNDER', 'PROMISED_TIME']);
    const grip = (n: number) => container.querySelectorAll<HTMLElement>('button[data-order-grip]')[n];
    fireEvent.keyDown(grip(0), { key: 'ArrowDown', altKey: true });
    expect(rows(container)).toEqual(['FRESH_UNDER', 'OLDEST', 'PROMISED_TIME']);
    await waitFor(() => expect(document.activeElement).toBe(grip(1)));
    fireEvent.keyDown(grip(1), { key: 'ArrowUp', altKey: true });
    expect(rows(container)).toEqual(['OLDEST', 'FRESH_UNDER', 'PROMISED_TIME']);
  });

  it('draws no arrow button, a numbered row, a grip and a switch per row', async () => {
    const { container } = await withPieces();
    expect(screen.queryAllByRole('button', { name: /قدّم|أخّر|لفوق|لتحت/ })).toEqual([]);
    expect(container.querySelectorAll('button[data-order-grip]')).toHaveLength(3);
    expect(container.querySelectorAll('.zre-bld-piece .zre-bld-num-badge')).toHaveLength(3);
    expect(screen.getAllByRole('switch')).toHaveLength(3);
  });

  it('a row switched off keeps its settings, and «بلا» keeps them too until it is un-chosen', async () => {
    const { container } = await withPieces();
    pick('LATE_RETRY_SHARE');
    typeIn('حصة الإعادات المتأخرة — نسبة %', '45');
    const off = screen.getByRole('switch', { name: 'حصة الإعادات المتأخرة: شغّال' });
    fireEvent.click(off);
    expect((screen.getByRole('switch', { name: 'حصة الإعادات المتأخرة: شغّال' }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText('حصة الإعادات المتأخرة — نسبة %') as HTMLInputElement).value).toBe('45');
    fireEvent.click(screen.getByRole('switch', { name: 'حصة الإعادات المتأخرة: شغّال' }));
    expect((screen.getByLabelText('حصة الإعادات المتأخرة — نسبة %') as HTMLInputElement).value).toBe('45');

    pick('__none');
    expect(rows(container)).toEqual([]);
    expect(container.querySelector('[data-stack-none]')).toBeTruthy();
    expect(within(screen.getByLabelText('أضف قطعة ترتيب')).getByText('بلا (بدون ترتيب)')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'رجّع الترتيب' }));
    expect(rows(container)).toEqual(['OLDEST', 'FRESH_UNDER', 'PROMISED_TIME', 'LATE_RETRY_SHARE']);
    expect((screen.getByLabelText('حصة الإعادات المتأخرة — نسبة %') as HTMLInputElement).value).toBe('45');
  });

  it('the picker always holds «بلا»', async () => {
    const { container } = await mount();
    fireEvent.click(chip(container, '[data-bucket="NEW"]'));
    expect(within(screen.getByLabelText('أضف قطعة ترتيب')).getByText('بلا (بدون ترتيب)')).toBeTruthy();
  });
});

describe('the sources', () => {
  const ranked = async () => {
    const utils = await mount();
    fireEvent.click(chip(utils.container, '[data-bucket="NEW"]'));
    pick('SOURCE_RANK');
    return utils;
  };
  const order = (c: HTMLElement) => [...c.querySelectorAll('[data-source]')].map((p) => `${p.getAttribute('data-source')}:${p.getAttribute('data-state')}`);

  it('lists the LIVE sources, unranked at first, and a click puts one out without deleting it and brings it back', async () => {
    const { container } = await ranked();
    expect(order(container)).toEqual(['facebook:unranked', 'tiktok:unranked', 'instagram:unranked']);
    fireEvent.click(chip(container, '[data-source="tiktok"]'));
    expect(order(container)).toEqual(['facebook:unranked', 'instagram:unranked', 'tiktok:excluded']);
    fireEvent.click(chip(container, '[data-source="tiktok"]'));
    expect(order(container)).toEqual(['tiktok:ranked', 'facebook:unranked', 'instagram:unranked']);
  });

  it('Alt+↓ ranks a pill and the unranked stay last', async () => {
    const { container } = await ranked();
    fireEvent.keyDown(chip(container, '[data-source="facebook"]'), { key: 'ArrowDown', altKey: true });
    expect(order(container)).toEqual(['tiktok:ranked', 'facebook:ranked', 'instagram:unranked']);
  });
});

describe('opening and starting', () => {
  it('a saved rule opens for editing through `selectedRuleId`, and saving it again replaces it', async () => {
    const { container } = await mount({ selected: 'r1' });
    await waitFor(() => expect((screen.getByLabelText('اسم القاعدة') as HTMLInputElement).value).toBe('قاعدة r1'));
    expect(container.textContent).toContain('بتعدّل «قاعدة r1»');
    typeIn('اسم القاعدة', 'اسم جديد');
    save();
    expect(tap.draft?.rules.filter((r) => r.id === 'r1').map((r) => r.nameAr)).toEqual(['اسم جديد']);
    expect(tap.draft?.rules).toHaveLength(1);
  });

  it('an empty form offers the ready templates as one-click starting points, and takes one in', async () => {
    const { container } = await mount();
    const offered = [...container.querySelectorAll('[data-template]')].map((b) => b.getAttribute('data-template'));
    expect(offered.length).toBeGreaterThan(0);
    const first = container.querySelector('[data-template]') as HTMLElement;
    fireEvent.click(first);
    expect((screen.getByLabelText('اسم القاعدة') as HTMLInputElement).value).not.toBe('');
    expect(container.querySelector('[data-templates]')).toBeNull();
  });

  it('draws nothing for whoever may not edit', async () => {
    fake = freshFake({ canEdit: false });
    const { container } = await mount();
    expect(container.querySelector('[data-rule-builder]')).toBeNull();
  });
});

describe('every control has a name', () => {
  it('names each input, select, button and switch', async () => {
    const { container } = await mount();
    fireEvent.click(chip(container, '[data-bucket="NEW"]'));
    pick('SOURCE_RANK');
    pick('VALUE_RANGE_FIRST');
    fireEvent.click(screen.getByRole('button', { name: '+ المصدر' }));
    const nameOf = (el: Element): string => {
      const id = el.getAttribute('id');
      const labelled = id ? container.querySelector(`label[for="${id}"]`)?.textContent : null;
      return (el.getAttribute('aria-label') ?? labelled ?? el.closest('label')?.textContent ?? el.textContent ?? '').trim();
    };
    const unnamed = [...container.querySelectorAll('input, select, button')].filter((el) => nameOf(el) === '').map((el) => el.outerHTML.slice(0, 120));
    expect(unnamed).toEqual([]);
  });
});
