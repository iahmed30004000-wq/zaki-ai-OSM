'use client';

import React, { useEffect, useState } from 'react';
import { RiPhoneLine } from '@remixicon/react';
import { apiJson } from '@/lib/api-client';
import { awayClock } from '@/lib/call-outcome';
import { arTime } from '@/lib/format';
import { useHelperReading } from '@/components/confirmation/useHelperReading';
import { trackedCall, type LoggedLine } from './call-track';

/**
 * THE CALL TRACKER — under the contact row, once she has rung: the call's number on this order, when it started, and then
 *   · with a paired phone (the card's «اتصال» opened the call helper): what the phone's call log said — «رنّ … ث» and «حكيتي …» — or that it has not arrived
 *     yet. A reading that arrives late is asked for again when she comes back to the page, and is shown on the call it is of (`useHelperReading`);
 *   · without one: the time passed since the press.
 * And what «ما ردّ» waits for, in the server's words (`proof`).
 *
 * It reads two doors the desk already has (the order's contact log, her own reading) and records nothing: there is no second proof here. The proof stays the
 * server's, on both paths.
 */

/** The press travels to the log on its own request: the log is asked again a moment after a press. */
const LANDED_MS = 2_000;
/** The clock stops after this long: a quarter of an hour later nobody is watching it count. */
const TICK_FOR_MS = 15 * 60_000;

export const READING_WAITING_AR = 'قراءة التلفون لسا ما وصلت';
export const NO_ANSWER_OPEN_AR = '«ما ردّ» مفتوح';

export function CallTracker({
  orderId,
  claimedAt,
  pressedAt,
  offsetMs,
  paired,
  proof,
}: {
  orderId: string;
  claimedAt: string | null;
  pressedAt: number | null;
  /** Server clock minus phone clock. */
  offsetMs: number;
  /** This card's «اتصال» opens the call helper on this device. */
  paired: boolean;
  /** Null = the call proof is off. Otherwise why «ما ردّ» is shut, or null once it is open. */
  proof: { text: string | null } | null;
}) {
  const [lines, setLines] = useState<{ orderId: string; lines: LoggedLine[] }>({ orderId, lines: [] });

  useEffect(() => {
    let live = true;
    const ask = () => {
      apiJson<{ attempts?: LoggedLine[] }>(`/api/orders/${orderId}/contact-attempts`)
        .then((r) => live && setLines({ orderId, lines: r.attempts ?? [] }))
        .catch(() => undefined);
    };
    ask();
    const again = pressedAt !== null ? window.setTimeout(ask, LANDED_MS) : null;
    const back = () => {
      if (document.visibilityState !== 'hidden') ask();
    };
    document.addEventListener('visibilitychange', back);
    return () => {
      live = false;
      if (again !== null) window.clearTimeout(again);
      document.removeEventListener('visibilitychange', back);
    };
  }, [orderId, pressedAt]);

  const call = trackedCall({ lines: lines.orderId === orderId ? lines.lines : [], pressedAt, claimedAt, offsetMs });
  const reading = useHelperReading(paired && call ? { orderId, startedAt: call.startedAt } : null);

  const [now, setNow] = useState(() => Date.now());
  const startedAt = call?.startedAt ?? null;
  useEffect(() => {
    if (startedAt === null || paired) return;
    setNow(Date.now());
    if (Date.now() - startedAt >= TICK_FOR_MS) return;
    const id = window.setInterval(() => {
      const at = Date.now();
      setNow(at);
      if (at - startedAt >= TICK_FOR_MS) window.clearInterval(id);
    }, 1000);
    return () => window.clearInterval(id);
  }, [startedAt, paired]);

  if (!call) return null;

  return (
    <div role="group" aria-label="متابعة المكالمة" data-call-tracker className="space-y-0.5 text-note text-[var(--sys-muted-foreground)]">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
        <RiPhoneLine className="h-4 w-4" aria-hidden />
        <span>
          اتصال <span dir="ltr">{call.number}</span>
        </span>
        <span>
          بلّش <span dir="ltr">{arTime(new Date(call.startedAt))}</span>
        </span>
        {paired ? (
          reading ? (
            <>
              <span data-reading-ring>
                رنّ <span dir="ltr">{reading.ringSeconds}</span> ث
              </span>
              <span data-reading-talk>
                {reading.answered ? 'رد — الحكي ' : 'ما رد — الحكي '}
                <span dir="ltr">{awayClock(reading.talkSeconds * 1000)}</span>
              </span>
            </>
          ) : (
            <span role="status">{READING_WAITING_AR}</span>
          )
        ) : (
          <span>
            مرّ <span dir="ltr">{awayClock(Math.max(0, now - call.startedAt))}</span>
          </span>
        )}
      </p>
      {proof && <p className={proof.text ? 'text-[var(--sys-warning)] tabular-nums' : 'text-[var(--sys-success)]'}>{proof.text ?? NO_ANSWER_OPEN_AR}</p>}
    </div>
  );
}
