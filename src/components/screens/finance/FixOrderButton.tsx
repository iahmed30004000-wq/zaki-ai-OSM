'use client';

import React, { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { DeliverDialog } from '@/components/screens/tracking/DeliverDialog';
import { UndoDeliveryDialog } from '@/components/screens/tracking/UndoDeliveryDialog';
import { FIX_AR, type FixPlan } from '@/lib/matching-fix';

/**
 * «صلّح الطلب» ON A MATCHING CARD THE SETTLEMENT REFUSES (the owner, 8/12) — opens the correction that fits the case, made ONLY of doors that already exist
 * (`lib/matching-fix.ts` says which, in which order): the return taken back («تراجع عن المرتجع») or the no-money close taken back («تراجع عن إقفال القديمة»), then
 * the card's own delivery form — all taken is delivered, part is partial, nothing is a return — which runs this statement's matching again. Each step has its own
 * reason, tick and key, exactly as on the tracking screen. Nothing here decides or writes, and none of it reaches a wallet.
 */
export function FixOrderButton({
  plan,
  statementId,
  order,
  currency,
  onDone,
}: {
  plan: FixPlan;
  statementId: string;
  order: { id: string; orderNumber: string; merchantRef: string | null };
  currency: string;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  /** Which existing dialog is up now: the first step, then the delivery form. */
  const [stage, setStage] = useState<'plan' | 'undo' | 'record'>('plan');
  const toast = useToast();
  const close = () => {
    setOpen(false);
    setStage('plan');
  };
  const undoKind = plan.case === 'RETURNED_BUT_DELIVERED' ? 'return' : 'legacy';
  return (
    <>
      <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}>
        {FIX_AR.button}
      </Button>
      {open && stage === 'plan' && (
        <Modal isOpen onClose={close} title={plan.titleAr} subtitle={`${order.merchantRef ?? order.orderNumber}`}>
          <div className="space-y-3 text-sm">
            <p>{plan.whyAr}</p>
            <ol className="space-y-1">
              {plan.steps.map((s, i) => (
                <li key={s.key} className={i === 0 ? 'font-semibold' : 'text-[var(--sys-muted-foreground)]'}>
                  {FIX_AR.stepOf(i + 1, plan.steps.length)} — {s.labelAr}
                </li>
              ))}
            </ol>
            {plan.blockedAr && <p className="text-[var(--sys-muted-foreground)]">{plan.blockedAr}</p>}
            <div className="flex flex-wrap gap-2">
              {plan.next && (
                <Button type="button" onClick={() => setStage(plan.next === 'CORRECT_RECEIPT' ? 'record' : 'undo')}>
                  {plan.steps[0].labelAr}
                </Button>
              )}
              <Button type="button" variant="quiet" onClick={close}>
                إغلاق
              </Button>
            </div>
          </div>
        </Modal>
      )}
      {open && stage === 'undo' && (
        <UndoDeliveryDialog
          kind={undoKind}
          order={order}
          onClose={close}
          onDone={(message) => {
            toast.done(message);
            setStage('record');
          }}
        />
      )}
      {open && stage === 'record' && (
        <DeliverDialog
          order={{ ...order, currency }}
          viaStatement={statementId}
          correctReceipt={plan.next === 'CORRECT_RECEIPT'}
          startNone={plan.case === 'SETTLED_BUT_RETURNED'}
          onClose={() => {
            close();
            onDone();
          }}
          onDone={(message) => {
            close();
            toast.done(message);
            onDone();
          }}
        />
      )}
    </>
  );
}
