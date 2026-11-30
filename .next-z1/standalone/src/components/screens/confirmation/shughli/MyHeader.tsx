'use client';

import React from 'react';
import { Card } from '@/components/ui/Card';
import { arTime } from '@/lib/format';
import type { HerHour, MyDay } from '@/lib/shughli/my-day-words';

/** HER HEADER: whether she is on shift now, her no-answer hour, her win-back hour, her work hours — each as the server said it. */

export function statusWords(attendance: MyDay['attendance']): string {
  if (attendance.state === 'IN') return `على الدوام من ${arTime(attendance.since)}`;
  if (attendance.state === 'OUT') return `أنهيتي دوامك ${arTime(attendance.since)}`;
  return 'لسا ما سجّلتي بداية دوامك';
}

export function hourWords(hour: HerHour): string {
  if (hour.kind === 'OWN') return `${hour.from} – ${hour.to}`;
  if (hour.kind === 'BY_TURN') return 'حسب الدور';
  if (hour.kind === 'NOT_TAKING') return 'ما بتاخدي استرجاع';
  return 'ما في';
}

export function MyHeader({ myDay }: { myDay: MyDay | null }) {
  if (!myDay) return null;
  const facts: { label: string; value: string }[] = [
    ...(myDay.noAnswerHour ? [{ label: 'ساعة «لا رد»', value: hourWords(myDay.noAnswerHour) }] : []),
    ...(myDay.winbackHour ? [{ label: 'ساعة الاسترجاع', value: hourWords(myDay.winbackHour) }] : []),
    ...(myDay.workHours ? [{ label: 'دوامك', value: myDay.workHours.restToday ? 'اليوم يوم راحتك' : `${myDay.workHours.from} – ${myDay.workHours.to}` }] : []),
  ];
  return (
    <section aria-label="حالتي">
      <Card padding="sm" className="space-y-1">
        <p className="text-sm font-semibold text-[var(--sys-heading)] tabular-nums">{statusWords(myDay.attendance)}</p>
        {facts.length > 0 && (
          <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-note text-[var(--sys-muted-foreground)]">
            {facts.map((f) => (
              <li key={f.label}>
                {f.label}: <span className="tabular-nums">{f.value}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
