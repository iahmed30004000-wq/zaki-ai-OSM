// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { fitViewport, panBy, zoomAt, type Viewport } from '../geometry/viewport';
import { worldFor } from '../ui.fixture';
import { Minimap } from './Minimap';
import { dragViewport, minimapOf, navigateTo } from './model';

/**
 * RE4e — the minimap. It draws the model's projection and forwards the model's maths: a click = `navigateTo`, a drag of the rectangle = `dragViewport`, arrows = `panBy`.
 */
afterEach(cleanup);
const W = 400;
const H = 120;
const setup = () => {
  const { layout } = worldFor(11, { rules: 20, seats: 6 });
  const size = { width: 800, height: 300 };
  const vp: Viewport = zoomAt(fitViewport(layout.world, size), 4, 1, { x: 0, y: 0 }, layout.world);
  const onViewportChange = vi.fn();
  const ui = render(<Minimap layout={layout} viewport={vp} width={W} height={H} onViewportChange={onViewportChange} />);
  const svg = ui.container.querySelector('.zre-pm-svg') as SVGSVGElement;
  return { layout, vp, svg, onViewportChange, ui, mm: minimapOf(layout, vp, { width: W, height: H }) };
};
const at = (x: number, y: number) => ({ clientX: x, clientY: y, pointerId: 1 });

describe('the minimap draws the model', () => {
  it('one bar per layer of the layout, and the visible rectangle where the model puts it', () => {
    const { ui, mm } = setup();
    expect(ui.container.querySelectorAll('.zre-pm-bar')).toHaveLength(mm.rects.length);
    const v = ui.container.querySelector('[data-viewport]') as SVGRectElement;
    expect(Number(v.getAttribute('x'))).toBeCloseTo(mm.viewport.x);
    expect(Number(v.getAttribute('width'))).toBeCloseTo(mm.viewport.w);
  });
});

describe('the minimap moves the view with the model', () => {
  it('a click centres the view there (navigateTo)', () => {
    const { svg, layout, vp, mm, onViewportChange } = setup();
    const out = mm.viewport.x > W / 2 ? { x: 10, y: 5 } : { x: W - 10, y: 5 };
    fireEvent.pointerDown(svg, at(out.x, out.y));
    expect(onViewportChange).toHaveBeenLastCalledWith(navigateTo(mm, vp, out, layout.world));
  });
  it('dragging the rectangle pans by the same distance (dragViewport)', () => {
    const { svg, layout, vp, mm, onViewportChange } = setup();
    const inside = { x: mm.viewport.x + mm.viewport.w / 2, y: mm.viewport.y + mm.viewport.h / 2 };
    fireEvent.pointerDown(svg, at(inside.x, inside.y));
    expect(onViewportChange).not.toHaveBeenCalled();
    fireEvent.pointerMove(svg, at(inside.x + 40, inside.y));
    expect(onViewportChange).toHaveBeenLastCalledWith(dragViewport(mm, vp, inside, { x: inside.x + 40, y: inside.y }, layout.world));
    fireEvent.pointerUp(svg, at(inside.x + 40, inside.y));
    onViewportChange.mockClear();
    fireEvent.pointerMove(svg, at(inside.x + 80, inside.y));
    expect(onViewportChange).not.toHaveBeenCalled();
  });
  it('the arrows pan a tenth of the view (panBy), nothing else moves it', () => {
    const { ui, layout, vp, onViewportChange } = setup();
    const box = ui.container.querySelector('[data-keys]') as HTMLElement;
    fireEvent.keyDown(box, { key: 'ArrowRight' });
    expect(onViewportChange).toHaveBeenLastCalledWith(panBy(vp, -vp.width * 0.1, 0, layout.world));
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(onViewportChange).toHaveBeenLastCalledWith(panBy(vp, 0, -vp.height * 0.1, layout.world));
    onViewportChange.mockClear();
    fireEvent.keyDown(box, { key: 'a' });
    expect(onViewportChange).not.toHaveBeenCalled();
  });
});

describe('the frame budget (50 rules × 20 seats)', () => {
  it('projecting and drawing is under 16 ms (median of 21, the worst of three worlds)', () => {
    const worst = [31, 32, 33].map((seed) => {
      const { layout } = worldFor(seed, { rules: 50, seats: 20 });
      const vp = fitViewport(layout.world, { width: 800, height: 300 });
      const ui = render(<Minimap layout={layout} viewport={vp} width={W} height={H} onViewportChange={() => undefined} />);
      const t: number[] = [];
      for (let i = 0; i < 25; i++) {
        const s = performance.now();
        ui.rerender(<Minimap layout={layout} viewport={{ ...vp, x: vp.x + i }} width={W} height={H} onViewportChange={() => undefined} />);
        t.push(performance.now() - s);
      }
      ui.unmount();
      return t.slice(4).sort((a, b) => a - b)[10];
    });
    expect(Math.max(...worst), `medians ${worst.map((m) => m.toFixed(2)).join(' / ')} ms`).toBeLessThan(16);
  });
});

describe('RL-A — the minimap draws the week or is not drawn at all (never an empty black bar)', () => {
  it('a seeded week: at least one bar, and a viewport rectangle that drag pans through the model', () => {
    const { ui, mm, onViewportChange, svg, vp, layout } = setup();
    expect(ui.container.querySelectorAll('.zre-pm-bar').length).toBeGreaterThanOrEqual(1);
    const inside = { x: mm.viewport.x + mm.viewport.w / 2, y: mm.viewport.y + mm.viewport.h / 2 };
    fireEvent.pointerDown(svg, at(inside.x, inside.y));
    fireEvent.pointerMove(svg, at(inside.x + 25, inside.y));
    expect(onViewportChange).toHaveBeenLastCalledWith(dragViewport(mm, vp, inside, { x: inside.x + 25, y: inside.y }, layout.world));
  });
  it('nothing to draw (no layer on the week) → nothing is drawn; no room → nothing is drawn', () => {
    const { layout } = worldFor(11, { rules: 20, seats: 6 });
    const vp = fitViewport(layout.world, { width: 800, height: 300 });
    const none = render(<Minimap layout={{ ...layout, rects: [] }} viewport={vp} width={W} height={H} onViewportChange={() => undefined} />);
    expect(none.container.querySelector('[data-view="minimap"]')).toBeNull();
    expect(none.container.querySelector('svg')).toBeNull();
    cleanup();
    const narrow = render(<Minimap layout={layout} viewport={vp} width={60} height={H} onViewportChange={() => undefined} />);
    expect(narrow.container.querySelector('[data-view="minimap"]')).toBeNull();
  });
});
