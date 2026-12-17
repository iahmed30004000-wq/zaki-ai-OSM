'use client';

import React from 'react';
import { Input } from '@/components/ui/Input';
import { blurOnWheel } from '@/lib/blur-on-wheel';
import { DURATION_UNITS, END_KINDS, END_KIND_AR, UNIT_AR, durationParts, endHintAr, endKindOf, untilBucketOf, untilOffers, type DurationUnit, type EndKind, type RuleForm } from '../model';
import { Chip } from './Chip';
import type { BuilderAction } from './model';
import { ONE_OFF_AR, ONE_OFF_ENDED_AR, ONE_OFF_WHY_AR } from './words';

/**
 * «عابرة» (FIX-E4): the toggle, and — while it is on — how it ends: بتاريخ · بعد مدة · بعد عدد طلبات · لحد ما… (a queue empties, only the queues the registry wires). The form writes the engine's own
 * `End`; an invalid one (a zero, a past nothing) is refused by `validateRule` in its sentence, which the card shows. A one-off that already ENDED is shown, not edited.
 */
export function OneOffRow({ form, today, nowMs, dispatch }: { form: RuleForm; today: string; nowMs: number; dispatch: (a: BuilderAction) => void }) {
  const ended = form.keep.endedAt !== undefined;
  const kind = endKindOf(form.end);
  const offers = untilOffers();
  const duration = form.end?.durationMinutes === undefined ? null : durationParts(form.end.durationMinutes);
  const hint = form.oneOff ? endHintAr({ end: form.end, startedAt: form.keep.startedAt, endedAt: form.keep.endedAt }, today, nowMs) : '';
  const num = (v: string) => (v === '' ? Number.NaN : Number(v));
  return (
    <div className="zre-bld-oneoff" data-one-off>
      <div className="zre-bld-row">
        <Chip on={form.oneOff} label={ONE_OFF_AR} data-one-off-toggle disabled={ended} onClick={() => dispatch({ type: 'ONE_OFF', on: !form.oneOff, today })} />
      </div>
      {!form.oneOff && <p className="zre-bld-hint">{ONE_OFF_WHY_AR}</p>}
      {ended && <p className="zre-bld-refusal" data-one-off-ended>{ONE_OFF_ENDED_AR}</p>}
      {form.oneOff && !ended && (
        <>
          <div className="zre-bld-row" role="group" aria-label="متى بتخلص" data-end-kinds>
            {END_KINDS.map((k: EndKind) => (
              <Chip key={k} on={kind === k} label={END_KIND_AR[k]} data-end-kind={k} blockedAr={k === 'UNTIL' && offers.length === 0 ? 'ما في شرط نهاية شغّال بعد' : null} onClick={() => dispatch({ type: 'END_KIND', kind: k, today })} />
            ))}
          </div>
          <div className="zre-bld-row">
            {kind === 'AT' && (
              <Input label="تاريخ النهاية" type="date" value={form.end?.at ?? ''} onChange={(e) => dispatch({ type: 'END_AT', date: e.target.value })} />
            )}
            {kind === 'DURATION' && duration && (
              <>
                <label className="zre-bld-edit">
                  المدة
                  <input onWheel={blurOnWheel} className="zre-bld-input zre-bld-num" type="number" min={1} aria-label="مدة العابرة" value={Number.isNaN(duration.amount) ? '' : duration.amount} onChange={(e) => dispatch({ type: 'END_DURATION', amount: num(e.target.value), unit: duration.unit })} />
                </label>
                <label className="zre-bld-edit">
                  الوحدة
                  <select className="zre-bld-input" aria-label="وحدة المدة" value={duration.unit} onChange={(e) => dispatch({ type: 'END_DURATION', amount: duration.amount, unit: e.target.value as DurationUnit })}>
                    {DURATION_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {UNIT_AR[u]}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {kind === 'COUNT' && (
              <label className="zre-bld-edit">
                عدد الطلبات
                <input onWheel={blurOnWheel} className="zre-bld-input zre-bld-num" type="number" min={1} aria-label="عدد طلبات العابرة" value={Number.isNaN(form.end?.count) ? '' : (form.end?.count ?? '')} onChange={(e) => dispatch({ type: 'END_COUNT', count: num(e.target.value) })} />
              </label>
            )}
            {kind === 'UNTIL' && (
              <label className="zre-bld-edit">
                لحد ما يفضى طابور
                <select className="zre-bld-input" aria-label="شرط النهاية" value={untilBucketOf(form.end) ?? ''} onChange={(e) => dispatch({ type: 'END_UNTIL', bucket: e.target.value })}>
                  {offers.map((o) => (
                    <option key={o.bucket} value={o.bucket}>
                      {o.labelAr}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {hint !== '' && <p className="zre-bld-hint" data-end-hint>{hint}</p>}
        </>
      )}
    </div>
  );
}
