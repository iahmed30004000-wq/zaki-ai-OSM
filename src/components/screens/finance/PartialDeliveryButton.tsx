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
  onDone,
}: {
  statementId: string;
  order: { id: string; orderNumber: string; merchantRef: string | null };
  currency: string;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  return (
    <>
      <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}>
        تسليم جزئي
      </Button>
      {open && (
        <DeliverDialog
          order={{ ...order, currency }}
          viaStatement={statementId}
          onClose={() => setOpen(false)}
          onDone={(message) => {
            setOpen(false);
            toast.done(message);
            onDone();
          }}
        />
      )}
    </>
  );
}
