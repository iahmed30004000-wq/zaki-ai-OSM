'use client';

import React from 'react';
import { Button } from '@/components/ui/Button';
import { FALLBACK_MINUTES, FALLBACK_ORDERS, FALLBACK_SOURCES, fallbackSourceByKey, type FallbackOrder } from '@/lib/confirmation-center/rules-engine/registry';
import type { RuleForm } from '../model';
import { Chip } from './Chip';

const num = (v: string): number | null => (v.trim() === '' ? null : Number(v));

/**
 * «لما يخلص الجاهز» — the owner's list for when nothing is ready. HE picks the items (لا رد 1، لا رد 2، المسترجعة…), orders them (up / down), removes them, and gives each its own inner order
 * (أقرب موعد / الأقدم / الأحدث); «اسحب» then does exactly this list and nothing else. The minutes since the last «لا رد» (no default) and the optional attempts cap are his numbers too.
 * The row only draws the form's fallback; the engine's guards (holds, dates, hand limit, attempts cap) stay above any list.
 */
export function FallbackRow({ fallback, onOn, onSet, onAdd, onRemove, onMove, onOrder, disabled = false }: {
  fallback: RuleForm['fallback'];
  onOn: (on: boolean) => void;
  onSet: (minMinutes: number | null, maxAttempts: number | null) => void;
  onAdd: (source: string) => void;
  onRemove: (index: number) => void;
  onMove: (index: number, direction: 'up' | 'down') => void;
  onOrder: (index: number, order: FallbackOrder) => void;
  disabled?: boolean;
}) {
  const free = FALLBACK_SOURCES.filter((s) => !fallback?.list.some((i) => i.source === s.key));
  return (
    <div className="zre-bld-fallback" data-fallback>
      <p className="zre-bld-hint">لما ما يضل طلب جاهز، «اسحب» بيمشي على قائمتك بالترتيب اللي بتحطيه. القائمة فاضية أو القاعدة مطفية = ما في سحب بديل. الحجز والموعد الموعود وحدّ اليد وسقف المحاولات بيضلوا فوق أي ترتيب.</p>
      <div className="zre-bld-row">
        <Chip on={fallback !== null} label="لما يخلص الجاهز" disabled={disabled} onClick={() => onOn(fallback === null)}>
          فعّلي «لما يخلص الجاهز»
        </Chip>
      </div>
      {fallback && (
        <>
          <ol className="zre-bld-list" data-fallback-list>
            {fallback.list.map((item, i) => (
              <li className="zre-bld-row" key={item.source} data-fallback-item={item.source}>
                <span className="zre-bld-edit">{i + 1}. {fallbackSourceByKey(item.source)?.labelAr ?? item.source}</span>
                <select className="zre-bld-input" aria-label="الترتيب الداخلي للبند" disabled={disabled} value={item.order} onChange={(e) => onOrder(i, e.target.value as FallbackOrder)}>
                  {FALLBACK_ORDERS.map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.labelAr}
                    </option>
                  ))}
                </select>
                <Button size="sm" variant="secondary" disabled={disabled || i === 0} aria-label="فوق" onClick={() => onMove(i, 'up')}>
                  فوق
                </Button>
                <Button size="sm" variant="secondary" disabled={disabled || i === fallback.list.length - 1} aria-label="تحت" onClick={() => onMove(i, 'down')}>
                  تحت
                </Button>
                <Button size="sm" variant="secondary" disabled={disabled} aria-label="شيلي البند" onClick={() => onRemove(i)}>
                  شيلي
                </Button>
              </li>
            ))}
          </ol>
          {free.length > 0 && (
            <label className="zre-bld-edit">
              زيدي بند
              <select className="zre-bld-input" aria-label="زيدي بند للقائمة" disabled={disabled} value="" onChange={(e) => e.target.value && onAdd(e.target.value)}>
                <option value="">اختاري…</option>
                {free.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.labelAr}
                  </option>
                ))}
              </select>
            </label>
          )}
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
        </>
      )}
    </div>
  );
}
