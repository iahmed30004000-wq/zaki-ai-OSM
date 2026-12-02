'use client';

import React from 'react';
import { RiDeleteBinLine, RiLockLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Input, Select } from '@/components/ui/Input';
import type { CenterConflict, CenterSettings, NoAnswerPlan } from './types';
import { FIRST_ATTEMPT, PLAN_STARTS_FROM_TODAY } from '@/components/confirmation/rules/PlanEditor';
import { AFTER_LAST_AR, FIRST_ATTEMPT_AR, WHEN_KIND_AR, attemptLine, attemptsOf, dayLabel, moveAttempt, nextAttempt, planLine, whenOfKind, whoOptions, type AttemptWhen, type AttemptWho, type PlanAttempt } from '@/components/confirmation/rules/plan/plan-words';
import type { CenterView } from '@/components/confirmation/rules/types';
import { AS_TODAY, planSummary } from '@/components/confirmation/rules/words';
import { ReorderList, type ReorderItem } from './ReorderList';
import { RowConflicts } from './RowConflicts';
import styles from './order.module.css';

const numberOf = (v: string) => (v.trim() === '' ? NaN : Number(v));
const shown = (n: number) => (Number.isNaN(n) ? '' : n);

/**
 * «خطة لا رد» — THE ATTEMPTS, BY DRAG (RE3e). The attempts 2 to 7 are rows the owner moves earlier or later; the first one is fixed (drawn before the list, locked). Everything that
 * is not the ORDER is the old builder's, word for word and rule for rule (`plan-words.ts`: the words, `moveAttempt`, `whenOfKind`, `nextAttempt`, `attemptsOf`): the day, the time and
 * the person of each row, the minimum gap, add and remove. It judges nothing: a number it does not like is still a number it sends, and the server's check says on the row it names
 * (or at the head of the plan) why the plan cannot be saved. It edits the SAME draft (`settings.noAnswerPlan`) as everything on the page; the one save door writes it.
 */
export function PlanOrder({ settings, view, conflicts, canEdit, onChange }: { settings: CenterSettings; view: Pick<CenterView, 'ranges' | 'todayPlan'>; conflicts: readonly CenterConflict[]; canEdit: boolean; onChange: (plan: NoAnswerPlan | null) => void }) {
  const plan = settings.noAnswerPlan;
  const R = view.ranges;

  if (!plan) {
    return (
      <div className={styles.root} data-plan>
        <p className={styles.text}>{planSummary(settings)}</p>
        <p className={styles.note}>{FIRST_ATTEMPT}</p>
        {canEdit && (
          <>
            <div className={styles.actions}>
              <Button variant="secondary" size="lg" onClick={() => onChange(structuredClone(view.todayPlan))}>
                ابنيها إنت (من جدول اليوم)
              </Button>
            </div>
            <p className={styles.note}>{PLAN_STARTS_FROM_TODAY}</p>
          </>
        )}
      </div>
    );
  }

  const { attempts } = plan;
  const locked = !canEdit;
  const set = (patch: Partial<NoAnswerPlan>) => onChange({ ...plan, ...patch });
  const edit = (i: number, patch: Partial<PlanAttempt>) => set({ attempts: attempts.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
  const named = conflicts.map((c) => ({ c, rows: attemptsOf(c, attempts.length) }));
  const forRow = (n: number) => named.filter((x) => x.rows.includes(n)).map((x) => x.c);
  const forPlan = named.filter((x) => x.rows.length === 0).map((x) => x.c);

  const items = attempts.map<ReorderItem>((a, i) => {
    const n = i + 2;
    const mine = forRow(n);
    return {
      id: `attempt-${n}`,
      label: `المحاولة ${n}`,
      mark: { 'data-attempt': String(n) },
      flagged: mine.length > 0,
      children: (
        <>
          <div className={styles.rowHead}>
            <span className={styles.rowHeadText}>
              <span className={styles.rowTitle}>{`المحاولة ${n}`}</span>
              <span className={styles.rowLine} data-attempt-line>
                {attemptLine(a)}
              </span>
            </span>
            {canEdit && attempts.length > R.planAttempts.min && (
              <IconButton label={`شيل المحاولة ${n}`} size="lg" onClick={() => set({ attempts: attempts.filter((_, j) => j !== i) })}>
                <RiDeleteBinLine className={styles.gripIcon} />
              </IconButton>
            )}
          </div>
          <div className={styles.fields}>
            <Select
              label="أي يوم"
              value={String(a.day)}
              disabled={locked}
              onChange={(e) => edit(i, { day: Number(e.target.value) })}
              options={Array.from({ length: R.planDay.max - R.planDay.min + 1 }, (_, d) => ({ value: String(d + R.planDay.min), label: dayLabel(d + R.planDay.min) }))}
            />
            <Select
              label="إيمتى"
              value={a.when.kind}
              disabled={locked}
              onChange={(e) => edit(i, { when: whenOfKind(e.target.value as AttemptWhen['kind'], a.when) })}
              options={(Object.keys(WHEN_KIND_AR) as AttemptWhen['kind'][]).map((k) => ({ value: k, label: WHEN_KIND_AR[k] }))}
            />
            {a.when.kind === 'AFTER' && (
              <Input
                label={`بعد كم دقيقة (${R.afterMinutes.min}–${R.afterMinutes.max})`}
                type="number"
                inputMode="numeric"
                disabled={locked}
                value={shown(a.when.minutes)}
                onChange={(e) => edit(i, { when: { kind: 'AFTER', minutes: numberOf(e.target.value) } })}
              />
            )}
            {a.when.kind === 'AT' && <Input label="الساعة" type="time" disabled={locked} value={a.when.time} onChange={(e) => edit(i, { when: { kind: 'AT', time: e.target.value } })} />}
            <Select label="مين بيتصل" value={a.who} disabled={locked} onChange={(e) => edit(i, { who: e.target.value as AttemptWho })} options={whoOptions(a.who)} />
          </div>
          <RowConflicts items={mine} />
        </>
      ),
    };
  });

  return (
    <div className={styles.root} data-plan>
      <p className={styles.rowTitle} data-plan-line>
        {planLine(plan)}
      </p>
      <RowConflicts items={forPlan} />
      <div className={styles.locked} data-attempt="1" data-locked>
        <RiLockLine className={styles.lockIcon} aria-hidden />
        <span className={styles.rowHeadText}>
          <span className={styles.rowTitle}>المحاولة 1</span>
          <span className={styles.rowLine}>{FIRST_ATTEMPT_AR}</span>
        </span>
      </div>
      <ReorderList canEdit={canEdit} items={items} onMove={(from, to) => set({ attempts: moveAttempt(attempts, from, to) })} />
      {canEdit && attempts.length < R.planAttempts.max && (
        <div className={styles.actions}>
          <Button variant="secondary" size="lg" onClick={() => set({ attempts: [...attempts, nextAttempt(attempts)] })}>
            زيد محاولة
          </Button>
        </div>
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
      <p className={styles.note}>{AFTER_LAST_AR}</p>
      {canEdit && (
        <div className={styles.actions}>
          <Button variant="secondary" size="lg" onClick={() => onChange(null)}>
            {`رجّعها ${AS_TODAY}`}
          </Button>
        </div>
      )}
    </div>
  );
}
