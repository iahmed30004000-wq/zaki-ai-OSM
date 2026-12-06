// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import type { CycleSlot, Rule } from '@/lib/confirmation-center/rules-engine/model';
import type { OptionsAnswer } from '../../data/types';
import { fakeDoor, freshFake, type FakeState } from '../state/engine.fixture';
import { useEngineEditor, type EngineEditor } from '../state';
import { EffectsRow } from './EffectsRow';
import { RuleBuilderCard } from './RuleBuilderCard';

let fake: FakeState;
let tap: EngineEditor;
vi.mock('@/lib/api-client', () => ({ apiJson: (url: string, init?: { method?: string; body?: string }) => fakeDoor(fake)(url, init) }));
vi.mock('../state', async (original) => {
  const real = await original<typeof import('../state')>();
  return { ...real, useEngineEditor: () => (tap = real.useEngineEditor()) };
});

/**
 * P6b-3 — THE EFFECTS ROW, driven by clicks and typing over the REAL editor and an in-memory door. DEFINITION OF DONE it pins: the owner writes a cycle (lane names, baskets, numbers), a win-back feed
 * order and the twins switch on screen, and the rule that lands in the draft is exactly what he typed · a lane with no name is refused with the engine's one sentence and the Save stays shut ·
 * the FEED basket list is the registry's three · an effect that does not go with the blend is greyed with its reason · the rule's sentence says the effects · nothing here holds a customer.
 */
const OPTIONS: OptionsAnswer = { storeId: 's1', fields: [] };
let ids = 0;
const makeId = () => `rule-${String.fromCharCode(97 + ids++)}`;

function Harness() {
  const editor = useEngineEditor();
  return editor.load.status === 'ready' ? <RuleBuilderCard editor={editor} options={OPTIONS} makeId={makeId} /> : null;
}
beforeEach(() => {
  fake = freshFake();
  ids = 0;
});
afterEach(cleanup);

const mount = async () => {
  const utils = render(<Harness />);
  await waitFor(() => expect(tap?.load.status).toBe('ready'));
  return utils;
};
const typeIn = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const save = () => press('احفظ القاعدة');
const saved = (id: string): Rule | undefined => tap.draft?.rules.find((r) => r.id === id);
const start = (container: HTMLElement, name: string) => {
  typeIn('اسم القاعدة', name);
  fireEvent.click(container.querySelector('[data-bucket="NEW"]') as HTMLElement);
};

describe('the cycle', () => {
  it('two lanes, as typed: names, baskets and numbers land in the rule in their order', async () => {
    const { container } = await mount();
    start(container, 'دورتي');
    press('دورة بين المسارات');
    typeIn('اسم المسار 1', 'الجديد');
    typeIn('عدد طلبات المسار 1', '3');
    press('مسار كمان');
    typeIn('اسم المسار 2', 'المتأخر');
    fireEvent.change(screen.getByLabelText('سلة المسار 2'), { target: { value: 'NO_ANSWER_DUE' } });
    typeIn('عدد طلبات المسار 2', '2');
    save();
    const cycle = saved('rule-a')?.then.find((a) => a.action === 'CYCLE');
    expect(cycle?.slots).toEqual([
      { nameAr: 'الجديد', bucket: 'NEW', take: 3 },
      { nameAr: 'المتأخر', bucket: 'NO_ANSWER_DUE', take: 2 },
    ] satisfies CycleSlot[]);
    expect(saved('rule-a')?.then[0].action).toBe('PULL');
  });

  it('NEGATIVE: a lane with no name is refused in one sentence, the Save is shut, nothing reaches the draft', async () => {
    const { container } = await mount();
    start(container, 'دورتي');
    press('دورة بين المسارات');
    const refusal = container.querySelector('[data-refusal]');
    expect(refusal?.textContent).toMatch(/اسم المسار/);
    expect((screen.getByRole('button', { name: 'احفظ القاعدة' }) as HTMLButtonElement).disabled).toBe(true);
    expect(saved('rule-a')).toBeUndefined();
  });

  it('the lane can be removed (never the last one) and switching the effect off takes the whole action out', async () => {
    const { container } = await mount();
    start(container, 'دورتي');
    press('دورة بين المسارات');
    expect(screen.queryByRole('button', { name: 'شيل المسار 1' })).toBeNull();
    press('مسار كمان');
    press('شيل المسار 2');
    expect(container.querySelectorAll('[data-lane]')).toHaveLength(1);
    press('دورة بين المسارات');
    expect(container.querySelector('[data-lanes]')).toBeNull();
  });
});

