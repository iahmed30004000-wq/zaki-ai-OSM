'use client';

import React, { useMemo, useRef } from 'react';
import type { Layout } from '../geometry/layout';
import { panBy, type Viewport } from '../geometry/viewport';
import { dragViewport, minimapOf, navigateTo } from './model';

/**
 * «الخريطة المصغّرة» (RE4e) — the day's layout in a small box: every rule layer a tiny bar in its seat's lane, and the rectangle of what the canvas shows now. A click centres the
 * view there; dragging the rectangle (mouse, pen or finger — pointer events) pans it; the arrow keys pan it a tenth of the view. All the maths is the model's (`navigateTo`,
 * `dragViewport`, `panBy`); this draws and forwards. Controlled: it holds no viewport of its own — the parent passes `viewport` and gets the next one in `onViewportChange`.
 * The picture is drawn left-to-right like the time axis it shows, whatever the page's direction.
 */
export interface MinimapProps {
  layout: Layout;
  viewport: Viewport;
  /** The box the picture fills, in pixels. */
  width: number;
  height: number;
  onViewportChange: (viewport: Viewport) => void;
}

const STEP = 0.1;
export const MIN_MINI_WIDTH = 120;
const KEY_DELTA: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function Minimap({ layout, viewport, width, height, onViewportChange }: MinimapProps) {
  const box = useMemo(() => ({ width, height }), [width, height]);
  const mm = useMemo(() => minimapOf(layout, viewport, box), [layout, viewport, box]);
  const drag = useRef<{ from: { x: number; y: number }; start: Viewport } | null>(null);
  const svg = useRef<SVGSVGElement | null>(null);

  const at = (e: { clientX: number; clientY: number }) => {
    const r = svg.current?.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  };
  // Nothing to draw (no layer on the week) or no room to draw it in: the minimap is not drawn at all — never an empty box.
  const drawn = layout.rects.length > 0 && width >= MIN_MINI_WIDTH;
  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const p = at(e);
    const inside = p.x >= mm.viewport.x && p.x <= mm.viewport.x + mm.viewport.w && p.y >= mm.viewport.y && p.y <= mm.viewport.y + mm.viewport.h;
    const start = inside ? viewport : navigateTo(mm, viewport, p, layout.world);
    if (!inside) onViewportChange(start);
    drag.current = { from: p, start };
    svg.current?.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (d) onViewportChange(dragViewport(mm, d.start, d.from, at(e), layout.world));
  };
  const onUp = () => {
    drag.current = null;
  };
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const k = KEY_DELTA[e.key];
    if (!k) return;
    e.preventDefault();
    onViewportChange(panBy(viewport, -k[0] * viewport.width * STEP, -k[1] * viewport.height * STEP, layout.world));
  };

  if (!drawn) return null;
  return (
    <div className="zre-pm-card" data-view="minimap">
      <span className="zre-pm-sr">الخريطة المصغّرة</span>
      <div className="zre-pm-mini" dir="ltr" tabIndex={0} role="group" aria-label="الخريطة المصغّرة، الأسهم بتحرّك العرض" onKeyDown={onKey} data-keys>
        <svg ref={svg} width={width} height={mm.height || height} viewBox={`0 0 ${width} ${mm.height || height}`} className="zre-pm-svg" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} role="presentation">
          {mm.rects.map((r) => (
            <rect key={r.id} x={r.x} y={r.y} width={Math.max(r.w, 1)} height={Math.max(r.h, 1)} className="zre-pm-bar" data-rejected={r.rejected ? '' : undefined} />
          ))}
          <rect x={mm.viewport.x} y={mm.viewport.y} width={mm.viewport.w} height={mm.viewport.h} className="zre-pm-view" data-viewport />
        </svg>
      </div>
    </div>
  );
}
