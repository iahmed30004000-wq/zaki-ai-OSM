'use client';

import React from 'react';
import { Button } from '@/components/ui/Button';
import type { QueueResponse, useQueue } from '@/components/confirmation/PullPanel';
import type { MyDay, NextPull } from '@/lib/shughli/my-day-words';
import { AgentPick } from '@/components/confirmation/distribution/manual/AgentPick';

/**
 * THE PULL, UNDER HER THUMB: a bar fixed to the bottom of a phone (above the phone's menu), the same bar in its place on a desk.
 *
 * ONE PULL, ONE SET OF REFUSALS — `useQueue`, the pull panel's own: the same door, the same «الشغل أول», the same greying, the server's sentences. And the
 * three caps beside it, with «محجوز لك»: «بإيدك», «بلا محاولة», and the pulls of the last hour. Where the next order comes from is said only when the
 * server says it (`NextPull`); nothing here guesses it.
 *
 * The store's distribution mode and whether she pulls at all decide what the bar holds: without the pull key, and under «المشرف بيوزّع», a notice stands where
 * the button was. «البنات بيختاروا» swaps the button for the queue list with «اسحبيه» (`AgentPick`, its own server door and its own sentences); the three caps stay.
 */

export const NO_PULL_KEY_AR = 'بتشتغلي على الطلبات اللي بتتحوّل لإيدك — السحب مش من صلاحياتك.';
export const SUPERVISOR_ASSIGNS_AR = 'التوزيع اليوم يدوي: المشرفة بتعطيكي الطلبات، وبتطلع هون لحالها.';

type Queue = ReturnType<typeof useQueue>;

type QueueData = QueueResponse & { next?: NextPull };

/** While a call is owed the button itself carries the notice (its label), so the fixed bar is the button alone — the caps move up into the header. */
export const callIsOwed = (workFirst?: { count: number; first: { id: string } | null; button?: string | null } | null) =>
  !!workFirst?.count && !!workFirst.first && !!workFirst.button;

/** The three caps, one line: «بإيدك», «بلا محاولة», the pulls of the last hour. */
export function PullCaps({ data, myDay }: { data: QueueData; myDay: MyDay | null }) {
  const held = data.owned.heldForHer ?? 0;
  return (
    <p data-caps className="flex gap-x-2 overflow-hidden whitespace-nowrap text-note leading-snug tabular-nums text-[var(--sys-muted)]">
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
  );
}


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
  /** «الزبون رجع رن», one button beside the pull. */
  onTheLine?: React.ReactNode;
}) {
  const data = queue.data as (QueueResponse & { next?: NextPull }) | null;
  const supervisorAssigns = myDay?.mode === 'MANUAL' && myDay.manualSubMode === 'SUPERVISOR_ASSIGNS';
  const agentsPick = myDay?.mode === 'MANUAL' && myDay.manualSubMode === 'AGENTS_PICK';
  const pulls = canPull && !supervisorAssigns && data?.refusal?.code !== 'NOT_YOUR_DESK';

  const owes = callIsOwed(workFirst);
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
  const message = queue.error ?? data?.refusal?.message ?? null;

  return (
    <section
      aria-label="سحب طلب جديد"
      data-pull-bar
      style={{ bottom: 'calc(var(--sys-mobile-nav-h) + env(safe-area-inset-bottom))' }}
      className={`fixed inset-x-0 z-20 max-h-[60vh] space-y-1 overflow-y-auto border-t border-[var(--sys-border)] bg-[var(--sys-card)] ${owes ? 'p-2' : 'p-2.5'} shadow-overlay md:static md:rounded-lg md:border`}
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
        agentsPick && (
          <AgentPick
            onPicked={async () => {
              await queue.reload();
              await onPulled();
            }}
          />
        )
      )}
      <div className="flex flex-wrap items-center gap-2">
        {pulls && !agentsPick && data && (
          <Button
            type="button"
            variant="primary"
            size={owes ? 'md' : 'lg'}
            className={`min-w-0 flex-1${owes ? ' leading-tight' : ''}`}
            onClick={() => {
              void press();
            }}
            title={owes ? (message ?? undefined) : undefined}
            disabled={owes ? queue.pulling : !data.canPull || queue.pulling || data.waiting === 0}
          >
            {label}
          </Button>
        )}
        {onTheLine}
      </div>
      {pulls && data && (
        <>
          {agentsPick || owes ? null : message ? (
            // While a call is owed the button already opens that order: ONE short line, the server's sentence, no second button.
            <p role="status" title={message} className={`text-note leading-snug text-[var(--sys-destructive)]${owes ? ' truncate' : ''}`}>
              {message}
              {!owes && !queue.error && data.refusal?.code === 'UNTOUCHED_ORDER' && data.refusal.orderId && (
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
            <p className="truncate text-note leading-snug text-[var(--sys-muted-foreground)]">
              {next?.reason ?? (
                <>
                  <span className="tabular-nums" dir="ltr">{data.waiting}</span> طلب جاهز للسحب
                </>
              )}
            </p>
          )}
          {!owes && <PullCaps data={data} myDay={myDay} />}
        </>
      )}
    </section>
  );
}