describe('the win-back feed', () => {
  it('offers the registry\'s three baskets and its three sources, reorders and removes, and saves exactly that order', async () => {
    const { container } = await mount();
    start(container, 'تغذية');
    press('من وين بتتغذّى سلة الاسترجاع');
    const basket = screen.getByLabelText('السلة') as HTMLSelectElement;
    expect([...basket.options].map((o) => o.value)).toEqual(['WINBACK_NEW', 'WINBACK_OLD', 'RETURNS']);
    press('قدّم البنك');
    press('قدّم البنك');
    press('شيل اللي رجع');
    fireEvent.change(basket, { target: { value: 'RETURNS' } });
    save();
    const feed = saved('rule-a')?.then.find((a) => a.action === 'FEED');
    expect(feed).toEqual({ action: 'FEED', bucket: 'RETURNS', lanes: ['POOL', 'LIST'] });
  });

  it('a removed source can come back, at the end', async () => {
    const { container } = await mount();
    start(container, 'تغذية');
    press('من وين بتتغذّى سلة الاسترجاع');
    press('شيل قايمتها');
    press('زيد قايمتها');
    save();
    expect(saved('rule-a')?.then.find((a) => a.action === 'FEED')?.lanes).toEqual(['RETURNED', 'POOL', 'LIST']);
  });

  it('NEGATIVE: with every source removed the engine refuses in its own sentence and the Save is shut', async () => {
    const { container } = await mount();
    start(container, 'تغذية');
    press('من وين بتتغذّى سلة الاسترجاع');
    press('شيل قايمتها');
    press('شيل اللي رجع');
    press('شيل البنك');
    expect(container.querySelector('[data-refusal]')?.textContent).toBeTruthy();
    expect((screen.getByRole('button', { name: 'احفظ القاعدة' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('the twins, the postpone and the sentence', () => {
  it('the twins switch writes on:false when flipped, and the live sentence says so', async () => {
    const { container } = await mount();
    start(container, 'توأم');
    press('توأم الطلب يلحق السحب');
    expect(container.querySelector('[data-sentence]')?.textContent).toContain('توأم الطلب يلحق السحب');
    press('تشغيل');
    expect(container.querySelector('[data-sentence]')?.textContent).toContain('توأم الطلب ما بيلحق السحب');
    save();
    expect(saved('rule-a')?.then.find((a) => a.action === 'TWINS')).toEqual({ action: 'TWINS', on: false });
  });

  it('the postpone: a basket and minutes, said in the sentence', async () => {
    const { container } = await mount();
    start(container, 'تأجيل');
    press('تأجيل السحب');
    typeIn('كم دقيقة', '30');
    expect(container.querySelector('[data-sentence]')?.textContent).toContain('تأجيل');
    save();
    expect(saved('rule-a')?.then.find((a) => a.action === 'POSTPONE')).toMatchObject({ action: 'POSTPONE', minutes: 30 });
  });
});

describe('the blend', () => {
  it('NEGATIVE: an effect that does not go with the rule\'s blend is greyed with its reason, and one that does is not', () => {
    render(<EffectsRow then={[{ action: 'PULL', buckets: ['NEW'] }]} blend="ADD" onChange={() => {}} />);
    const cycle = screen.getByRole('button', { name: /دورة بين المسارات/ }) as HTMLButtonElement;
    expect(cycle.disabled).toBe(true);
    expect(cycle.getAttribute('aria-label')).toMatch(/ما بيمشي مع طريقة دمج/);
    expect((screen.getByRole('button', { name: 'تنبيه' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('an effect already in a rule can still be switched off even when its blend no longer fits', () => {
    const calls: unknown[][] = [];
    render(<EffectsRow then={[{ action: 'PULL', buckets: ['NEW'] }, { action: 'CYCLE', slots: [{ nameAr: 'أ', bucket: 'NEW', take: 1 }] }]} blend="ADD" onChange={(...a) => calls.push(a)} />);
    const chip = within(document.body).getByRole('button', { name: 'دورة بين المسارات' }) as HTMLButtonElement;
    expect(chip.disabled).toBe(false);
    fireEvent.click(chip);
    expect(calls).toEqual([['CYCLE', null]]);
  });
});
