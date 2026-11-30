'use client';

import React from 'react';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import type { AttemptWhen, AttemptWho, CenterSettings, NoAnswerPlan, PlanAttempt } from '@/lib/confirmation-center/settings-model';
import type { CenterView } from './types';
import { AS_TODAY, WHEN_AR, WHO_AR, planSummary } from './words';

export const FIRST_ATTEMPT = 'المحاولة 1: وقت السحب، عند اللي سحبته.';
export const AFTER_LAST = 'بعد آخر محاولة الطلب بينسكّر لحاله ويروح على «ملغاة سابقاً».';
export const PLAN_STARTS_FROM_TODAY = 'بتبلّش من جدول اليوم مكتوب كخطة. «مش قبل كذا ساعة» و«على كم يوم» ما إلهن خانة بالخطة، فراجع الأيام والساعات قبل ما تحفظ.';

const numberOf = (v: string) => (v.trim() === '' ? NaN : Number(v));
const shown = (n: number) => (Number.isNaN(n) ? '' : n);

/** A change of «when»'s kind starts from a value the server accepts, so the row is never half a value. */
const whenOfKind = (kind: AttemptWhen['kind'], was: AttemptWhen): AttemptWhen =>
  kind === 'HANDLER_HOUR' ? { kind } : kind === 'AFTER' ? { kind, minutes: was.kind === 'AFTER' ? was.minutes : 60 } : { kind, time: was.kind === 'AT' ? was.time : '18:00' };

export function PlanEditor({ settings, view, onChange, canEdit }: { settings: CenterSettings; view: Pick<CenterView, 'ranges' | 'todayPlan'>; onChange: (plan: NoAnswerPlan | null) => void; canEdit: boolean }) {
  const plan = settings.noAnswerPlan;
  const R = view.ranges;
  const locked = !canEdit;

  if (!plan) {
    return (
      <div className="space-y-2" data-plan>
        <p className="text-sm text-[var(--sys-foreground)]">{planSummary(settings)}</p>
        <p className="text-note text-[var(--sys-muted-foreground)]">{FIRST_ATTEMPT}</p>
        {canEdit && (
          <>
            <Button variant="secondary" size="sm" onClick={() => onChange(structuredClone(view.todayPlan))}>
              ابنيها إنت (من جدول اليوم)
            </Button>
            <p className="text-note text-[var(--sys-muted-foreground)]">{PLAN_STARTS_FROM_TODAY}</p>
          </>
        )}
      </div>
    );
  }

  const set = (patch: Partial<NoAnswerPlan>) => onChange({ ...plan, ...patch });
  const attempt = (i: number, patch: Partial<PlanAttempt>) => set({ attempts: plan.attempts.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
  const last = plan.attempts[plan.attempts.length - 1];

  return (
    <div className="space-y-3" data-plan>
      <p className="text-note text-[var(--sys-muted-foreground)]">{FIRST_ATTEMPT}</p>
      <ol className="space-y-2">
        {plan.attempts.map((a, i) => (
          <li key={i} className="space-y-2 rounded-lg border border-[var(--sys-border)] p-3" data-attempt={i + 2}>
            <p className="text-sm font-medium text-[var(--sys-foreground)]">{`المحاولة ${i + 2}`}</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Select
                label="أي يوم"
                value={String(a.day)}
                disabled={locked}
                onChange={(e) => attempt(i, { day: Number(e.target.value) })}
                options={Array.from({ length: R.planDay.max - R.planDay.min + 1 }, (_, d) => ({ value: String(d + R.planDay.min), label: d === 0 ? 'نفس يوم السحب' : `اليوم ${d + R.planDay.min}` }))}
              />
              <Select
                label="إيمتى"
                value={a.when.kind}
                disabled={locked}
                onChange={(e) => attempt(i, { when: whenOfKind(e.target.value as AttemptWhen['kind'], a.when) })}
                options={(Object.keys(WHEN_AR) as AttemptWhen['kind'][]).map((k) => ({ value: k, label: WHEN_AR[k] }))}
              />
              {a.when.kind === 'AFTER' && (
                <Input
                  label={`بعد كم دقيقة (${R.afterMinutes.min}–${R.afterMinutes.max})`}
                  type="number"
                  inputMode="numeric"
                  disabled={locked}
                  value={shown(a.when.minutes)}
                  onChange={(e) => attempt(i, { when: { kind: 'AFTER', minutes: numberOf(e.target.value) } })}
                />
              )}
              {a.when.kind === 'AT' && <Input label="الساعة" type="time" disabled={locked} value={a.when.time} onChange={(e) => attempt(i, { when: { kind: 'AT', time: e.target.value } })} />}
              <Select
                label="مين بيتصل"
                value={a.who}
                disabled={locked}
                onChange={(e) => attempt(i, { who: e.target.value as AttemptWho })}
                options={(Object.keys(WHO_AR) as AttemptWho[]).map((k) => ({ value: k, label: WHO_AR[k] }))}
              />
            </div>
            {canEdit && plan.attempts.length > R.planAttempts.min && (
              <Button variant="secondary" size="sm" onClick={() => set({ attempts: plan.attempts.filter((_, j) => j !== i) })}>
                {`شيل المحاولة ${i + 2}`}
              </Button>
            )}
          </li>
        ))}
      </ol>
      {canEdit && plan.attempts.length < R.planAttempts.max && (
        <Button variant="secondary" size="sm" onClick={() => set({ attempts: [...plan.attempts, { day: last?.day ?? 1, when: { kind: 'AFTER', minutes: 120 }, who: last?.who ?? 'ANY' }] })}>
          زيد محاولة
        </Button>
      )}
      <Input
        label={`أقل فاصل بين محاولتين بالدقايق (${R.minGapMinutes.min}–${R.minGapMinutes.max})`}
        type="number"
        inputMode="numeric"
        disabled={locked}
        value={shown(plan.minGapMinutes)}
        onChange={(e) => set({ minGapMinutes: numberOf(e.target.value) })}
        helperText="المحاولة اللي أقرب من هيك بتتأخر لأول وقت بيصح."
      />
      <p className="text-note text-[var(--sys-muted-foreground)]">{AFTER_LAST}</p>
      {canEdit && (
        <Button variant="secondary" size="sm" onClick={() => onChange(null)}>
          {`رجّعها ${AS_TODAY}`}
        </Button>
      )}
    </div>
  );
}
