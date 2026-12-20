'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { badBox, typedCombinations } from '@/components/inventory/CombinationBoxes';
import { toLatinDigits } from '@/lib/latin-digits';

/**
 * THE COLOURS TABLE OF A RECEIPT (the owner, 20/12): «جدول يظهرلي كل لون… وجنب كل وحدة منهم عدد اللي استلمته».
 *
 *   اللون | موجود بالمخزن | استلمت هلّق      and a total row — the receipt's quantity IS that total, so it is never typed twice.
 *
 * The rows and «موجود» are the server's (`GET /api/inventory/receive-options`); a colour left blank received nothing. What the
 * boxes add up to is only what is SENT: the door checks the sum, the colours and the warehouse again (`receive-variants.ts`).
 */

export interface ReceiveColour {
  variantId: string;
  label: string;
  /** A store that is not placed: on the shelf now. `null` = it could not be read. */
  onShelf?: number | null;
  /** A store placed in warehouses, instead: the same, per warehouse this person reaches (`null` also while it is being counted). */
  warehouses?: Record<string, number | null>;
}

export type ReceiveColoursState = ReceiveColour[] | 'loading' | 'failed' | null;

/**
 * The product's rows — asked only for a product that has options; `null` = it has none, and nothing was asked. `forCount`: the
 * rows of «جرد مخزون», which carry no figure. An answer belongs to the product it was asked about: the count window changes
 * product in place, and the colours of the one before are never drawn under the next.
 */
export function useReceiveColours(productId: string, hasOptions: boolean, forCount = false): { colours: ReceiveColoursState; retry: () => void } {
  const [held, setHeld] = useState<{ of: string; rows: ReceiveColour[] | 'loading' | 'failed' }>({ of: productId, rows: 'loading' });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!hasOptions) return;
    let gone = false;
    apiJson<{ combinations?: ReceiveColour[] }>(`/api/inventory/receive-options?product=${encodeURIComponent(productId)}${forCount ? '&for=count' : ''}`).then(
      (a) => {
        if (!gone) setHeld({ of: productId, rows: a?.combinations ?? [] });
      },
      () => {
        if (!gone) setHeld({ of: productId, rows: 'failed' });
      }
    );
    return () => {
      gone = true;
    };
  }, [productId, hasOptions, forCount, tries]);
  const retry = useCallback(() => {
    setHeld({ of: productId, rows: 'loading' });
    setTries((n) => n + 1);
  }, [productId]);
  return { colours: hasOptions ? (held.of === productId ? held.rows : 'loading') : null, retry };
}

/** What the boxes say: the lines to send, their total, and whether one of them is not a whole number. */
export function receivedOf(colours: readonly ReceiveColour[], typed: Readonly<Record<string, string>>) {
  const lines = typedCombinations(colours, typed, { dropZero: true });
  return {
    lines,
    total: lines.reduce((sum, l) => sum + l.quantity, 0),
    bad: colours.some((c) => badBox(typed[c.variantId])),
  };
}

const onShelfIn = (c: ReceiveColour, place: string | undefined) => (place === undefined ? (c.onShelf ?? null) : (c.warehouses?.[place] ?? null));

/** Enter in a colour's box goes to the next colour — it never sends a receipt (or a count) with only the first colours typed. */
export function enterGoesDown(e: React.KeyboardEvent<HTMLUListElement>) {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const boxes = [...e.currentTarget.querySelectorAll('input')];
  boxes[boxes.indexOf(e.target as HTMLInputElement) + 1]?.focus();
}

export function ReceiveColours({
  state,
  retry,
  typed,
  onType,
  place,
}: {
  state: ReceiveColour[] | 'loading' | 'failed';
  retry: () => void;
  typed: Readonly<Record<string, string>>;
  onType: (variantId: string, value: string) => void;
  /** The warehouse picked in the window («» = none yet); undefined for a store that is not placed. */
  place: string | undefined;
}) {
  if (state === 'loading') return <p className="text-sm text-[var(--sys-muted-foreground)]">عم نجيب ألوان المنتج…</p>;
  if (state === 'failed') {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-[var(--sys-destructive)]">ما قدرنا نجيب ألوان هالمنتج، وبلاها ما بينحفظ الاستلام.</p>
        <Button type="button" variant="secondary" size="sm" onClick={retry}>
          جرّب مرة تانية
        </Button>
      </div>
    );
  }
  const figures = state.map((c) => onShelfIn(c, place));
  const known = figures.every((n): n is number => n !== null);
  return (
    <div className="space-y-2" data-receive-colours="">
      <span className="block text-note font-medium text-[var(--sys-foreground)]">كم قطعة استلمت من كل لون؟</span>
      <div className="grid grid-cols-3 gap-2 text-note text-[var(--sys-muted-foreground)]">
        <span>اللون</span>
        <span className="text-center">{place === undefined ? 'موجود هلّق' : 'موجود بالمخزن'}</span>
        <span className="text-center">استلمت هلّق</span>
      </div>
      <ul className="space-y-2" onKeyDown={enterGoesDown}>
        {state.map((c, i) => (
          <li key={c.variantId} className="grid grid-cols-3 items-center gap-2 text-sm">
            <span className="font-semibold text-[var(--sys-heading)]">{c.label}</span>
            <span data-figure="onShelf" className="text-center tabular-nums text-[var(--sys-foreground)]" dir="ltr">
              {figures[i] ?? '—'}
            </span>
            <Input
              aria-label={`استلمت من «${c.label}»`}
              inputMode="numeric"
              dir="ltr"
              value={typed[c.variantId] ?? ''}
              onChange={(e) => onType(c.variantId, toLatinDigits(e.target.value))}
              error={badBox(typed[c.variantId]) ? 'رقم صحيح' : undefined}
            />
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-3 gap-2 rounded-lg bg-[var(--sys-surface)] px-2 py-1.5 text-sm font-bold text-[var(--sys-heading)]">
        <span>المجموع</span>
        <span className="text-center tabular-nums" dir="ltr">
          {known ? figures.reduce<number>((sum, n) => sum + (n ?? 0), 0) : '—'}
        </span>
        <span data-figure="received" className="text-center tabular-nums" dir="ltr">
          {receivedOf(state, typed).total}
        </span>
      </div>
      <p className="text-note text-[var(--sys-muted-foreground)]">اللون اللي ما وصلك منه شي اتركه فاضي. الكمية بتنحسب لحالها من المجموع.</p>
    </div>
  );
}
