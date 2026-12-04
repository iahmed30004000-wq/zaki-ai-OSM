// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { INITIAL_VIEW, ZOOM_MAX, reduceView, type ViewAction, type ViewState } from '../model';
import { ZoomField } from './ZoomField';
import { clampZoom, parsePercent, zoomTo } from './zoom';

/**
 * RE4e, one control since RL-A — the zoom field: the canvas's range (يوم · أسبوع · أسبوعين), «ملاءمة», and a percent field clamped to 100–400 (100 % IS «ملاءمة»: a zoom under it would draw the week smaller than the
 * canvas — the old test pinned 25 % and three zoom-factor levels; both went with the second bar). Every change is a `ViewAction` the model's reducer takes.
 */
afterEach(cleanup);
const anchor = { x: 100, y: 50 };

function mount(zoom: number, level: 'DAY' | 'WEEK' | 'FORTNIGHT' = 'WEEK') {
  let view: ViewState = { ...INITIAL_VIEW, viewport: { x: 30, y: 20, zoom } };
  const dispatch = vi.fn((a: ViewAction) => {
    view = reduceView(view, a);
  });
  const onLevel = vi.fn();
  const ui = render(<ZoomField zoom={zoom} level={level} onLevel={onLevel} dispatch={dispatch} anchor={anchor} />);
  return { dispatch, onLevel, view: () => view, ui, input: screen.getByRole('textbox') as HTMLInputElement };
}
const type = (input: HTMLInputElement, text: string) => {
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: 'Enter' });
};

describe('the zoom field', () => {
  it('is ONE control: one range bar, one «ملاءمة», one percent field — with its value written next to its label', () => {
    const { ui, input } = mount(1.5);
    expect(ui.container.querySelectorAll('[data-view="zoom-field"]')).toHaveLength(1);
    expect(screen.getAllByRole('radiogroup')).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'ملاءمة' })).toHaveLength(1);
    expect(input.value).toBe('150');
    const label = input.closest('label')!;
    expect(label.textContent).toContain('نسبة التقريب');
    expect(label.textContent).toContain('%');
    expect(within(label).getByRole('textbox')).toBe(input);
  });
  it('the range is the canvas\'s (the level leaves through onLevel), not a zoom factor: nothing is dispatched to the view', () => {
    const { dispatch, onLevel } = mount(1, 'WEEK');
    expect(screen.getByRole('radio', { name: 'أسبوع' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'أسبوعين' }));
    expect(onLevel).toHaveBeenCalledWith('FORTNIGHT');
    expect(dispatch).not.toHaveBeenCalled();
  });
  it('the percent field clamps to 100–400 and ignores what is not a number; the anchor stays put', () => {
    for (const [typed, want] of [['1000', ZOOM_MAX], ['5', 1], ['150', 1.5], ['١٢٠٪', 1.2], ['200%', 2]] as const) {
      const { view, input } = mount(1.1);
      type(input, typed);
      expect(view().viewport.zoom, typed).toBeCloseTo(want);
      cleanup();
    }
    const { dispatch, input } = mount(1);
    type(input, 'abc');
    expect(dispatch).not.toHaveBeenCalled();
    expect(input.value).toBe('100');
    cleanup();
    const doubled = mount(1);
    type(doubled.input, '200');
    expect(doubled.view().viewport.x).toBeCloseTo(anchor.x - (anchor.x - 30) * 2);
  });
  it('«ملاءمة» resets the view; a zoom that would not change anything dispatches nothing', () => {
    const { dispatch, view } = mount(2);
    fireEvent.click(screen.getByRole('button', { name: 'ملاءمة' }));
    expect(view().viewport).toEqual({ x: 0, y: 0, zoom: 1 });
    expect(dispatch).toHaveBeenCalledWith({ type: 'RESET_VIEWPORT' });
    expect(zoomTo(1, 1, anchor)).toBeNull();
    expect(zoomTo(4, 9, anchor)).toBeNull();
  });
  it('the pure helpers', () => {
    expect(clampZoom(0)).toBe(1);
    expect(clampZoom(99)).toBe(ZOOM_MAX);
    expect(parsePercent(' 75 ')).toBe(75);
    expect(parsePercent('-5')).toBeNull();
  });
});
