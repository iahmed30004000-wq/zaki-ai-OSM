'use client';

import React from 'react';
import { RiArrowDownLine, RiArrowUpLine, RiDeleteBinLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Input, Select } from '@/components/ui/Input';
import { PLAN_LIMITS, type PlanAttemptValue, type PlanConflictView, type PlanLimits, type PlanValue, type PlanWhen, type PlanWho } from './types';
import { FIRST_ATTEMPT, WHEN_AR, WHEN_ORDER, WHO_AR, WHO_ORDER, attemptsOf, planSummary } from './words';

const numberOf = (v: string) => (v.trim() === '' ? NaN : Number(v));
const shown = (n: number) => (Number.isNaN(n) ? '' : n);

/** A change of «when»'s kind starts from a value the server accepts, so a row is never half a value. */
const whenOfKind = (kind: PlanWhen['kind'], was: PlanWhen): PlanWhen =>
  kind === 'HANDLER_HOUR' ? { kind } : kind === 'AFTER' ? { kind, minutes: was.kind === 'AFTER' ? was.minutes : 120 } : { kind, time: was.kind === 'AT' ? was.time : '18:00' };

function Conflicts({ items }: { items: PlanConflictView[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="space-y-1" data-plan-conflicts>
      {items.map((c, i) => (
        <li key={i} role="alert" className="text-note text-[var(--sys-destructive)]">
          <span className="font-bold">{`${c.scopeAr}: `}</span>
          {c.messageAr}
        </li>
      ))}
    </ul>
  );
}

/**
 * «خطة لا رد» — THE PLAN BUILT ATTEMPT BY ATTEMPT. Controlled: the plan comes in, a whole new plan goes out; nothing is saved here and nothing
 * is checked here beyond the limits of a field — the server's validator is the one judge, and its answers (`conflicts`) are drawn under the row
 * they concern. Attempt 1 is fixed and shown locked. One attempt per card, so a phone never scrolls sideways.
 */
export function PlanBuilder({
  value,
  onChange,
  conflicts = [],
  limits = PLAN_LIMITS,
  readOnly = false,
}: {
  value: PlanValue;
  onChange: (next: PlanValue) => void;
  conflicts?: PlanConflictView[];
  limits?: PlanLimits;
  readOnly?: boolean;
}) {
  const { attempts } = value;
  const set = (list: PlanAttemptValue[]) => onChange({ ...value, attempts: list });
  const patch = (i: number, p: Partial<PlanAttemptValue>) => set(attempts.map((a, j) => (j === i ? { ...a, ...p } : a)));
  const move = (i: number, by: -1 | 1) => {
    const list = [...attempts];
    [list[i], list[i + by]] = [list[i + by], list[i]];
    set(list);
  };
  const last = attempts[attempts.length - 1];
  const dayOptions = Array.from({ length: limits.day.max - limits.day.min + 1 }, (_, d) => {
    const day = d + limits.day.min;
    return { value: String(day), label: day === 1 ? 'نفس يوم السحب' : `اليوم ${day}` };
  });
  const forRow = (n: number) => conflicts.filter((c) => attemptsOf(c).includes(n));
  const forPlan = conflicts.filter((c) => attemptsOf(c).length === 0);

  return (
    <div className="space-y-3" data-plan-builder>
      <p className="text-sm font-medium text-[var(--sys-heading)]" data-plan-summary>
        {planSummary(value)}
      </p>
      <Conflicts items={forPlan} />
      <ol className="space-y-2">
        <li className="rounded-lg border border-[var(--sys-border)] p-3" data-attempt={1} data-locked>
          <p className="text-sm font-medium text-[var(--sys-foreground)]">المحاولة 1 (ثابتة)</p>
          <p className="text-note text-[var(--sys-muted-foreground)]">{FIRST_ATTEMPT}</p>
        </li>
        {attempts.map((a, i) => {
          const n = i + 2;
          return (
            <li key={i} className="space-y-2 rounded-lg border border-[var(--sys-border)] p-3" data-attempt={n}>
              <div className="flex items-center gap-2">
                <p className="min-w-0 flex-1 text-sm font-medium text-[var(--sys-foreground)]">{`المحاولة ${n}`}</p>
                {!readOnly && (
                  <>
                    <IconButton label={`قدّم المحاولة ${n}`} disabled={i === 0} onClick={() => move(i, -1)}>
                      <RiArrowUpLine className="h-4 w-4" />
                    </IconButton>
                    <IconButton label={`أخّر المحاولة ${n}`} disabled={i === attempts.length - 1} onClick={() => move(i, 1)}>
                      <RiArrowDownLine className="h-4 w-4" />
                    </IconButton>
                    <IconButton label={`شيل المحاولة ${n}`} disabled={attempts.length <= limits.attempts.min} onClick={() => set(attempts.filter((_, j) => j !== i))}>
                      <RiDeleteBinLine className="h-4 w-4" />
                    </IconButton>
                  </>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2">
                <Select label="أي يوم" value={String(a.day)} disabled={readOnly} onChange={(e) => patch(i, { day: Number(e.target.value) })} options={dayOptions} />
                <Select
                  label="إيمتى"
                  value={a.when.kind}
                  disabled={readOnly}
                  onChange={(e) => patch(i, { when: whenOfKind(e.target.value as PlanWhen['kind'], a.when) })}
                  options={WHEN_ORDER.map((k) => ({ value: k, label: WHEN_AR[k] }))}
                />
                {a.when.kind === 'AFTER' && (
                  <Input
                    label={`بعد كم دقيقة (${limits.afterMinutes.min}–${limits.afterMinutes.max})`}
                    type="number"
                    inputMode="numeric"
                    disabled={readOnly}
                    value={shown(a.when.minutes)}
                    onChange={(e) => patch(i, { when: { kind: 'AFTER', minutes: numberOf(e.target.value) } })}
                  />
                )}
                {a.when.kind === 'AT' && <Input label="الساعة" type="time" disabled={readOnly} value={a.when.time} onChange={(e) => patch(i, { when: { kind: 'AT', time: e.target.value } })} />}
                <Select
                  label="مين بيتصل"
                  value={a.who}
                  disabled={readOnly}
                  onChange={(e) => patch(i, { who: e.target.value as PlanWho })}
                  options={WHO_ORDER.map((k) => ({ value: k, label: WHO_AR[k] }))}
                />
              </div>
              <Conflicts items={forRow(n)} />
            </li>
          );
        })}
      </ol>
      {!readOnly && attempts.length < limits.attempts.max && (
        <Button variant="secondary" size="sm" onClick={() => set([...attempts, { day: Math.min(limits.day.max, (last?.day ?? 1) + 1), when: { kind: 'AFTER', minutes: 120 }, who: last?.who ?? 'ANY' }])}>
          زيد محاولة
        </Button>
      )}
      <Input
        label={`أقل فاصل بين محاولتين بالدقايق (${limits.minGapMinutes.min}–${limits.minGapMinutes.max})`}
        type="number"
        inputMode="numeric"
        disabled={readOnly}
        value={shown(value.minGapMinutes)}
        onChange={(e) => onChange({ ...value, minGapMinutes: numberOf(e.target.value) })}
        helperText="المحاولة اللي أقرب من هيك بتتأخر لأول وقت بيصح."
      />
      <p className="text-note text-[var(--sys-muted-foreground)]">بعد آخر محاولة الطلب بينسكّر لحاله ويروح على «ملغاة سابقاً».</p>
    </div>
  );
}
