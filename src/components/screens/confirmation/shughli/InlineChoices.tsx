'use client';

import React, { useId, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { NO_ANSWER_NOT_A_POSTPONE_HINT, POSTPONE_REASONS, PREFERRED_TIMES } from '@/lib/postpone-reasons';
import { PICKABLE_REJECTION_REASONS, REJECTION_REASON_AR } from '@/lib/confirmation-workflow';
import { REJECT_NEEDS_CALL_LINE, REJECT_NEEDS_CALL_LINE_NO_KEY, type PostponeValue } from '../ActionDialogs';
import { useStoreDayZone } from '@/context/StoreDay';
import { dayKeyAfter, todayKey } from '@/lib/store-day';

/**
 * THE SUB-CHOICES OF «تأجيل» · «متابعة» · «العميل رفض», OPENED IN PLACE UNDER THE BUTTONS. They collect exactly what the desk's two dialogs collect and hand it to
 * the very same senders: one flow, drawn another way. The lists are the system's (`postpone-reasons.ts`, `confirmation-workflow.ts`).
 */

/** the native select — no fill of its own, it sits on the panel's. The text boxes are the kit's `Input`. */
const SELECT = 'w-full h-11 px-3 rounded-lg border border-[var(--sys-border-input)] bg-transparent text-sm';
const chip = (on: boolean) =>
  `min-h-11 rounded-lg border px-3 text-sm disabled:opacity-40 ${
    on ? 'border-[var(--sys-primary)] bg-[var(--sys-primary-soft)] font-semibold text-[var(--sys-primary)]' : 'border-[var(--sys-border)] text-[var(--sys-foreground)]'
  }`;

/** «متابعة» offers the reasons that are not «العميل طلب التأجيل» (that is «تأجيل») and not «لا يرد» (that is a call result, never a date). */
export const FOLLOW_UP_CHOICES = POSTPONE_REASONS.filter((r) => r.value !== 'POSTPONED' && r.value !== 'NO_ANSWER');

const DAY_CHOICES = [
  { days: 1, label: 'بكرة' },
  { days: 2, label: 'بعد بكرة' },
  { days: 3, label: 'بعد 3 أيام' },
] as const;

/** The date as the desk's dialog writes it: the store's day when «يوم التقارير بتوقيت المتجر» is on (F-33 · A-115), else the old UTC date. */
const dayFromNow = (days: number, zone: string | null) => dayKeyAfter(Date.now(), days, zone);

export function InlineSchedule({
  kind,
  postponeCount,
  planOn,
  noAnswerLock,
  busy,
  onSubmit,
}: {
  kind: 'postpone' | 'followUp';
  postponeCount: number;
  /** «جدول المحاولات» is on: «لا يرد» is not a reason to postpone, and one line says why (the dialog's rule). */
  planOn: boolean;
  /** Why «لا يرد» cannot be picked yet (the proof) — the dialog's rule. */
  noAnswerLock: string | null;
  busy: boolean;
  onSubmit: (value: PostponeValue) => void;
}) {
  const zone = useStoreDayZone();
  const [today] = useState(() => todayKey(Date.now(), zone));
  const [days] = useState(() => DAY_CHOICES.map((c) => ({ ...c, date: dayFromNow(c.days, zone) })));
  const [value, setValue] = useState<PostponeValue>(() => ({
    date: dayFromNow(1, zone),
    preferredTime: PREFERRED_TIMES[0],
    reason: kind === 'postpone' ? 'POSTPONED' : FOLLOW_UP_CHOICES[0].value,
    note: '',
  }));
  const id = useId();
  const reasons = kind === 'followUp' ? FOLLOW_UP_CHOICES : POSTPONE_REASONS.filter((r) => !planOn || r.value !== 'NO_ANSWER');
  const refused = (!!noAnswerLock || planOn) && value.reason === 'NO_ANSWER';
  return (
    <Card plain padding="sm"><div className="space-y-2" role="group" aria-label={kind === 'postpone' ? 'موعد التأجيل' : 'سبب المتابعة وموعدها'}>
      {postponeCount > 0 && <p className="text-note text-[var(--sys-warning)]">هذا الطلب مؤجل {postponeCount} مرة سابقاً.</p>}
      {kind === 'followUp' && (
        <div className="flex flex-wrap gap-2">
          {reasons.map((r) => (
            <Button variant="quiet" key={r.value} type="button" aria-pressed={value.reason === r.value} className={chip(value.reason === r.value)} onClick={() => setValue({ ...value, reason: r.value })}>
              {r.label}
            </Button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {days.map((c) => (
          <Button variant="quiet" key={c.days} type="button" aria-pressed={value.date === c.date} className={chip(value.date === c.date)} onClick={() => setValue({ ...value, date: c.date })}>
            {c.label}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Input type="date" aria-label="تاريخ المعاودة" min={today} value={value.date} onChange={(e) => setValue({ ...value, date: e.target.value })} dir="ltr" />
        <select aria-label="الوقت المفضّل للعميل" value={value.preferredTime} onChange={(e) => setValue({ ...value, preferredTime: e.target.value })} className={SELECT}>
          {PREFERRED_TIMES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>
      {kind === 'postpone' && (
        <>
          <select aria-label="السبب" aria-describedby={planOn || noAnswerLock ? id : undefined} value={value.reason} onChange={(e) => setValue({ ...value, reason: e.target.value })} className={SELECT}>
            {reasons.map((r) => (
              <option key={r.value} value={r.value} disabled={!!noAnswerLock && r.value === 'NO_ANSWER'}>
                {r.label}
              </option>
            ))}
          </select>
          {(planOn || noAnswerLock) && (
            <p id={id} className="text-note text-[var(--sys-muted-foreground)]">
              {planOn ? NO_ANSWER_NOT_A_POSTPONE_HINT : noAnswerLock}
            </p>
          )}
        </>
      )}
      <Input aria-label="ملاحظة (اختياري)" placeholder="ملاحظة (اختياري)" value={value.note} onChange={(e) => setValue({ ...value, note: e.target.value })} />
      <Button type="button" variant="primary" className="w-full" disabled={busy || !value.date || refused} onClick={() => onSubmit(value)}>
        {kind === 'postpone' ? 'احفظ التأجيل' : 'احفظ المتابعة'}
      </Button>
    </div></Card>
  );
}

export function InlineReject({
  initialReason,
  shut,
  anyShut,
  canLogContact,
  busy,
  onSubmit,
}: {
  /** Set by «رقم خاطئ», which has already named it; otherwise she picks. */
  initialReason?: string;
  /** The reasons that need a word with the customer, while no attempt is on the order. */
  shut: (reason: string) => boolean;
  anyShut: boolean;
  canLogContact: boolean;
  busy: boolean;
  onSubmit: (value: { rejectionReason: string; note: string }) => void;
}) {
  const [reason, setReason] = useState(initialReason ?? '');
  const [note, setNote] = useState('');
  const noteRequired = reason === 'OTHER';
  const ready = !!reason && !shut(reason) && (!noteRequired || note.trim().length >= 5);
  return (
    <Card plain padding="sm"><div className="space-y-2" role="group" aria-label="سبب الرفض">
      <p className="text-note text-[var(--sys-muted-foreground)]">يُغلق الطلب ويعود المحجوز من بضاعته إلى المخزون. القرار يُسجَّل باسمك.</p>
      <div className="flex flex-wrap gap-2">
        {PICKABLE_REJECTION_REASONS.map((r) => (
          <Button variant="quiet" key={r} type="button" disabled={shut(r)} aria-pressed={reason === r} className={chip(reason === r)} onClick={() => setReason(r)}>
            {REJECTION_REASON_AR[r] ?? r}
          </Button>
        ))}
      </div>
      {anyShut && <p className="text-note text-[var(--sys-muted-foreground)]">{canLogContact ? REJECT_NEEDS_CALL_LINE : REJECT_NEEDS_CALL_LINE_NO_KEY}</p>}
      <Input
        aria-label={noteRequired ? 'التفاصيل (إلزامية)' : 'تفاصيل (اختياري)'}
        placeholder={noteRequired ? 'التفاصيل (إلزامية — خمسة أحرف على الأقل)' : 'تفاصيل (اختياري)'}
        maxLength={500}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <Button type="button" variant="danger" className="w-full" disabled={busy || !ready} onClick={() => onSubmit({ rejectionReason: reason, note })}>
        ألغِ الطلب
      </Button>
    </div></Card>
  );
}
