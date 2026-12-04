'use client';

import React, { useState } from 'react';
import { RiGridLine, RiLoader4Line } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { LoadFailed } from '@/components/ui/LoadFailed';
import { WEEKDAY_AR } from '@/lib/confirmation-center/rules-engine/performance/metrics';
import { useHeatmap } from './hooks';
import type { HeatCellAnswer } from './types';
import { letterIndex, levelOf } from './words';

/**
 * «خريطة الحرارة» (RE5c) — hour × weekday of confirmed %, the PATTERN: which hours under which rule do best. Read-only, in the shell's `analysis` slot, drawn only when `on` (the editor's and the engine's
 * switches) and some order was pulled — no empty card, no placeholder grid (A0c). Each cell is the number the door computed (numerator and denominator in its sentence), «عيّنة صغيرة» (dashed) under
 * 30 orders, with the letter of the rule that dealt most of it; hover or focus says it in a sentence. The «قاعدة الاحتساب» sits under the grid. On a phone the grid scrolls inside its own container.
 */
/** A MATRIX, NOT A LIST: the grid is read along an hour and down a weekday — cards would scatter every cell's number. */
export function HeatmapCard({ on }: { on: boolean }) {
  const read = useHeatmap(on);
  const [focus, setFocus] = useState<HeatCellAnswer | null>(null);
  if (!on) return null;
  if (read.state === 'loading') return <RiLoader4Line className="h-4 w-4 animate-spin" aria-label="جارٍ التحميل…" role="status" />;
  if (read.state === 'failed') return <section className="zre-v-card" data-view="heatmap"><LoadFailed message={read.failure.messageAr} onRetry={read.reload} /></section>;
  const { heatmap, truncatedAr } = read.data;
  if (heatmap.pulled === 0) return null;
  const letters = letterIndex(heatmap.cells);
  const named = new Map(heatmap.cells.flatMap((c) => c.rules.map((r) => [r.ruleId, r.nameAr] as const)));
  const cellAt = (hour: number, weekday: number) => heatmap.cells.find((c) => c.hour === hour && c.weekday === weekday);
  return (
    <section className="zre-v-card" data-view="heatmap" aria-label="خريطة الحرارة">
      <h3 className="zre-v-title">
        <RiGridLine aria-hidden className="zre-v-icon" />
        خريطة الحرارة
      </h3>
      <p className="zre-v-note" data-period>نسبة التأكيد بكل ساعة وكل يوم، من {read.data.from.slice(0, 10)} لـ {read.data.to.slice(0, 10)} · {heatmap.pulled} طلب انسحب</p>
      {truncatedAr && <p className="zre-v-gap-note" data-truncated>{truncatedAr}</p>}
      <div className="zre-v-scroll zre-a-scroll">
        <table className="zre-a-grid" data-heatmap>
          <thead>
            <tr>
              <th scope="col">&nbsp;</th>
              {heatmap.weekdays.map((d) => <th key={d} scope="col">{WEEKDAY_AR[d]}</th>)}
            </tr>
          </thead>
          <tbody>
            {heatmap.hours.map((h) => (
              <tr key={h}>
                <th scope="row">{String(h).padStart(2, '0')}:00</th>
                {heatmap.weekdays.map((d) => {
                  const c = cellAt(h, d);
                  if (!c || c.pulled === 0) return <td key={d}><span className="zre-a-cell" data-level="none" aria-label={`${WEEKDAY_AR[d]} ${String(h).padStart(2, '0')}:00 — ما انسحب ولا طلب`}>·</span></td>;
                  return (
                    <td key={d}>
                      <Button
                        type="button" variant="quiet" size="sm" className="zre-a-cell" data-cell={`${h}-${d}`} data-level={levelOf(c.confirmedPct)} data-sample={c.sample === 'SMALL' ? 'SMALL' : undefined}
                        aria-label={c.sentenceAr} onMouseEnter={() => setFocus(c)} onFocus={() => setFocus(c)} onMouseLeave={() => setFocus(null)} onBlur={() => setFocus(null)}
                      >
                        <span className="zre-a-pct">{c.confirmedPct}%</span>
                        {c.topRuleId && <span className="zre-a-rule" aria-hidden>{letters.get(c.topRuleId)}</span>}
                      </Button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="zre-a-sentence" role="status" aria-live="polite" data-cell-sentence>{focus ? focus.sentenceAr : 'مرّر أو ركّز على خانة بتشوف تفاصيلها.'}</p>
      <ul className="zre-a-legend" data-legend aria-label="مفتاح الألوان">
        {([0, 1, 2, 3, 4] as const).map((l) => <li key={l}><span className="zre-a-swatch" data-level={l} aria-hidden />{l * 20}–{l === 4 ? 100 : l * 20 + 19}%</li>)}
        <li><span className="zre-a-swatch" data-sample="SMALL" data-level={2} aria-hidden />عيّنة صغيرة (أقل من 30 طلب)</li>
        {[...letters.entries()].map(([id, letter]) => <li key={id}><span className="zre-a-rule" aria-hidden>{letter}</span>{named.get(id) ?? id}</li>)}
      </ul>
      <small className="zre-p-formula" data-formula>{heatmap.ruleAr}</small>
    </section>
  );
}
