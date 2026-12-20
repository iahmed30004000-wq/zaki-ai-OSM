'use client';

import React from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { badBox, typedCombinations } from '@/components/inventory/CombinationBoxes';
import { enterGoesDown, type ReceiveColour } from '@/components/inventory/ReceiveColours';
import { toLatinDigits } from '@/lib/latin-digits';

/**
 * THE COLOURS TABLE OF A COUNT (the owner, 20/12): the receipt's table, asking «كم عدّيت». Three things are the count's own:
 *
 *   · every colour is asked, and a blank box is «ما عدّيته» — never a zero: it holds the press;
 *   · what the system holds of a colour is NOT here (the rows come without it): who counts writes what she found;
 *   · the quantity counted IS the boxes' total, so it is never typed twice.
 *
 * The door checks the sum and the colours again (`count-variants.ts`).
 */

/** What the boxes say: the lines to send, their total, how many colours are still blank, and whether a box is not a whole number. */
export function countOf(colours: readonly ReceiveColour[], typed: Readonly<Record<string, string>>) {
  const lines = typedCombinations(colours, typed, { dropZero: false });
  const bad = colours.some((c) => badBox(typed[c.variantId]));
  const blank = colours.filter((c) => (typed[c.variantId] ?? '').trim() === '').length;
  return { lines, total: lines.reduce((sum, l) => sum + l.quantity, 0), blank, complete: !bad && blank === 0 };
}

export function CountColours({
  state,
  retry,
  typed,
  onType,
}: {
  state: ReceiveColour[] | 'loading' | 'failed';
  retry: () => void;
  typed: Readonly<Record<string, string>>;
  onType: (variantId: string, value: string) => void;
}) {
  if (state === 'loading') return <p className="text-sm text-[var(--sys-muted-foreground)]">عم نجيب ألوان المنتج…</p>;
  if (state === 'failed') {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-[var(--sys-destructive)]">ما قدرنا نجيب ألوان هالمنتج، وبلاها ما بينحفظ الجرد.</p>
        <Button type="button" variant="secondary" size="sm" onClick={retry}>
          جرّب مرة تانية
        </Button>
      </div>
    );
  }
  const { total, blank } = countOf(state, typed);
  return (
    <div className="space-y-2" data-count-colours="">
      <span className="block text-note font-medium text-[var(--sys-foreground)]">كم قطعة عدّيت من كل لون؟</span>
      <div className="grid grid-cols-2 gap-2 text-note text-[var(--sys-muted-foreground)]">
        <span>اللون</span>
        <span className="text-center">عدّيت</span>
      </div>
      <ul className="space-y-2" onKeyDown={enterGoesDown}>
        {state.map((c) => (
          <li key={c.variantId} className="grid grid-cols-2 items-center gap-2 text-sm">
            <span className="font-semibold text-[var(--sys-heading)]">{c.label}</span>
            <Input
              aria-label={`عدّيت من «${c.label}»`}
              inputMode="numeric"
              dir="ltr"
              value={typed[c.variantId] ?? ''}
              onChange={(e) => onType(c.variantId, toLatinDigits(e.target.value))}
              error={badBox(typed[c.variantId]) ? 'رقم صحيح' : undefined}
            />
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-2 gap-2 rounded-lg bg-[var(--sys-surface)] px-2 py-1.5 text-sm font-bold text-[var(--sys-heading)]">
        <span>المجموع</span>
        <span data-figure="counted" className="text-center tabular-nums" dir="ltr">
          {total}
        </span>
      </div>
      <p className="text-note text-[var(--sys-muted-foreground)]">
        اللون اللي ما لقيت منه شي اكتب جنبه 0. الخانة الفاضية يعني ما عدّيته لسا
        {blank > 0 ? ` (باقي ${blank})` : ''}.
      </p>
    </div>
  );
}
