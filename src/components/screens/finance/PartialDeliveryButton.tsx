'use client';

import React, { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { DeliverDialog } from '@/components/screens/tracking/DeliverDialog';

/**
 * «تسليم جزئي» ON THE MATCHING CARD (the owner, 8/12) — the card «فرق في المبلغ» says the fix is a partial delivery on the order, and had
 * no button for it. This opens the EXISTING partial-delivery form (`DeliverDialog`, the one the tracking screens use) for that order, and
 * sends the press with the statement's id: the door records it — taking back an already-recorded delivery first — and runs this
 * statement's matching again, so the card reads the new expected amount by itself. Nothing here decides or writes.
 */
export function PartialDeliveryButton({
  statementId,
  order,
  currency,
  acceptCourier,
  onDone,
}: {
  statementId: string;
  order: { id: string; orderNumber: string; merchantRef: string | null };
  currency: string;
  /** The company calls the line «partial» and the order was never recorded so: a second press records the pieces AND answers «اعتُمد رقم الشركة» (13/12). `figure` is its line. */
  acceptCourier?: { figure: number };
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const toast = useToast();
  return (
    <>
      <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}>
        تسليم جزئي
      </Button>
      {acceptCourier && (
        <Button type="button" size="sm" variant="primary" onClick={() => { setAccepting(true); setOpen(true); }}>
          سجّل القطع واعتمد رقم الشركة
        </Button>
      )}
      {open && (
        <DeliverDialog
          order={{ ...order, currency }}
          viaStatement={statementId}
          acceptCourier={accepting ? acceptCourier : undefined}
          onClose={() => { setOpen(false); setAccepting(false); }}
          onDone={(message) => {
            setOpen(false);
            setAccepting(false);
            toast.done(message);
            onDone();
          }}
        />
      )}
    </>
  );
}
