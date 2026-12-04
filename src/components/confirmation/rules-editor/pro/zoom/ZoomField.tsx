'use client';

import React, { useState } from 'react';
import { RiFullscreenLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Segmented';
import { FIT_AR, LEVELS_LABEL_AR } from '../canvas/text';
import { LEVEL_AR, ZOOM_LEVELS, type ZoomLevel } from '../canvas/world';
import type { ViewAction } from '../model';
import { fitAction, parsePercent, percentOf, zoomTo } from './zoom';

/**
 * «التقريب» (RE4e, one control since RL-A) — the canvas's range (يوم · أسبوع · أسبوعين), «ملاءمة», and the percent field (100–400, its value written next to its label). The ONLY zoom control of the pro
 * editor: the editor draws it itself, so there is never a second bar. Controlled: `zoom` comes from the view state and every change leaves as a `ViewAction` for the model's reducer (`dispatch`); the range
 * leaves through `onLevel`. `anchor` is the screen point that stays put while zooming (the canvas centre); it defaults to the origin.
 */
export interface ZoomFieldProps {
  zoom: number;
  level: ZoomLevel;
  onLevel: (level: ZoomLevel) => void;
  dispatch: (action: ViewAction) => void;
  anchor?: { x: number; y: number };
}

export function ZoomField({ zoom, level, onLevel, dispatch, anchor = { x: 0, y: 0 } }: ZoomFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const n = draft === null ? null : parsePercent(draft);
    const a = n === null ? null : zoomTo(zoom, n / 100, anchor);
    if (a) dispatch(a);
    setDraft(null);
  };
  return (
    <div className="zre-pm-zoom" role="group" aria-label="التقريب" data-view="zoom-field">
      <Segmented aria-label={LEVELS_LABEL_AR} value={level} onChange={(v) => onLevel(v as ZoomLevel)} options={ZOOM_LEVELS.map((l) => ({ value: l, label: LEVEL_AR[l] }))} />
      <Button type="button" size="sm" variant="secondary" data-fit onClick={() => dispatch(fitAction())}>
        <RiFullscreenLine aria-hidden className="zre-pm-icon" />
        {FIT_AR}
      </Button>
      <label className="zre-pm-percent">
        <span className="zre-pm-percent-label">نسبة التقريب</span>
        <input
          type="text"
          inputMode="numeric"
          dir="ltr"
          className="zre-pm-input"
          data-percent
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
    </div>
  );
}
