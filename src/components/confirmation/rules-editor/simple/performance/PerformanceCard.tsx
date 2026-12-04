'use client';

import React, { useState } from 'react';
import { RiArrowDownLine, RiArrowUpLine, RiBarChartBoxLine, RiLoader4Line } from '@remixicon/react';
import { LoadFailed } from '@/components/ui/LoadFailed';
import { Tabs } from '@/components/ui/Tabs';
import { DIMENSIONS, type BreakdownRow, type Dimension, type Figure } from '@/lib/confirmation-center/rules-engine/performance/types';
import { useEditorLibrary } from '../../data/hooks';
import { EMPTY_FIGURE, diffAr, valueAr } from './figures';
import { usePerformanceRules, useRulePerformance } from './hooks';
import type { PerformanceAnswer } from './types';

/**
 * «الأداء» (RE5b) — what each rule did while it was active, in the shell's `performance` slot. Read-only, and drawn ONLY when the editor's switch and the engine's are ON and some rule was ever
 * active (nothing here would be true otherwise — A0c): no empty card, no placeholder figures. EVERY figure carries its «قاعدة الاحتساب» under it and is set against the base rules over the
 * same hours and weekdays; under 30 orders it says «عيّنة صغيرة» instead of a verdict. No customer field and no money is shown anywhere.
 */
const DIMENSION_AR: Record<Dimension, string> = { agent: 'بالموظفة', hour: 'بالساعة', weekday: 'باليوم', source: 'بالمصدر', product: 'بالمنتج' };
const day = (iso: string | null): string => (iso ? iso.slice(0, 10) : '…');

export function PerformanceCard({ selectedRuleId = null }: { selectedRuleId?: string | null }) {
  const library = useEditorLibrary();
  const on = library.state === 'ready' && library.data.engine.enabled && library.data.editor.enabled;
  const lives = usePerformanceRules(on);
  const candidates = lives.state === 'ready' ? lives.data.rules.filter((r) => r.everActive) : [];
  // The picker's choice belongs to the selection it was made under: when the caller's own selection (the library) changes, it wins again.
  const [pick, setPick] = useState<{ under: string | null; id: string } | null>(null);
  const chosen = pick && pick.under === selectedRuleId ? pick.id : null;
  const preferred = selectedRuleId && candidates.some((c) => c.ruleId === selectedRuleId) ? selectedRuleId : (candidates.find((c) => c.activeNow) ?? candidates[0])?.ruleId ?? null;
  const ruleId = chosen && candidates.some((c) => c.ruleId === chosen) ? chosen : preferred;
  const answer = useRulePerformance(on ? ruleId : null);

  if (!on || lives.state === 'loading') return null;
  if (lives.state === 'failed') return <section className="zre-v-card" data-view="performance"><LoadFailed message={lives.failure.messageAr} onRetry={lives.reload} /></section>;
  if (candidates.length === 0) return null;
  return (
    <section className="zre-v-card" data-view="performance" aria-label="أداء القاعدة">
      <h3 className="zre-v-title">
        <RiBarChartBoxLine aria-hidden className="zre-v-icon" />
        الأداء
      </h3>
      <div className="zre-v-ask">
        <label className="zre-v-label" htmlFor="zre-p-rule">القاعدة</label>
        <select id="zre-p-rule" className="zre-v-select" value={ruleId ?? ''} onChange={(e) => setPick({ under: selectedRuleId, id: e.target.value })} data-performance-rule>
          {candidates.map((c) => (
            <option key={c.ruleId} value={c.ruleId}>{c.nameAr}{c.ended ? ' (خلصت)' : c.activeNow ? '' : ' (مطفية)'}</option>
          ))}
        </select>
      </div>
      {answer.state === 'loading' ? (
        <RiLoader4Line className="h-4 w-4 animate-spin" aria-label="جارٍ التحميل…" role="status" />
      ) : answer.state === 'failed' ? (
        <LoadFailed message={answer.failure.messageAr} onRetry={answer.reload} />
      ) : (
        <Body answer={answer.data} />
      )}
    </section>
  );
}

