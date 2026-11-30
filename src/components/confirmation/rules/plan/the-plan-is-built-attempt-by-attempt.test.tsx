// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { PlanBuilder } from './PlanBuilder';
import { attemptsOf, planSummary } from './words';
import type { PlanValue } from './types';

afterEach(cleanup);

/** The owner's example — a fixture, never a default: 3 attempts over 2 days; #2 same day in her hour, #3 next day by the next agent. */
const example: PlanValue = {
  minGapMinutes: 30,
  attempts: [
    { day: 1, when: { kind: 'HANDLER_HOUR' }, who: 'SAME' },
    { day: 2, when: { kind: 'HANDLER_HOUR' }, who: 'NEXT' },
  ],
};

function setup(value: PlanValue = example, extra: Partial<React.ComponentProps<typeof PlanBuilder>> = {}) {
  const onChange = vi.fn();
  render(<PlanBuilder value={value} onChange={onChange} {...extra} />);
  return onChange;
}
const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls[fn.mock.calls.length - 1][0] as PlanValue;
const card = (n: number) => document.querySelector(`[data-attempt="${n}"]`) as HTMLElement;

describe('the plan builder', () => {
  it('says the plan in one line, and attempt 1 is locked with no controls', () => {
    setup();
    expect(screen.getByText('3 محاولات على يومين · الفاصل الأدنى 30 دقيقة')).toBeTruthy();
    expect(within(card(1)).queryAllByRole('combobox')).toHaveLength(0);
    expect(within(card(1)).queryAllByRole('button')).toHaveLength(0);
    expect(card(1).textContent).toContain('وقت السحب');
  });

  it('the summary words 2 attempts and 1 day', () => {
    expect(planSummary({ minGapMinutes: 0, attempts: [{ day: 1, when: { kind: 'AFTER', minutes: 60 }, who: 'SAME' }] })).toBe('محاولتين على يوم · بلا فاصل أدنى');
  });

  it('changing «when» to «after» starts from a value the server accepts', () => {
    const onChange = setup();
    fireEvent.change(within(card(2)).getByLabelText('إيمتى'), { target: { value: 'AFTER' } });
    expect(last(onChange).attempts[0].when).toEqual({ kind: 'AFTER', minutes: 120 });
    expect(last(onChange).attempts[1]).toEqual(example.attempts[1]);
  });

  it('day, who and the minimum gap flow out', () => {
    const onChange = setup();
    fireEvent.change(within(card(3)).getByLabelText('أي يوم'), { target: { value: '4' } });
    expect(last(onChange).attempts[1].day).toBe(4);
    fireEvent.change(within(card(3)).getByLabelText('مين بيتصل'), { target: { value: 'SECOND_NEXT' } });
    expect(last(onChange).attempts[1].who).toBe('SECOND_NEXT');
    fireEvent.change(screen.getByLabelText(/أقل فاصل/), { target: { value: '45' } });
    expect(last(onChange).minGapMinutes).toBe(45);
  });

  it('adds up to the limit and removes down to the minimum', () => {
    const onChange = setup();
    fireEvent.click(screen.getByRole('button', { name: 'زيد محاولة' }));
    expect(last(onChange).attempts).toHaveLength(3);
    cleanup();
    const full = setup({ minGapMinutes: 0, attempts: Array(6).fill(example.attempts[0]) });
    expect(screen.queryByRole('button', { name: 'زيد محاولة' })).toBeNull();
    expect(full).not.toHaveBeenCalled();
    cleanup();
    setup({ minGapMinutes: 0, attempts: [example.attempts[0]] });
    expect((screen.getByRole('button', { name: 'شيل المحاولة 2' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('removes and reorders', () => {
    const onChange = setup();
    fireEvent.click(screen.getByRole('button', { name: 'أخّر المحاولة 2' }));
    expect(last(onChange).attempts).toEqual([example.attempts[1], example.attempts[0]]);
    fireEvent.click(screen.getByRole('button', { name: 'شيل المحاولة 2' }));
    expect(last(onChange).attempts).toEqual([example.attempts[1]]);
    expect((screen.getByRole('button', { name: 'قدّم المحاولة 2' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('a server conflict sits under the row it names, with its scope; a plan-wide one sits on top', () => {
    setup(example, {
      conflicts: [
        { scopeAr: 'عامة', messageAr: 'المحاولة 3 يومها قبل المحاولة 2. رتّب الأيام.' },
        { scopeAr: 'عامة', messageAr: 'ساعات «لا رد» الإجبارية مطفية.' },
        { scopeAr: 'عامة', messageAr: 'نص بلا رقم', attempt: 2 },
      ],
    });
    expect(within(card(3)).getByText(/يومها قبل/)).toBeTruthy();
    expect(within(card(2)).getByText(/يومها قبل/)).toBeTruthy();
    expect(within(card(2)).getByText('نص بلا رقم')).toBeTruthy();
    expect(within(card(3)).queryByText('نص بلا رقم')).toBeNull();
    expect(within(card(3)).getAllByText(/عامة/)).toHaveLength(1);
    const wide = screen.getByText(/مطفية/);
    expect(card(2).contains(wide) || card(3).contains(wide)).toBe(false);
  });

  it('read-only draws the plan with nothing to press', () => {
    setup(example, { readOnly: true });
    expect(screen.queryByRole('button')).toBeNull();
    expect((within(card(2)).getByLabelText('أي يوم') as HTMLSelectElement).disabled).toBe(true);
  });

  it('names the attempts a text mentions', () => {
    expect(attemptsOf({ scopeAr: 'x', messageAr: 'المحاولة 2 والمحاولة 3 بنفس اليوم' })).toEqual([2, 3]);
  });
});
