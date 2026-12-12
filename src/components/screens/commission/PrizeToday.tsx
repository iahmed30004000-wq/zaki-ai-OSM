'use client';

import React from 'react';
import { Badge } from '@/components/ui/Badge';
import { Money } from '@/components/ui/Money';
import { RANK_MEASURE_LABEL_AR, RANK_TIE_LABEL_AR } from '@/lib/commission-rank';
import { OWN_CURRENCY_NOTE, placeWords, placesWords, type PrizeStanding } from '@/lib/commission-standing-shared';

/**
 * «ترتيب اليوم» — the daily prize (ج٥) as the day stands NOW, inside the running-span card. Every figure moves until the day closes; the prize is written to the
 * ledger by the hourly accrual afterwards, never from this screen. The rule's own words say what is ranked, how many places are paid and what a tie means.
 */
export function PrizeToday({ standing }: { standing: PrizeStanding }) {
  const places = placesWords(standing.top);
  return (
    <section aria-label={`ترتيب اليوم — ${standing.ruleName}`} className="border-t border-[var(--sys-border)] first:border-t-0">
      <div className="px-4 py-2.5 space-y-0.5">
        <p className="text-sm font-medium text-[var(--sys-heading)]">
          ترتيب اليوم · {standing.ruleName}
        </p>
        <p className="text-note text-[var(--sys-muted-foreground)]">
          {places} بـ«{RANK_MEASURE_LABEL_AR[standing.measure]}» تاخد <Money value={standing.value} currency={standing.currency ?? undefined} />{standing.currency == null && OWN_CURRENCY_NOTE} · التعادل: {RANK_TIE_LABEL_AR[standing.tie]}
          {standing.minOrders != null && ` · من ${standing.minOrders} فما فوق`}
        </p>
      </div>
      <ol className="divide-y divide-[var(--sys-border)]">
        {standing.rows.map((r) => (
          <li key={r.userId} className="px-4 py-2 flex items-center gap-x-3">
            <span className="w-6 text-sm tabular-nums text-[var(--sys-muted-foreground)]" dir="ltr">{placeWords(r.place)}</span>
            <span className="text-sm font-medium text-[var(--sys-heading)] min-w-[120px]">{r.name}</span>
            {r.prizes > 0 && (
              <Badge variant="success">{r.prizes < 1 ? 'تقتسم الجائزة' : 'الجائزة'}</Badge>
            )}
            <span className="ms-auto text-sm font-bold text-[var(--sys-heading)] tabular-nums" dir="ltr">{r.count}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