function Body({ answer }: { answer: PerformanceAnswer }) {
  const [tab, setTab] = useState<Dimension>('agent');
  const m = answer.metrics;
  if (!m) return <p className="zre-v-empty" data-empty>القاعدة هاي ما اشتغلت بعد، فما في أرقام.</p>;
  return (
    <>
      <p className="zre-v-note" data-period>
        من {day(answer.from)} لـ {day(answer.to)}
        {answer.ended ? ' · عابرة وخلصت، وهاي نتايجها' : ''} · {m.pulled} طلب انسحب
        {answer.namesHidden ? ' · أسماء الموظفات مخفية عنك (بتشوفهم بأرقام المقاعد)' : ''}
      </p>
      {answer.truncatedAr && <p className="zre-v-gap-note" data-truncated>{answer.truncatedAr}</p>}
      {m.sampleAr && <p className="zre-p-small" data-sample="SMALL">{m.sampleAr}: أقل من 30 طلب، فالأرقام تحت للاطلاع بس وما بنحكم فيها.</p>}
      {m.pulled === 0 ? (
        <p className="zre-v-empty" data-empty>القاعدة كانت شغّالة بس ما سحبت أي طلب بهالفترة.</p>
      ) : (
        <>
          <ul className="zre-p-grid" data-figures>
            {m.figures.map((f) => <FigureCell key={f.key} figure={f} />)}
          </ul>
          <Tabs tabs={DIMENSIONS.map((d) => ({ key: d, label: DIMENSION_AR[d] }))} value={tab} onChange={(k) => setTab(k as Dimension)} className="zre-p-tabs" />
          <Breakdown rows={m.breakdowns[tab]} />
        </>
      )}
    </>
  );
}

function FigureCell({ figure: f }: { figure: Figure }) {
  const diff = diffAr(f);
  return (
    <li className="zre-p-fig" data-figure={f.key}>
      <span className="zre-p-label">{f.labelAr}</span>
      <strong className="zre-p-value">{valueAr(f)}</strong>
      {f.noteAr && <span className="zre-p-note" data-note>{f.noteAr}</span>}
      {diff ? (
        <span className="zre-p-diff" data-better={f.better === null ? 'same' : f.better ? 'yes' : 'no'}>
          {f.direction === 'UP' && <RiArrowUpLine aria-hidden className="zre-p-arrow" />}
          {f.direction === 'DOWN' && <RiArrowDownLine aria-hidden className="zre-p-arrow" />}
          {diff}
        </span>
      ) : f.verdictAr ? (
        <span className="zre-p-small" data-verdict>{f.verdictAr}</span>
      ) : null}
      <small className="zre-p-formula" data-formula>{f.ruleAr}</small>
    </li>
  );
}

/** A MATRIX, NOT A LIST: each girl / hour / weekday / source / product is read against the same four measures, DOWN a column — cards would scatter every row's numbers. */
const pctAr = (v: number | null): string => (v === null ? EMPTY_FIGURE : `${v}%`);

function Breakdown({ rows }: { rows: BreakdownRow[] }) {
  if (rows.length === 0) return <p className="zre-v-empty" data-empty>ما في طلبات نفصّلها.</p>;
  return (
    <div className="zre-v-scroll">
      <table className="zre-v-table" data-breakdown>
        <thead>
          <tr><th scope="col">&nbsp;</th><th scope="col">طلبات</th><th scope="col">وصلنا %</th><th scope="col">تأكدت %</th><th scope="col">انسلّمت %</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} data-row={r.key}>
              <th scope="row">{r.labelAr}{r.verdictAr && <span className="zre-p-small" data-verdict> · {r.verdictAr}</span>}</th>
              <td>{r.pulled}</td><td>{pctAr(r.reachedPct)}</td><td>{pctAr(r.confirmedPct)}</td><td>{pctAr(r.deliveredPct)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
