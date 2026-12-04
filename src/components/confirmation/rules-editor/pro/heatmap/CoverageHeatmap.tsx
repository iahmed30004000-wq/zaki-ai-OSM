'use client';

import React, { useMemo } from 'react';
import { RiGridLine } from '@remixicon/react';
import type { DayGrid } from '../geometry/day-grid';
import { heatmapOf } from './model';
import { NO_GAP_AR, SLICES, gapSentence, runTitle, runsOf, wiredBuckets } from './words';

/**
 * «خريطة التغطية» (RE4e) — the day as seats × time slices, every cell the resolver's own answer read through the heatmap model (this file asks the engine nothing and keeps no copy of its
 * logic). Colour = the bucket she pulls (only buckets that really work are named in the legend); a RED cell is a coverage gap — somebody works and nobody can pull «الجديد» — and the gaps
 * are also said in words with their minutes; a cell the coverage guard refused, or where two rules tie, is outlined and says the engine's sentence on hover and focus. Controlled:
 * the slice (`bucketMinutes`) comes from the parent. A seat is «موظفة N» unless the viewer may see names (`canSeeNames`, i.e. users.view) AND the parent passes `seatNames`.
 */
export interface CoverageHeatmapProps {
  grid: DayGrid;
  bucketMinutes: number;
  onBucketMinutes: (minutes: number) => void;
  canSeeNames?: boolean;
  seatNames?: readonly (string | null)[];
  defaultOpen?: boolean;
}

const CELL_PX = 12;

export function CoverageHeatmap({ grid, bucketMinutes, onBucketMinutes, canSeeNames = false, seatNames, defaultOpen = true }: CoverageHeatmapProps) {
  const hm = useMemo(() => heatmapOf(grid, bucketMinutes), [grid, bucketMinutes]);
  const rows = useMemo(() => runsOf(hm), [hm]);
  const legend = useMemo(() => wiredBuckets(), []);
  const seatOf = (lane: number): string => (canSeeNames && seatNames?.[lane]) || `موظفة ${lane + 1}`;
  const perHour = 60 / bucketMinutes;
  const hours = Array.from({ length: 24 }, (_, h) => h);
  return (
    <details className="zre-pm-card" open={defaultOpen} data-view="coverage-heatmap">
      <summary className="zre-pm-title">
        <RiGridLine aria-hidden className="zre-pm-icon" />
        خريطة التغطية
      </summary>
      <label className="zre-pm-slice">
        <span>الشريحة</span>
        <select className="zre-pm-input" value={bucketMinutes} onChange={(e) => onBucketMinutes(Number(e.target.value))}>
          {SLICES.map((s) => (
            <option key={s} value={s}>{s} دقيقة</option>
          ))}
        </select>
      </label>
      {hm.gaps.length > 0 ? (
        <ul className="zre-pm-gaps" role="status" data-gaps>
          {hm.gaps.map((g) => (
            <li key={g.from}>{gapSentence(g)}</li>
          ))}
        </ul>
      ) : (
        <p className="zre-pm-ok" role="status" data-no-gaps>{NO_GAP_AR}</p>
      )}
      {rows.length === 0 ? (
        <p className="zre-pm-empty" data-empty>ما في موظفات على الطاولة — ما في شي يتعرض.</p>
      ) : (
        /* A MATRIX, NOT A LIST — seats against the day's time slices: read down a seat, across a time. Neighbouring identical cells are merged into one (colSpan); it scrolls sideways inside its own region on a phone and the page never does. */
        <div className="zre-pm-scroll" dir="ltr" tabIndex={0} role="region" aria-label="خريطة التغطية، بتتحرك أفقياً">
          <table className="zre-pm-table" style={{ minInlineSize: `${hm.cols * CELL_PX + 96}px`, borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th scope="col" className="zre-pm-seat" />
                {hours.map((h) => (
                  <th key={h} scope="col" colSpan={perHour} className="zre-pm-hour">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, lane) => (
                <tr key={lane} data-seat={lane}>
                  <th scope="row" className="zre-pm-seat" dir="rtl">{seatOf(lane)}</th>
                  {row.map((run) => {
                    const title = runTitle(run, seatOf(lane));
                    return (
                      <td
                        key={run.col}
                        colSpan={run.span}
                        className="zre-pm-cell"
                        data-kind={run.kind}
                        data-bucket={run.kind === 'PULL' ? (run.bucket ?? undefined) : undefined}
                        data-conflict={run.conflict ? '' : undefined}
                        data-from={run.from}
                        data-to={run.to}
                        title={title}
                        aria-label={title}
                        tabIndex={run.conflict ? 0 : undefined}
                      >
                        {run.kind === 'PULL' && run.quotaLeft !== null && run.span >= 3 ? run.quotaLeft : null}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ul className="zre-pm-legend" aria-label="دليل الألوان" data-legend>
        {legend.map((b) => (
          <li key={b.key} data-legend-bucket={b.key}><span className="zre-pm-swatch zre-pm-cell" data-kind="PULL" data-bucket={b.key} aria-hidden />{b.labelAr}</li>
        ))}
        <li data-legend-kind="GAP"><span className="zre-pm-swatch zre-pm-cell" data-kind="GAP" aria-hidden />ثغرة</li>
        <li data-legend-kind="OFF"><span className="zre-pm-swatch zre-pm-cell" data-kind="OFF" aria-hidden />مش بالدوام</li>
        <li data-legend-kind="CONFLICT"><span className="zre-pm-swatch zre-pm-cell" data-kind="PULL" data-conflict="" aria-hidden />تعارض</li>
      </ul>
    </details>
  );
}
