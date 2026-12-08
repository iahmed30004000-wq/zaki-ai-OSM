'use client';

import React from 'react';

/**
 * THE THREE DOOR FIGURES OF A ROW, WRITTEN ONE WAY ON EVERY TABLE (the owner, 08/12): «نسبة التسليم», «قيد التسليم» and
 * «التسليم المتوقع». The figures come from the server (`delivery-outlook.ts`); this only prints them.
 */

export const OUTLOOK_HINTS = {
  confirmationRate: 'المؤكد ÷ ما وصل إلى قرار (مؤكد أو مرفوض). الترتيب من الأعلى، واللي عنده أقل من 10 قرارات بيجي آخر شي.',
  deliveryRate: 'المسلّم ÷ المؤكد',
  inDelivery: 'مؤكد ومع شركة الشحن، وما انحسم عند الباب لسّا',
  expected:
    'تقريبي: (المسلّم + قيد التسليم × نسبة نجاح الباب) ÷ المؤكد. نسبة نجاح الباب = المسلّم ÷ (المسلّم + الراجع). إذا الصف عنده أقل من 10 طرود انحسمت، بتنحسب على نسبة الجدول كلّه وجنبها *. وإذا ما في شي قيد التسليم ما في شي نقدّره (—).',
} as const;

/** «كيف انحسبت؟» under a table that carries the door columns — one tap, closed by default. */
export function OutlookNote() {
  return (
    <details className="px-4 pb-2 text-note text-[var(--sys-muted-foreground)]">
      <summary className="cursor-pointer font-semibold">كيف انحسبت نسب التأكيد والتسليم؟</summary>
      <ul className="mt-1.5 space-y-1 list-disc ps-5">
        <li><b>نسبة التأكيد:</b> {OUTLOOK_HINTS.confirmationRate}</li>
        <li><b>نسبة التسليم:</b> {OUTLOOK_HINTS.deliveryRate}</li>
        <li><b>قيد التسليم:</b> {OUTLOOK_HINTS.inDelivery}</li>
        <li><b>التسليم المتوقع:</b> {OUTLOOK_HINTS.expected}</li>
      </ul>
    </details>
  );
}

export function rateTone(rate: number | null): string {
  if (rate === null) return 'text-[var(--sys-border-strong)]';
  if (rate >= 70) return 'text-[var(--sys-success)]';
  if (rate >= 45) return 'text-[var(--sys-warning)]';
  return 'text-[var(--sys-destructive)]';
}

/** A rate as the tables write it: «—» when there is nothing to divide by. */
export function RateText({ value }: { value: number | null | undefined }) {
  const v = value ?? null;
  return <span className={`tabular-nums font-bold ${rateTone(v)}`}>{v === null ? '—' : `${v}%`}</span>;
}

/** The estimate, marked as one («≈»), and «*» when the row borrowed the whole table's door. */
export function ExpectedText({ value, fromStore }: { value: number | null | undefined; fromStore?: boolean }) {
  const v = value ?? null;
  if (v === null) return <span className="text-[var(--sys-border-strong)]">—</span>;
  return (
    <span
      className={`tabular-nums font-semibold ${rateTone(v)}`}
      title={fromStore ? 'محسوبة على نسبة نجاح الباب للجدول كلّه — الصف ما عنده طرود منحسمة كفاية' : undefined}
    >
      ≈ {v}%{fromStore ? '*' : ''}
    </span>
  );
}
