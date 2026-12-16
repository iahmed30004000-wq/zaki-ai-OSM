'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiJson } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Input';
import { useAsk } from '@/components/ui/Confirm';
import type { Journey } from '@/app/api/confirmation/distribution/journey/read';

/**
 * THE EXPANDED ROW OF «التوزيع» — one order's journey, why it is here, and what the supervisor can do (stage 4, section 2.5 A3).
 *
 * Self-contained: it takes an order id and reads `/api/confirmation/distribution/journey`. The page mounts it in the list's expanded slot.
 *
 * THE ACTIONS ARE THE EXISTING DOORS, NOT A NEW ONE: «حوّل» is `POST /api/orders/:id/transfer`, «رجّعه للطابور» is `DELETE
 * /api/orders/:id/claim`, «سجّل النتيجة» opens the order's own window (`/orders?highlight=`) where the outcome buttons and their gates
 * live, «صحّح الرقم» opens the order in the orders list. Each of those doors enforces its own key and its own guards; this file only asks them,
 * and says what they answered. Nothing about money or status is written from here.
 */

export interface JourneyAgent {
  id: string;
  name: string;
}

export interface OrderJourneyProps {
  orderId: string;
  /** The agents the order can be handed to (the strip knows who is on duty). No list → no transfer control. */
  agents?: readonly JourneyAgent[];
  /** Called after a transfer / return went through, so the list can refresh its row. */
  onChanged?: () => void;
}

const WHY_TAG: Record<string, string> = { RULE: 'حسب القواعد', MANUAL: 'يدوي', OVERRIDE: 'تعديل يدوي', WAITING: 'بالطابور', NONE: '—' };

const clock = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));

export function OrderJourney({ orderId, agents, onChanged }: OrderJourneyProps) {
  const ask = useAsk();
  const [journey, setJourney] = useState<Journey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState('');
  const [said, setSaid] = useState<string | null>(null);

  // Answers whether the read worked, so «جرّب مرة تانية» can shake on a failed retry; every other caller ignores it (AU-F05-1).
  const load = useCallback(async (): Promise<boolean> => {
    setError(null);
    try {
      setJourney(await apiJson<Journey>(`/api/confirmation/distribution/journey?orderId=${encodeURIComponent(orderId)}`));
      return true;
    } catch (e) {
      setJourney(null);
      setError(e instanceof Error ? e.message : 'ما قدرت أقرا رحلة الطلب');
      return false;
    }
  }, [orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  const input = { label: 'السبب', required: true, multiline: true, maxLength: 300 };

  const transfer = async () => {
    if (!target) return;
    const reason = await ask({ title: 'حوّل الطلب لزميلة', input });
    if (!reason || reason.trim().length < 3) return;
    setSaid(null);
    try {
      await apiJson(`/api/orders/${encodeURIComponent(orderId)}/transfer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUserId: target, reason: reason.trim() }),
      });
      setSaid('انحوّل الطلب');
      await load();
      onChanged?.();
    } catch (e) {
      setSaid(e instanceof Error ? e.message : 'ما انحوّل الطلب');
      throw e; // the button says what the door said: a refusal is a shake, never a tick (AU-F05-1)
    }
  };

  const release = async () => {
    const reason = await ask({ title: 'رجّع الطلب للطابور', input });
    if (!reason || reason.trim().length < 3) return;
    setSaid(null);
    try {
      await apiJson(`/api/orders/${encodeURIComponent(orderId)}/claim?reason=${encodeURIComponent(reason.trim())}`, { method: 'DELETE' });
      setSaid('رجع للطابور');
      await load();
      onChanged?.();
    } catch (e) {
      setSaid(e instanceof Error ? e.message : 'ما رجع للطابور');
      throw e; // the button says what the door said (AU-F05-1)
    }
  };

  if (error) {
    return (
      <div className="space-y-2" role="alert">
        <p className="text-note text-[var(--sys-destructive)]">{error}</p>
        <Button
          variant="secondary"
          size="sm"
          onClick={async () => {
            if (!(await load())) throw new Error('refused');
          }}
        >
          جرّب مرة تانية
        </Button>
      </div>
    );
  }
  if (!journey) return <p className="text-note text-[var(--sys-muted-foreground)]">عم يحمّل رحلة الطلب…</p>;

  const others = (agents ?? []).filter((a) => a.id !== journey.holder?.id);

  return (
    <div className="space-y-4" dir="rtl">
      <section aria-label="الجاي">
        <h3 className="font-semibold">الجاي</h3>
        <p>{journey.upcoming ? journey.upcoming.words : 'ما في خطوة جاية'}</p>
      </section>

      <section aria-label="ليش هون">
        <h3 className="font-semibold">ليش هون</h3>
        <p>
          <span className="text-note text-[var(--sys-muted-foreground)]">{WHY_TAG[journey.why.kind]} · </span>
          {journey.why.words}
          {journey.why.by ? ` · ${journey.why.by}` : ''}
        </p>
      </section>

      <section aria-label="سير الطلب">
        <h3 className="font-semibold">سير الطلب</h3>
        <ol className="space-y-2">
          {journey.events.map((e) => (
            <li key={e.id}>
              <time className="text-note text-[var(--sys-muted-foreground)]" dateTime={e.at}>{clock(e.at)}</time>{' '}
              {e.title}
              {e.actorName ? <span className="text-note text-[var(--sys-muted-foreground)]"> · {e.actorName}</span> : null}
              {e.detail ? <p className="text-note text-[var(--sys-muted-foreground)]">{e.detail}</p> : null}
            </li>
          ))}
        </ol>
        {journey.events.length === 0 && <p className="text-note text-[var(--sys-muted-foreground)]">ما في أحداث لسا</p>}
      </section>

      {journey.readings.length > 0 && (
        <section aria-label="قراءات مساعد الاتصال">
          <h3 className="font-semibold">قراءات مساعد الاتصال</h3>
          <ul className="space-y-1">
            {journey.readings.map((r) => (
              <li key={r.startedAt}>
                <time className="text-note text-[var(--sys-muted-foreground)]" dateTime={r.startedAt}>{clock(r.startedAt)}</time>{' '}
                {r.answered ? `رد · حكى ${r.talkSeconds} ث` : `ما رد · رنّ ${r.ringSeconds} ث`}
                {r.by ? <span className="text-note text-[var(--sys-muted-foreground)]"> · {r.by}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="الإجراءات" className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Link href={`/orders?highlight=${encodeURIComponent(orderId)}`} className="inline-flex min-h-11 items-center">سجّل النتيجة</Link>
          {journey.issueOpen && <Link href={`/orders?highlight=${encodeURIComponent(orderId)}`} className="inline-flex min-h-11 items-center">صحّح الرقم</Link>}
          {journey.holder && <Button variant="secondary" onClick={release}>رجّعه للطابور</Button>}
        </div>
        {others.length > 0 && (
          <div className="flex flex-wrap items-end gap-2">
            <Select
              label="حوّل لـ"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              options={[{ value: '', label: 'اختاري موظفة' }, ...others.map((a) => ({ value: a.id, label: a.name }))]}
            />
            <Button variant="secondary" disabled={!target} onClick={transfer}>حوّل</Button>
          </div>
        )}
        {said && <p className="text-note" role="status">{said}</p>}
      </section>
    </div>
  );
}
