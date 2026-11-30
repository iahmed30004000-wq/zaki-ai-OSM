'use client';

import React, { useEffect, useState } from 'react';
import { apiJson } from '@/lib/api-client';

/**
 * THE ONE SHORT LINE SHE CAN SAY ON THE CALL — the first change still open on this order that lowers its return risk, in the words and counts of the
 * return-risk door (`/api/orders/[id]/shape-risk`; the same lines the full panel prints). Nothing is computed here, and nothing is drawn when the door has
 * nothing to say or refuses.
 */
type Lever = { why: string; points: number };
/** The door counts the whole shop's finished parcels: asked once per order while the page is open, not once per switch between her cards. */
const asked = new Map<string, Promise<Lever | null>>();

function leverOf(orderId: string): Promise<Lever | null> {
  let answer = asked.get(orderId);
  if (!answer) {
    answer = apiJson<{ levers?: Lever[] }>(`/api/orders/${orderId}/shape-risk`)
      .then((r) => r.levers?.[0] ?? null)
      .catch(() => {
        asked.delete(orderId);
        return null;
      });
    asked.set(orderId, answer);
  }
  return answer;
}

export function UpsellLine({ orderId }: { orderId: string }) {
  const [line, setLine] = useState<(Lever & { orderId: string }) | null>(null);
  useEffect(() => {
    let live = true;
    setLine(null);
    void leverOf(orderId).then((lever) => {
      if (live && lever) setLine({ orderId, why: lever.why, points: lever.points });
    });
    return () => {
      live = false;
    };
  }, [orderId]);
  if (!line || line.orderId !== orderId) return null;
  return (
    <p data-upsell className="rounded-lg bg-[var(--sys-primary-soft)] p-2 text-note leading-relaxed text-[var(--sys-primary)]">
      {line.why} — أقلّ بـ{line.points} نقطة
    </p>
  );
}
