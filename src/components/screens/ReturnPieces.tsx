'use client';

import { useEffect, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { Select } from '@/components/ui/Input';

/**
 * THE RETURNS DESK, PIECE BY PIECE (7/12) — only for an order with a line whose product has «تصحيح الألوان والمرتجع بالقطعة» ON.
 *
 * The clerk has the box open: each piece that is coming back is a row with the colour it was recorded under (already chosen,
 * so a right answer is no work) and its state — سليم / تالف / ناقص. The two totals the receipt needs come FROM these rows, so
 * the count and the pieces can never disagree. Nothing here touches money, quantity or price.
 *
 * An order with no such line draws nothing and the dialog is exactly the one it always was.
 */
export interface DeskPieceLine {
  orderItemId: string;
  productName: string;
  units: number;
  recorded: { variantId: string | null; label: string }[];
  combinations: { id: string; label: string }[];
  successorName: string | null;
}

export type PieceStateKey = 'SOUND' | 'DAMAGED' | 'MISSING';
export interface PiecePick {
  variantId: string;
  state: PieceStateKey;
}
/** Per line, per piece — the desk's own draft of the inspection. */
export type PiecePicks = Record<string, PiecePick[]>;

const STATES: { value: PieceStateKey; label: string }[] = [
  { value: 'SOUND', label: 'سليم' },
  { value: 'DAMAGED', label: 'تالف' },
  { value: 'MISSING', label: 'ناقص' },
];

/** The lines to inspect for one order — null while reading, [] when the order is an ordinary one (or the read failed). */
export function useDeskPieces(orderId: string): DeskPieceLine[] | null {
  const [lines, setLines] = useState<DeskPieceLine[] | null>(null);
  useEffect(() => {
    let alive = true;
    apiJson<{ lines: DeskPieceLine[] }>(`/api/ops/returns/pieces?orderId=${encodeURIComponent(orderId)}`)
      .then((r) => alive && setLines(r.lines ?? []))
      .catch(() => alive && setLines([]));
    return () => {
      alive = false;
    };
  }, [orderId]);
  return lines;
}

/** The first picks: every piece SOUND under the colour it was recorded as (a piece the order never named takes the first active one). */
export function firstPicks(lines: readonly DeskPieceLine[]): PiecePicks {
  const out: PiecePicks = {};
  for (const l of lines) {
    const fallback = l.combinations[0]?.id ?? '';
    out[l.orderItemId] = Array.from({ length: l.units }, (_, k) => {
      const rec = l.recorded[k]?.variantId ?? null;
      const known = rec && l.combinations.some((c) => c.id === rec) ? rec : fallback;
      return { variantId: known, state: 'SOUND' as const };
    });
  }
  return out;
}

/** The two totals the receipt writes, read off the rows. */
export function totalsOf(picks: PiecePicks): { sound: number; damaged: number } {
  let sound = 0;
  let damaged = 0;
  for (const rows of Object.values(picks)) {
    for (const p of rows) {
      if (p.state === 'SOUND') sound++;
      else if (p.state === 'DAMAGED') damaged++;
    }
  }
  return { sound, damaged };
}

/** The body the door reads: only the pieces that came back; a piece marked ناقص is simply not sent. */
export function piecesBody(lines: readonly DeskPieceLine[], picks: PiecePicks) {
  return lines.map((l) => ({
    orderItemId: l.orderItemId,
    pieces: (picks[l.orderItemId] ?? []).filter((p) => p.state !== 'MISSING').map((p) => ({ variantId: p.variantId, state: p.state })),
  }));
}

export function ReturnPieces({
  lines,
  picks,
  onChange,
}: {
  lines: readonly DeskPieceLine[];
  picks: PiecePicks;
  onChange: (next: PiecePicks) => void;
}) {
  const set = (itemId: string, k: number, patch: Partial<PiecePick>) =>
    onChange({ ...picks, [itemId]: (picks[itemId] ?? []).map((p, i) => (i === k ? { ...p, ...patch } : p)) });

  return (
    <div className="space-y-3" data-testid="return-pieces">
      {lines.map((l) => (
        <div key={l.orderItemId} className="border border-[var(--sys-border)] rounded-lg overflow-hidden">
          <div className="px-2 py-1.5 bg-[var(--sys-surface)] text-note font-medium text-[var(--sys-heading)]">
            {l.productName} — فحص الراجع قطعة قطعة ({l.units})
          </div>
          {(picks[l.orderItemId] ?? []).map((p, k) => (
            <div key={k} className="grid grid-cols-[auto_1fr_auto] gap-2 px-2 py-1.5 border-t border-[var(--sys-border)] items-center">
              <span className="text-note text-[var(--sys-muted-foreground)] tabular-nums">{k + 1}</span>
              <Select
                aria-label={`اللون الحقيقي للقطعة ${k + 1}`}
                value={p.variantId}
                disabled={p.state === 'MISSING'}
                onChange={(e) => set(l.orderItemId, k, { variantId: e.target.value })}
                options={l.combinations.map((c) => ({ value: c.id, label: c.label }))}
              />
              <Select
                aria-label={`حالة القطعة ${k + 1}`}
                value={p.state}
                onChange={(e) => set(l.orderItemId, k, { state: e.target.value as PieceStateKey })}
                options={STATES}
              />
            </div>
          ))}
          {l.recorded.some((r) => r.variantId === null) && (
            <p className="px-2 py-1.5 border-t border-[var(--sys-border)] text-note text-[var(--sys-muted-foreground)]">
              بعض القطع ما انسجّل لها لون بالطلب — اختار اللون الحقيقي لها.
            </p>
          )}
          {l.successorName && (
            <p className="px-2 py-1.5 border-t border-[var(--sys-border)] text-note text-[var(--sys-muted-foreground)]">
              القطع السليمة بتدخل مخزون «{l.successorName}» بنفس اللون.
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
