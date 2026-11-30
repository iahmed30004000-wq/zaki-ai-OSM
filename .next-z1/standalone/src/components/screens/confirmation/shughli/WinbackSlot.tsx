'use client';

import React from 'react';
import { WinbackOrderCard } from '@/components/confirmation/winback/WinbackOrderCard';

/**
 * THE WIN-BACK CARD'S PLACE IN «شغلي» — the one seam between stage 3 and stage 6.
 *
 * The card is stage 6's: it reads the allowed offers from its own door, never takes a typed price, and draws `fallback` — the ordinary card, whole,
 * with its ordinary gates — for every win-back the store's new rules are not acting on. This slot only mounts it; it prices nothing and has no input.
 */
export function WinbackSlot({ orderId, onDone, fallback }: { orderId: string; onDone: () => void | Promise<void>; fallback: React.ReactNode }) {
  return (
    <div data-winback-slot>
      <WinbackOrderCard orderId={orderId} onDone={() => void onDone()} fallback={fallback} />
    </div>
  );
}
