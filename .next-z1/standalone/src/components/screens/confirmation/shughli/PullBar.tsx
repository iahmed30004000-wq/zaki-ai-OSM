'use client';

import React from 'react';
import { Button } from '@/components/ui/Button';
import type { QueueResponse, useQueue } from '@/components/confirmation/PullPanel';
import type { MyDay, NextPull } from '@/lib/shughli/my-day-words';

/**
 * THE PULL, UNDER HER THUMB: a bar fixed to the bottom of a phone (above the phone's menu), the same bar in its place on a desk.
 *
 * ONE PULL, ONE SET OF REFUSALS — `useQueue`, the pull panel's own: the same door, the same «الشغل أول», the same greying, the server's sentences. And the
 * three caps beside it, with «محجوز لك»: «بإيدك», «بلا محاولة», and the pulls of the last hour. Where the next order comes from is said only when the
 * server says it (`NextPull`); nothing here guesses it.
 *
 * The store's distribution mode and whether she pulls at all decide what the bar holds: without the pull key, and under «المشرف بيوزّع», a notice stands where
 * the button was. «البنات بيختاروا» keeps the pull until the picking list exists (`ManualPickSlot`), so nobody is left with no way to take an order.
 */

export const NO_PULL_KEY_AR = 'بتشتغلي على الطلبات اللي بتتحوّل لإيدك — السحب مش من صلاحياتك.';
export const SUPERVISOR_ASSIGNS_AR = 'التوزيع اليوم يدوي: المشرفة بتعطيكي الطلبات، وبتطلع هون لحالها.';
export const AGENTS_PICK_AR = 'التوزيع اليوم «البنات بيختاروا». قايمة الاختيار لسا مش بهالشاشة، فاسحبي بالزر.';

/** The place of the queue list with «اسحبيه» (the manual mode «البنات بيختاروا») — it comes with the distribution screen's doors. */
function ManualPickSlot() {
  return <p className="text-note text-[var(--sys-muted-foreground)]">{AGENTS_PICK_AR}</p>;
}

type Queue = ReturnType<typeof useQueue>;

export function PullBar({
  queue,
  canPull,
  myDay,
  handCount,
  onPulled,
  onShowOrder,
  workFirst,
  onWorkFirst,
  onTheLine,
}: {
  queue: Queue;
  canPull: boolean;
  myDay: MyDay | null;
  /** The orders in her hands on this screen — what the notices say when there is no pull. */
  handCount: number;
  onPulled: () => void | Promise<void>;
  onShowOrder: (orderId: string) => void;
  workFirst?: { count: number; first: { id: string } | null; button?: string | null } | null;
  onWorkFirst: (orderId: string) => void | Promise<void>;
  /** «الزبون على الخط», one button beside the pull. */
  onTheLine?: React.ReactNode;
}) {
  const data = queue.data as (QueueResponse & { next?: NextPull }) | null;
  const supervisorAssigns = myDay?.mode === 'MANUAL' && myDay.manualSubMode === 'SUPERVISOR_ASSIGNS';
  const agentsPick = myDay?.mode === 'MANUAL' && myDay.manualSubMode === 'AGENTS_PICK';
  const pulls = canPull && !supervisorAssigns && data?.refusal?.code !== 'NOT_YOUR_DESK';

  const owes = !!workFirst?.count && !!workFirst.first && !!workFirst.button;
  const press = async () => {
    if (owes && workFirst?.first) {
      onShowOrder(workFirst.first.id);
      return;
    }
    if (await queue.pull()) {
      await queue.reload();
      await onPulled();
      return;
    }
    const refused = queue.lastRefusal?.current;
    if (refused?.code === 'WORK_FIRST' && refused.orderId) await onWorkFirst(refused.orderId);
  };

  const next = data?.next;
  const label = queue.pulling
    ? 'جارٍ السحب…'
    : owes
      ? workFirst?.button
      : next
        ? `اسحبي التالي: ${next.label}${next.forced ? ' (إجباري)' : ''}`
        : 'اسحبي الطلب التالي';
  const held = data?.owned.heldForHer ?? 0;
  const message = queue.error ?? data?.refusal?.message ?? null;

  return (
    <section
      aria-label="سحب طلب جديد"
      data-pull-bar
      style={{ bottom: 'calc(var(--sys-mobile-nav-h) + env(safe-area-inset-bottom))' }}
      className="fixed inset-x-0 z-20 max-h-[60vh] space-y-1 overflow-y-auto border-t border-[var(--sys-border)] bg-[var(--sys-card)] p-3 shadow-overlay md:static md:rounded-lg md:border"
    >
      {!canPull ? (
        <p className="text-sm text-[var(--sys-muted-foreground)]">
          {NO_PULL_KEY_AR} بإيدك <span className="tabular-nums" dir="ltr">{handCount}</span>
        </p>
      ) : supervisorAssigns ? (
        <p className="text-sm text-[var(--sys-muted-foreground)]">
          {SUPERVISOR_ASSIGNS_AR} بإيدك <span className="tabular-nums" dir="ltr">{handCount}</span>
        </p>
      ) : (
        agentsPick && <ManualPickSlot />
      )}
      <div className="flex flex-wrap items-center gap-2">
        {pulls && data && (
          <Button
            type="button"
            variant="primary"
            size="lg"
            className="min-w-0 flex-1"
            onClick={() => {
              void press();
            }}
            disabled={owes ? queue.pulling : !data.canPull || queue.pulling || data.waiting === 0}
          >
            {label}
          </Button>
        )}
        {onTheLine}
      </div>
      {pulls && data && (
        <>
          {message ? (
            <p role="status" className="text-note leading-snug text-[var(--sys-destructive)]">
              {message}
              {!queue.error && data.refusal?.code === 'UNTOUCHED_ORDER' && data.refusal.orderId && (
                <Button variant="quiet"
                  type="button"
                  onClick={() => onShowOrder(data.refusal!.orderId!)}
                  className="ms-1 inline-flex min-h-11 items-center font-bold underline"
                >
                  افتحي الطلب {data.refusal.orderNumber ?? ''} وسجّلي محاولة
                </Button>
              )}
            </p>
          ) : (
            <p className="text-note leading-snug text-[var(--sys-muted-foreground)]">
              {next?.reason ?? (
                <>
                  <span className="tabular-nums" dir="ltr">{data.waiting}</span> طلب جاهز للسحب
                </>
              )}
            </p>
          )}
          <p data-caps className="flex flex-wrap gap-x-3 text-note leading-snug tabular-nums text-[var(--sys-muted)]">
            <span>
              بإيدك <span dir="ltr">{data.owned.total} / {data.caps.total}</span>
              {held > 0 && (
                <>
                  {' '}+ <span dir="ltr">{held}</span> محجوز لك
                </>
              )}
            </span>
            <span>
              بلا محاولة <span dir="ltr">{data.owned.withoutAttempt} / {data.caps.withoutAttempt}</span>
            </span>
            {myDay?.pace && (
              <span>
                سحبات آخر ساعة <span dir="ltr">{myDay.pace.used} / {myDay.pace.perHour}</span>
              </span>
            )}
          </p>
        </>
      )}
    </section>
  );
}
