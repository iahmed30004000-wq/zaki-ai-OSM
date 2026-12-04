// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { INITIAL_VIEW, ZOOM_MAX, ZOOM_MIN, reduceView, type ViewAction, type ViewState } from '../model';
import { ZoomField } from './ZoomField';
import { clampZoom, levelOf, parsePercent, zoomTo } from './zoom';

/** RE4e — the zoom field: three levels, a percent field clamped to the model's 25–400, and «ملاءمة»; every change is a `ViewAction` the model's reducer takes. */
afterEach(cleanup);
const anchor = { x: 100, y: 50 };

function mount(zoom: number) {
  let view: ViewState = { ...INITIAL_VIEW, viewport: { x: 30, y: 20, zoom } };
  const dispatch = vi.fn((a: ViewAction) => {
    view = reduceView(view, a);
  });
  const ui = render(<ZoomField zoom={zoom} dispatch={dispatch} anchor={anchor} />);
  return { dispatch, view: () => view, ui, input: screen.getByRole('textbox') as HTMLInputElement };
}
const type = (input: HTMLInputElement, text: string) => {
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: 'Enter' });
};

describe('the zoom field', () => {
  it('shows the percent and which level it is on; a zoom between levels presses none', () => {
    const { input } = mount(1);
    expect(input.value).toBe('100');
    expect(screen.getByRole('button', { name: 'يوم' }).getAttribute('aria-pressed')).toBe('true');
    cleanup();
    mount(0.7);
    expect(screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true')).toHaveLength(0);
  });
  it('a level lands exactly on its zoom, the point under the anchor stays put', () => {
    const { dispatch, view } = mount(1);
    fireEvent.click(screen.getByRole('button', { name: 'أسبوعين' }));
    expect(view().viewport.zoom).toBeCloseTo(0.25);
    const v = view().viewport;
    // the world point under the anchor: before = 100/1 + 30, after = 100/zoom-scaled…  (the model's own fixed point)
    expect(v.x).toBeCloseTo(anchor.x - (anchor.x - 30) * 0.25);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
  it('the percent field clamps to 25–400 and ignores what is not a number', () => {
    for (const [typed, want] of [['1000', ZOOM_MAX], ['5', ZOOM_MIN], ['150', 1.5], ['١٢٠٪', 1.2], ['200%', 2]] as const) {
      const { view, input } = mount(1);
      type(input, typed);
      expect(view().viewport.zoom, typed).toBeCloseTo(want);
      cleanup();
    }
    const { dispatch, input } = mount(1);
    type(input, 'abc');
    expect(dispatch).not.toHaveBeenCalled();
    expect(input.value).toBe('100');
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
    expect(clampZoom(0)).toBe(ZOOM_MIN);
    expect(clampZoom(99)).toBe(ZOOM_MAX);
    expect(levelOf(0.5)).toBe('WEEK');
    expect(parsePercent(' 75 ')).toBe(75);
    expect(parsePercent('-5')).toBeNull();
  });
});
