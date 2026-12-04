'use client';

import React from 'react';
import { nextWeekOf, tomorrowOf, type RuleForm } from '../model';
import { Chip } from './Chip';
import type { BuilderAction } from './model';

type Kind = Extract<BuilderAction, { type: 'SCHEDULE' }>['kind'];

/**
 * «متى بتشتغل» (FIX-E4): the schedule kinds the pull is proven on, as chips — مرة وحدة · كل يوم · أيام معيّنة · من تاريخ لتاريخ · بكرا · الأسبوع الجاي — with the date(s) the chosen kind needs.
 * «بكرا» and «الأسبوع الجاي» are written as the day / the week they mean (a `ONCE` / `RANGE` schedule from the store's today): the engine's relative schedule has no date to count from in the real pull,
 * so it is not drawn (BACKLOG_P2). Whether a date is right is `validateRule`'s sentence, shown by the card's refusal line.
 */
export function ScheduleRow({ form, today, locked, dispatch }: { form: RuleForm; today: string; locked: boolean; dispatch: (a: BuilderAction) => void }) {
  const week = nextWeekOf(today);
  const chips: { kind: Kind; label: string; on: boolean }[] = [
    { kind: 'ONCE', label: 'مرة وحدة', on: form.timing === 'ONCE' && form.date !== tomorrowOf(today) },
    { kind: 'DAILY', label: 'كل يوم', on: form.timing === 'RECURRING' && form.weekdays.length === 0 },
    { kind: 'WEEKDAYS', label: 'أيام معيّنة', on: form.timing === 'RECURRING' && form.weekdays.length > 0 },
    { kind: 'RANGE', label: 'من تاريخ لتاريخ', on: form.timing === 'RANGE' && !(form.rangeFrom === week.from && form.rangeTo === week.to) },
    { kind: 'TOMORROW', label: 'بكرا', on: form.timing === 'ONCE' && form.date === tomorrowOf(today) },
    { kind: 'NEXT_WEEK', label: 'الأسبوع الجاي', on: form.timing === 'RANGE' && form.rangeFrom === week.from && form.rangeTo === week.to },
  ];
  return (
    <>
      <div className="zre-bld-row" role="group" aria-label="نوع التوقيت" data-schedule-kinds>
        {chips.map((c) => (
          <Chip key={c.kind} on={c.on} label={c.label} data-schedule={c.kind} disabled={locked} onClick={() => dispatch({ type: 'SCHEDULE', kind: c.kind, today })} />
        ))}
      </div>
      {form.timing === 'ONCE' && (
        <div className="zre-bld-row">
          <label className="zre-bld-edit">
            التاريخ
            <input className="zre-bld-input" type="date" aria-label="تاريخ القاعدة" disabled={locked} value={form.date} onChange={(e) => dispatch({ type: 'DATE', date: e.target.value })} />
          </label>
        </div>
      )}
      {form.timing === 'RANGE' && (
        <div className="zre-bld-row">
          <label className="zre-bld-edit">
            من تاريخ
            <input className="zre-bld-input" type="date" aria-label="من تاريخ" disabled={locked} value={form.rangeFrom} onChange={(e) => dispatch({ type: 'RANGE_DATES', from: e.target.value, to: form.rangeTo })} />
          </label>
          <label className="zre-bld-edit">
            لتاريخ
            <input className="zre-bld-input" type="date" aria-label="لتاريخ" disabled={locked} value={form.rangeTo} onChange={(e) => dispatch({ type: 'RANGE_DATES', from: form.rangeFrom, to: e.target.value })} />
          </label>
        </div>
      )}
    </>
  );
}
