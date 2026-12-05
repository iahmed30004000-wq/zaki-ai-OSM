'use client';

import React from 'react';
import { FALLBACK_MINUTES } from '@/lib/confirmation-center/rules-engine/registry';
import type { RuleForm } from '../model';
import { Chip } from './Chip';

const num = (v: string): number | null => (v.trim() === '' ? null : Number(v));

/**
 * «لما يخلص الجاهز» — the fallback when nothing is ready: the pull offers the «لا رد» order whose next due is nearest. The two numbers are the owner's: the minutes since the order's
 * last «لا رد» (no default — the rule does not save until it is filled) and, optionally, the most attempts already made. The row only draws the form's fallback.
 */
export function FallbackRow({ fallback, onOn, onSet, disabled = false }: { fallback: RuleForm['fallback']; onOn: (on: boolean) => void; onSet: (minMinutes: number | null, maxAttempts: number | null) => void; disabled?: boolean }) {
  return (
    <div className="zre-bld-fallback" data-fallback>
      <p className="zre-bld-hint">لما ما يضل طلب جاهز، بتنعرض عليها أقرب «لا رد» لموعده حتى لو لسا ما حان. ما بتتخطى حجز لزميلة ولا موعد موعود ولا تأجيل ولا حدّ اليد ولا الوتيرة.</p>
      <div className="zre-bld-row">
        <Chip on={fallback !== null} label="لما يخلص الجاهز" disabled={disabled} onClick={() => onOn(fallback === null)}>
          فعّلي «لما يخلص الجاهز»
        </Chip>
      </div>
      {fallback && (
        <div className="zre-bld-row">
          <label className="zre-bld-edit">
            أقل دقائق من آخر «لا رد» ({FALLBACK_MINUTES.min}–{FALLBACK_MINUTES.max})
            <input className="zre-bld-input zre-bld-num" type="number" min={FALLBACK_MINUTES.min} max={FALLBACK_MINUTES.max} inputMode="numeric" aria-label="أقل دقائق من آخر لا رد" disabled={disabled} value={fallback.minMinutes ?? ''} onChange={(e) => onSet(num(e.target.value), fallback.maxAttempts)} />
          </label>
          <label className="zre-bld-edit">
            أقصى محاولات صارت (اختياري)
            <input className="zre-bld-input zre-bld-num" type="number" min={1} inputMode="numeric" aria-label="أقصى محاولات صارت" disabled={disabled} value={fallback.maxAttempts ?? ''} onChange={(e) => onSet(fallback.minMinutes, num(e.target.value))} />
          </label>
        </div>
      )}
    </div>
  );
}
