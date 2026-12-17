'use client';

import React, { useState } from 'react';
import { RiCloseLine } from '@remixicon/react';
import { IconButton } from '@/components/ui/IconButton';
import type { Selection } from '@/lib/confirmation-center/rules-engine/model';
import { Chip } from './Chip';
import { ageCondition, daysOf, filterSaid, inCondition, rangeCondition, rangeOf, setCondition, valuesOf, type FilterOffer } from './model';
import { blurOnWheel } from '@/components/ui/Input';

const num = (v: string): number => (v === '' ? NaN : Number(v));

/** The two ends are typed one after the other, so they live here as text and the filter is written when both make a range. */
function RangeEdit({ offer, filters, onChange }: { offer: FilterOffer; filters: Selection | null; onChange: (f: Selection | null) => void }) {
  const saved = rangeOf(filters);
  const [from, setFrom] = useState(saved ? String(saved[0]) : '');
  const [to, setTo] = useState(saved ? String(saved[1]) : '');
  const commit = (f: string, t: string) => onChange(setCondition(filters, offer.field, rangeCondition(num(f), num(t))));
  return (
    <span className="zre-bld-edit">
      <label>
        من
        <input onWheel={blurOnWheel} className="zre-bld-input zre-bld-num" type="number" aria-label={`${offer.labelAr} — من`} value={from} onChange={(e) => { setFrom(e.target.value); commit(e.target.value, to); }} />
      </label>
      <label>
        لـ
        <input onWheel={blurOnWheel} className="zre-bld-input zre-bld-num" type="number" aria-label={`${offer.labelAr} — لـ`} value={to} onChange={(e) => { setTo(e.target.value); commit(from, e.target.value); }} />
      </label>
    </span>
  );
}

function Editor({ offer, filters, onChange }: { offer: FilterOffer; filters: Selection | null; onChange: (f: Selection | null) => void }) {
  const put = (c: ReturnType<typeof inCondition>) => onChange(setCondition(filters, offer.field, c));
  if (offer.kind === 'AGE_DAYS') {
    const d = daysOf(filters);
    return (
      <label className="zre-bld-edit">
        أقدم من
        <input onWheel={blurOnWheel} className="zre-bld-input zre-bld-num" type="number" min={1} aria-label={`${offer.labelAr} — كم يوم`} value={d === 0 ? '' : d} onChange={(e) => put(ageCondition(num(e.target.value)))} />
        يوم
      </label>
    );
  }
  if (offer.kind === 'RANGE') return <RangeEdit offer={offer} filters={filters} onChange={onChange} />;
  const chosen = valuesOf(filters, offer.field);
  return (
    <span className="zre-bld-edit" role="group" aria-label={offer.labelAr}>
      {offer.options.map((o) => (
        <Chip key={o.value} on={chosen.includes(o.value)} label={o.labelAr} data-value={o.value} onClick={() => put(inCondition(offer.field, chosen.includes(o.value) ? chosen.filter((v) => v !== o.value) : [...chosen, o.value]))} />
      ))}
    </span>
  );
}

/** THE FILTERS ROW: one chip per WIRED field; a click opens its settings; a chip with a condition says it and has a ✕. */
export function FilterRow({ offers, filters, onChange }: { offers: readonly FilterOffer[]; filters: Selection | null; onChange: (f: Selection | null) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const shown = offers.find((o) => o.field === open);
  if (offers.length === 0) return null;
  return (
    <div className="zre-bld-filters" data-filters>
      <div className="zre-bld-row">
        {offers.map((o) => {
          const said = filterSaid(o, filters);
          return (
            <span key={o.field} className="zre-bld-filter" data-field={o.field}>
              <Chip on={said !== null} label={said ?? `+ ${o.labelAr}`} aria-expanded={open === o.field} onClick={() => setOpen(open === o.field ? null : o.field)} />
              {said !== null && (
                <IconButton label={`شيل شرط ${o.labelAr}`} size="sm" onClick={() => onChange(setCondition(filters, o.field, null))}>
                  <RiCloseLine aria-hidden />
                </IconButton>
              )}
            </span>
          );
        })}
      </div>
      {shown && <Editor offer={shown} filters={filters} onChange={onChange} />}
    </div>
  );
}
