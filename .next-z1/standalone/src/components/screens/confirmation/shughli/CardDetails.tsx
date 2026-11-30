'use client';

import React, { useEffect, useState } from 'react';
import { RiPencilLine } from '@remixicon/react';
import { apiJson } from '@/lib/api-client';
import { arDateTime } from '@/lib/format';
import { phoneToCopy } from '@/lib/copy-values';
import { Button } from '@/components/ui/Button';
import { CopyValue } from '@/components/orders/CopyValue';
import { OrderNotes } from '@/components/orders/OrderNotes';
import { ShapeRiskPanel } from '@/components/orders/ShapeRiskPanel';
import { governorateOf } from '@/components/orders/OrderGoods';
import { sourceLabel, type CardOrder } from '../OrderCard';

/**
 * «تفاصيل وتعديل» — everything the call does not need in its first look. It is drawn, and reads the server, only once she opens it.
 */

interface TimelineLine {
  id: string;
  title: string;
  detail?: string | null;
  at: string;
}

/** «سير الطلب»: the order's own history, from the door the order window reads. The lines and their times; whose hand each was is the window's. */
function Journey({ orderId }: { orderId: string }) {
  const [lines, setLines] = useState<TimelineLine[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    apiJson<{ events: TimelineLine[] }>(`/api/orders/${orderId}/timeline`)
      .then((r) => live && setLines(r.events ?? []))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [orderId]);
  if (failed) return <p className="text-note text-[var(--sys-muted)]">تعذّر تحميل سير الطلب.</p>;
  if (!lines) return <p className="text-note text-[var(--sys-muted)]">جارٍ التحميل…</p>;
  return (
    <ol className="space-y-2 border-s-2 border-[var(--sys-border)] ps-3 text-note">
      {lines.map((e) => (
        <li key={e.id}>
          <p className="font-semibold text-[var(--sys-foreground)]">{e.title}</p>
          {e.detail && <p className="break-words text-[var(--sys-muted-foreground)]">{e.detail}</p>}
          <p className="text-[var(--sys-muted)] tabular-nums">{arDateTime(e.at)}</p>
        </li>
      ))}
    </ol>
  );
}

export function CardDetails({
  order,
  why,
  openLocked,
  openLockedText,
  mayWriteNote,
  mayReadInsights,
  readOnly,
  onOpenOrder,
}: {
  order: CardOrder & { customer: { phone?: string } };
  /** «ليش وصلني», in the server's words; absent = nothing is recorded for it. */
  why?: string;
  /** «افتح وعدّل» is shut until an attempt is on the order — the card's own lock. */
  openLocked: boolean;
  openLockedText: string;
  mayWriteNote: boolean;
  mayReadInsights: boolean;
  /** A card with no press at all (closed today): the window is not offered from it. */
  readOnly: boolean;
  onOpenOrder: () => void;
}) {
  const [open, setOpen] = useState(false);
  const raw = order.customer.rawPhone;
  const second = order.customer.phone && order.customer.phone.replace(/\D/g, '').slice(-8) !== raw.replace(/\D/g, '').slice(-8) ? order.customer.phone : null;
  const governorate = governorateOf(order.region?.name, order.customer.city);
  return (
    <div className="border-t border-[var(--sys-border)] pt-1">
      <Button variant="quiet" type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-11 w-full items-center text-start text-sm font-semibold text-[var(--sys-heading)]">
        تفاصيل وتعديل
      </Button>
      {open && (
        <div className="space-y-3 text-sm">
          <dl className="space-y-1 text-note">
            <div className="flex flex-wrap items-center gap-2">
              <dt className="text-[var(--sys-muted)]">الهاتف</dt>
              <dd className="inline-flex items-center gap-1">
                <span dir="ltr">{raw}</span>
                <CopyValue text={phoneToCopy(raw)} noun="رقم هاتف الزبون" label="هاتف" />
              </dd>
              {second && (
                <dd className="inline-flex items-center gap-1">
                  <span dir="ltr">{second}</span>
                  <CopyValue text={phoneToCopy(second)} noun="رقم هاتف الزبون" label="هاتف" />
                </dd>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <dt className="text-[var(--sys-muted)]">العنوان</dt>
              <dd dir="auto">{order.deliveryAddress ?? order.customer.address}</dd>
            </div>
            {governorate && (
              <div className="flex flex-wrap gap-2">
                <dt className="text-[var(--sys-muted)]">المحافظة</dt>
                <dd>{governorate}</dd>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <dt className="text-[var(--sys-muted)]">المصدر</dt>
              <dd>{sourceLabel(order)}</dd>
            </div>
          </dl>
          {!readOnly && (
            <>
              <Button type="button" variant="secondary" className="w-full" disabled={openLocked} aria-disabled={openLocked || undefined} title={openLocked ? openLockedText : undefined} onClick={onOpenOrder}>
                <RiPencilLine className="h-4 w-4" />
                افتح وعدّل
              </Button>
              {openLocked && <p className="text-note text-[var(--sys-warning)]">{openLockedText}</p>}
            </>
          )}
          <OrderNotes orderId={order.id} canWrite={mayWriteNote && !readOnly} />
          {mayReadInsights && <ShapeRiskPanel orderId={order.id} />}
          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-[var(--sys-heading)]">سير الطلب وليش وصلني</h4>
            {why && <p className="text-note text-[var(--sys-foreground)]">{why}</p>}
            <Journey orderId={order.id} />
          </div>
        </div>
      )}
    </div>
  );
}
