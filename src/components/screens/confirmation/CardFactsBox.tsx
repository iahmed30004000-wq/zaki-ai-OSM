import React from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import type { CardFacts } from '@/lib/confirmation-card-facts';

/**
 * THE CASE INFO BOX OF A CARD (card v2, Part 4): the facts the server wrote for this order's case — «آخر مين سحبه», «مين أجّله», «الطلب القديم», «الطرد القديم», the customer's own call,
 * a live twin. A soft neutral box, 13px, each fact «<label>: <value>» with the label in medium weight; a red line for the duplicate that links to the other order. Drawn only when
 * there is a fact: a new order has no box. PRESENTATION ONLY — the lines are the server's (`confirmation-card-facts.ts`), nothing is computed here.
 */
export function CardFactsBox({ facts }: { facts?: CardFacts | null }) {
  const lines = facts?.lines ?? [];
  if (lines.length === 0) return null;
  return (
    <div data-card-facts>
    <Card plain padding="sm" className="text-note leading-relaxed space-y-0.5">
      {lines.map((l, i) => {
        const body = (
          <>
            {l.label && <span className="font-medium text-[var(--sys-heading)]">{l.label}: </span>}
            <span className={l.danger ? 'text-[var(--sys-destructive)]' : 'text-[var(--sys-foreground)]'}>{l.value}</span>
          </>
        );
        return (
          <p key={`${l.label ?? ''}${i}`} data-fact-line={l.danger ? 'danger' : undefined}>
            {l.href ? (
              <Link href={l.href} className="underline decoration-dotted underline-offset-2">
                {body}
              </Link>
            ) : (
              body
            )}
          </p>
        );
      })}
    </Card>
    </div>
  );
}
