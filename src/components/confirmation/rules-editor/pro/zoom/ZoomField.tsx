'use client';

import React, { useState } from 'react';
import { RiFullscreenLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import type { ViewAction } from '../model';
import { ZOOM_LEVELS, fitAction, levelOf, parsePercent, percentOf, zoomTo } from './zoom';

/**
 * «التقريب» (RE4e) — the zoom level (يوم · أسبوع · أسبوعين), a percent field clamped to 25–400, and «ملاءمة». Controlled: `zoom` comes from the view state and every change leaves as
 * a `ViewAction` for the model's reducer (`dispatch`). `anchor` is the screen point that stays put while zooming (the canvas centre); it defaults to the origin.
 */
export interface ZoomFieldProps {
  zoom: number;
  dispatch: (action: ViewAction) => void;
  anchor?: { x: number; y: number };
}

export function ZoomField({ zoom, dispatch, anchor = { x: 0, y: 0 } }: ZoomFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const level = levelOf(zoom);
  const go = (to: number) => {
    const a = zoomTo(zoom, to, anchor);
    if (a) dispatch(a);
  };
  const commit = () => {
    const n = draft === null ? null : parsePercent(draft);
    if (n !== null) go(n / 100);
    setDraft(null);
  };
  return (
    <div className="zre-pm-zoom" role="group" aria-label="التقريب" data-view="zoom-field">
      <div className="zre-pm-levels" role="group" aria-label="مستوى التقريب">
        {ZOOM_LEVELS.map((l) => (
          <Button key={l.key} type="button" size="sm" variant={level === l.key ? 'primary' : 'secondary'} aria-pressed={level === l.key} onClick={() => go(l.zoom)}>
            {l.labelAr}
          </Button>
        ))}
      </div>
      <label className="zre-pm-percent">
        <span className="zre-pm-sr">نسبة التقريب %</span>
        <input
          type="text"
          inputMode="numeric"
          dir="ltr"
          className="zre-pm-input"
          value={draft ?? String(percentOf(zoom))}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') setDraft(null);
          }}
        />
        <span aria-hidden>%</span>
      </label>
      <Button type="button" size="sm" variant="secondary" onClick={() => dispatch(fitAction())}>
        <RiFullscreenLine aria-hidden className="zre-pm-icon" />
        ملاءمة
      </Button>
    </div>
  );
}
