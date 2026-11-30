'use client';

import { ModeIndicatorGate } from '@/components/confirmation/distribution/ModeIndicatorGate';
import React from 'react';
import { useRouter } from 'next/navigation';
import { PageShell } from '@/components/ui/PageShell';
import { routeLabel } from '@/lib/route-registry';
import { RiLoader4Line } from '@remixicon/react';
import { Rows } from '@/components/ui/Rows';
import { Card, CardHeader } from '@/components/ui/Card';
import { OrderRef } from '@/components/orders/OrderRef';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadFailed } from '@/components/ui/LoadFailed';
import { PullPanel, useQueue } from '@/components/confirmation/PullPanel';
import { QueueHealthBoard } from '@/components/screens/QueueHealthBoard';
import { CONFIRMATION_STATUS_AR, type ConfirmationStatus } from '@/lib/confirmation-workflow';

/**
 * /confirmation/queue — THE SUPERVISOR'S VIEW OF THE POOL.
 *
 * An agent no longer comes here: «اسحب الطلب التالي» sits at the top of
 * «طلباتي», where she works, so pulling does not send her anywhere (and the
 * menu does not offer her this page — the registry gives it to
 * `confirmation.supervise` alone, and the page sends anybody else to
 * «طلباتي»). What stays is what only a supervisor needs: the same counter and
 * the rows behind it, which are the same data. A supervisor who ALSO pulls
 * finds the button on the panel, and pressing it takes her to what she pulled.
 */

export function ConfirmationQueueScreen() {
  const router = useRouter();
  const queue = useQueue(true);
  const { data } = queue;

  if (!data) {
    // The first load failed: say so, with a way to ask again — never a spinner that turns forever (LoadFailed.tsx).
    if (queue.error) {
      return <LoadFailed message={queue.error} onRetry={() => void queue.reload()} />;
    }
    return (
      <div className="flex items-center justify-center gap-2 text-[var(--sys-muted-foreground)] text-sm py-16">
        <RiLoader4Line className="w-4 h-4 animate-spin" /> جارٍ التحميل…
      </div>
    );
  }

  return (
    // The frame (R8e): `max-w-3xl` is the shell's `narrow`; the header is the one PageShell draws, with the same registry name.
    <PageShell title={routeLabel('/confirmation/queue')} badge={<ModeIndicatorGate />} width="narrow">
      <PullPanel queue={queue} onPulled={() => router.push('/confirmation/mine')} />

      {data.orders && <QueueHealthBoard />}

      {data.orders && (
        // The kit's surface (R8e): the same words in the card's own header, the five columns untouched.
        <Card className="overflow-hidden">
          <CardHeader title={`عرض المشرف — نفس الطلبات المنتظرة (${data.orders.length})`} />
          <Rows
            rows={data.orders}
            keyOf={(o) => o.id}
            columns={[
              {
                key: 'order',
                label: 'الطلب',
                primary: true,
                render: (o) => (
                  <OrderRef id={o.id} number={o.orderNumber} className="font-medium text-[var(--sys-heading)]" />
                ),
              },
              {
                key: 'customer',
                label: 'العميل',
                primary: true,
                render: (o) => `${o.customer.fullName} · ${o.customer.city}`,
              },
              { key: 'state', label: 'الحالة', render: (o) => CONFIRMATION_STATUS_AR[o.confirmationStatus as ConfirmationStatus] ?? 'غير معروفة' },
              // A returning customer's order, held for the agent who worked him last (order-reservation.ts). «—» when it is everybody's.
              { key: 'heldFor', label: 'تابع لـ', render: (o) => o.reservedFor?.name ?? '—' },
              {
                key: 'postponed',
                label: 'التأجيلات',
                align: 'end',
                render: (o) => <span className="tabular-nums">{o.postponeCount}</span>,
              },
            ]}
            empty={
              <EmptyState
                title="لا طلبات تنتظر التأكيد"
                why="الطابور يمتلئ حين تصل طلباتٌ جديدة. فراغُه يعني أنّ كلّ ما وصل قد سُحب."
              />
            }
          />
        </Card>
      )}
    </PageShell>
  );
}
