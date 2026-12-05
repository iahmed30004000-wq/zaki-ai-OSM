'use client';

import React, { useState } from 'react';
import { RiArrowDownSLine, RiArrowUpSLine, RiDraggable, RiLockLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { IconButton } from '@/components/ui/IconButton';
import { EARLY_BUCKET, type CenterSettings, type PullBucket } from '@/lib/confirmation-center/settings-model';
import { AS_TODAY, BUCKET_AR } from './words';

export const NEW_IS_LOCKED = '«الجديد» مقفول بالأول.';
export const ONE_ON_NEW = 'ثابت: وحدة ع الأقل على «الجديد» بكل لحظة — أي قاعدة بتكسرها ما بتنحفظ.';
export const ORDER_REPLACES_TODAY = 'لما تحفظ ترتيب، هو اللي بيمشي بدل ترتيب الطابور الحالي (الطازج وحصة المتأخر) بهالمتجر.';

export const DEFAULT_ORDER: PullBucket[] = ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK'];

/** «لا رد قبل موعده» is the owner's to add or take out — it is not in today's order. He adds it at the end and moves it where he wants; taking it out gives the four back. */
export const EARLY_ADD_AR = 'زيدي «لا رد قبل موعده»';
export const EARLY_REMOVE_AR = 'شيلي «لا رد قبل موعده»';
export const EARLY_HINT_AR = '«لا رد قبل موعده»: لما ما يضل جاهز عند هالبند، بيسحب «لا رد» ما إجا موعده لسا، والأقرب موعداً أول. الحجز وموعد الزبون وحد اليد وخطة «لا رد» بيضلوا فوقه.';
export const withEarly = (order: readonly PullBucket[]): PullBucket[] => (order.includes(EARLY_BUCKET) ? [...order] : [...order, EARLY_BUCKET]);
export const withoutEarly = (order: readonly PullBucket[]): PullBucket[] => order.filter((b) => b !== EARLY_BUCKET);

/** The order the other three move to: `from` takes `to`'s place. «الجديد» (index 0) never moves. */
export function movedOrder(order: readonly PullBucket[], from: number, to: number): PullBucket[] {
  if (from < 1 || to < 1 || from >= order.length || to >= order.length || from === to) return [...order];
  const next = [...order];
  const [taken] = next.splice(from, 1);
  next.splice(to, 0, taken);
  return next;
}

export function PullOrderEditor({ settings, onChange, canEdit }: { settings: CenterSettings; onChange: (pullOrder: PullBucket[] | null) => void; canEdit: boolean }) {
  const [dragging, setDragging] = useState<number | null>(null);
  const order = settings.pullOrder;
  const move = (from: number, to: number) => order && onChange(movedOrder(order, from, to));

  return (
    <div className="space-y-2" data-pull-order>
      <p className="text-note text-[var(--sys-muted-foreground)]">{ONE_ON_NEW}</p>
      {!order ? (
        <>
          <p className="text-sm text-[var(--sys-foreground)]">{`${AS_TODAY}: ترتيب الطابور الحالي.`}</p>
          {canEdit && (
            <Button variant="secondary" size="sm" onClick={() => onChange([...DEFAULT_ORDER])}>
              رتّبه إنت
            </Button>
          )}
        </>
      ) : (
        <>
          <ol className="space-y-1">
            {order.map((bucket, i) => (
              <li
                key={bucket}
                data-bucket={bucket}
                draggable={canEdit && i > 0}
                onDragStart={() => setDragging(i)}
                onDragOver={(e) => {
                  if (dragging !== null && i > 0) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragging !== null) move(dragging, i);
                  setDragging(null);
                }}
                className="min-w-0"
              >
<Card plain className="flex min-h-11 items-center gap-2 px-3">
                {i === 0 ? <RiLockLine className="h-4 w-4 shrink-0" aria-hidden /> : <RiDraggable className="h-4 w-4 shrink-0" aria-hidden />}
                <span className="min-w-0 flex-1 text-sm text-[var(--sys-foreground)]">{`${i + 1}. ${BUCKET_AR[bucket]}`}</span>
                {i === 0 ? (
                  <span className="text-note text-[var(--sys-muted-foreground)]">{NEW_IS_LOCKED}</span>
                ) : (
                  canEdit && (
                    <span className="flex shrink-0 items-center gap-1">
                      <IconButton variant="secondary" label={`طلّع ${BUCKET_AR[bucket]}`} disabled={i === 1} onClick={() => move(i, i - 1)}>
                        <RiArrowUpSLine className="h-4 w-4" />
                      </IconButton>
                      <IconButton variant="secondary" label={`نزّل ${BUCKET_AR[bucket]}`} disabled={i === order.length - 1} onClick={() => move(i, i + 1)}>
                        <RiArrowDownSLine className="h-4 w-4" />
                      </IconButton>
                    </span>
                  )
                )}
</Card>
              </li>
            ))}
          </ol>
          <p className="text-note text-[var(--sys-warning)]">{ORDER_REPLACES_TODAY}</p>
          {order.includes(EARLY_BUCKET) && <p className="text-note text-[var(--sys-muted-foreground)]">{EARLY_HINT_AR}</p>}
          {canEdit && (
            <Button variant="secondary" size="sm" onClick={() => onChange(order.includes(EARLY_BUCKET) ? withoutEarly(order) : withEarly(order))}>
              {order.includes(EARLY_BUCKET) ? EARLY_REMOVE_AR : EARLY_ADD_AR}
            </Button>
          )}
          {canEdit && (
            <Button variant="secondary" size="sm" onClick={() => onChange(null)}>
              {`رجّعه ${AS_TODAY}`}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
