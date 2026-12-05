import React from 'react';
import { RiArrowGoBackLine, RiHome4Line } from '@remixicon/react';
import { arDateShort } from '@/lib/format';
import type { ReturnState } from '@/lib/return-state';

/**
 * «راجع من الكورير» / «وصل المخزن بتاريخ …» — the state of an order cancelled AFTER it shipped, read-only.
 * The server decides (`returnStateOf`); this draws the words and draws nothing for any other order.
 * One component, read by the order card the agent works on and the detail card — both are `OrderDetailModal`.
 */
export function ReturnStateLine({ state }: { state?: ReturnState | null }) {
  if (!state || state.kind === 'NONE') return null;
  const received = state.kind === 'RECEIVED';
  const text = received ? `وصل المخزن بتاريخ ${arDateShort(state.receivedAt)}` : 'راجع من الكورير';
  const Icon = received ? RiHome4Line : RiArrowGoBackLine;
  return (
    <p
      dir="rtl"
      data-return-state={state.kind}
      className={`mb-3 break-words rounded-lg border px-2.5 py-1.5 text-note font-bold ${
        received
          ? 'border-[var(--sys-success)]/40 bg-[var(--sys-success-soft)] text-[var(--sys-success)]'
          : 'border-[var(--sys-warning)]/40 bg-[var(--sys-warning-soft)] text-[var(--sys-warning)]'
      }`}
    >
      <Icon className="icon-mirror me-1 inline-block h-4 w-4 align-text-bottom" aria-hidden />
      {text}
    </p>
  );
}
