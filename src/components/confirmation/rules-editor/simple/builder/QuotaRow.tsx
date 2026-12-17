'use client';

import React from 'react';
import { bucketByKey, type BucketKey } from '@/lib/confirmation-center/rules-engine/registry';
import type { Limits, Quota } from '@/lib/confirmation-center/rules-engine/model';
import { Chip } from './Chip';
import { QUOTA_PERIODS_AR, quotaOf, setQuota, type QuotaKey } from './model';
import { blurOnWheel } from '@/components/ui/Input';

function Field({ labelAr, value, onChange, id }: { labelAr: string; value: Quota | undefined; onChange: (v: Quota | undefined) => void; id: QuotaKey }) {
  const unlimited = value === 'UNLIMITED';
  return (
    <div className="zre-bld-quota" data-quota={id}>
      <label className="zre-bld-edit">
        {labelAr}
        <input onWheel={blurOnWheel} className="zre-bld-input zre-bld-num" type="number" min={1} inputMode="numeric" aria-label={`حصة ${labelAr}`} disabled={unlimited} value={typeof value === 'number' ? value : ''} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
      </label>
      <Chip on={unlimited} label={`حصة ${labelAr}: بلا حد`} onClick={() => onChange(unlimited ? undefined : 'UNLIMITED')}>
        بلا حد
      </Chip>
    </div>
  );
}

/** THE QUOTAS ROW: «حصة» per chosen bucket, per hour, per day and in hand — a number, «بلا حد», or nothing (the rule says nothing about it). */
export function QuotaRow({ buckets, limits, onChange }: { buckets: readonly BucketKey[]; limits: Limits; onChange: (l: Limits) => void }) {
  const rows: { id: QuotaKey; labelAr: string }[] = [...buckets.map((b) => ({ id: `bucket:${b}` as const, labelAr: `«${bucketByKey(b)?.labelAr ?? b}»` })), ...QUOTA_PERIODS_AR.map((p) => ({ id: p.key, labelAr: p.labelAr }))];
  return (
    <div className="zre-bld-quotas" data-quotas>
      {rows.map((r) => (
        <Field key={r.id} id={r.id} labelAr={r.labelAr} value={quotaOf(limits, r.id)} onChange={(v) => onChange(setQuota(limits, r.id, v))} />
      ))}
    </div>
  );
}
